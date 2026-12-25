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
      function showScreen(name) {
        window.__dkScreen = name; // J4c v2 要件2：今の 画面の 名（読む だけ）
        document.getElementById('screenIdle').style.display = name === 'idle' ? 'flex' : 'none';
        document.getElementById('screenDriving').style.display =
          name === 'driving' ? 'block' : 'none';
        document.getElementById('screenFare').style.display = name === 'fare' ? 'block' : 'none';
        // 2026/05/01追加：業務管理画面
        const elBStart = document.getElementById('screenBusinessStart');
        const elBReport = document.getElementById('screenBusinessReport');
        if (elBStart) elBStart.style.display = name === 'businessStart' ? 'flex' : 'none';
        if (elBReport) elBReport.style.display = name === 'businessReport' ? 'flex' : 'none';
        // ★今日の車 選択ストリップを更新(業務開始画面を出す時)★
        if (name === 'businessStart' && typeof window._updateBizCarSelect === 'function')
          window._updateBizCarSelect();
        if (typeof window._updateCalibGate === 'function') window._updateCalibGate(); // ★代行開始の較正ゲート表示更新★
        if (typeof window._updateSetupGuide === 'function') window._updateSetupGuide(); // ★初回オンボーディング誘導更新★

        // ★設計変更宣言 (2026-05-24・横画面サイドレール + grid・iOS Safari :has() bug 回避):
        //   body.classList で screen 状態を class detection 化。既存 :has() rule は・触らず並記。
        //   理由: iOS Safari の :has() + style 属性 selector mutation 後 再評価されない既知 bug
        //         (= L2685 既存コメント根拠) を・class mutation 経由で・安全に・回避。
        //   - body.screen-idle / body.screen-businessstart 横画面 → サイドレール 64px 表示
        //   - body.screen-businessstart 横画面 → grid-template-columns: 1fr (= 大ボタン中央配置確保)
        //   - body.screen-driving / body.screen-fare → サイドレール非表示維持 (= 運転中ナビ不要)
        const _body = document.body;
        if (_body && _body.classList) {
          _body.classList.toggle('screen-idle', name === 'idle');
          _body.classList.toggle('screen-driving', name === 'driving');
          _body.classList.toggle('screen-fare', name === 'fare');
          _body.classList.toggle('screen-businessstart', name === 'businessStart');
          _body.classList.toggle('screen-businessreport', name === 'businessReport');
        }

        // 全ボタンのリセット
        const btnMain = document.getElementById('btnMain');
        const btnRow = document.getElementById('btnRow');
        const btnBackP = document.getElementById('btnBackPortrait');
        const btnBackL = document.getElementById('btnBackLandscape');
        const btnResumeL = document.getElementById('btnResumeLandscape');
        const btnConfirmL = document.getElementById('btnConfirmLandscape');
        const btnPayPay = document.getElementById('btnPayPay');
        if (btnMain) btnMain.classList.remove('show');
        if (btnPayPay) btnPayPay.classList.remove('show');
        if (btnRow) btnRow.classList.remove('show');
        if (btnBackP) btnBackP.classList.remove('show');
        if (btnBackL) btnBackL.classList.remove('show');
        if (btnResumeL) btnResumeL.classList.remove('show');
        if (btnConfirmL) btnConfirmL.classList.remove('show');
        const _bdcReset = document.getElementById('btnDrivingConfirm');
        if (_bdcReset) _bdcReset.classList.remove('show');

        // 画面ごとの表示
        if (name === 'idle') {
          if (btnMain) {
            btnMain.textContent = '代行開始';
            btnMain.classList.add('show');
          }
        } else if (name === 'driving') {
          if (btnRow) btnRow.classList.add('show');
          const _bdc = document.getElementById('btnDrivingConfirm');
          if (_bdc) _bdc.classList.add('show');
        } else if (name === 'fare') {
          if (btnMain) {
            btnMain.textContent = '精算終了';
            btnMain.classList.add('show');
          }
          if (btnBackP) btnBackP.classList.add('show');
          if (btnBackL) btnBackL.classList.add('show');
          if (btnPayPay) btnPayPay.classList.add('show'); // ［PayPayで精算］（12-15 B）
        } else if (name === 'businessReport') {
          // 2026/05/01：横画面では右側 btn-area に[続ける]/[終了]を表示
          //    縦画面では screenBusinessReport 内のボタンが既に表示される
          if (btnResumeL) btnResumeL.classList.add('show');
          if (btnConfirmL) btnConfirmL.classList.add('show');
        }
        // businessStart は btn-area のボタン全部非表示（リセットだけ）
      }
