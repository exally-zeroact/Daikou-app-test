      function closeInvoiceModal() {
        document.getElementById('invoiceModalOverlay').classList.remove('show');
      }
      function pickInvoiceCustomer(id) {
        let picked = null;
        try {
          const c = _invoiceCustomers().filter(function (x) {
            return x.customer_id === String(id);
          })[0];
          if (c && window.Business && Business.setTripCustomer) {
            Business.setTripCustomer(c.customer_id, c.name);
            // ★押したら 手元で すぐ 先頭★（K7・次に 開いた 時）
            try {
              if (window.CustomerMaster && window.CustomerMaster.touch)
                window.CustomerMaster.touch(c.customer_id);
            } catch (_) {
              /* 並びだけ＝止めない */
            }
            if (typeof showToast === 'function') showToast('請求書: ' + c.name);
            picked = c;
          }
        } catch (_) {
          /* 業務は止めない */
        }
        _updateInvoiceBtn();
        closeInvoiceModal();
        // ★誰が乗ったかを聞く会社なら、続けて名前を選ばせる (2026-08-05・司さん指摘)★
        //   標様建設は請求書を「会長／社長／専務」で分けて小計を出す。
        //   ここで聞かないと★その会社の行だけ備考が空で上がり、仕分けから外れる★。
        try {
          if (picked && Array.isArray(picked.note_groups) && picked.note_groups.length) {
            _openNoteGroupModal(picked.note_groups);
          }
        } catch (_) {
          /* 聞けなくても代行は続く */
        }
      }

      // ─── 誰が乗ったか (会長/社長/専務 …) ───────────────────
      //   出す中身は事務所の会社設定から来る＝会社が増えても分け方が変わってもここは直さない。
      //   ★選ばなくても代行は続く★(あとから履歴で直せる)。
      let _noteGroups = [];
      function _openNoteGroupModal(groups) {
        _noteGroups = Array.isArray(groups) ? groups : [];
        const el = document.getElementById('noteGroupModalItems');
        if (!el) return;
        const cur =
          (window.Business && Business.getTripCustomer && Business.getTripCustomer()) || null;
        const now = cur ? cur.customer_note : null;
        el.innerHTML = _noteGroups
          .map(
            (g, i) =>
              '<div class="modal-item" onclick="pickNoteGroup(' +
              i +
              ')"><span class="modal-item-name">' +
              String(g).replace(/[<>&]/g, '') +
              '</span><span class="modal-item-price modal-item-sentaku">' +
              (now === g ? '選択中' : '') +
              '</span></div>'
          )
          .join('');
        document.getElementById('noteGroupModalOverlay').classList.add('show');
      }
      function closeNoteGroupModal() {
        document.getElementById('noteGroupModalOverlay').classList.remove('show');
      }
      function pickNoteGroup(i) {
        try {
          const g = _noteGroups[i];
          if (g && window.Business && Business.setTripCustomerNote) {
            Business.setTripCustomerNote(g);
            if (typeof showToast === 'function') showToast('請求書: ' + g);
          }
        } catch (_) {
          /* 業務は止めない */
        }
        _updateInvoiceBtn();
        closeNoteGroupModal();
      }
      // 会社を選んだあとに「誰が乗ったか」を選び直す（一覧の行から呼ぶ）
      function reopenNoteGroup() {
        try {
          const cur =
            (window.Business && Business.getTripCustomer && Business.getTripCustomer()) || null;
          if (!cur) return;
          const c = _invoiceCustomers().filter(function (x) {
            return x.customer_id === cur.customer_id;
          })[0];
          if (c && Array.isArray(c.note_groups) && c.note_groups.length)
            _openNoteGroupModal(c.note_groups);
        } catch (_) {
          /* ignore */
        }
      }
      function clearInvoiceCustomer() {
        try {
          if (window.Business && Business.setTripCustomer) Business.setTripCustomer(null);
          if (typeof showToast === 'function') showToast('現金にもどしました');
        } catch (_) {
          /* 業務は止めない */
        }
        _updateInvoiceBtn();
        closeInvoiceModal();
      }
      // 選ばれている会社を画面に出す。
      //   ★ボタンの文字は「請求書」固定★(会社名を入れるとボタンからはみ出して読めない)。
      //   会社名は 追加料金/値引き と同じ一覧セクションに出す = 見せ方を全部そろえる。
      function _updateInvoiceBtn() {
        try {
          const cur =
            (window.Business && Business.getTripCustomer && Business.getTripCustomer()) || null;
          const btn = document.getElementById('btnInvoice');
          if (btn) btn.classList.toggle('is-selected', !!cur);

          const el = document.getElementById('invoiceList');
          const lbl = document.getElementById('invoiceSectionLabel');
          if (!el) return;
          if (!cur) {
            el.innerHTML = '';
            if (lbl) lbl.style.display = 'none';
            return;
          }
          if (lbl) lbl.style.display = 'block';
          const name = String(cur.customer_name || '').replace(/[<>&]/g, '') || '会社名なし';
          // ★誰が乗ったかも一緒に出す (2026-08-05)★
          //   出ていないと、選び忘れたことに気づけない（＝請求書で仕分けから外れる）。
          //   聞く会社なのに未選択なら「誰？」と赤く出して、押せば選び直せる。
          let noteHtml = '';
          try {
            const c = _invoiceCustomers().filter(function (x) {
              return x.customer_id === cur.customer_id;
            })[0];
            if (c && Array.isArray(c.note_groups) && c.note_groups.length) {
              const n = String(cur.customer_note || '').replace(/[<>&]/g, '');
              noteHtml = n
                ? '<span onclick="reopenNoteGroup()" style="margin-left:8px;color:#0a5fd0;font-weight:700;">' +
                  n +
                  '</span>'
                : '<span onclick="reopenNoteGroup()" style="margin-left:8px;color:#b3261e;font-weight:700;">誰？</span>';
            }
          } catch (_) {
            /* ignore */
          }
          el.innerHTML = `<div class="extra-item" style="display:flex;justify-content:space-between;align-items:center;">
      <span>${name}${noteHtml}</span>
      <div style="display:flex;align-items:center;gap:6px;">
        <button class="extra-del-btn" onclick="clearInvoiceCustomer()">✕</button>
      </div>
    </div>`;
        } catch (_) {
          /* ignore */
        }
      }
      window._updateInvoiceBtn = _updateInvoiceBtn;

      // ─── 代行キャンセル (取消: 距離も料金も加算しない・2026-07-25 司さん要望) ───
      //   代行中に押すと、現在のtripを記録せず破棄して空車へ戻る (Business.onTripEnd を呼ばない)。
      function onCancelTrip() {
        // ★センサーの許可は要求しない (2026-08-07・司さん指摘)★
        //   iPhoneは一度アプリを離れると許可が切れる。終わらせる操作で止めると詰む。
        if (appState !== 'driving' && appState !== 'fare') return;
        if (!confirm('この代行を取消します。距離も料金も加算されません。よろしいですか？')) return;
        // ★精算画面で 足した 行と 今日の 合計を 戻す★ 2026-12-18 CAND1（Meter を 捨てる 前に 鍵を 読む）
        try {
          let _ck = null;
          let _bs = null;
          try {
            const _ct = Business.getCurrentTrip ? Business.getCurrentTrip() : null;
            _ck = _ct ? _ct.start_time : null;
            _bs = Business.getState ? Business.getState().start_time : null;
          } catch (_) {
            _ck = null;
          }
          const _kd = typeof _bs === 'number' && _bs > 0 ? new Date(_bs) : new Date();
          const _cr = _kyanseruNoModoshi(
            localStorage,
            'daikou_history_' + _kd.toDateString(),
            _ck,
            {
              dist: todayDist,
              count: todayCount,
              fareYen: todayFareYen,
              total: lastGoodTotalM,
            }
          );
          if (_cr.kekka === 'ok' || _cr.kekka === 'kyou-dame') {
            todayDist = _cr.today.dist;
            todayCount = _cr.today.count;
            todayFareYen = _cr.today.fareYen;
          }
          if (_cr.kekka === 'kyou-dame') {
            _kyouMiHozon = true;
            if (typeof showToastLong === 'function')
              showToastLong(
                '今日の 合計が 保存できませんでした（端末の 空きが 足りない 等）。\nもう一度 書きます。'
              );
          } else if (_cr.kekka === 'rireki-dame' && typeof showToastLong === 'function') {
            showToastLong('取消の 記録を 直せませんでした（端末の 空きが 足りない 等）。');
          }
        } catch (_) {
          /* 戻せなくても 取消は 進める（今までと 同じ） */
        }
        // メーター停止+trip reset (distance_m/料金を破棄) ・記録(onTripEnd)はしない
        try {
          Meter.stop();
        } catch (_) {}
        if (uiTimer) {
          clearInterval(uiTimer);
          uiTimer = null;
        }
        if (typeof stopRafDisplay === 'function') stopRafDisplay();
        appState = 'idle';
        extras = [];
        discounts = [];
        surchargeOn = false;
        histSaved = false;
        try {
          Meter.reset();
        } catch (_) {}
        localStorage.removeItem('daikou_driving_state');
        if (typeof _ochiKagiWoKesu === 'function') _ochiKagiWoKesu(true); // ★CAND3b-B2★ 便の 終わり・取消で 鍵と 足跡を 消す
        const _rb = document.getElementById('restoreBanner');
        // ★CAND3b-A★ 走行中で 後に 回した 持ち越しの 確認を ここで 訊く
        if (typeof _carryOverAtodeKiku === 'function') _carryOverAtodeKiku();
        if (_rb) _rb.classList.remove('show');
        try {
          FB.setIdle();
        } catch (_) {}
        showScreen('idle');
        try {
          updateBusinessDashboard();
        } catch (_) {}
        const _title = document.getElementById('appbarTitle');
        if (_title) _title.textContent = '空　車';
        const _si = document.getElementById('surchargeInfo');
        if (_si) _si.style.display = 'none';
        if (typeof updateSurchargeBadge === 'function') updateSurchargeBadge();
        if (typeof showToast === 'function') showToast('代行を取消しました');
      }

      // ─── 画面切替 ───
      // 2026/05/01 仕様：画面ごとに表示するボタンを show クラスで制御
      //   業務未開始(businessStart) : 専用画面・[業務開始] のみ
      //   業務終了画面(businessReport) : 日報 + [続ける]/[終了]
      //   待機(idle)   : btn-main [代行開始]
      //   実車(driving): btn-row [追加料金][確定]
      //   支払(fare)   : btn-back-portrait（縦画面）+ btn-back-landscape（横画面）+ btn-main [精算終了]
      // ★警告の帯の置き場所（METER-AN1 P5a）★ 席は決め打ち・探さない・見張らない。
      //   出る条件・押した時・計算には触らない。失敗したら帯は元の場所のまま出る。
      (function () {
        const TANPAN = '⚠ 距離が過小：アプリを再起動'; // 狭い所・OBDの帯と同時の時だけの短い字
        const OKURU = [
          ['driving', 'screenDriving'],
          ['fare', 'screenFare'],
        ];
        const kaku = function (e, na, v) {
          if (e.style[na] !== v) e.style[na] = v;
        };
        const mieru = function (q) {
          return Array.from(document.querySelectorAll(q))
            .map(function (e) {
              return e.getBoundingClientRect();
            })
            .filter(function (r) {
              return r.height > 0;
            });
        };
        // 送れる所の下の余白。元の値は画面の大きさごとに1回だけ読む（毎回消すと送った位置が飛ぶ）
        const yohaku = function (ima, takasa) {
          OKURU.forEach(function (o) {
            const f = document.getElementById(o[1]);
            if (!f) return;
            if (o[0] !== ima || !(takasa > 0)) {
              kaku(f, 'paddingBottom', '');
              return;
            }
            const kagi = window.innerWidth + 'x' + window.innerHeight;
            if (f._obiKagi !== kagi) {
              const mae = f.scrollTop;
              f.style.paddingBottom = '';
              f._obiMoto = parseFloat(window.getComputedStyle(f).paddingBottom) || 0;
              f._obiKagi = kagi;
              f.style.paddingBottom = f._obiMoto + takasa + 'px';
              f.scrollTop = mae;
              return;
            }
            kaku(f, 'paddingBottom', f._obiMoto + takasa + 'px');
          });
        };
        window._obiOku = function () {
          try {
            const obi = [
              'obdReconnectBar',
              'tripLimitWarningBanner',
              'sensorRestoreBanner',
              'calibBanner',
            ]
              .map(function (i) {
                return document.getElementById(i);
              })
              .filter(function (e) {
                return e && e.style.display !== 'none' && e.getClientRects().length;
              });
            const ima = window.__dkScreen || '';
            // 短い知らせ（P5b-1）：出ている間だけ席を決める
            const tst = document.getElementById('toast');
            const kieru = tst && tst.classList.contains('show') ? tst : null;
            if (!obi.length && !kieru) {
              yohaku(ima, 0);
              return;
            }
            const W = window.innerWidth;
            const H = window.innerHeight;
            const yoko = W > H;
            const ab = document.getElementById('appbar').getBoundingClientRect();
            const mado = mieru('.modal-overlay').length > 0;
            const obdDeru = obi.length > 0 && obi[0].id === 'obdReconnectBar';
            const aka =
              window._autoCalibKDegraded === true || window._autoCalibKNotApplied === true;
            // 下の釦の列（この上に積む）
            const kutan = mieru('#btnMain,.btn-area button,.btn-main-idle-portrait').filter(
              function (r) {
                return r.top > H * (yoko ? 0.3 : 0.55);
              }
            );
            const kutanUe = kutan.length
              ? Math.min.apply(
                  null,
                  kutan.map(function (r) {
                    return r.top;
                  })
                ) - 4
              : null;
            const okuru = ima === 'driving' || ima === 'fare';
            const hi =
              ima === 'businessReport' ? mieru('#screenBusinessReport .dateTimeLine')[0] : null;
            let ue = hi ? Math.max(ab.bottom, hi.bottom + 2) : ab.bottom;
            const shitaMoto = yoko ? H - 4 : kutanUe;
            let shita = shitaMoto;
            obi.forEach(function (e) {
              const kousei = e.id === 'calibBanner';
              if (kousei && aka) {
                if (e.textContent !== TANPAN) e._obiMoto = e.textContent;
                const mijikai =
                  ima === 'idle' || ima === 'businessStart' || obdDeru || H < (yoko ? 380 : 600);
                const ji = mijikai ? TANPAN : e._obiMoto || TANPAN;
                if (e.textContent !== ji) e.textContent = ji;
              }
              let hidari = 'max(8px, env(safe-area-inset-left))';
              let migi = yoko ? W * 0.38 + 'px' : '8px';
              let tate = H < 330 || W < 300 ? '3px' : '5px';
              if (kousei && ima === 'businessStart') tate = '3px';
              const shu =
                kousei && ima === 'idle' ? mieru('#btnMain,.btn-main-idle-portrait')[0] : null;
              if (shu) {
                tate = '2px';
                if (yoko) {
                  hidari = shu.left + 'px';
                  migi = 'max(8px, env(safe-area-inset-right))'; // 釦の幅だと橙が3行になり画面の下へ出る
                }
              }
              kaku(e, 'left', hidari);
              kaku(e, 'right', migi);
              kaku(e, 'bottom', 'auto');
              kaku(e, 'width', 'auto');
              kaku(e, 'maxWidth', 'none');
              kaku(e, 'transform', 'none');
              kaku(e, 'boxSizing', 'border-box');
              kaku(e, 'textAlign', 'center');
              kaku(e, 'whiteSpace', 'normal');
              kaku(e, 'borderRadius', '8px');
              if (e.id !== 'sensorRestoreBanner') {
                kaku(e, 'fontSize', '13px');
                kaku(e, 'lineHeight', '16px');
                kaku(e, 'letterSpacing', '0px');
                kaku(e, 'padding', tate + ' 8px');
              }
              let h = e.getBoundingClientRect().height;
              let t;
              // 背の低い横（568x320）は釦の下に入りきらない＝左下へ
              const hairanai = shu && yoko && shu.bottom + 4 + h > H;
              if (hairanai) {
                kaku(e, 'left', 'max(8px, env(safe-area-inset-left))');
                kaku(e, 'right', W * 0.38 + 'px');
                h = e.getBoundingClientRect().height;
              }
              if (hairanai) {
                t = H - 4 - h;
              } else if (shu) {
                t = shu.bottom + 4; // 較正の帯（橙・赤）＝代行開始の釦の少し下（司さん）
              } else if (!mado && shita !== null && okuru) {
                t = shita - h;
                shita = t - 2;
              } else if (kousei && ima === 'businessStart') {
                // 業務開始＝日時の字と案内の札の間（1行ぶん空いている）。OBDの帯が出ても動かない
                const d = mieru('#screenBusinessStart .dateTimeLine')[0];
                let okutta = 0; // 画面を送っても帯は付いて行かない
                let p = document.getElementById('screenBusinessStart');
                for (; p; p = p.parentElement) okutta += p.scrollTop;
                t = d ? Math.max(ue, d.bottom + okutta + 7 - h / 2) : ue;
              } else {
                t = ue;
                ue += h + 2;
              }
              kaku(e, 'top', Math.round(t) + 'px');
            });
            // 短い知らせの席（P5b-1）。帯の席は上で決まった後＝帯も余白も動かさない
            if (kieru) {
              const maeNi = mado || mieru('#ochiMado,.spa-overlay').length > 0; // 窓・設定が開いている
              const hidariRetsu = yoko && !maeNi && ima !== 'businessStart'; // 横は左の列（右は釦の列）
              kaku(kieru, 'left', 'max(8px, env(safe-area-inset-left))');
              kaku(
                kieru,
                'right',
                hidariRetsu ? W * 0.38 + 'px' : 'max(8px, env(safe-area-inset-right))'
              );
              const takasaT = kieru.getBoundingClientRect().height;
              const tT =
                !maeNi && okuru && shitaMoto !== null
                  ? Math.max(ab.bottom, shitaMoto - takasaT)
                  : ab.bottom;
              kaku(kieru, 'top', Math.round(tT) + 'px');
            }
            // 帯の高さぶん、代行中・精算の中身を下まで送れるようにする
            let takasa = 0;
            const oku = OKURU.find(function (o) {
              return o[0] === ima;
            });
            const f = oku && document.getElementById(oku[1]);
            if (f && shita !== shitaMoto) {
              const ura = Math.max(0, shitaMoto - f.getBoundingClientRect().bottom);
              takasa = Math.ceil(shitaMoto - shita + (yoko ? 4 : 0) - ura + 4);
            }
            yohaku(ima, takasa);
          } catch (_e) {
            /* 置き場所だけ・帯は出たまま。距離と料金には触らない */
          }
        };
        window.addEventListener('resize', window._obiOku);
        // 窓を開け閉めした押しの中で置き直す（500ms 待つと、帯が追加料金の釦の上に残り、次の押しを取る）
        document.addEventListener('click', window._obiOku);
        document.addEventListener(
          'click',
          function () {
            window.requestAnimationFrame(window._obiOku); // 途中で止められた押し・後から開く窓
          },
          true
        );
        setInterval(window._obiOku, 500);
      })();

