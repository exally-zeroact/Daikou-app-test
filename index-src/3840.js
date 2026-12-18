      function dkInstallApp() {
        try {
          if (_dkInstallPrompt) {
            _dkInstallPrompt.prompt();
            _dkInstallPrompt.userChoice
              .then(function () {
                _dkInstallPrompt = null;
              })
              .catch(function () {
                _dkInstallPrompt = null;
              });
            return;
          }
          showApkInstall(); // 押すだけでは入らない端末＝手順を出す
        } catch (_) {}
      }
      (function () {
        try {
          // ★入っていなければ 出す（Androidだけに絞らない）★
          //   iPhone も 入っていないと 業務開始が押せないので 同じように案内する。
          if (!dkIsStandalone()) dkShowInstallBanner();
        } catch (e) {}
      })();

      // ★設計変更宣言 (2026-05-13・Phase 6-2): DakomeDL モジュール全削除
      //   旧 47県 DL UI 制御モジュール (DakomeDL IIFE・約 730 行)。
      //   役割は全て新パイプライン (MMDataPipeline) に移管完了:
      //   - 47県 DL → MMDataPipeline.warmup の Phase B
      //   - cache 検証 → SW staleWhileRevalidate + cache.put + cachePutFailed 通知
      //   - 欠落復旧 → _mmPipeline.enqueueRetry (Phase 1 修正1-B)
      //   - DL 完了マーク → 不要 (新パイプラインは IndexedDB 使わず)
      //   削除対象内訳:
      //   - DakomeDL IIFE 全体 (~730 行)
      //   - 内部 recovery 関数群 (Phase 6-3 該当): _verifyAndRecoverRoadsCache /
      //     _recoverMissingPrefs / _cleanupQueriedRoadsCacheEntries / _detectCacheEviction
      //   残置: consumer (dataUpdateBanner 等) は Phase 6-4・6-5 で書換予定

      // ★設計変更宣言 (2026-05-11): データ更新バナー (businessStart 7 日経過時のみ表示)
      //   仕様:
      //   - 表示条件: appState='businessStart' AND iOS PWA AND oldest pref >7日前
      //                AND snooze 24h 経過済
      //   - WiFi 検出 (navigator.connection.type==='wifi' or downlink>5Mbps) で自動 DL
      //   - × タップで 24h スヌーズ
      //   - 業務開始ボタン押下で自動非表示 (snooze なし)
      //   - 業務中 (idle/driving/fare) は絶対表示しない
      //   - 完了で自動消滅・snooze 記録なし
      // ★設計変更宣言 (2026-05-13・Phase 6-5): dataUpdateBanner 簡易化
      //   旧: 7 日経過で「更新通知」バナー表示 + 全 47 県再 DL + 更新件数表示
      //        DakomeDL.getAllPrefectures / markPrefDone / PREFECTURES に依存
      //   新: DakomeDL 依存を全削除・「7 日経過判定 + 再 DL」機能を一時停止
      //        meta.json ベース差分検知の実装まで checkAndShow / show は no-op
      //        HTML (dataUpdateBannerWrap / dataUpdateBanner) は残置・hide も維持
      //        将来 meta.json 実装時に _shouldShow / startDownload を新方式で復活可能
      // ★設計変更宣言 (2026-05-13): DataUpdateBanner の no-op method 群を整理
      //   機能停止中 (Phase 6-5) で show / startDownload / checkAndShow / _isOnWifi
      //   は全て no-op だった → 全削除。close-btn が呼ぶ hide のみ残置。
      //   visibilitychange / online listener も checkAndShow 呼出のみだったので削除。
      //   meta.json 実装時に新方式で復活予定。
      const DataUpdateBanner = (function () {
        function hide() {
          const wrap = document.getElementById('dataUpdateBannerWrap');
          if (wrap) wrap.classList.remove('show');
        }
        return { hide };
      })();

      // グローバル関数として close-btn onclick から呼べるよう公開
      function hideDataUpdateBanner() {
        DataUpdateBanner.hide();
      }

      // ─── 月次更新トースト UI 制御 ───
      const DakomeUpdateToast = (function () {
        const TOAST_DURATION_MS = 2500;
        let hideTimer = null;

        function show() {
          const t = document.getElementById('dlUpdateToast');
          if (!t) return;
          if (!t.classList.contains('show')) {
            t.classList.remove('fade-out');
            t.classList.add('show');
          }
          if (hideTimer) clearTimeout(hideTimer);
          hideTimer = setTimeout(hide, TOAST_DURATION_MS);
        }

        function hide() {
          const t = document.getElementById('dlUpdateToast');
          if (!t) return;
          t.classList.add('fade-out');
          setTimeout(() => {
            t.classList.remove('show');
            t.classList.remove('fade-out');
          }, 300);
          if (hideTimer) {
            clearTimeout(hideTimer);
            hideTimer = null;
          }
        }

        return { show, hide };
      })();

      function onDlToastTap() {
        DakomeUpdateToast.hide();
      }

      // ★設計変更宣言 (2026-05-13・Phase 5): DakomeDL.init() 呼出 standalone IIFE を削除
      //   役割は新パイプライン (MMDataPipeline.warmup) に完全移管済。
      //   DakomeDL モジュール自体は Phase 6 で削除予定 (consumer がまだ参照しているため残置)。

      // ★2026-07-23 司さん裁定「起動オンボーディングはいらない」: チュートリアル(ようこそ/センサー許可/
      //   ホーム画面追加 の3画面)を markup/CSS/JS ごと完全撤去。センサー許可は業務開始画面の既存ブロックで要求。

      // ★設計変更宣言 (2026-05-13・許可/業務開始ボタンの排他表示):
      //   ユーザー指摘: 業務開始ボタンが先に出て押すと許可ダイアログ→再度業務開始
      //   → 望ましいフロー: ダウンロード完了 → 許可ボタンのみ → 許可 → 業務開始のみ
      //   集約関数 updateStartButtonsGate で permission 状態に応じて両ボタンを切替。
      //   呼出: (1) warmup 完了時 (2) requestSensorPermission の granted callback
      //        (3) blockIfSensorNotGranted (画面タップで再評価)
      // ★2026-12-13 コンサル 止め1★ 許可ボタンが 見えている間だけ 開始画面に bs-mikyoka を 付ける
      //   (許可ボタンを 出す 所が 4か所 在るので、出し方でなく 見え方に 合わせる・見た目だけ)
      (function () {
        function sync() {
          const b = document.getElementById('btnSensorPermission');
          const s = document.getElementById('screenBusinessStart');
          if (!b || !s) return;
          s.classList.toggle('bs-mikyoka', b.style.display !== 'none' && b.style.display !== '');
        }
        function init() {
          const b = document.getElementById('btnSensorPermission');
          if (!b) return;
          sync();
          new MutationObserver(sync).observe(b, { attributes: true, attributeFilter: ['style'] });
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
        else init();
      })();
      // ★2026-12-14 コンサル 後の一覧 start2★ 開始画面の 中身が 溢れて 業務開始の 後ろを 通る 間だけ bs-afure を 付ける
      //   (付くと 0930.css が 業務開始の 上に 画面幅の 白い 帯と 線を 出す・見た目だけ)
      (function () {
        function sync() {
          const s = document.getElementById('screenBusinessStart');
          if (!s) return;
          s.classList.toggle('bs-afure', s.scrollHeight > s.clientHeight + 1);
        }
        function init() {
          const s = document.getElementById('screenBusinessStart');
          if (!s) return;
          sync();
          if (window.ResizeObserver) {
            const ro = new ResizeObserver(sync);
            ro.observe(s);
            for (const c of s.children) ro.observe(c);
          }
          new MutationObserver(sync).observe(s, {
            attributes: true,
            subtree: true,
            attributeFilter: ['style', 'class'],
          });
          window.addEventListener('resize', sync);
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
        else init();
      })();
      function updateStartButtonsGate() {
        // ★設計変更宣言 (2026-05-14・sessionStorage 'sensorGranted' フラグ管理に変更):
        //   旧: needs (DeviceOrientation 必要) + sensor_permission_active / compass_granted / motion_granted
        //       (localStorage で permission を永続化・タスクキル後も granted 扱い)
        //   新: sessionStorage.getItem('sensorGranted') === '1' のみで判定
        //       タスクキル後は sessionStorage がクリア → 必ず許可ページ (センサー許可ボタンのみ) を経由
        //       業務中・空車中・実車中の orange banner 処理 (sensor_permission_active 等) は無変更
        //   sensorGranted は requestSensorPermission() 成功時のみセット (このセッション限り有効)
        const granted = sessionStorage.getItem('sensorGranted') === '1';
        const btnPerm = document.getElementById('btnSensorPermission');
        const note = document.getElementById('sensorPermissionNote');
        const btnStart = document.querySelector('#screenBusinessStart .btn-business-start');
        // ★設計変更宣言 (2026-05-14・screenBusinessStart 2 状態化):
        //   未許可: btnSensorPermission のみ表示・他は全て非表示 (業務開始 / 業務再開 / 但し書き)
        //   許可済: btn-business-start 表示・業務再開系は updateResumeFromStartVisibility に委譲
        const btnResume = document.getElementById('btnResumeFromStart');
        const resumeNote = document.getElementById('resumeNote');
        if (granted) {
          if (btnPerm) btnPerm.style.display = 'none';
          if (note) note.style.display = 'none';
          if (btnStart) btnStart.style.display = '';
          // 業務再開ボタンと但し書きは limbo state 判定に委ねる
          if (typeof updateResumeFromStartVisibility === 'function') {
            try {
              updateResumeFromStartVisibility();
            } catch (_) {}
          }
        } else {
          if (btnPerm) btnPerm.style.display = 'block';
          if (note) note.style.display = 'block';
          if (btnStart) btnStart.style.display = 'none';
          // 未許可時は業務再開ボタンと但し書きも完全非表示
          if (btnResume) btnResume.style.display = 'none';
          if (resumeNote) resumeNote.style.display = 'none';
        }
      }

      function requestSensorPermission() {
        // 2026/05/02：tSensorBtn / sensorPermBtn 削除済み
        // 旧バージョンでチュートリアル/バナーにあったボタンの処理を削除
        const promises = [];
        let compassGranted = false;
        let motionGranted = false;

        // iOS：requestPermissionが必要
        if (
          typeof DeviceOrientationEvent !== 'undefined' &&
          typeof DeviceOrientationEvent.requestPermission === 'function'
        ) {
          promises.push(
            DeviceOrientationEvent.requestPermission()
              .then((state) => {
                dlog('[GPS] コンパス許可:', state);
                if (state === 'granted') compassGranted = true;
              })
              .catch((e) => dlog('[GPS] コンパス許可エラー:', e.message))
          );
        } else {
          compassGranted = true;
        }

        if (
          typeof DeviceMotionEvent !== 'undefined' &&
          typeof DeviceMotionEvent.requestPermission === 'function'
        ) {
          promises.push(
            DeviceMotionEvent.requestPermission()
              .then((state) => {
                dlog('[GPS] ジャイロ許可:', state);
                if (state === 'granted') motionGranted = true;
              })
              .catch((e) => dlog('[GPS] ジャイロ許可エラー:', e.message))
          );
        } else {
          motionGranted = true;
        }

        Promise.allSettled(promises).then(() => {
          const allGranted = compassGranted && motionGranted;

          if (allGranted) {
            window._compassGranted = true;
            window._motionGranted = true;
            localStorage.setItem('compass_granted', '1');
            localStorage.setItem('motion_granted', '1');
            // 2026/05/04 夜・追加：同 session 内のページ遷移で permission 維持を判定するため
            sessionStorage.setItem('sensor_permission_active', '1');
            // ★設計変更宣言 (2026-05-14): updateStartButtonsGate の primary フラグ
            //   タスクキル後は sessionStorage がクリア → 次回起動時に必ず許可ページを経由する設計
            sessionStorage.setItem('sensorGranted', '1');
            // ★設計変更宣言 (2026-05-10): 許可後は dl_just_completed flag を削除
            //   (banner 抑制条件を解除・許可されれば banner も不要になる)
            try {
              sessionStorage.removeItem('dl_just_completed');
            } catch (_) {}
            // 2026/05/02：バナーから許可ボタン削除済み・即座に非表示
            const banner = document.getElementById('sensorRestoreBanner');
            if (banner && banner.style.display !== 'none') {
              banner.style.display = 'none';
            }
            // ★設計変更宣言 (2026-05-10): screenBusinessStart の許可ボタンも非表示
            const _btnSP = document.getElementById('btnSensorPermission');
            const _noteSP = document.getElementById('sensorPermissionNote');
            if (_btnSP) _btnSP.style.display = 'none';
            if (_noteSP) _noteSP.style.display = 'none';
            // ★設計変更宣言 (2026-05-13): 許可後に業務開始ボタンを表示
            try {
              updateStartButtonsGate();
            } catch (_) {}
            // GPS も同時起動（2026/05/04 夜・追加）
            // 司さん指示「GPSは許可はずれんって分かったんやけんコードで常に作動するようにしろや」
            try {
              startGPS();
              if (typeof dlog === 'function') dlog('[GPS] requestSensorPermission後に起動');
            } catch (e) {
              console.error('[GPS] 起動エラー:', e);
            }

            // ★設計変更宣言 (2026-05-10): センサー許可後に近隣道路データを先読み
            //   getCurrentPosition で 1 回だけ位置取得 → _autoLoadNearbyRoads で
            //   roads-{pref}.js 5 県分を Worker B に forward
            //   user gesture 経由 (btnSensorPermission 押下) なので iOS PWA でも動作
            try {
              if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                  function (pos) {
                    try {
                      if (pos && pos.coords && typeof _autoLoadNearbyRoads === 'function') {
                        _autoLoadNearbyRoads(pos.coords.latitude, pos.coords.longitude);
                        if (typeof dlog === 'function')
                          dlog('[MM] preload roads after permission grant');
                      }
                    } catch (_) {}
                  },
                  function () {},
                  { enableHighAccuracy: true, timeout: 10000 }
                );
              }
            } catch (_) {}
          } else {
            // 許可失敗（iOSキャンセル or user gesture 不足）：バナーをそのまま表示
            // ★設計変更宣言 (2026-05-10): businessStart 画面では青ボタン表示・orange 抑制
            const _bs = document.getElementById('screenBusinessStart');
            const _onBs = _bs && _bs.style.display !== 'none';
            if (_onBs) {
              const _btn = document.getElementById('btnSensorPermission');
              if (_btn) _btn.style.display = 'block';
              dlog('[GPS] センサー許可失敗・businessStart 中 → 青ボタン表示');
            } else {
              const banner = document.getElementById('sensorRestoreBanner');
              if (banner) {
                banner.style.display = 'block';
              }
              dlog('[GPS] センサー許可失敗・バナー表示');
            }
          }
        });
      }

