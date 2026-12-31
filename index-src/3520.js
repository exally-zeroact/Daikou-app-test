      // ★総走行距離の命綱 (2026-08-08)★: 実車/回数/売上 の3つには 2026-05-14 に
      //   Math.max の命綱を付けたが、★総走行距離だけ付け忘れていた★。
      //   getReport().total_distance_m が一瞬でも 0 を返すと、200ms ごとの更新が
      //   画面を 0.00 に上書きし続ける（司さん報告: 1台だけ総走行距離が動かない）。
      //   ★同じ業務の中で、一度出た正の値より下げない★。業務開始で 0 に戻す。
      let lastGoodTotalM = 0;
      // ★設計変更宣言 (2026-05-14・本日売上 global fallback):
      //   旧: updateBusinessDashboard は Business state のみ参照・onTripEnd 失敗時 ¥0 で固まる事象あり
      //   新: renderFare で todayFareYen += total を蓄積・updateBusinessDashboard で Math.max fallback
      let todayFareYen = 0;
      let uiTimer = null;
      // ★設計変更宣言 (2026-05-24・案 B・rAF 描画ループ・60Hz 高頻度描画):
      //   司さん指示「バッテリーは気にしなくてよい・出来る最高峰で滑らかに」 採用。
      //   既存 setInterval (= L6296・100ms) と並行追加・driveDist/driveFare/totalDist のみ rAF 60Hz 更新。
      //   重い処理 (= localStorage save / 旧クラウド 送信 / waypointCard) は・既存 setInterval 維持 (= 分離)。
      //   getState 内・予測補間ロジック (= velocity/predicted_target/display 追従) は・1 byte 不変。
      //   rAF 仕様: visibilitychange 自動 stop/resume (= 追加 logic 不要)。
      //   前回値 textContent 比較で・無駄 DOM 書込 防止。
      let _rafDisplayId = null;
      let _lastDriveDistKm = null;
      let _lastDriveFareYen = null;
      let _lastTotalDistKm = null;
      // ★古スマホ対応 ⑤ (2026-05-30・display refresh 適応間引き・CPU/発熱低減):
      //   rAF は最大 60Hz で _renderMeterReadout (= getState 予測補間 + textContent 比較) を呼ぶ。
      //   速度変化が小さい (= 定速 / 停車) 局面では 2〜4Hz で十分滑らか。差分が小さい frame は
      //   描画を間引き、加減速 (= 速度変化大) の局面だけ高頻度描画する。
      //   ★絶対不可侵★: 本間引きは ★表示読み出し層のみ★。GPS 実測点の ingest / distance_m /
      //     calcFare には一切触れない (= 距離 1 byte 不変)。getState 予測補間は now ベースのため
      //     frame を skip しても次回描画で時間差を吸収し連続表示になる。
      const _DISP_THROTTLE_MS = 250; // 定速時の最小描画間隔 (= 4Hz)
      const _DISP_VEL_EPS_KMH = 1.5; // 速度変化がこの kmh 未満なら「変化小」とみなす
      let _dispLastRenderMs = 0;
      let _dispLastDistKmNum = 0;
      let _dispLastVelKmh = 0;
      let vehicleId = 'v1';

      // GPS 状態 (旧 line 2254-2257)
      let gpsStarted = false;
      let _lastGpsLogAt = 0;
      let _gpsCallbackCount = 0;

      // 停車検出 (旧 line 4214-4215) → 2026-05-24 stopCandidateBanner 削除に伴い・本変数も撤去
      //   isStationary 判定本体 (= window._lastStationary / Meter._isStationary 等) は・触らず

      // MM 先読み 1 回限定フラグ (旧 line 4321)
      let _preloadDone = false;

      // ★設計変更宣言 (2026-05-10): sensor_denied_v2 / _showSensorBannerIfDeniedV2 /
      //   sensor_denied_once migration を全削除し、本番 (Daikou-app) と同じシンプル
      //   仕様に戻す。
      //   旧: localStorage.sensor_denied_v2 で拒否履歴を gate して banner 表示
      //   新: 「iOS PWA + sessionStorage.sensor_permission_active !== '1'」だけで
      //       orange banner を表示 (本番 Daikou-app と完全一致)
      //   起動時 banner 表示は line ~4218 の iOS PWA boot IIFE で行う

      // ★設計変更宣言 (2026-05-14・performance.navigation.type ベースの fresh load 判定に置換):
      //   旧: document.referrer が同 origin でなければ fresh load 扱いで sensor_permission_active をクリア
      //       問題: iOS PWA snapshot 機構で sessionStorage が消えないケースを referrer で代用していたが、
      //             SPA 化で MPA 遷移が減り referrer ベースの判定が不安定化・iOS PWA で誤判定発生
      //   新: PerformanceNavigationTiming (modern API) の entry.type を見て:
      //       - 'navigate' (新規ロード / タスクキル後起動 / アドレスバー入力) → sensorGranted + sensor_permission_active を統一クリア
      //       - 'reload' (F5 / SW controllerchange 経由の reload) → クリアしない
      //       - 'back_forward' (履歴ナビ) → クリアしない
      //     これにより iOS PWA のタスクキル → 再起動で確実に許可ページから入る (sessionStorage が消えなくても明示的クリアで保証)
      //     Legacy フォールバック: performance.navigation.type (deprecated・iOS Safari でも動く)
      //   業務中・空車中・実車中の orange banner 処理 (sensor_permission_active を参照) は無変更・
      //   このクリアは「許可ページに必ず一度戻す」目的のみ
      //
      // ★設計変更宣言 (2026-05-14・bottom-nav 経由 MPA navigation で誤クリアされる事象修正):
      //   バグ: 設定保存 → location.href='index.html' (settings.html L829) は navigation.type='navigate' に
      //        該当するため、本ブロックが sensor_permission_active を消し、Business.load() の active 復元路
      //        (L3766-3779) で screenIdle/screenDriving にオレンジバナーが誤表示されていた。
      //   修正: navigate 判定に「referrer が同一 origin でない」AND 条件を追加。
      //        - bottom-nav 経由 (settings.html → index.html): referrer = 同 origin → クリアしない (= 業務継続)
      //        - 真のコールドスタート / PWA タスクキル後: referrer = '' → クリア (= 許可ページ強制経由)
      //        - reload / back_forward: 元から非クリア (既存動作維持)
      //   MA-6 で bottom-nav を showOverlay() に切替えれば本条件分岐は不要になるが、phase 完了まで暫定。
      try {
        let _navType = 'navigate';
        try {
          const _entries =
            performance.getEntriesByType && performance.getEntriesByType('navigation');
          if (_entries && _entries.length > 0 && _entries[0].type) {
            _navType = _entries[0].type;
          } else if (performance.navigation) {
            const _t = performance.navigation.type;
            if (_t === 0) _navType = 'navigate';
            else if (_t === 1) _navType = 'reload';
            else if (_t === 2) _navType = 'back_forward';
          }
        } catch (_) {}
        // 同一 origin referrer 判定 (MPA 内部遷移を fresh load から除外)
        let _sameOriginReferrer = false;
        try {
          if (document.referrer) {
            const _ref = new URL(document.referrer);
            _sameOriginReferrer = _ref.origin === location.origin;
          }
        } catch (_) {}
        if (_navType === 'navigate' && !_sameOriginReferrer) {
          sessionStorage.removeItem('sensor_permission_active');
          sessionStorage.removeItem('sensorGranted');
          if (typeof dlog === 'function') {
            dlog(
              '[Sensor] navigation.type=navigate + referrer 別 origin → sensorGranted + sensor_permission_active 統一クリア'
            );
          }
        } else {
          if (typeof dlog === 'function') {
            dlog(
              '[Sensor] navigation.type=' +
                _navType +
                ' / sameOrigin=' +
                _sameOriginReferrer +
                ' → flag 保持'
            );
          }
        }
      } catch (_) {}

      // ★設計変更宣言 (2026-05-14・許可ページ初期表示問題修正):
      //   navigation.type クリア直後に updateStartButtonsGate を即時呼出。
      //   旧: クリアした後・最初の updateStartButtonsGate 呼出が warmup 完了 (L1853 area・async 数秒〜数十秒) まで
      //       走らないため、それまで btn-business-start (CSS default visible) + L3733 startup routing の
      //       updateResumeFromStartVisibility で業務再開ボタンが見えてしまう状態が継続していた
      //   新: フラグクリア直後に即時 updateStartButtonsGate → sensorGranted=null なら btnPerm 表示 / 他は非表示
      //       function 宣言は同一 <script> 内 L3937・hoisting により L1547 から呼出可能
      //   DOM 要素は script 上 (L1146 area) に既に存在するので getElementById は成功
      try {
        if (typeof updateStartButtonsGate === 'function') updateStartButtonsGate();
        if (typeof dlog === 'function') dlog('[Sensor] 起動直後の updateStartButtonsGate 即時呼出');
      } catch (_) {}

      // ★設計変更宣言 (2026-05-10): user gesture 直近時刻を記録
      //   blockIfSensorNotGranted が「user gesture 起因」かを判定するため
      //   document への click listener で _lastUserGestureAt を更新
      //   capture phase + passive で UI 干渉なし
      window._lastUserGestureAt = null;
      try {
        document.addEventListener(
          'click',
          function () {
            window._lastUserGestureAt = Date.now();
          },
          { capture: true, passive: true }
        );
        document.addEventListener(
          'touchstart',
          function () {
            window._lastUserGestureAt = Date.now();
          },
          { capture: true, passive: true }
        );
      } catch (_) {}

      // ★設計変更宣言 (2026-05-10): 業務開始ボタンの bottom-line safety guard
      //   旧: P6 setInterval (script 末尾) のみで disable/enable を制御
      //       → script 中盤で halt すると setInterval が register されず
      //         MM 0/5 でもボタンが押せて ReferenceError 発生
      //   新: 宣言直後に最小限の guard setInterval を register
      //       → script 中盤の halt があっても確実に動作
      // ★設計変更宣言 (2026-05-14・業務開始ボタンのグレーアウト撤去):
      //   旧: roadsOk === 0 (MM 道路データ未ロード) で業務開始ボタンを opacity:0.4 + disabled
      //       「絶対ルール準拠: 道路距離 0 件で業務開始 = inline fallback で GPS 直線距離課金リスク」
      //        を理由に gate していた
      //   新: 司さん指示「業務開始ボタンは常時青・常時押せる状態」に従い setInterval を全削除
      //   絶対ルール準拠は meter.js 側で担保:
      //   - roads 未 load → _inlineSnapAndIncrement が null を返す → state.distance_m 加算なし
      //   - GPS 直線距離は使わない (絶対ルール) ・距離 0 のまま据え置きで安全
      //   ボタンの押下可否は ON/OFF 切替ではなく、押された後の挙動 (meter.js の null 据え置き) で保証する。

      function _setupMmWorker(reason) {
        try {
          _mmWorker = new Worker('js/map-matcher.js');
        } catch (e) {
          console.warn('[MM] worker 起動失敗・既存インライン経路で稼働:', e.message);
          _mmWorker = null;
          window._mmWorker = null;
          return;
        }
        _mmWorker.addEventListener('error', function (err) {
          console.error('[MM] worker error:', (err && err.message) || err);
          // エラー時は Meter 側を fallback に切替してから再起動を予約
          if (typeof Meter !== 'undefined' && Meter.setMapMatcher) {
            Meter.setMapMatcher(null);
          }
          try {
            _mmWorker.terminate();
          } catch (e) {}
          _mmWorker = null;
          window._mmWorker = null;
          if (_mmWorkerRestartTimer) {
            clearTimeout(_mmWorkerRestartTimer);
          }
          _mmWorkerRestartTimer = setTimeout(function () {
            _mmWorkerRestartTimer = null;
            if (typeof dlog === 'function') dlog('[MM] worker 自動再起動を試行（reason: error）');
            _setupMmWorker('error-recover');
          }, _MM_WORKER_RESTART_DELAY_MS);
        });
        _mmWorker.addEventListener('message', _mmWorkerOnMessage);
        if (typeof Meter !== 'undefined' && Meter.setMapMatcher) {
          Meter.setMapMatcher(_mmWorker);
        }
        // ★経由の前後の記録 (2026-11-13)★: mmResult（距離の増えの入口）を写すだけ。
        //   Meter の後に付ける＝距離を足した後に走る。worker を作り直すたびにここを通る＝付け直し。
        try {
          if (window.KeiyuKiroku && typeof window.KeiyuKiroku.attachMm === 'function') {
            window.KeiyuKiroku.attachMm(_mmWorker);
          }
        } catch (_) {}
        // ★設計変更宣言 (2026-05-18・configPlatform 配線完了 / G6 残課題解消):
        //   旧: configPlatform 未送信 → iOS でも Viterbi N=15 で起動 (= 初回 commit ラグ 16 秒)
        //   新: _setupMmWorker (init / 再起動 両経路) で Worker B に platform 通知
        //       → iOS は VITERBI_N_MIN (=10) で起動・初回 commit ラグ 11 秒に改善
        //   Android は isIOS=false 送信・Worker B 側 handler が no-op (= 既存挙動維持)
        _mmWorker.postMessage({ type: 'configPlatform', isIOS: _isIOS });
        // ★設計変更宣言 (2026-05-13・大改修 C11): 旧 _mmReforwardAllState() 呼出を削除
        //   再起動時の state 再 forward は新パイプライン (MMDataPipeline) の責務に移譲予定
        window._mmWorker = _mmWorker;
        if (typeof dlog === 'function') {
          dlog('[MM] worker B ' + (reason === 'init' ? '起動' : '再起動') + '・Meter 注入完了');
        }
        // ★設計変更宣言 (2026-06-05・★Worker 再起動時の roads 再 forward・しまなみ SE 距離フリーズ根治★):
        //   init 以外 (= visibility ping 応答なし / error 等で Worker を作り直した場合)、新 Worker は
        //   道路データ 0 件で起動する (旧実装は再 load しない → 全 snap 失敗で distance 永久フリーズ。
        //   実機 SE: 34km 走行で 1.6km=−95%)。MMDataPipeline に load 済データの再送を依頼する。
        //   絶対ルール準拠: pipeline の既存 load 経路を呼ぶだけ・distance_m / calcFare は 1 byte 不変。
        if (
          reason !== 'init' &&
          window._mmPipeline &&
          typeof window._mmPipeline.reforwardToWorker === 'function'
        ) {
          try {
            window._mmPipeline.reforwardToWorker(_mmWorker).catch(function (e) {
              if (typeof dlog === 'function') {
                dlog('[MM] roads 再 forward 失敗: ' + (e && e.message));
              }
            });
          } catch (e) {
            if (typeof dlog === 'function') {
              dlog('[MM] roads 再 forward 例外: ' + (e && e.message));
            }
          }
        }
      }

      // ★設計変更宣言 (2026-05-13・大改修 C11): _mmReforwardAllState 関数を全削除
      //   旧経路 (_forwardRoadsToMmWorker / _forwardDemToMmWorker /
      //   _forwardBackboneToMmWorker / _forwardedPrefs) と一緒に削除。
      //   再起動時の state 再 forward は新パイプライン (MMDataPipeline) の責務へ。

