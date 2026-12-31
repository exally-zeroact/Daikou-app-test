      // メッセージハンドラを別関数に分離（addEventListener / removeEventListener 整合性）
      function _mmWorkerOnMessage(e) {
        const m = e.data;
        if (!m) return;
        // ★設計変更宣言 (2026-05-13・大改修 C10): MM warmup 通知
        //   committed=true (snap commit 成功) を 1 回受信したら pipeline に通知
        //   Phase E (waitForMMWarmup) を resolve
        if (
          m.type === 'mmResult' &&
          m.committed &&
          window._mmPipeline &&
          !window._mmPipeline.ready.mmWarmed
        ) {
          try {
            window._mmPipeline.notifyMMCommit();
          } catch (_) {
            // pipeline 未 ready 等は・致命傷ではない・graceful skip
          }
        }
        // ★設計変更宣言 (2026-05-23・住所① 案 C 高精度版・B 配線・map-matched snap 位置を Business に通知):
        //   Worker B が既に postMessage 済の snap 座標 (= mmResult.snap.snapLat / snapLng) を
        //   Business 側に・1 行 通知。Business._safeGetNearestAddress が・PIP 入力に・優先使用。
        //   業務は・読むだけ・Worker B / meter.js / map-matcher.js 本体は 1 byte 不変。
        //   distance_m / 課金 / Meter.reset には・完全無関係 (= 表示専用)。
        if (m.type === 'mmResult') {
          // ★1km自動較正K 見える化 (2026-06-26・トースト=青バー非接触・一時表示)★:
          //   判定は純関数 KCalib.decideCalibToast(対立監査P0/P1是正済=完了は1回だけ/業務・県跨ぎで再表示/
          //   『この区間のK』文言)。autoCalibK OFF は calibStatus=null=何も出ない(byte不変)。
          if (
            m.calibStatus &&
            typeof window.KCalib !== 'undefined' &&
            window.KCalib.decideCalibToast
          ) {
            try {
              var _ct = window.KCalib.decideCalibToast(m.calibStatus, window._calibToastState);
              window._calibToastState = _ct.state;
              if (_ct.toast && typeof showToast === 'function') showToast(_ct.toast);
              if (_ct.long && typeof showToastLong === 'function') showToastLong(_ct.long);
            } catch (_) {
              /* 見える化失敗は距離/課金に無関係 */
            }
          }
          // ★2026-07-03 Fix B配線(対立監査P1-①是正)★: degraded(較正エンジン未ロード=較正Kが
          //   乗らず生OBD∫vで過小課金)を検知して window フラグに反映。従来は無音で過小のまま走ってた
          //   (実機事故の真因)。_updateCalibGate が永続バナー警告＋代行開始ゲート閉鎖に使う=無音再発防止。
          window._autoCalibKDegraded = !!(
            m.calibStatus &&
            m.calibStatus.requested === true &&
            m.calibStatus.degraded === true
          );
          // ★2026-07-03 自己診断trace(足す①): 直近のcalibStatusをwindowに保存=debug-traceがmetaに焼く★
          window._lastCalibStatus = m.calibStatus || null;
          // ★「見えなかった分」を 置くだけ (2026-09-03)★
          //   business.js が 業務開始で 控え、業務終了で 差を出して 履歴に 入れます。
          //   ★ここでは 何も 計算しません／距離にも 料金にも 触りません★
          //   ★取れない時は null★（0 を 作らない＝「本当に 0 だった」と 読まれない様に）
          window._lastMienai = m.mienai || null;
          // ★2026-07-04 距離内訳計装: 距離増分を「OBD∫v駆動 vs GPS(その他)駆動」で分けて累積★。
          //   同経路ブレの残り源(OBD有効点のGPS弦漏れ)を実走traceで数値化する用。距離/課金に無関与(読むだけ集計)。
          if (typeof m.pipelineDeltaM === 'number' && m.pipelineDeltaM > 0) {
            if (m.pipelineDeltaSrc === 'obd')
              window._cumObdM = (window._cumObdM || 0) + m.pipelineDeltaM;
            else window._cumGpsM = (window._cumGpsM || 0) + m.pipelineDeltaM;
          }
          // ★2026-07-03 Fix B広げる(③の穴を塞ぐ): degraded(較正器ロード失敗)だけでなく
          //   「保存calibKs≥3=本来Kが乗るはず なのに実行時 active≠true(=生∫vで走ってる)」も掴む。
          //   復元漏れ等でKが黙って乗ってない状態を検知→代行開始ブロック＋警告=黙って過小課金を不可能に。
          try {
            var _acar =
              window.VehRegistry && window.VehRegistry.getActive
                ? window.VehRegistry.getActive(localStorage)
                : null;
            var _savedKn = _acar && Array.isArray(_acar.calibKs) ? _acar.calibKs.length : 0;
            var _rawNotApplied = !!(
              window.DK_AUTO_CALIB_K && // K有効
              window.OBD_DRIVE_DISTANCE && // OBD駆動中(KはOBD駆動時のみ意味)
              _savedKn >= 3 && // この車は較正済(本来Kが乗る)
              m.calibStatus && // workerがcalibStatus報告済(起動直後のnullで誤爆しない)
              m.calibStatus.active !== true // なのにKが乗ってない=異常
            );
            // ★対立監査P1-a是正: 単発フリッカー(configVehicle復元前の1tick等)で誤ブロックしないよう
            //   3連続 mmResult で active!==true の時だけ確定=接続直後のtransientを吸収★。
            window._notAppliedStreak = _rawNotApplied ? (window._notAppliedStreak || 0) + 1 : 0;
            window._autoCalibKNotApplied = window._notAppliedStreak >= 3;
          } catch (_) {
            window._autoCalibKNotApplied = false;
            window._notAppliedStreak = 0;
          }
          // ★STEP3 K自動保存 (2026-06-26)★: 較正器が貯めた健全窓Ks を選択中の車に永続保存。
          //   窓数が変わった時だけ書く(localStorage頻書防止)→次回その車を選ぶと restoreKs で即「✓較正済」。
          if (
            m.calibStatus &&
            Array.isArray(m.calibStatus.Ks) &&
            typeof m.calibStatus.windows === 'number' &&
            window.VehRegistry
          ) {
            try {
              // ★較正バナー用: 良GPS累積km(あと約◯km表示)★
              if (typeof m.calibStatus.accKm === 'number') window._calibAccKm = m.calibStatus.accKm;
              // ★監査P0是正: 保存先は「worker が今較正してる車id」(calibStatus.vehicleId)★。
              //   getActiveId だと走行中の車切替で worker未切替の旧Ksが新車に混入する。worker idに紐づけ根治。
              var _wid = m.calibStatus.vehicleId || null;
              if (window._calibSavedVid !== _wid) {
                // 車が変わった=保存カウンタをリセット(新車の窓を取りこぼさない)
                window._calibSavedVid = _wid;
                window._calibSavedN = -1;
              }
              if (_wid && m.calibStatus.windows !== window._calibSavedN) {
                window._calibSavedN = m.calibStatus.windows;
                window.VehRegistry.setCalibKs(localStorage, _wid, m.calibStatus.Ks);
                if (window.DK_VEHICLE_PROFILE && window.DK_VEHICLE_PROFILE.id === _wid)
                  window.DK_VEHICLE_PROFILE.calibKs = m.calibStatus.Ks.slice();
                if (typeof window._renderVehList === 'function') window._renderVehList();
                if (typeof window._updateBizCarSelect === 'function') window._updateBizCarSelect();
              }
            } catch (_) {
              /* K保存失敗は距離/課金に無関係(次tickで再試行) */
            }
          }
          // ★較正ゲート: 代行開始ボタンのグレー表示を較正進捗に追従(3窓で解除)★
          if (typeof window._updateCalibGate === 'function') window._updateCalibGate();
          if (typeof window._updateSetupGuide === 'function') window._updateSetupGuide();
          var _snapOk =
            m.snap && typeof m.snap.snapLat === 'number' && typeof m.snap.snapLng === 'number';
          if (_snapOk) {
            try {
              if (typeof Business !== 'undefined' && typeof Business.notifyMMSnap === 'function') {
                Business.notifyMMSnap(m.snap.snapLat, m.snap.snapLng);
              }
            } catch (_) {
              // Business 未 load・notifyMMSnap 未実装 等 → graceful skip
            }
            // ★診断 (2026-06-20): snap復帰ログ — 住所②フリーズ(snap停止)の真因を次走traceで特定する用。
            if (window._mmSnapMissN > 0) {
              if (typeof dlog === 'function')
                dlog('[MMSNAP] 復帰 (snap停止 ' + window._mmSnapMissN + '点ぶり)');
              window._mmSnapMissN = 0;
            }
          } else {
            // ★診断 (2026-06-20): snap欠落=候補ゼロ(GPSが読込済み道路から遠い/橋・島でroad未カバー)。
            //   notifyMMSnap が呼ばれず _lastMMSnap が凍結→住所②が張り付く真因。★距離/課金には完全無関与(ログのみ)★。
            window._mmSnapMissN = (window._mmSnapMissN || 0) + 1;
            if (
              typeof dlog === 'function' &&
              (window._mmSnapMissN === 1 || window._mmSnapMissN % 10 === 0)
            )
              dlog(
                '[MMSNAP] miss×' + window._mmSnapMissN + ' (snap停止中=候補ゼロ・住所凍結リスク)'
              );
          }
        }
        if (typeof dlog !== 'function') return;
        if (m.type === 'roadsLoaded') {
          dlog(
            '[MM] worker roads ' +
              (m.ok ? 'loaded' : 'fail') +
              ': ' +
              m.pref +
              (m.ok ? ' (' + m.numRoads + '本)' : ' err=' + m.error)
          );
        } else if (m.type === 'demLoaded') {
          // MM-5: DEM 受信ログ
          dlog(
            '[MM] worker DEM ' +
              (m.ok ? 'loaded' : 'fail') +
              (m.ok ? ' (cells=' + m.cells + ' size=' + m.sizeMB + 'MB)' : ' err=' + m.error)
          );
        } else if (m.type === 'backboneLoaded') {
          // Phase B: backbone graph 受信ログ
          dlog(
            '[MM] backbone ' +
              (m.ok ? 'loaded' : 'fail') +
              (m.ok ? ' (nodes=' + m.numNodes + ' edges=' + m.numEdges + ')' : ' err=' + m.error)
          );
        } else if (m.type === 'tileStats') {
          dlog(
            '[MM] tile cache ' +
              m.cacheSize +
              '/' +
              m.cacheMax +
              ' pinned=' +
              m.pinnedCount +
              ' inflight=' +
              (m.inflight || 0) +
              ' hit=' +
              m.hitCount +
              ' miss=' +
              m.missCount +
              ' hitRate=' +
              ((m.hitRate || 0) * 100).toFixed(1) +
              '%' +
              ' backbone=' +
              m.backboneLoaded
          );
        } else if (m.type === 'requestTile') {
          // Phase B runtime: Worker B からタイル取得依頼 → RoadGraphTileLoader で fetch
          if (typeof RoadGraphTileLoader !== 'undefined') {
            RoadGraphTileLoader.loadTile(m.pref, m.tx, m.ty)
              .then(function (tile) {
                if (_mmWorker) {
                  try {
                    _mmWorker.postMessage({
                      type: tile ? 'loadTile' : 'tileNotFound',
                      pref: m.pref,
                      tx: m.tx,
                      ty: m.ty,
                      tileData: tile || null,
                    });
                  } catch (e) {}
                }
              })
              .catch(function () {
                if (_mmWorker) {
                  try {
                    _mmWorker.postMessage({
                      type: 'tileNotFound',
                      pref: m.pref,
                      tx: m.tx,
                      ty: m.ty,
                    });
                  } catch (e) {}
                }
              });
          }
        } else if (m.type === 'mcmShrink') {
          // MM-7: MCM 窓自動縮小通知
          dlog(
            '[MCM] window shrunk: N=' +
              m.from +
              ' → N=' +
              m.to +
              ' (p99=' +
              m.p99.toFixed(1) +
              'ms)'
          );
        } else if (m.type === 'mm7Stats') {
          // M-3: visibility 復帰時 ping への応答（pong 代わり）
          _mmHealthPongAt = Date.now();
          // MM-7: MCM/pheromone/grid 統計（debug 用 probe で取得）
          // ★設計変更宣言 (2026-05-17・Worker B decode 確認手段の追加):
          //   loaded=N県/M本 を末尾に追記。pheromone_prefs (旧クラウド cross-user 由来) と
          //   loaded_prefs_count (実 decode 済 県数) を区別して表示可能にする。
          dlog(
            '[MM-7] N=' +
              m.mcm_window_size +
              '/' +
              m.mcm_window_max +
              ' shrunk=' +
              m.mcm_shrunk +
              ' pheromone=' +
              m.pheromone_roads_count +
              ' roads (' +
              m.pheromone_prefs +
              ' prefs)' +
              ' grid=' +
              m.grid_cells_count +
              '/' +
              m.grid_cells_max +
              ' cells' +
              ' worker_p99=' +
              m.worker_p99_ms.toFixed(2) +
              'ms' +
              ' loaded=' +
              (m.loaded_prefs_count != null ? m.loaded_prefs_count : '?') +
              '県/' +
              (m.loaded_roads_total != null ? m.loaded_roads_total : '?') +
              '本'
          );
        }
      }

