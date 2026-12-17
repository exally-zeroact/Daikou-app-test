      // ─── 第1層：センサー permission 再確認（2026/04/30追加） ───
      // iOSのPWAでpermissionが切れる現象をカバー
      // 既に許可済みなら即grantedが返る（ダイアログ出ない・ユーザー体験変わらず）
      // 期限切れの場合は自動でダイアログ → ユーザー許可でセンサー復活
      function refreshSensorPermission() {
        // コンパス permission 再確認
        if (
          typeof DeviceOrientationEvent !== 'undefined' &&
          typeof DeviceOrientationEvent.requestPermission === 'function'
        ) {
          DeviceOrientationEvent.requestPermission()
            .then((state) => {
              if (state === 'granted') {
                dlog('[GPS] コンパス permission 再確認OK:', state);
              } else {
                // permission切れ → フラグもクリア
                window._compassGranted = false;
                localStorage.removeItem('compass_granted');
                dlog('[GPS] コンパス permission 期限切れ検知:', state);
              }
            })
            .catch((e) => dlog('[GPS] コンパス permission 再確認エラー:', e.message));
        }
        // 加速度 permission 再確認
        if (
          typeof DeviceMotionEvent !== 'undefined' &&
          typeof DeviceMotionEvent.requestPermission === 'function'
        ) {
          DeviceMotionEvent.requestPermission()
            .then((state) => {
              if (state === 'granted') {
                dlog('[GPS] 加速度 permission 再確認OK:', state);
              } else {
                window._motionGranted = false;
                localStorage.removeItem('motion_granted');
                dlog('[GPS] 加速度 permission 期限切れ検知:', state);
              }
            })
            .catch((e) => dlog('[GPS] 加速度 permission 再確認エラー:', e.message));
        }
      }

      // ─── デバイス判定 ───
      // (2026-05-10) const _isIOS / _isAndroid は script 先頭に移動済 (TDZ 対策)

      // 2026/05/02：confirmAndroidSensor 削除（バナーから呼出ボタン削除済み・未使用関数）

      // ─── センサー未許可バナー（起動時・未許可なら毎回表示） ───
      // 2026/04/30 修正：standalone チェック削除（PWA・Safari どちらでも動作）
      //                 drivingState ロジックを統合（重複削除）
      (function () {
        // PC（iOS でも Android でもない）はスキップ
        if (!_isIOS && !_isAndroid) return;

        if (_isAndroid) {
          // Android：自動許可済み
          window._compassGranted = true;
          window._motionGranted = true;
          localStorage.setItem('compass_granted', '1');
          localStorage.setItem('motion_granted', '1');
          // 2026/05/02：confirmAndroidSensor 関数削除に伴い・初回バナー表示時に自動フラグセット
          if (!localStorage.getItem('android_sensor_confirmed')) {
            localStorage.setItem('android_sensor_confirmed', '1');
            // 初回のみバナー表示（一度きり・10秒で自動非表示）
            const banner = document.getElementById('sensorRestoreBanner');
            if (banner) {
              banner.style.display = 'block';
              setTimeout(() => {
                banner.style.display = 'none';
              }, 10000);
            }
          }
          return;
        }

        if (_isIOS && window.navigator.standalone === true) {
          // ★設計変更宣言 (2026-05-10): standalone === true 条件を追加し iOS PWA 限定化
          //   旧: if(_isIOS) のみで Safari 通常モードでも banner 出ていた
          //   新: PWA standalone のみで banner 表示・Safari 通常モードは出さない
          //   本番 (Daikou-app) と同じシンプル仕様に統一
          //   fresh load 判定 + sensor_permission_active のクリアは script 先頭で
          //   済んでいる (showSensorBannerIfNeeded より早く実行する必要があるため)
          if (sessionStorage.getItem('sensor_permission_active') === '1') {
            // 同 session 内 (設定画面遷移後など)：バナー出さない
            return;
          }
          // ★設計変更宣言 (2026-05-10): DL 中 / DL 完了直後は orange banner を出さない
          //   - dl-overlay が表示中 (display:flex) なら DL UI が前面・banner 出すと醜悪
          //   - sessionStorage.dl_just_completed='1' (showCompleteBanner 直後) なら
          //     businessStart 画面遷移後でも一旦 banner 抑制 (許可後にクリアされる)
          const _dlO = document.getElementById('dlOverlay');
          if (_dlO && _dlO.style.display === 'flex') return;
          if (sessionStorage.getItem('dl_just_completed') === '1') return;
          // ★設計変更宣言 (2026-05-10): businessStart 画面では青ボタンを表示・orange のみ抑制
          const _bs = document.getElementById('screenBusinessStart');
          if (_bs && _bs.style.display !== 'none') {
            const _btn = document.getElementById('btnSensorPermission');
            if (_btn) _btn.style.display = 'block';
            return;
          }
          document.getElementById('sensorRestoreBanner').style.display = 'block';
          return;
        }

        // PC：バナー非表示・ブロックなし
        dlog('[GPS] PC：センサースキップ');
      })();

      // ─── PWA起動時センサー状態復元 ───
      // 2026/05/03 修正：iOS PWA では DeviceMotion/Orientation の permission は
      //   session 毎に失効するため、localStorage の値は実態と乖離する。
      //   旧コード：localStorage に '1' があれば window._compassGranted = true 等
      //             → タスクキル後でも「許可済み」扱いでバナー出ず → 司さん「出てこんやないか」
      //   新コード：iOS PWA は起動時必ず未許可扱いから始めて、user gesture
      //             （バナーの「センサーを再起動する」ボタン）で実 permission を再取得する
      //             Android は自動許可なので localStorage 復元のままでOK
      // ─── 起動時の許可フラグ初期化（2026/05/04 夜・修正） ───
      // 5/3 修正：「iOS PWA は起動時必ず未許可扱い」（タスクキル後の問題対策）
      // 5/4 夜の問題：設定画面 → 戻るたびにバナー表示
      //   - settings.html → save → location.href='index.html' は同 session 内のページ遷移
      //   - DeviceMotion permission は同 session 内では維持されている
      //   - なのに無条件 false にしてバナー出てた（過剰反応）
      // 修正方針：sessionStorage を活用
      //   - sessionStorage はタスクキルで消える・ページ遷移で残る性質
      //   - 同 session 内で一度許可済みなら維持
      //   - タスクキル後の新規 session なら未許可扱い（5/3 の意図維持）
      (function () {
        if (window.navigator.standalone !== true) return;
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
        if (isIOS) {
          // 同 session 内なら sessionStorage に許可マークが残ってる
          if (sessionStorage.getItem('sensor_permission_active') === '1') {
            // ページ遷移後の復帰：permission は維持されてる
            window._compassGranted = true;
            window._motionGranted = true;
          } else {
            // 新規 session（タスクキル後・初回起動）：未許可扱い
            window._compassGranted = false;
            window._motionGranted = false;
          }
          return;
        }
        // Android：自動許可なので localStorage から復元してOK
        if (localStorage.getItem('compass_granted')) window._compassGranted = true;
        if (localStorage.getItem('motion_granted')) window._motionGranted = true;
      })();

      // ─── GPS error 駆動の失効検知（2026/05/02・Phase 1） ───
      // 業界標準の確実な検知方法：navigator.geolocation のエラーコードで判定
      //
      // 仕組み：
      //   gps.js の GPSStatus（既存・前回 BUG-6 で実装）と連携
      //   - error.code === 1 (PERMISSION_DENIED) → status = 'denied' → バナー + 音
      //   - error.code === 2 (POSITION_UNAVAILABLE) → トンネル等・無視
      //   - error.code === 3 (TIMEOUT) → 一時的・無視
      //
      // 復活時：
      //   - status = 'granted' → バナー非表示 + 復活音
      //
      // 誤検知ゼロ：
      //   - PERMISSION_DENIED は確実な失効シグナル
      //   - トンネル/橋は code 2 なので発火しない
      //   - 既存のメーター動作・1.28% 精度に影響なし
      window._sensorLapsed = false; // 失効中フラグ（外部参照用）

      // ─── 音通知（2026/05/02 Phase 1） ───
      // 既存の AudioContext を活用（NoSleep で動作確認済）
      // 失効時：ピッピッピッ（800Hz × 3回）
      function playSensorAlert() {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          const ctx = new AC();
          for (let i = 0; i < 3; i++) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = 800;
            gain.gain.value = 0.3;
            osc.connect(gain);
            gain.connect(ctx.destination);
            const startAt = ctx.currentTime + i * 0.3;
            osc.start(startAt);
            osc.stop(startAt + 0.2);
          }
          // コンテキストは1.5秒後に閉じる（リソース解放）
          setTimeout(() => {
            try {
              ctx.close();
            } catch (e) {}
          }, 1500);
          if (typeof dlog === 'function') dlog('[Sensor] alert sound played');
        } catch (e) {
          console.error('[Sensor] alert sound error:', e);
        }
      }
      // 復活時：ポーン♪（1200Hz × 1回）
      function playSensorRecover() {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          const ctx = new AC();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 1200;
          gain.gain.value = 0.3;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime);
          osc.stop(ctx.currentTime + 0.3);
          setTimeout(() => {
            try {
              ctx.close();
            } catch (e) {}
          }, 1000);
          if (typeof dlog === 'function') dlog('[Sensor] recover sound played');
        } catch (e) {
          console.error('[Sensor] recover sound error:', e);
        }
      }

      // ─── GPSStatus と連携（2026/05/02 Phase 1） ───
      // 既存の GPS.onStatusChange リスナー登録
      // gps.js が既に実装してるエラー検知を利用
      (function () {
        try {
          if (typeof GPS === 'undefined' || typeof GPS.onStatusChange !== 'function') {
            console.error('[Sensor] GPS module not available');
            return;
          }
          GPS.onStatusChange(function (status) {
            try {
              if (status.state === 'denied') {
                // PERMISSION_DENIED：本当の失効
                if (!window._sensorLapsed) {
                  window._sensorLapsed = true;
                  window._compassGranted = false;
                  window._motionGranted = false;
                  // バナー表示
                  showSensorBannerIfNeeded();
                  // 音通知（ピッピッピッ）
                  playSensorAlert();
                  if (typeof dlog === 'function') dlog('[Sensor] GPS denied: バナー + 音');
                }
              } else if (status.state === 'granted') {
                // GPS 動作中：GPS 自体の失効状態だけ解除
                // 2026/05/03 修正：_compassGranted/_motionGranted は GPS と別の permission のため触らない
                //   旧コード：GPS granted で全部 true にしてバナー強制非表示
                //   問題：iOS PWA では DeviceMotion/Orientation は session 毎に失効するので
                //         GPS が永続化で granted のままでも、これらは未許可状態のことがある
                //         → タスクキル後など、バナー出るべきなのに出ない
                //   修正：GPS の状態と DeviceMotion/Orientation の状態を独立管理
                window._sensorLapsed = false;
                // バナー判定は showSensorBannerIfNeeded に委ねる（_compass/_motion の実状態で判断）
                showSensorBannerIfNeeded();
                // 失効状態から復活した場合のみ音を鳴らす（通常起動時は鳴らさない）
                if (status.lastState === 'denied') {
                  playSensorRecover();
                  if (typeof dlog === 'function') dlog('[Sensor] GPS granted: 復活音');
                }
              }
              // unavailable / timeout は無視（トンネル等の一時的な失敗）
            } catch (e) {
              console.error('[Sensor] status change handler error:', e);
            }
          });
          if (typeof dlog === 'function') dlog('[Sensor] GPS.onStatusChange listener registered');
        } catch (e) {
          console.error('[Sensor] listener setup error:', e);
        }
      })();

