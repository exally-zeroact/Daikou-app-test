      // ─── 業務管理スーパー機能の初期化（2026/05/01追加） ───
      // 永続化された業務状態を復元 + 3時間経過チェック（自動 abandon）
      // Business.load() 内で checkAutoAbandon() も呼ばれるが、保険で明示呼出
      try {
        // ★設計変更宣言 (2026-05-10): Business 未定義/未初期化でも screenBusinessStart に必ず遷移
        //   旧: Business 未定義時は何も起こらず screenIdle (初期 display:flex) のまま → 業務開始ボタンが見えないバグ
        //   新: Business 未定義 fallback で showScreen('businessStart') を呼ぶ
        if (typeof Business === 'undefined') {
          appState = 'businessStart';
          if (typeof showScreen === 'function') showScreen('businessStart');
        }
        if (typeof Business !== 'undefined') {
          Business.load();
          // ★前の日の業務が開きっぱなしなら気づかせる (2026-08-05)★
          //   業務終了を押し忘れると★業務開始が効かない★（active なら return false）ので、
          //   前の日の業務がそのまま続き、2晩ぶんが1つにまとまって日付がずれる。
          //   ★勝手に締めない★ ─ 締めた時刻までの距離しか残らず、そのあと走った分が飛ぶため。
          _askCarryOver();

          // ★メーターの控えを戻す (2026-08-04)★
          //   ★Business.load() の直後・起動時に1回だけ★（何度も呼ぶと足し込まれる恐れがある）。
          //   戻すのは「同じ業務」の時だけ。時間の長さでは切らない
          //   （18時→翌9時=15時間の夜勤で消えるのが一番まずいため）。
          _restoreMeterSnapshot();
          if (typeof dlog === 'function') {
            const s = Business.getState();
            dlog(
              '[Business] init state: active=' +
                s.active +
                ' ended=' +
                s.ended +
                ' trips=' +
                s.trip_count
            );
          }
          // 起動時の画面分岐：
          //   active=true  → 業務中の待機画面（screenIdle）
          //   ended=true   → 業務終了済み・3時間以内なら日報画面（screenBusinessReport）で再開可
          //   active=false かつ ended=false → 業務未開始（screenBusinessStart）
          //     ※ 直前の履歴が3時間以内なら「続きから再開」ボタン表示
          const bs = Business.getState();
          if (bs.active) {
            // ★設計変更宣言 (2026-05-10): 業務中タスクキルからの復元フロー
            //   旧: appState ロジック委ね だけで showScreen 呼ばず
            //       → screenIdle (display:none) のまま businessStart (display:flex) が
            //         残って「業務中なのにセンサー許可画面」と表示されるバグ
            //   新: appState が driving/fare に既に復元されてなければ idle に遷移
            //       (driving/fare は checkDrivingRestore (loadSettings 内) で先に復元される)
            //       sensor 未許可なら orange banner で許可導線 (画面は idle のまま)
            updateBusinessDashboard();
            if (appState !== 'driving' && appState !== 'fare') {
              appState = 'idle';
              showScreen('idle');
              const _t = document.getElementById('appbarTitle');
              if (_t) _t.textContent = '空　車';
            }
            // ★Android GPS「待機中」固定 根治 (2026-06-05・司さん報告)★:
            //   業務 active 復元時、iOS は下の sensor banner / btnSensorPermission 経由で GPS が
            //   起動するが、★Android はセンサー許可バナー自体が出ない設計★のため startGPS が永久に
            //   呼ばれず GPS が「待機中」で固定される (司さん: 毎回「業務終了→最初→業務開始」で復帰
            //   させる手間が発生)。Android(非iOS)は geolocation/sensor 権限が永続かつ user gesture
            //   不要なので、業務 active 復元時に ★自動で startGPS()★ する。
            //   ・gpsStarted guard で二重起動防止 ・iOS は従来通り banner 経由 (挙動不変)
            //   ・driving/fare は checkDrivingRestore が既に startGPS 済 (二重は guard で無害)
            try {
              const _isIOSrestore = /iPad|iPhone|iPod/.test(navigator.userAgent);
              if (!_isIOSrestore) {
                startGPS();
                // ★画面が暗くなる/消える 根治 (2026-06-05・司さん報告)★:
                //   業務中タスクキル→コールド再起動では visibilitychange の hidden→visible 遷移が
                //   起きないため L5271 の WakeLock 再取得が発火せず、★画面が OS のタイムアウトで消える★。
                //   (dimTimer は空車5時間なので別)。Android は user gesture 不要で WakeLock 取得可能なので
                //   復元時に即 acquireWakeLock() し、業務中の画面常時 ON を復活させる。
                try {
                  acquireWakeLock();
                } catch (_) {}
                if (typeof dlog === 'function')
                  dlog(
                    '[Business] active 復元: Android 自動 startGPS + WakeLock (待機固定/画面消え 根治)'
                  );
              }
            } catch (_) {
              /* startGPS 失敗は致命ではない・既存 banner/業務開始 経路で復帰可能 */
            }
            // ★設計変更宣言 (2026-05-10): 自動 startGPS() を削除 (iOS は user gesture 必須のため)
            //   旧: startGPS();  ← bs.active 復元時の自動発火 (全OS)
            //   新: iOS は btnSensorPermission 押下時のみ・Android は上で自動 startGPS
            // ★設計変更宣言 (2026-05-10): 業務復元時は iOS PWA で permission lost の
            //   可能性が高い (タスクキルで失効) → orange banner を強制 overlay 表示し
            //   ユーザーに「センサー再起動」の導線を明示
            //   sessionStorage active が '1' なら同 session 内 (= GPS 稼働中) なので skip
            try {
              if (
                _isIOS &&
                window.navigator.standalone === true &&
                sessionStorage.getItem('sensor_permission_active') !== '1'
              ) {
                // ★設計変更宣言 (2026-05-10): businessStart 画面では青ボタン表示・orange 抑制
                const _bs = document.getElementById('screenBusinessStart');
                const _onBs = _bs && _bs.style.display !== 'none';
                if (_onBs) {
                  const _btn = document.getElementById('btnSensorPermission');
                  if (_btn) _btn.style.display = 'block';
                  if (typeof dlog === 'function')
                    dlog('[Business] active 復元: businessStart 中 → 青ボタン表示');
                } else {
                  const _b = document.getElementById('sensorRestoreBanner');
                  if (_b) _b.style.display = 'block';
                  if (typeof dlog === 'function')
                    dlog('[Business] active 復元: orange banner 強制表示');
                }
              }
            } catch (_) {}
            if (typeof dlog === 'function') dlog('[Business] active 復元: appState=' + appState);
          } else {
            // ★設計変更宣言 (2026-05-14): 起動時 routing 統一・limbo (ended=true) も businessStart に route
            //   旧: limbo → businessReport (日報) に直行・resume button が businessStart で出番なかった
            //   新: 業務未開始 / limbo どちらも businessStart 画面に集約
            //       limbo の場合は updateResumeFromStartVisibility が resume button を表示する
            //       (start_time !== null && !active が limbo の判定条件)
            //   業務終了直後の businessReport 画面は onBusinessEnd の直接遷移で見せるので維持
            appState = 'businessStart';
            showScreen('businessStart');
            document.getElementById('appbarTitle').textContent = 'ダイコメ';
            // ちらつき修正: Business.load() (L3656) は既に完了済なので state は確定
            // updateResumeFromStartVisibility は同期実行・初期 display:none → 判定後に確定
            updateResumeFromStartVisibility();
            // 2026/05/01：未許可ならバナー表示（許可済みなら何もしない）
            showSensorBannerIfNeeded();
            // ★設計変更宣言 (2026-05-13): 旧 DataUpdateBanner.checkAndShow 呼出削除
            //   meta.json ベース差分検知実装まで dataUpdateBanner 機能停止中 (Phase 6-5)
          }
        }
      } catch (e) {
        console.error('[Business] init error:', e);
      }

      // 起動時の業務管理初期化外でも、許可済みかチェックしてバナー表示
      // （Business 未定義の場合や、active 業務中でも未許可ならバナー出す）
      try {
        showSensorBannerIfNeeded();
      } catch (e) {
        console.error('[Sensor] init banner error:', e);
      }

      // ★設計変更宣言 (2026-05-10): 起動時 GPS 自動起動を撤廃
      //   旧: sessionStorage active='1' なら起動時に即 startGPS()
      //   新: GPS は btnSensorPermission 押下経由でのみ起動する設計に統一
      //   user gesture 経由でのみ navigator.geolocation を呼ぶ厳格化

      // ─── PWAバナー（ホーム画面追加促進） ───
      (function () {
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
        const isInstalled = window.navigator.standalone === true;
        const isDismissed = localStorage.getItem('pwa_banner_dismissed');
        if (isIOS && !isInstalled && !isDismissed) {
          document.getElementById('pwaBanner').classList.add('show');
        }
      })();

      function closePwaBanner() {
        document.getElementById('pwaBanner').classList.remove('show');
        localStorage.setItem('pwa_banner_dismissed', '1');
      }

      function showPwaInstructions() {
        alert(
          '① 画面下の「共有」ボタン（□↑）をタップ\n② 「ホーム画面に追加」を選択\n③「追加」をタップ\n\nホーム画面のアイコンから起動するとコンパス・ジャイロが使えます！'
        );
      }

      // ─── 入れてください の帯 / 入れ方 の窓 ───
      function closeApkBanner() {
        // ★「二度と出さない」にはしない★ 2026-08-25
        //   前は localStorage に「もう出さない」を書いていた。
        //   ＝一度 ✕ を押した端末は ★入っていないのに 何も出ない★ まま
        //     業務開始だけ押せない、という一番わかりにくい形になる。
        //   今は その場で閉じるだけ。開き直すか 業務開始を押せば また出る。
        document.getElementById('apkBanner').classList.remove('show');
      }
      function showApkInstall() {
        document.getElementById('apkModal').classList.add('show');
      }
      function closeApkModal() {
        document.getElementById('apkModal').classList.remove('show');
      }
      // ★入っていない時に「押す物ひとつ」で入れる★ 2026-08-25（司さん指示）
      //   ▼考え方
      //     ・Chrome は「入れられる」と判断した時に beforeinstallprompt をくれる。
      //       ★それを取っておいて、こちらのボタンで出す★＝メニュー（⋮）を探させない。
      //     ・入れられない端末（iPhoneなど）は prompt が来ないので、その時だけ手順を出す。
      //     ・★入っていない時は 閉じても また出す★（業務開始が押せない＝仕事にならない為）。
      //       閉じたまま忘れる方が困る。
      var _dkInstallPrompt = null;
      function dkIsStandalone() {
        try {
          return (
            window.navigator.standalone === true ||
            (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
          );
        } catch (_) {
          return false;
        }
      }
      function dkShowInstallBanner() {
        try {
          if (dkIsStandalone()) return; // 入っている人には出さない
          var el = document.getElementById('apkBanner');
          if (!el) return;
          var btn = document.getElementById('pwaInstallBtn');
          var sub = document.getElementById('pwaBannerSub');
          if (_dkInstallPrompt) {
            // ★押すだけで入る★
            if (btn) btn.textContent = '入れる';
            if (sub) sub.textContent = '入れないと 業務開始が押せません（今は URL欄が出ています）';
          } else {
            // ★押すだけでは入らない端末★＝その時だけ 手順を出す
            if (btn) btn.textContent = '入れ方';
            if (sub) sub.textContent = '入れないと 業務開始が押せません（入れ方を見る）';
          }
          el.classList.add('show');
        } catch (_) {}
      }
      window.addEventListener('beforeinstallprompt', function (e) {
        try {
          e.preventDefault(); // ★Chrome任せの出し方を止めて こちらのボタンで出す★
          _dkInstallPrompt = e;
          dkShowInstallBanner();
        } catch (_) {}
      });
      window.addEventListener('appinstalled', function () {
        try {
          _dkInstallPrompt = null;
          var el = document.getElementById('apkBanner');
          if (el) el.classList.remove('show');
          if (typeof showToast === 'function')
            showToast('入りました。ホーム画面のダイコメから開いてください');
        } catch (_) {}
      });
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
