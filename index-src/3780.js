      function _renderInvoiceModal() {
        const list = _invoiceCustomers();
        const cur =
          (window.Business && Business.getTripCustomer && Business.getTripCustomer()) || null;
        const el = document.getElementById('invoiceModalItems');
        let html = '';
        if (!list.length) {
          html =
            '<div class="modal-item" style="justify-content:center;color:#4f5866">' +
            '請求書の会社が登録されていません<br>（会社の管理画面から登録してください）' +
            '</div>';
        } else {
          // ★番号で なく 会社の id で 選ぶ★（K7：読み直しで 並びが 動いても 取り違えない）
          html = list
            .map(
              (c) =>
                `<div class="modal-item" onclick="pickInvoiceCustomer(${JSON.stringify(String(c.customer_id)).replace(/"/g, '&quot;')})">
      <span class="modal-item-name">${c.name}</span>
      <span class="modal-item-price modal-item-sentaku">${cur && cur.customer_id === c.customer_id ? '選択中' : ''}</span>
    </div>`
            )
            .join('');
        }
        // 現金に戻す(選び間違えたとき)
        if (cur) {
          html +=
            '<div class="modal-item" onclick="clearInvoiceCustomer()">' +
            '<span class="modal-item-name">現金にもどす</span>' +
            '<span class="modal-item-price"></span></div>';
        }
        el.innerHTML = html;
      }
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
        document.getElementById('modosenaiShiraseHokan').textContent = '';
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

