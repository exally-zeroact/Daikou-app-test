      function closeExtraModal() {
        document.getElementById('modalOverlay').classList.remove('show');
      }

      function addExtra(i) {
        const items = JSON.parse(localStorage.getItem('daikou_extras') || '[]');
        // ★マイナスの 追加料金は 足さずに 知らせる★（黙って 0 に しない＝お金は 止めて 警告・10-11）
        if (!items[i]) return;
        const v = Number(items[i].amount) || 0;
        if (v < 0) {
          showToast('マイナスの 追加料金は 使えません（値引きで 登録してください）');
          return;
        }
        extras.push({ name: items[i].name, amount: v });
        closeExtraModal();
      }

      function addCustomExtra() {
        const v = parseInt(document.getElementById('customAmount').value);
        if (!v || v <= 0) return;
        extras.push({ name: '任意追加', amount: v });
        closeExtraModal();
      }

      // ─── 値引き (追加料金と同型・合計から減算・2026-07-25 司さん要望) ───
      function _discountTotal() {
        // ★値引きは 必ず 下げる★（-500 と 打っても 500円 下げる・10-11 司さん「値引きで なんで 上がるんど」）
        return Array.isArray(discounts)
          ? discounts.reduce((a, b) => a + Math.abs(Number(b.amount) || 0), 0)
          : 0;
      }
      // ★CAND4a（12-18）控えに 入力を 書く★ 紙＝reports/daikome_cand4a_hikae_ni_kaku_v1.md
      //   落ちて 開き直すと 追加・値引き・割増が 消えていた＝daikou_driving_state の 欄 nyuuryoku に 残す
      //   （戻すのは CAND4b）。中で 壊れても 外へ 投げない＝{v:1,ok:false}（距離・合計の 保存は 落とさない）。
      //   page-lifecycle.js からも 呼ぶ＝window に 置く。
      function _nyuuryokuNoHikae() {
        try {
          const utsusu = (a) => a.map((x) => ({ name: x && x.name, amount: x && x.amount }));
          const ids = Meter.getActiveSurcharges();
          const cfg = Meter.getFareConfig();
          const list = cfg && Array.isArray(cfg.surcharges) ? cfg.surcharges : [];
          const rates = {};
          ids.forEach((id) => {
            const s = list.find((x) => x && x.id === id);
            rates[id] = s && typeof s.rate === 'number' ? s.rate : null;
          });
          return {
            v: 1,
            ok: true,
            extras: utsusu(extras),
            discounts: utsusu(discounts),
            surcharge_on: surchargeOn,
            surcharge_rate: surchargeRate,
            surcharge_ids: ids,
            surcharge_rates: rates,
          };
        } catch (_) {
          return { v: 1, ok: false };
        }
      }
      window._nyuuryokuNoHikae = _nyuuryokuNoHikae;

      // ★CAND4b（12-18）控えから 入力を 戻す★ 紙＝reports/daikome_cand4b_modosu_v1.md
      //   判じは ここ 1か所。nyuuryoku が 無い＝古い 控え＝今まで 通り（知らせ 無し）。
      //   一部でも 戻せない 時は 元の 字を daikou_driving_state_modosenai に 写し、
      //   window._nyuuryokuModosenai を 立てる（知らせは 起動の 後の _nyuuryokuNoShirase が 1回）。
      //   calcFare・距離・meter.js・送る 物は 変えない（戻しは 代入だけ）。外へ 投げない。
      function _nyuuryokuWoModosu(saved, raw) {
        let dame = false;
        try {
          if (!saved || typeof saved !== 'object') return;
          if (!Object.prototype.hasOwnProperty.call(saved, 'nyuuryoku')) return;
          const n = saved.nyuuryoku;
          if (
            !n ||
            typeof n !== 'object' ||
            n.v !== 1 ||
            n.ok !== true ||
            !Array.isArray(n.extras) ||
            !Array.isArray(n.discounts) ||
            typeof n.surcharge_on !== 'boolean' ||
            !Array.isArray(n.surcharge_ids) ||
            !n.surcharge_rates ||
            typeof n.surcharge_rates !== 'object'
          ) {
            dame = true;
            return;
          }
          const gyou = (a, kabu) => {
            const out = [];
            a.forEach((x) => {
              const amt = x ? x.amount : undefined;
              if (typeof amt === 'number' && Number.isFinite(amt) && (!kabu || amt >= 0)) {
                out.push({ name: typeof x.name === 'string' ? x.name : '', amount: amt });
              } else {
                dame = true;
              }
            });
            return out;
          };
          // 追加は 打つ 所と 同じく 0 以上だけ（値引きは 足す 時に 絶対値）
          extras = gyou(n.extras, true);
          discounts = gyou(n.discounts, false);
          // 旧割増：バッジが 出ない（外せない）時は 戻さない
          if (surchargeEnabled) {
            surchargeOn = n.surcharge_on;
            if (n.surcharge_on && n.surcharge_rate !== surchargeRate) dame = true;
          } else if (n.surcharge_on) {
            dame = true;
          }
          // 新割増：今の 設定に 在り 倍率も 同じ id だけ 戻す（[]＝全部 OFF）
          const cfg = Meter.getFareConfig();
          const list = cfg && Array.isArray(cfg.surcharges) ? cfg.surcharges : [];
          const shuu = new Set();
          n.surcharge_ids.forEach((id) => {
            const s = list.find((x) => x && x.id === id);
            if (!s || s.rate !== n.surcharge_rates[id]) dame = true;
            else shuu.add(id);
          });
          Meter.getActiveSurcharges().forEach((id) => Meter.setSurchargeActive(id, false));
          shuu.forEach((id) => Meter.setSurchargeActive(id, true));
        } catch (_) {
          dame = true;
        } finally {
          // 画面に 見せ、押して 外せる ように する（どれかが こけても 他は 描く）
          [renderExtras, renderDiscounts, updateSurchargeBadge, renderSurchargeButtons].forEach(
            (f) => {
              try {
                f();
              } catch (_) {
                /* 描けなくても 戻しは 止めない */
              }
            }
          );
          if (dame) {
            window._nyuuryokuModosenai = true;
            try {
              localStorage.setItem('daikou_driving_state_modosenai', String(raw));
            } catch (_) {
              /* 写せなくても 知らせは 出す */
            }
          }
        }
      }

      // ★CAND4b★ 戻せなかった 知らせ（起動の 塊の 後で 1回）。
      //   メーターの 控えの notice（「前回の続きから」）が 在れば 同じ 1つの 文に する。
      //   _restoreMeterSnapshot は 字を window._fukugenNotice に 置き、戻せなかった 時は 自分では 出さない。
      function _nyuuryokuNoShirase() {
        try {
          if (!window._nyuuryokuModosenai) return;
          window._nyuuryokuModosenai = false;
          const mae = window._fukugenNotice;
          // ★押すまで 消えない 専用の 箱★（#toast は 5秒で 消え 他の 知らせに 上書きされた）
          const ji = document.getElementById('modosenaiShiraseJi');
          ji.textContent =
            (mae ? mae + '\n' : '') +
            '追加料金・値引き・割増の一部を戻せませんでした。精算画面で確かめて下さい';
          document.getElementById('modosenaiShirase').classList.remove('tojite');
          document.getElementById('modosenaiShirase').classList.add('show');
          document.body.classList.add('modosenai-deru'); // 横の列に1段足す印
          // （先に出してから分ける＝分け損ねても、元の文のまま知らせは出る）
          // 1行目「前回の続きから 金額 / 距離」：小さい画面では距離だけ出さない（同じ数が距離の欄に在る）。
          // 金額は必ず残す＝割増を戻せなかった便では、欄は計算し直した額で、控えの額と違う
          const gyou = /^(前回の続きから[^\n/]*?)( \/ [^\n]*\n)/.exec(ji.textContent);
          if (gyou) {
            const ato = ji.textContent.slice(gyou[0].length);
            const kazu = document.createElement('span');
            kazu.className = 'modosenai-shirase-zenkai';
            kazu.textContent = gyou[2];
            const tsunagi = document.createElement('span');
            tsunagi.className = 'modosenai-shirase-tsunagi';
            tsunagi.textContent = '。';
            ji.replaceChildren(gyou[1], kazu, tsunagi, ato);
          }
        } catch (_) {
          /* 出せなくても 業務は 止めない */
        }
      }
      // ［閉じる］：すぐ見えなくし、席は次に画面が替わるまで残す（同じ画面のまま詰めると、
      // 次の釦へ出した指の下で［✕］等が動く）
      function _modosenaiShiraseWoTojiru() {
        const hako = document.getElementById('modosenaiShirase');
        hako.dataset.gamen = window.__dkScreen; // 閉じた時の画面
        hako.classList.add('tojite');
      }
      // 次の 代行開始は すぐ 消す
      function _modosenaiShiraseWoKesu() {
        try {
          document.getElementById('modosenaiShirase').classList.remove('show', 'tojite');
          document.body.classList.remove('modosenai-deru');
          if (window._obiOku) window._obiOku(); // 帯の席も一緒に戻す
        } catch (_) {
          /* 消せなくても 業務は 止めない */
        }
      }
      function openDiscountModal() {
        if (blockIfSensorNotGranted()) return;
        const items = JSON.parse(localStorage.getItem('daikou_discounts') || '[]');
        const el = document.getElementById('discountModalItems');
        el.innerHTML = items
          .map(
            (item, i) =>
              `<div class="modal-item" onclick="addDiscount(${i})">
      <span class="modal-item-name">${item.name}</span>
      <span class="modal-item-price">-¥${Math.abs(Number(item.amount) || 0).toLocaleString()}</span>
    </div>`
          )
          .join('');
        document.getElementById('customDiscountAmount').value = '';
        document.getElementById('discountModalOverlay').classList.add('show');
      }
      function closeDiscountModal() {
        document.getElementById('discountModalOverlay').classList.remove('show');
      }
      function addDiscount(i) {
        const items = JSON.parse(localStorage.getItem('daikou_discounts') || '[]');
        if (items[i])
          discounts.push({ name: items[i].name, amount: Math.abs(Number(items[i].amount) || 0) });
        closeDiscountModal();
      }
      function addCustomDiscount() {
        const v = parseInt(document.getElementById('customDiscountAmount').value);
        if (!v || v <= 0) return;
        discounts.push({ name: '任意値引き', amount: v });
        closeDiscountModal();
      }

      // ─── 請求書 (2026-07-31・司さん要件) ───────────────────
      //   実車中に「請求書」ボタン→会社を選ぶ→その代行が請求書払いとして残る。
      //   ★オフラインで動く★(会社一覧は端末に持っている) ・料金/距離には一切触らない。
      //   ★何があっても業務を止めない★(一覧が空でも、失敗しても、代行はそのまま続く)。
      function _invoiceCustomers() {
        try {
          const raw = localStorage.getItem('dk_customers_cache');
          const list = raw ? JSON.parse(raw) : [];
          return Array.isArray(list) ? list.filter((c) => c && c.name && c.active !== false) : [];
        } catch (_) {
          return [];
        }
      }
      function openInvoiceModal() {
        if (blockIfSensorNotGranted()) return;
        _renderInvoiceModal();
        document.getElementById('invoiceModalOverlay').classList.add('show');
        // ★開く たびに 読み直す★ 2026-12-04 K7（司さん「最後に 押した 順・リアルタイムで」）
        //   読み直した 並びは ★次に 開いた 時から★ 効かせる。★開いて いる 間は 描き直さない★
        //   （本番前 taiketsu 止2：押す 指の 下で 行が 入れ替わり 別の 会社へ 請求する のを 防ぐ）。
        //   オフライン・失敗は 手元の 控えの まま（控えは 消さない＝customer-master の 決まり）。
        try {
          if (window.CustomerMaster && typeof window.CustomerMaster.sync === 'function') {
            Promise.resolve(window.CustomerMaster.sync()).catch(function () {});
          }
        } catch (_) {
          /* 業務は止めない */
        }
      }
