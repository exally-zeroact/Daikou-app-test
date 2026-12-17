      // ─── ストレージ永続化（2026/04/30追加：オフライン業務でデータ消失防止） ───
      // iOS のキャッシュ自動削除を防ぐ・道路データ等を永続的に保持
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage
          .persist()
          .then(function (persisted) {
            dlog(
              '[Storage] 永続化:',
              persisted ? '成功（キャッシュ保護）' : '不可（PWA未追加など）'
            );
          })
          .catch(function (err) {
            dlog('[Storage] 永続化エラー:', err.message);
          });
      }

      // ─── Wi-Fi 接続時の test-results 自動 push (2026-05-09 追加) ─────────
      // 走行終了して事務所に戻り Wi-Fi が掴めたら、IndexedDB に貯めた
      // data/test-results/latest.json のスナップショットを GitHub Contents API で push する。
      // 操作は不要・連続 push を防ぐためデバウンス + 24h 内重複ハッシュ skip。
      //
      // PAT は localStorage 'daikou_gh_pat' に保存 (UI 未提供・必要に応じて DevTools で投入)
      // 未設定なら一切走らない (= 通常ユーザーには無影響)
      //
      // IndexedDB ストア daikome_test_results: { id: 'latest', json: '...stringified...' }
      (function setupTestResultsAutoPush() {
        const GH_OWNER = 'exally-zeroact';
        const GH_REPO = 'Daikou-app-test';
        const GH_BRANCH = 'main';
        const GH_PATH = 'data/test-results/latest.json';
        const TR_DB = 'daikome_test_results';
        const TR_STORE = 'kv';
        const COOLDOWN_MS = 5 * 60 * 1000; // 5 分以内の連続 push は抑制

        let _busy = false;
        let _lastPushAt = 0;
        let _lastPushedHash = null;

        function _hash(s) {
          let h = 0;
          for (let i = 0; i < s.length; i++) {
            h = ((h << 5) - h + s.charCodeAt(i)) | 0;
          }
          return h.toString(16);
        }
        function _isWifi() {
          const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
          if (!c) return false;
          if (c.type) return c.type === 'wifi' || c.type === 'ethernet';
          // type 取れないブラウザは effectiveType=4g かつ saveData=false を Wi-Fi 相当扱い
          return c.effectiveType === '4g' && !c.saveData;
        }
        function _openDb() {
          return new Promise(function (resolve, reject) {
            const req = indexedDB.open(TR_DB, 1);
            req.onupgradeneeded = function (e) {
              const db = e.target.result;
              if (!db.objectStoreNames.contains(TR_STORE)) db.createObjectStore(TR_STORE);
            };
            req.onsuccess = function () {
              resolve(req.result);
            };
            req.onerror = function () {
              reject(req.error);
            };
          });
        }
        function _readLatest() {
          return _openDb().then(function (db) {
            return new Promise(function (resolve) {
              const tx = db.transaction(TR_STORE, 'readonly');
              const store = tx.objectStore(TR_STORE);
              const req = store.get('latest');
              req.onsuccess = function () {
                db.close();
                resolve(req.result || null);
              };
              req.onerror = function () {
                db.close();
                resolve(null);
              };
            });
          });
        }
        // 公開: 端末側 OBD/ground-truth 計測ループ等が完了したら呼ぶ
        // payload は schema 互換 JSON object (replay-mm.js が出力するもの相当)
        window.saveTestResultsLocally = function (payload) {
          return _openDb()
            .then(function (db) {
              return new Promise(function (resolve, reject) {
                const tx = db.transaction(TR_STORE, 'readwrite');
                const store = tx.objectStore(TR_STORE);
                const req = store.put(
                  { json: JSON.stringify(payload), savedAt: Date.now() },
                  'latest'
                );
                req.onsuccess = function () {
                  db.close();
                  resolve(true);
                };
                req.onerror = function () {
                  db.close();
                  reject(req.error);
                };
              });
            })
            .then(function () {
              tryPush(false);
            });
        };

        async function tryPush(triggeredByConnChange) {
          if (_busy) return;
          const pat = (function () {
            try {
              return localStorage.getItem('daikou_gh_pat') || '';
            } catch (_) {
              return '';
            }
          })();
          if (!pat) return; // PAT 無し → 自動 push 機能 OFF
          if (!navigator.onLine) return;
          if (!_isWifi()) return;
          if (Date.now() - _lastPushAt < COOLDOWN_MS) return;
          const rec = await _readLatest();
          if (!rec || !rec.json) return;
          const hash = _hash(rec.json);
          if (hash === _lastPushedHash) return; // 内容変化なし

          _busy = true;
          try {
            const apiUrl =
              'https://api.github.com/repos/' + GH_OWNER + '/' + GH_REPO + '/contents/' + GH_PATH;
            // 既存 file の sha を取得 (上書き update に必要)
            const headRes = await fetch(apiUrl + '?ref=' + GH_BRANCH, {
              headers: { Authorization: 'token ' + pat, Accept: 'application/vnd.github+json' },
            });
            let sha = null;
            if (headRes.ok) {
              const j = await headRes.json();
              sha = j.sha || null;
            } else if (headRes.status !== 404) {
              throw new Error('lookup HTTP ' + headRes.status);
            }
            const body = {
              message: 'chore(test-results): auto-push from device [skip ci]',
              content: btoa(unescape(encodeURIComponent(rec.json))),
              branch: GH_BRANCH,
            };
            if (sha) body.sha = sha;
            const putRes = await fetch(apiUrl, {
              method: 'PUT',
              headers: {
                Authorization: 'token ' + pat,
                Accept: 'application/vnd.github+json',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(body),
            });
            if (!putRes.ok) throw new Error('put HTTP ' + putRes.status);
            _lastPushAt = Date.now();
            _lastPushedHash = hash;
            if (typeof dlog === 'function')
              dlog(
                '[TestPush] uploaded test-results (' +
                  (triggeredByConnChange ? 'wifi' : 'manual') +
                  ')'
              );
          } catch (e) {
            if (typeof dlog === 'function') dlog('[TestPush] failed: ' + ((e && e.message) || e));
          } finally {
            _busy = false;
          }
        }

        // 接続状態変化を監視
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (conn && conn.addEventListener)
          conn.addEventListener('change', function () {
            tryPush(true);
          });
        window.addEventListener('online', function () {
          tryPush(true);
        });
        // 初回起動時にも 1 回チェック
        setTimeout(function () {
          tryPush(false);
        }, 8000);
      })();

      // ★設計変更宣言 (2026-05-15・住所取得 retry: 解決時の UI 即時更新):
      //   business.js の _scheduleAddressRetry が成功時に発火する CustomEvent を listen し、
      //   料金画面 (screenFare) 表示中なら routeCard を再描画する。
      //   waypointCard は startUiTimer の 500ms ループで current_trip に自動同期するため
      //   ここでは routeCard のみ即時反映する (= screenFare 表示中に start/waypoint/end のいずれかが
      //   遅延解決した場合の経路カード更新)。
      //   絶対ルール準拠: try/catch で例外を吸収・retry 解決時の UI 表示で業務継続性は不変。
      window.addEventListener('business:address-resolved', function (e) {
        try {
          if (typeof renderRouteCard === 'function' && appState === 'fare') {
            renderRouteCard();
          }
        } catch (_) {}
      });

      // ★設計変更宣言 (2026-05-12): ライフサイクル heartbeat 実装 (P0 - iOS RAM 検証代替)
      //   目的: Mac なし環境で iOS PWA の OOM kill / 予期せぬ終了を間接検知
      //   仕組み:
      //     1. 5 秒ごとに localStorage に Date.now() を書込
      //     2. 起動時に前回の値と現在時刻を比較
      //     3. gap が 30 秒 〜 24 時間の範囲 = 想定外終了 (OOM 疑い) と判定
      //     4. Firebase の 'crash_reports/{sessionId}' に statistics を記録
      //   UI 影響: なし (サイレント動作)
      //   業務状態に関わらず常時稼働 (idle/driving/fare 全て)
      (function _initLifecycleHeartbeat() {
        const HEARTBEAT_KEY = 'daikou_last_alive_at';
        const HEARTBEAT_INTERVAL_MS = 5000;
        const GAP_MIN_MS = 30 * 1000; // 30 秒以上の gap で疑い
        const GAP_MAX_MS = 24 * 60 * 60 * 1000; // 24 時間以上は除外 (通常の長期未起動)

        // 5 秒ごと heartbeat 書込 (DOMContentLoaded を待たない・即座に開始)
        function _writeHeartbeat() {
          try {
            localStorage.setItem(HEARTBEAT_KEY, Date.now().toString());
          } catch (_) {}
        }
        setInterval(_writeHeartbeat, HEARTBEAT_INTERVAL_MS);
        // 初回も即座に 1 回書込 (起動直後 → 5 秒以内終了でも痕跡を残す)
        _writeHeartbeat();

        // 起動時クラッシュ検知 (DOMContentLoaded 後・FB 初期化を少し待ってから記録)
        function _checkCrashAndReport() {
          let lastAlive = 0;
          try {
            lastAlive = parseInt(localStorage.getItem(HEARTBEAT_KEY) || '0', 10);
          } catch (_) {}
          if (!lastAlive) return;
          const gap = Date.now() - lastAlive;
          if (gap <= GAP_MIN_MS || gap >= GAP_MAX_MS) return;

          const gapSec = Math.round(gap / 1000);
          if (typeof dlog === 'function') {
            dlog('[Lifecycle] 想定外の終了検知: gap=' + gapSec + 's');
          }

          // Firebase 'crash_reports/{sessionId}' に記録 (失敗しても無視)
          try {
            const sid =
              typeof FB !== 'undefined' && typeof FB.getSessionId === 'function'
                ? FB.getSessionId() || 'crash_' + Date.now()
                : 'crash_' + Date.now();
            if (typeof firebase !== 'undefined' && firebase.database) {
              firebase
                .database()
                .ref('crash_reports/' + sid)
                .set({
                  timestamp: Date.now(),
                  gap_sec: gapSec,
                  user_agent: navigator.userAgent,
                  device_memory: navigator.deviceMemory || 0,
                })
                .catch(function () {});
            }
          } catch (_) {}
        }

        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', function () {
            setTimeout(_checkCrashAndReport, 2000); // FB init 安定化を 2 秒待つ
          });
        } else {
          setTimeout(_checkCrashAndReport, 2000);
        }
      })();

