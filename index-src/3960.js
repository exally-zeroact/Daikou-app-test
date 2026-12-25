      // ============================================================
      // ★あとから代行を直す（追加料金・値引き・請求書）★ 2026-08-05
      //
      //   司さん「その業務押したら追加料金や値引きや請求書などちゃんと編集できな
      //           忘れとる時があると思うから」
      //
      //   ▼絶対にやらないこと
      //     ・距離を触る            … distance_m は読むだけ
      //     ・走った分の料金を作り直す … meter_fare をそのまま持ち回る
      //     ・走行中の extras/discounts を書き換える … ここは履歴専用の変数で閉じる
      //   ▼金額の計算・保存は js/trip-edit.js（テスト済み）に任せる。ここは画面だけ。
      // ============================================================
      (function () {
        let _cur = null; // { rideKey, tripKey, ride, extras, discounts, customer, before }
        let _pickMode = null;

        const _esc = (s) =>
          String(s == null ? '' : s).replace(
            /[&<>"']/g,
            (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
          );
        const _yen = (n) => '¥' + Math.round(Number(n) || 0).toLocaleString();
        const _readJson = (k, d) => {
          try {
            const raw = localStorage.getItem(k);
            return raw ? JSON.parse(raw) : d;
          } catch (_) {
            return d;
          }
        };

        function _findRide(rideKey, tripKey) {
          const list = _readJson(rideKey, []);
          if (!Array.isArray(list)) return null;
          return list.find((r) => r && Number(r.trip_key) === Number(tripKey)) || null;
        }

        // ★直せるか（その日の 営業だけ・2026-10-22）★ 控えは Business から 読む（倉庫の 字は 古い 事が 在る）
        window._te_naoseru = function (tripKey) {
          if (typeof TripEdit === 'undefined' || typeof TripEdit.naoseru !== 'function')
            return { ok: false, reason: 'eigyou_owari' };
          let st = null;
          try {
            st = typeof Business !== 'undefined' && Business.getState ? Business.getState() : null;
          } catch (_) {
            st = null;
          }
          return TripEdit.naoseru({
            tripKey: tripKey,
            state: st,
            history: _readJson('daikou_business_history', []),
            now: Date.now(),
            readOnly: !!window._tabReadOnly,
          });
        };
        function _te_naosenai(reason) {
          if (typeof window._showToast === 'function')
            window._showToast(TripEdit.naosenaiBun(reason));
        }

        window._te_open = function (rideKey, tripKey) {
          if (typeof TripEdit === 'undefined') return;
          // ★取り消した 代行は 開かない（件4 §3）★
          try {
            if (
              TripEdit.torikeshiOf &&
              TripEdit.torikeshiOf(
                TripEdit.torikeshiParse(localStorage.getItem('daikou_torikeshi')).list,
                tripKey
              )
            ) {
              if (typeof window._showToast === 'function') window._showToast('取消済み');
              return;
            }
          } catch (_) {
            /* 読めない＝下の 窓の 判じへ */
          }
          const nao = window._te_naoseru(tripKey);
          if (!nao.ok) return _te_naosenai(nao.reason);
          const ride = _findRide(rideKey, tripKey);
          if (!ride) {
            if (typeof window._showToast === 'function')
              window._showToast('この代行が見つかりません');
            return;
          }
          // ★行に 請求先が 無ければ 送る側の 同じ 代行から 出す★ 2026-12-03 K6
          //   （古い 履歴は 請求先が いつも 空だった＝宛名が 空で 開き、押していないと 思われた）
          let c0 = ride.customer_id
            ? {
                customer_id: ride.customer_id,
                customer_name: ride.customer_name || null,
                customer_note: ride.customer_note || null,
              }
            : null;
          let st = null;
          try {
            st = typeof Business !== 'undefined' && Business.getState ? Business.getState() : null;
          } catch (_) {
            st = null;
          }
          if (!c0 && typeof TripEdit.customerOfTrip === 'function') {
            c0 = TripEdit.customerOfTrip(tripKey, st, _readJson('daikou_business_history', []));
          }
          // ★今の 支払は 結んだ 代行から 読む★ 2026-12-15 B5（行の 値は 見せるだけの 写し）
          //   結べない（null）＝支払の 行を 出さない
          let pay0 = null;
          try {
            pay0 =
              typeof TripEdit.paymentOfTrip === 'function'
                ? TripEdit.paymentOfTrip(tripKey, st, _readJson('daikou_business_history', []))
                : null;
          } catch (_) {
            pay0 = null;
          }
          _cur = {
            rideKey: rideKey,
            tripKey: tripKey,
            ride: ride,
            customerTouched: false, // ★請求先を 触った 時だけ 保存で 渡す★（K6）
            before: Number(ride.fare) || 0,
            extras: Array.isArray(ride.extras) ? ride.extras.slice() : [],
            discounts: Array.isArray(ride.discounts) ? ride.discounts.slice() : [],
            customer: c0
              ? { customer_id: c0.customer_id, customer_name: c0.customer_name || '' }
              : null,
            customerNote: (c0 && c0.customer_note) || null, // 誰が乗ったか
            pay0: pay0, // 直す 前の 支払（null＝代行に 結べない）
            pay: pay0 === 'denshi' ? 'denshi' : 'cash', // 請求先が 無い 時の 支払（現金／PayPay）
            payTouched: false, // ★支払を 触った 時だけ 保存で 渡す★
            torikeshi: false, // ［乗車を取消］を 押した 印（まだ 取り消さない・［取り消して直す］で 取り消す）
          };
          // 直せない所（見せるだけ）
          const km = ((ride.distance_m || 0) / 1000).toFixed(2);
          document.getElementById('teDist').textContent = km + ' km';
          document.getElementById('teBase').textContent = _yen(TripEdit.meterFareOf(ride));
          const when =
            (ride.start_time
              ? new Date(ride.start_time).toLocaleString('ja-JP', {
                  month: 'numeric',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ride.time || '') + ' の代行';
          document.getElementById('teTitle').textContent = when;
          const route = [ride.start_address, ride.end_address]
            .filter(Boolean)
            .map(_esc)
            .join(' → ');
          document.getElementById('teRoute').innerHTML = route;
          _te_render();
          document.getElementById('tripEditOverlay').classList.add('show');
        };

        window._te_close = function () {
          document.getElementById('tripEditOverlay').classList.remove('show');
          _cur = null;
        };

        function _te_render() {
          if (!_cur) return;
          const rows = (list, minus) =>
            list
              .map(
                (x, i) =>
                  '<div class="te-row"><span>' +
                  _esc(x.name) +
                  '</span><span class="te-amt' +
                  (minus ? ' minus' : '') +
                  '">' +
                  (minus ? '-' : '+') +
                  _yen(x.amount) +
                  '</span><span class="te-x" onclick="_te_del(\'' +
                  (minus ? 'discount' : 'extra') +
                  "'," +
                  i +
                  ')">✕</span></div>'
              )
              .join('');
          document.getElementById('teExtras').innerHTML = rows(_cur.extras, false);
          document.getElementById('teDiscounts').innerHTML = rows(_cur.discounts, true);
          // ★誰が乗ったか(会長/社長/専務など)も出す (2026-08-05)★
          //   聞く会社なのに未選択なら赤く「誰？」と出す。押せばその場で選べる。
          let noteHtml = '';
          if (_cur.customer) {
            const g = _te_noteGroupsOf(_cur.customer.customer_id);
            if (g.length) {
              noteHtml = _cur.customerNote
                ? '<span class="te-note-pick" onclick="_te_pick(\'note\')" style="margin-left:8px;color:#0a5fd0;font-weight:700;">' +
                  _esc(_cur.customerNote) +
                  '</span>'
                : '<span class="te-note-pick" onclick="_te_pick(\'note\')" style="margin-left:8px;color:#b3261e;font-weight:700;">誰？</span>';
            }
          }
          document.getElementById('teCustomer').innerHTML = _cur.customer
            ? '<div class="te-row"><span>' +
              _esc(_cur.customer.customer_name) +
              noteHtml +
              '</span><span class="te-x" onclick="_te_del(\'customer\',0)">✕</span></div>'
            : '';
          // ★支払（現金／PayPay）★ 2026-12-15 B5：請求先が 無い 時だけ 押せる・代行に 結べない 行には 出さない
          const paySec = document.getElementById('teShiharaiSec');
          const payBox = document.getElementById('teShiharai');
          if (paySec && payBox) {
            if (_cur.pay0 === null) {
              paySec.style.display = 'none';
              payBox.innerHTML = '';
            } else {
              paySec.style.display = '';
              const dis = _cur.customer ? ' disabled' : '';
              const b = (k, label) =>
                '<button type="button" class="te-pay-btn' +
                (!_cur.customer && _cur.pay === k ? ' on' : '') +
                '"' +
                dis +
                ' onclick="_te_pay(\'' +
                k +
                '\')">' +
                label +
                '</button>';
              payBox.innerHTML =
                b('cash', '現金') +
                b('denshi', 'PayPay') +
                (_cur.customer ? '<div class="te-pay-note">請求書の 時は 選べません</div>' : '');
            }
          }

          const total = TripEdit.totalOf(
            TripEdit.meterFareOf(_cur.ride),
            _cur.extras,
            _cur.discounts
          );
          const d = total - _cur.before;
          // ★［乗車を取消］を 押した 後★ 2026-12-18 司さん「押したら 何か 反応が ないと 押せてるか 分からん」
          //   釦が 赤く［取消をやめる］・合計は 線で 消して ¥0・赤い 字で 何が 起きるか・下の 釦は［取り消して直す］
          const on = !!_cur.torikeshi;
          const modal = document.querySelector('#tripEditOverlay .te-modal');
          if (modal) modal.classList.toggle('te-torikeshi-on', on);
          const tb = document.getElementById('teTorikeshiBtn');
          if (tb) tb.textContent = on ? '取消をやめる' : '乗車を取消';
          const sb = document.getElementById('teSaveBtn');
          if (sb) sb.textContent = on ? '取り消して直す' : 'この内容で直す';
          if (on) {
            document.getElementById('teTotal').innerHTML =
              '<span class="te-total-old">' + _yen(total) + '</span>' + _yen(0);
            document.getElementById('teDiff').textContent =
              'この乗車を取り消します。売上・回数から外れます';
          } else {
            document.getElementById('teTotal').textContent = _yen(total);
            const uIn = document.getElementById('teUriIn');
            if (uIn) uIn.value = total.toLocaleString('ja-JP');
            document.getElementById('teDiff').textContent =
              d === 0 ? '' : d > 0 ? '直す前より +' + _yen(d) : '直す前より -' + _yen(-d);
          }
        }

        // ★売上を 直接 打つ★ 2026-12-21 司さん「1,800円でお客が2,000円くれたら…売上の数字を触って2,000円と入力できるように」
        //   打った 額 − 今の 額 の 差を「売上の直し」1行に する（上げ＝追加料金・下げ＝値引き）。
        //   打ち直したら 前の「売上の直し」は 消して 1行に 作り直す（積み上がらない）。
        //   ★走った分の料金・距離は 触らない★＝保存は 今まで 通り TripEdit.apply（合計＝メーター＋追加−値引き）。
        //   ★古い trip-edit.js が 控えに 残って いる 時（uriageNaoshi が 無い）は 何も 変えず 知らせる★
        //   （12-21 taiketsu S1＝欄だけ 打った 額で 保存は 前の 合計に なるのを 止める）
        function _te_uriParse(raw) {
          const s = String(raw == null ? '' : raw)
            .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
            .replace(/[,，¥￥円\s]/g, '');
          return /^[0-9]+$/.test(s) ? Number(s) : null;
        }
        window._te_uriage = function (raw) {
          if (!_cur) return;
          if (typeof TripEdit === 'undefined' || typeof TripEdit.uriageNaoshi !== 'function') {
            if (typeof window._showToast === 'function')
              window._showToast('アプリを 開き直してから 売上を 直して下さい');
            return _te_render();
          }
          const n = _te_uriParse(raw);
          const r =
            n === null ? null : TripEdit.uriageNaoshi(_cur.ride, _cur.extras, _cur.discounts, n);
          if (!r) {
            if (typeof window._showToast === 'function')
              window._showToast('売上は 0 以上の 数字で 入れて下さい');
            return _te_render();
          }
          _cur.extras = r.extras;
          _cur.discounts = r.discounts;
          _te_render();
        };

        // ［乗車を取消］＝印を 付ける／外す だけ（取り消すのは［取り消して直す］）
        window._te_torikeshiOshi = function () {
          if (!_cur) return;
          _cur.torikeshi = !_cur.torikeshi;
          _te_render();
        };

        window._te_del = function (kind, i) {
          if (!_cur) return;
          if (kind === 'customer') {
            _cur.customer = null;
            _cur.customerTouched = true;
            _cur.customerNote = null; // 現金に戻すなら誰が乗ったかも消す
            // 請求先を 外したら 支払は 直す 前の 代行が PayPay なら PayPay・他は 現金（触って いれば その まま）
            if (!_cur.payTouched) _cur.pay = _cur.pay0 === 'denshi' ? 'denshi' : 'cash';
          } else if (kind === 'discount') _cur.discounts.splice(i, 1);
          else _cur.extras.splice(i, 1);
          _te_render();
        };

        // 支払（現金／PayPay）を 押した（請求先が 在る 間は 押せない）
        window._te_pay = function (kind) {
          if (!_cur || _cur.customer) return;
          if (kind !== 'cash' && kind !== 'denshi') return;
          _cur.pay = kind;
          _cur.payTouched = true;
          _te_render();
        };

        // その会社が「誰が乗ったか」を聞く会社かどうか（聞かない会社は空配列）
        function _te_noteGroupsOf(customerId) {
          try {
            const c = _readJson('dk_customers_cache', []).filter(function (x) {
              return x && x.customer_id === customerId;
            })[0];
            return c && Array.isArray(c.note_groups) ? c.note_groups : [];
          } catch (_) {
            return [];
          }
        }

        // ─── 選ぶ画面（追加料金／値引き／請求先／誰が乗ったか で使い回す）───
        window._te_pick = function (mode) {
          if (!_cur) return;
          _pickMode = mode;
          const el = document.getElementById('tePickItems');
          const custom = document.getElementById('tePickCustom');
          let html = '';
          if (mode === 'note') {
            document.getElementById('tePickTitle').textContent = '誰が乗った？';
            custom.style.display = 'none';
            const groups = _cur.customer ? _te_noteGroupsOf(_cur.customer.customer_id) : [];
            _pickList = groups.map(function (g) {
              return { name: g };
            });
            html = _pickList.length
              ? _pickList
                  .map(
                    (x, i) =>
                      '<div class="modal-item" onclick="_te_pickItem(' +
                      i +
                      ')"><span class="modal-item-name">' +
                      _esc(x.name) +
                      '</span><span class="modal-item-price modal-item-sentaku">' +
                      (_cur.customerNote === x.name ? '選択中' : '') +
                      '</span></div>'
                  )
                  .join('')
              : '<div class="modal-item" style="justify-content:center;color:#4f5866">分け方が登録されていません</div>';
          } else if (mode === 'customer') {
            document.getElementById('tePickTitle').textContent = '請求書の会社を選ぶ';
            custom.style.display = 'none';
            let list = _readJson('dk_customers_cache', []).filter(
              (c) => c && c.name && c.active !== false
            );
            // ★最後に 使った 順★ 2026-12-12 N2（実車中の 窓と 同じ 並べ方を 使う・無ければ 控えの 並びの まま）
            try {
              if (window.CustomerMaster && typeof window.CustomerMaster.order === 'function')
                list = window.CustomerMaster.order(list);
            } catch (_) {
              /* 並びだけ＝窓は 出す */
            }
            html = list.length
              ? list
                  .map(
                    (c, i) =>
                      '<div class="modal-item" onclick="_te_pickItem(' +
                      i +
                      ')"><span class="modal-item-name">' +
                      _esc(c.name) +
                      '</span><span class="modal-item-price modal-item-sentaku">' +
                      (_cur.customer && _cur.customer.customer_id === c.customer_id
                        ? '選択中'
                        : '') +
                      '</span></div>'
                  )
                  .join('')
              : '<div class="modal-item" style="justify-content:center;color:#4f5866">請求書の会社が登録されていません</div>';
            _pickList = list;
          } else {
            const isD = mode === 'discount';
            document.getElementById('tePickTitle').textContent = isD
              ? '値引きを選ぶ'
              : '追加料金を選ぶ';
            custom.style.display = '';
            document.getElementById('tePickAmount').value = '';
            const items = _readJson(isD ? 'daikou_discounts' : 'daikou_extras', []);
            _pickList = Array.isArray(items) ? items : [];
            html = _pickList.length
              ? _pickList
                  .map(
                    (x, i) =>
                      '<div class="modal-item" onclick="_te_pickItem(' +
                      i +
                      ')"><span class="modal-item-name">' +
                      _esc(x.name) +
                      '</span><span class="modal-item-price">' +
                      // 前に 保存した 負の 見本も 効く 額で 出す（値引きは 大きさ・マイナスの 追加料金は「使えません」）
                      (isD
                        ? _yen(Math.abs(Number(x.amount) || 0))
                        : Number(x.amount) < 0
                          ? '使えません（値引きで登録）'
                          : _yen(Number(x.amount) || 0)) +
                      '</span></div>'
                  )
                  .join('')
              : '<div class="modal-item" style="justify-content:center;color:#4f5866">登録がありません（下の任意入力で足せます）</div>';
          }
          el.innerHTML = html;
          document.getElementById('tePickOverlay').classList.add('show');
        };
        let _pickList = [];

        window._te_pickClose = function () {
          document.getElementById('tePickOverlay').classList.remove('show');
        };

        window._te_pickItem = function (i) {
          if (!_cur) return;
          const x = _pickList[i];
          if (!x) return;
          if (_pickMode === 'note') {
            _cur.customerNote = x.name;
          } else if (_pickMode === 'customer') {
            _cur.customer = { customer_id: x.customer_id, customer_name: x.name };
            _cur.customerTouched = true;
            _cur.customerNote = null; // 会社を変えたら誰が乗ったかは消す（前の客のが残ったら事故）
            // ★履歴で 押しても 先頭へ★ 2026-12-12 N2（司さん 12-06：実車中の 窓と 同じ「最後に 押した 順」）
            //   開いて いる 窓の 行は _pickList の 写しを 使う＝押した 指の 下で 並びは 変わらない（次に 開いた 時から）
            try {
              if (window.CustomerMaster && typeof window.CustomerMaster.touch === 'function')
                window.CustomerMaster.touch(x.customer_id);
            } catch (_) {
              /* 並びだけ＝直しは 止めない */
            }
          } else if (_pickMode === 'discount') {
            // ★値引きは 必ず 下げる・追加料金は 下げない★（10-11）
            _cur.discounts.push({ name: x.name, amount: Math.abs(Number(x.amount) || 0) });
          } else {
            if ((Number(x.amount) || 0) < 0) {
              if (typeof showToast === 'function')
                showToast('マイナスの 追加料金は 使えません（値引きで 登録してください）');
              return;
            }
            _cur.extras.push({ name: x.name, amount: Number(x.amount) || 0 });
          }
          window._te_pickClose();
          _te_render();
        };

        window._te_pickCustom = function () {
          if (!_cur) return;
          const v = Math.round(Number(document.getElementById('tePickAmount').value) || 0);
          if (v <= 0) return;
          if (_pickMode === 'discount') _cur.discounts.push({ name: '値引き', amount: v });
          else _cur.extras.push({ name: '追加料金', amount: v });
          window._te_pickClose();
          _te_render();
        };

        // ─── 直す（保存）───
        window._te_save = function () {
          if (!_cur || typeof TripEdit === 'undefined') return;
          // ［乗車を取消］の 印が 在る＝取り消す（追加料金などの 直しは 書かない）
          if (_cur.torikeshi) return window._te_torikesu();
          // ★開いて いる 間に 業務終了・正午を 越えた 時は 保存しない（2026-10-22）★
          const nao = window._te_naoseru(_cur.tripKey);
          if (!nao.ok) {
            window._te_close();
            return _te_naosenai(nao.reason);
          }
          // ★売上の 欄と 保存する 合計が 違う 時は 保存しない★（12-21 taiketsu S1・欄に 見える 額と 違う 額を 書かない）
          const uIn = document.getElementById('teUriIn');
          if (uIn) {
            const goukei = TripEdit.totalOf(
              TripEdit.meterFareOf(_cur.ride),
              _cur.extras,
              _cur.discounts
            );
            if (_te_uriParse(uIn.value) !== goukei) {
              _te_render();
              if (typeof window._showToast === 'function')
                window._showToast('売上が 直せていません。アプリを 開き直してから 直して下さい');
              return;
            }
          }
          let r = null;
          try {
            r = TripEdit.apply({
              rideKey: _cur.rideKey,
              tripKey: _cur.tripKey,
              edit: {
                extras: _cur.extras,
                discounts: _cur.discounts,
                // ★触って いない 時は 渡さない＝請求先（現金か 請求書か）を 変えない★（K6）
                customer: _cur.customerTouched ? _cur.customer : undefined,
                customerNote: _cur.customerNote || null, // 誰が乗ったか
                // ★支払は 触った 時だけ・請求先が 無い 時だけ 渡す★（12-15 B5）
                payment: _cur.payTouched && !_cur.customer ? _cur.pay : undefined,
                now: Date.now(),
              },
              readOnly: !!window._tabReadOnly,
            });
          } catch (_) {
            r = null; // 書けない（空きが 無い 等）＝知らせて 抜ける
          }
          if (
            r &&
            !r.ok &&
            r.reason &&
            r.reason !== 'hozon_dekinai' &&
            r.reason !== 'ride_not_found' &&
            r.reason !== 'bad_key'
          ) {
            window._te_close();
            return _te_naosenai(r.reason);
          }
          if (!r || !r.ok) {
            if (typeof window._showToast === 'function') window._showToast('直せませんでした');
            return;
          }
          window._te_close();
          // ★直した 差だけ 今日の 売上を 直す★（CAND2・ホームの 集計より 先に）
          try {
            _naoshiNoKyou(r);
          } catch (_) {}
          try {
            if (typeof window._hist_render === 'function') window._hist_render();
          } catch (_) {}
          // 今の業務を直したなら、待機画面の集計も合わせる
          try {
            if (typeof updateBusinessDashboard === 'function') updateBusinessDashboard();
          } catch (_) {}
          // ★直しを事務所へ届ける★（送信済みの印は TripEdit が外している）
          let msg = '直しました　' + _yen(r.total);
          if (r.resend) {
            msg += '　事務所へ送り直します';
            try {
              if (window.JobSync && typeof JobSync.sync === 'function') JobSync.sync();
            } catch (_) {}
          } else if (!r.linkedToShift) {
            msg += '（この画面だけ）';
          }
          if (typeof window._showToast === 'function') window._showToast(msg);
        };

        // ─── ［取消］2026-12-18 TORIKESHI 件4 §7（決めと 書くのは js/trip-edit.js torikesu・件3）───
        window._te_torikesu = function () {
          if (!_cur || typeof TripEdit === 'undefined' || typeof TripEdit.torikesu !== 'function')
            return;
          let r = null;
          try {
            r = TripEdit.torikesu({
              rowKey: _cur.tripKey,
              now: Date.now(),
              readOnly: !!window._tabReadOnly,
            });
          } catch (_) {
            r = null;
          }
          if (!r || !r.ok) {
            if (typeof window._showToast === 'function')
              window._showToast('取消できませんでした。事務所に 連絡してください');
            return;
          }
          window._te_close();
          if (typeof window._showToast === 'function') window._showToast('乗車を取り消しました');
          try {
            if (typeof window._hist_render === 'function') window._hist_render();
          } catch (_) {}
          try {
            if (typeof updateBusinessDashboard === 'function') updateBusinessDashboard();
          } catch (_) {}
          try {
            if (window.JobSync && typeof JobSync.sync === 'function') JobSync.sync();
          } catch (_) {}
        };
      })();

