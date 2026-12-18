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
                ? '<span onclick="reopenNoteGroup()" style="margin-left:8px;color:#007aff;font-weight:700;">' +
                  n +
                  '</span>'
                : '<span onclick="reopenNoteGroup()" style="margin-left:8px;color:#ff3b30;font-weight:700;">誰？</span>';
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
        const _rb = document.getElementById('restoreBanner');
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
      // 起動直後の初期状態にも上記表示制御を即適用
      // ★設計変更宣言 (2026-05-10): btnMain (代行開始) を無条件で .show する処理を削除
      //   旧: 起動時に btnMain.classList.add('show') を呼ぶ
      //       → businessStart 画面表示中も 代行開始 ボタンが見えてしまうバグ
      //   新: btnMain の表示制御は showScreen('idle') のみが管理
      //       (showScreen は Business init で適切な画面に対して必ず呼ばれる)
      //   row/back ボタンの reset は initial state として残す
      (function _initBtnVisibility() {
        const btnMain = document.getElementById('btnMain');
        const btnRow = document.getElementById('btnRow');
        const btnBackP = document.getElementById('btnBackPortrait');
        const btnBackL = document.getElementById('btnBackLandscape');
        if (btnRow) btnRow.classList.remove('show');
        if (btnBackP) btnBackP.classList.remove('show');
        if (btnBackL) btnBackL.classList.remove('show');
        const btnPayPay0 = document.getElementById('btnPayPay');
        if (btnPayPay0) btnPayPay0.classList.remove('show');
        // 念のため btnMain のテキストを「代行開始」に揃え・.show は付与しない
        if (btnMain) {
          btnMain.textContent = '代行開始';
          btnMain.classList.remove('show');
        }
      })();

      // ─── VisibilityChange：裏に回った瞬間を確実に保存（層2） ───
      document.addEventListener('visibilitychange', function () {
        if (document.hidden && appState === 'driving') {
          try {
            const s = Meter.getState();
            const ms = Meter.getState();
            let fare = s.fare_yen;
            if (surchargeOn) fare = Math.round(fare * surchargeRate);
            const extraTotal = extras.reduce((a, b) => a + b.amount, 0);
            const total = Math.max(0, fare + extraTotal - _discountTotal());
            const mmStats2 = typeof Meter.getMMStats === 'function' ? Meter.getMMStats() : null;
            localStorage.setItem(
              'daikou_driving_state',
              JSON.stringify({
                distance_m: s.distance_m,
                fare_yen: total,
                saved_at: Date.now(),
                last_lat: ms.last_gps ? ms.last_gps.lat : null,
                last_lng: ms.last_gps ? ms.last_gps.lng : null,
                last_altitude: ms.last_gps ? ms.last_gps.altitude : null,
                last_speed_kmh: ms.last_speed_kmh || 0,
                last_gps_at: ms.last_timestamp || null,
                // F2: MM stats 同時保存
                mm_distance_m: mmStats2 ? mmStats2.mm_distance_m : 0,
                distance_source: mmStats2 ? mmStats2.distance_source : null,
                mm_snap_rate: mmStats2 ? mmStats2.snap_rate : 0,
                // ★CAND4a★ 追加・値引き・割増（戻すのは 4b）
                nyuuryoku: _nyuuryokuNoHikae(),
              })
            );
            dlog('[復元] 裏に回った瞬間を保存');
          } catch (e) {
            console.error('[復元] visibilitychange保存エラー:', e);
          }
        }
        // 業務状態を保存（裏回し時・タスクキル前の最後のチャンス）
        // 2026/05/04 夜・追加：司さん指摘「タスクキルしたら総走行距離が0に戻る」
        // 1秒throttle save（onGps内）の取りこぼし対策・確実に永続化する
        if (
          document.hidden &&
          typeof Business !== 'undefined' &&
          typeof Business.save === 'function'
        ) {
          try {
            Business.save();
            if (typeof dlog === 'function') dlog('[Business] visibilitychange save');
          } catch (e) {
            console.error('[Business] visibilitychange save エラー:', e);
          }
        }
      });

