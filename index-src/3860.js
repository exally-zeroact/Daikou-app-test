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

      // ─── ServiceWorker登録（PWA化・オフライン対応） ───
      if ('serviceWorker' in navigator) {
        // ★設計変更宣言 (2026-05-13・SW update 時の自動 reload):
        //   問題: 新 SW が install → activate → claim しても、起動中の page は
        //   古い JS を memory 上で持ち続け、reload しないと新 code が反映されない。
        //   iOS PWA で「履歴→戻る」レベルの navigation では強制 reload にならず、
        //   ユーザーは古い code を見続ける (実機スクショで Phase D/E 表示が出ない例)。
        //   対策: controllerchange event で新 SW が controller を取った瞬間に reload。
        //   初回登録 (controller=null → SW) では reload しない (無限 loop 防止)。
        const _hadSWController = !!navigator.serviceWorker.controller;
        let _swReloaded = false;
        let _swHatsukaiMita = false; // ★初回登録の controllerchange を 1回だけ 見送る印 (2026-09-28)
        // ★★業務中は 新しい版を 当てない（読み直さない）★★ 2026-09-06（司さん）
        //   ★司さんの言葉★「なんで距離や課金変わらんってあれだけゆうて変わったんど」
        //
        //   ★何が 起きていたか（実測 2026-09-06）★
        //     事務所の 画面しか 直していなくても sw.js の 版が 変わります。
        //     版が 変わると ここが ★走行中でも location.reload()★ を していました。
        //     読み直すと:
        //       ①★OBD の Bluetooth が 切れる★（画面が 作り直される）
        //       ②★「OBDが切れました」の 赤バーが 出ない★
        //          ＝ _obdWasConnected が ただの変数で 0 に 戻る為（下で 直した）
        //       ③自動で 繋ぎ直すのは ★Android Chrome だけ★（obd の 自動接続の 注記）
        //       ④OBD が 死んだ間の 穴は ★位置の直線★で 埋まる＝★道より 短い★
        //     ⇒★★画面は まとも・距離だけ 少ない★★＝今回 従業員が 気づいた形。
        //     ⇒★09-04 17:29〜09-05 16:16 に 版が 6回 変わった＝「今までなかった」の 正体★
        //
        //   ★直し★ ★業務中は 読み直さない★／★業務が 終わってから 当てる★。
        //     ・新しい版は SW に 入ったまま（消えません・次に 当たります）
        //     ・業務が 終わったら 5秒以内に 自分で 読み直します
        //   ★距離にも 料金にも 1文字も 触っていません★（★いつ 読み直すか★ だけ）
        let _swReloadMachi = false;
        // ★★2026-09-28 直し★★ 司さん「タスクキルせな バージョンが 更新されない」
        //
        //   ★何が 起きていたか（コードを 読んで 特定）★
        //     ここは 「業務中は 読み直さない」（2026-09-06 司さん・走行中に 読み直すと
        //     OBD が 切れて 距離が 短く 出た）ために 止めている。
        //     ところが 判定が `!!(s && s.start_time)` ＝★start_time が 在るか★ だけだった。
        //     `start_time` は [業務終了] を 押しても ★消えない★（business.js:end は
        //     ended=true に するだけ・消えるのは [終了]=abandon か 次の 業務開始の 時）。
        //     ⇒ ★仕事と 仕事の 間ずっと「業務中」扱い★＝読み直しが 永久に 止まる。
        //     ⇒ 新しい 服（sw.js）は 入っているのに 画面の js が 古いまま
        //        ＝★タスクキルしないと 変わらない★（司さんが 見ていた 形）。
        //
        //   ★直し★ 止めるのは ★業務が 動いている間（active）だけ★ に する。
        //     ・active=true  … GPS/OBD/メーターが 動いている ⇒ ★読み直さない★（09-06 の 決まりは そのまま）
        //     ・limbo（[業務終了]を 押した後・active=false）⇒ ★読み直してよい★
        //       　業務の 中身は localStorage に 在り、読み直しても そのまま 戻る。
        //       　★勝手に 再開しない★（再開は [続ける] を 押した時だけ＝onResumeFromStart）。
        //     ・業務なし ⇒ 読み直してよい
        //   ★距離にも 料金にも 1文字も 触っていません★（★いつ 読み直すか★ だけ）
        //
        //   ★試験から 呼べるように 外に 出す★（画面の 中だけに 書くと 誰も 測れない）
        //   ★★2026-09-28 その2＝対立役に 叩かれて 3つ 足した★★
        //     はじめ 「Business.active だけ」で 止めていた。★それでは 足りない★と 指摘され、
        //     ★1つずつ 自分で コードを 読んで 裏を 取った★（下の 行番号は その時 数えた 物）:
        //
        //     ①★OBD が 繋がっている時★（index.html:8725 が 唯一の 接続点）
        //        [業務終了] は OBD を 切らない＝limbo でも ★繋がったまま★。
        //        読み直すと GATT ごと 消えるが ★[続ける](onBusinessResume) は 繋ぎ直さない★。
        //        自動の 繋ぎ直しは `navigator.bluetooth.getDevices` が 要る＝端末次第で 戻らない。
        //        ⇒ OBD 無しで 走り出し ★穴が 位置の直線で 埋まって 道より 短く なる★
        //          ＝2026-09-06 の 実害 そのもの。★繋がっている間は 止める★。
        //     ②★メーターが 回っている時（Meter.running）★
        //        課金距離の 門は js/meter.js:383 の `state.running` ★だけ★で
        //        business_active を 見ていない。しかも index.html:10590 の `_askCarryOver` は
        //        `Business.end()` を 呼ぶが ★`Meter.businessEnd()` を 呼ばない★
        //        ⇒ ★active=false なのに 実車の 課金が 回っている★ 状態が 実在する。
        //     ③★日報（業務報告）を 見ている時★
        //        起動の 画面分岐は limbo を businessStart に 送る（index.html:10772 の 注記）
        //        ＝読み直すと ★その勤務の 日報に 二度と 戻れない★。
        //        送信の 知らせ（_syncAfterEnd の トースト）も ここで 消える。
        //   ★どれも「いつ 読み直すか」だけ。距離にも 料金にも 1文字も 触っていません★
        function _swYominaoshiteYoiKa() {
          // ★見えない物は 止める側に 倒さない★（道具が 無い端末で 永久に 古いままに なる）
          //   ただし ★在るのに 繋がっている／回っている★ 時は 必ず 止める。
          try {
            // ★window. を 付けて 呼ぶ★（素の OBDClient だと
            //   tests/integration/index-inline-noundef.test.js が「未定義」で 赤に する。
            //   ★一覧に 足して 逃げず★ 呼び方の 方を 直す）
            if (
              window.OBDClient &&
              typeof window.OBDClient.isConnected === 'function' &&
              window.OBDClient.isConnected()
            ) {
              return { ok: false, wake: 'obd_tsunagatteru' };
            }
          } catch (_) {
            /* OBD が 読めない＝繋がっていない扱い */
          }
          try {
            if (typeof Meter !== 'undefined' && typeof Meter.getState === 'function') {
              const m = Meter.getState();
              if (m && m.running) return { ok: false, wake: 'meter_mawatteru' };
            }
          } catch (_) {
            /* メーターが 読めない＝回っていない扱い */
          }
          try {
            const el = document.getElementById('screenBusinessReport');
            if (el && getComputedStyle(el).display !== 'none') {
              return { ok: false, wake: 'nippou_miteru' };
            }
          } catch (_) {
            /* 画面が 読めない＝見ていない扱い */
          }
          try {
            const s =
              typeof Business !== 'undefined' && typeof Business.getState === 'function'
                ? Business.getState()
                : null;
            if (!s || !s.start_time) return { ok: true, wake: 'business_nashi' };
            if (s.active) return { ok: false, wake: 'gyoumu_chuu' };
            return { ok: true, wake: 'limbo' }; // ★[業務終了]の 後＝止めない★
          } catch (_) {
            // ★分からない時は 読み直してよい＝今まで通り★
            //   （ここに来るのは Business が まだ 読めていない＝起動直後＝失う物が 無い）
            return { ok: true, wake: 'wakaranai' };
          }
        }
        window.__swYominaoshiteYoiKa = _swYominaoshiteYoiKa;

        function _atotemawashi(doko) {
          if (_swReloaded) return;
          const h = _swYominaoshiteYoiKa();
          if (!h.ok) {
            _swReloadMachi = true;
            if (typeof dlog === 'function')
              dlog('[SW] ' + doko + ' → 業務中なので 読み直さない（業務が 終わるまで 待つ）');
            return;
          }
          _swReloaded = true;
          if (typeof dlog === 'function')
            dlog('[SW] ' + doko + ' → reload (新 code 適用・訳=' + h.wake + ')');
          window.location.reload();
        }

        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (_swReloaded) return;
          // ★初回登録（この画面が 服を 着ていなかった）時の 1回目だけ 見送る★
          //   ★前は `if (!_hadSWController) return;` で ★その画面では 二度と 読み直さなかった★。
          //   服を 着ていない 状態で 開く事は ふつうに 起きる（初回・強制再読込・服の 入れ替え中）。
          //   ⇒ 見送るのは ★1回だけ★ に して、2回目からは 当てる。
          if (!_hadSWController && !_swHatsukaiMita) {
            _swHatsukaiMita = true;
            if (typeof dlog === 'function') dlog('[SW] controllerchange（初回）→ 見送る');
            return;
          }
          // ★VERUP 止め2（12-19 本番前）★ この 画面で 押していない 入れ替え（別の 画面で 押した・SW が 待たずに 着た）
          //   ok で 触っている＝黙って 読み直さず 帯「別の画面で新しい版に入れ替えました［読み直す］」
          //   ok で 戻った・開いた ばかりで 触っていない＝今まで通り 読み直す／ok でない＝今まで通り 待つ
          if (!_vu.okutta && _swYominaoshiteYoiKa().ok && !_vuSawattenai()) {
            _vuBetsu();
            return;
          }
          _atotemawashi('controllerchange');
        });
        // ★業務が 終わったら 当てる★（待たせた 分を 取りに行く）
        setInterval(function () {
          if (!_swReloadMachi) return;
          _atotemawashi('業務が 終わった');
        }, 5000);
        // ★画面に 戻った時にも 当てる★（5秒の 待ちを 挟まない・裏で 待たされたままに しない）
        try {
          document.addEventListener('visibilitychange', function () {
            if (document.visibilityState !== 'visible') return;
            if (!_swReloadMachi) return;
            _atotemawashi('画面に 戻った');
          });
        } catch (_) {
          /* ignore */
        }
        // ★★VERUP 2026-12-19★★ 司さん「麻雀みたいに 版の 釦を 出して 分かりやすく」
        //   定め reports/daikome_verup_sadame_v2（taiketsu 止め7→naoshi 止め0）
        //   ①見ている間は 帯「新しい版があります［入れ替える］」
        //   ②業務外で 戻った・開いた 60秒以内で 画面に 触っていない時は 自分で 入れ替える
        //     （09-28 司さん「タスクキル要らず」＝ban-jidou-kirikae-toushi はそのまま）
        //   ③業務中（_swYominaoshiteYoiKa().ok=false）は 帯も 読み直しも 無し（今と 同じ）
        //   ★距離にも 料金にも 1文字も 触っていません★（★いつ 読み直すか★ だけ）
        //   SW の 側：install の 最後に 全部の 画面へ DK_BAND を 訊き、1つでも yes なら 待つ（sw.js）。
        const _vu = {
          modottaAt: Date.now(),
          oshitaAt: 0,
          reg: null,
          band: null,
          msg: null,
          btn: null,
          sageta: null,
          okTimer: null,
          okutta: false,
          matsuMiru: false,
          betsu: false,
        };
        // ★install 中の SW に 答える★（登録より 前に 付ける）。答えるのは 服を 着ている 画面だけ
        //   （着ていない 画面＝初回・強制再読込は 答えない＝SW は 今まで通り すぐ 着る）
        navigator.serviceWorker.addEventListener('message', function (ev) {
          try {
            const m = ev && ev.data;
            if (!m || m.type !== 'DK_BAND') return;
            if (!navigator.serviceWorker.controller) return;
            if (ev.ports && ev.ports[0]) ev.ports[0].postMessage({ type: 'DK_BAND', yes: true });
          } catch (_) {
            /* 答えない＝今まで通り */
          }
        });
        try {
          if (typeof navigator.serviceWorker.startMessages === 'function')
            navigator.serviceWorker.startMessages();
        } catch (_) {
          /* ignore */
        }
        try {
          document.addEventListener(
            'pointerdown',
            function () {
              _vu.oshitaAt = Date.now();
            },
            { capture: true, passive: true }
          );
        } catch (_) {
          /* ignore */
        }
        // 戻った・開いた 60秒以内・その間 触っていない
        function _vuSawattenai() {
          const ima = Date.now();
          return ima - _vu.modottaAt <= 60000 && !(_vu.oshitaAt >= _vu.modottaAt);
        }
        // ★帯★ 画面の 上（テスト版の 帯の 下）・中身を 帯の 高さだけ 下げる（消す時は 戻す）
        //   ★文を flex/grid に 入れない★（dk-env-badge.js の 教訓）・釦は 字16px→高さ44
        function _vuModosu() {
          const rec = _vu.sageta;
          _vu.sageta = null;
          if (!rec) return;
          for (let i = rec.length - 1; i >= 0; i--) {
            try {
              rec[i][0].style[rec[i][1]] = rec[i][2];
            } catch (_) {
              /* ignore */
            }
          }
          try {
            document.documentElement.style.removeProperty('--dk-swband');
          } catch (_) {
            /* ignore */
          }
        }
        function _vuSageru(band) {
          _vuModosu();
          const h = band.getBoundingClientRect().height;
          if (!(h > 0)) return;
          const rec = [];
          const b = document.body;
          rec.push([b, 'paddingTop', b.style.paddingTop]);
          b.style.paddingTop = (parseFloat(getComputedStyle(b).paddingTop) || 0) + h + 'px';
          const all = document.querySelectorAll('body *');
          for (let i = 0; i < all.length; i++) {
            const e = all[i];
            if (e === band || e.id === 'dkEnvBadge' || band.contains(e)) continue;
            const st = getComputedStyle(e);
            if (st.position !== 'fixed' && st.position !== 'sticky') continue;
            if (st.top === 'auto' || st.top === '') continue;
            if (st.position === 'sticky') {
              let naka = false;
              for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
                const s2 = getComputedStyle(p);
                if (s2.overflowY === 'auto' || s2.overflowY === 'scroll') naka = true;
              }
              if (naka) continue;
            }
            const t = parseFloat(st.top);
            if (!isFinite(t)) continue;
            const mae = e.getBoundingClientRect();
            rec.push([e, 'top', e.style.top]);
            e.style.top = t + h + 'px';
            // 下げて 画面の 下へ はみ出た 物は 戻す（dk-env-badge.js MIKIRE-GEAR と 同じ）
            const H = window.innerHeight || 0;
            if (H > 0 && mae.height > 0) {
              const ato = e.getBoundingClientRect();
              if (mae.bottom <= H + 0.5 && ato.bottom > H + 0.5)
                e.style.top = rec[rec.length - 1][2];
            }
          }
          _vu.sageta = rec;
          try {
            document.documentElement.style.setProperty('--dk-swband', h + 'px');
          } catch (_) {
            /* ignore */
          }
        }
        function _vuBand(text, label, onTap) {
          if (!_vu.band) {
            const band = document.createElement('div');
            band.id = 'dkSwBand';
            band.setAttribute('role', 'status');
            const msg = document.createElement('span');
            msg.setAttribute(
              'style',
              'display:inline-block;vertical-align:middle;margin:4px 8px 4px 0;'
            );
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'dkSwBandBtn';
            btn.setAttribute(
              'style',
              'display:inline-block;vertical-align:middle;min-height:44px;padding:0 16px;' +
                "font-family:'Noto Sans JP',sans-serif;font-size:16px;font-weight:700;" +
                'border:0;border-radius:8px;background:#ffffff;color:#0a4fa8;cursor:pointer;'
            );
            band.appendChild(msg);
            band.appendChild(btn);
            document.body.insertBefore(band, document.body.firstChild);
            _vu.band = band;
            _vu.msg = msg;
            _vu.btn = btn;
          }
          // テスト版の 帯（dkEnvBadge）が 在れば その 下・無ければ 画面の 上（safe-area の 下）
          let ue = 0;
          try {
            const eb = document.getElementById('dkEnvBadge');
            if (eb) ue = eb.getBoundingClientRect().height || 0;
          } catch (_) {
            /* ignore */
          }
          // ★出し消しは hidden と display の 両方に 書く★（display を 直書きすると hidden だけでは 消えない）
          _vu.band.hidden = false;
          _vu.band.setAttribute(
            'style',
            'position:fixed;left:0;right:0;z-index:99998;display:block;text-align:left;' +
              'top:' +
              ue +
              'px;' +
              (ue > 0
                ? 'padding:6px 12px;'
                : 'padding:max(6px, env(safe-area-inset-top)) 12px 6px 12px;') +
              'background:#0a4fa8;color:#ffffff;' +
              "font-family:'Noto Sans JP',sans-serif;font-size:16px;line-height:1.4;" +
              'box-shadow:0 2px 6px rgba(0,0,0,.25);'
          );
          _vu.msg.textContent = text;
          _vu.btn.hidden = !label;
          _vu.btn.style.display = label ? 'inline-block' : 'none';
          _vu.btn.textContent = label || '';
          _vu.btn.onclick = onTap || null;
          _vuSageru(_vu.band);
          // ★帯が 出ている 間は 1秒ごとに ok を 見る★（業務開始で すぐ 消す）
          if (!_vu.okTimer) {
            _vu.okTimer = setInterval(function () {
              if (!_vu.band || _vu.band.hidden) return;
              if (!_swYominaoshiteYoiKa().ok) {
                // 別の 画面で 入れ替え済み＝業務が 終わるのを 待って 今まで通り 読み直す
                if (_vu.betsu) _swReloadMachi = true;
                _vuBandKesu();
              }
            }, 1000);
          }
        }
        // ★画面の 大きさが 変わったら（横向き⇔縦向き）帯の 高さが 変わる＝下げ幅を 測り直す★
        //   （12-19 テスト版の 絵：390 で 出した 帯が 280 で 2段に なり 青い 帯の 上の 行を 隠した）
        try {
          window.addEventListener('resize', function () {
            if (!_vu.band || _vu.band.hidden) return;
            clearTimeout(_vu.rsTimer);
            _vu.rsTimer = setTimeout(function () {
              if (_vu.band && !_vu.band.hidden) _vuSageru(_vu.band);
            }, 150);
          });
        } catch (_) {
          /* ignore */
        }
        // 別の 画面で 新しい版に 入れ替わった（この 画面は 押していない）＝［読み直す］帯
        function _vuBetsu() {
          _vu.betsu = true;
          if (!_vu.band || _vu.band.hidden || _vu.btn.textContent !== '読み直す')
            _vuBand('別の画面で新しい版に入れ替えました', '読み直す', function () {
              _atotemawashi('［読み直す］');
            });
        }
        function _vuBandKesu() {
          if (_vu.band) {
            _vu.band.hidden = true;
            _vu.band.style.display = 'none';
          }
          _vuModosu();
        }
        window.__dkSwBand = function () {
          return _vu.band && !_vu.band.hidden ? _vu.msg.textContent : null;
        };
        // DK_STATE＝SW 本人に install 済みかを 訊く（WebKit の 止まった installing）
        function _vuState(w) {
          return new Promise(function (res) {
            const t = setTimeout(function () {
              res(null);
            }, 1000);
            try {
              const ch = new MessageChannel();
              ch.port1.onmessage = function (ev) {
                clearTimeout(t);
                res(ev && ev.data);
              };
              w.postMessage({ type: 'DK_STATE' }, [ch.port2]);
            } catch (_) {
              clearTimeout(t);
              res(null);
            }
          });
        }
        // 待っている 版（reg.waiting か install 済みの installing）
        function _vuMatsuHan(reg) {
          if (!reg) return Promise.resolve(null);
          // ★初めて 開いた 時（服を 着ていない・前の 版が 無い）は 入れ替える 物が 無い★
          //   初回の install でも 一瞬 reg.waiting に 居る（skipWaiting の 前）ので、ここで 除かないと
          //   開いて すぐ「取り込み中」と 余計な 読み直しが 出る（12-19 CI 赤で 見つけた）
          if (!navigator.serviceWorker.controller || !reg.active) return Promise.resolve(null);
          if (reg.waiting) return Promise.resolve(reg.waiting);
          const w = reg.installing;
          if (!w) return Promise.resolve(null);
          return _vuState(w).then(function (s) {
            return s && s.done === true && reg.installing === w ? w : null;
          });
        }
        // 入れ替え：送る前に ok → SKIP_WAITING・帯「取り込み中」→ controllerchange の 段が
        //   ★読み直す 直前に もう一度 ok★ を 見て 読み直す（false＝今の _swReloadMachi で 待つ）
        function _vuIrekaeru(w) {
          if (!_swYominaoshiteYoiKa().ok) return;
          if (_vu.okutta) return; // 二度押し＝1回
          _vu.okutta = true;
          _vuBand('新しい版を取り込み中', null, null);
          try {
            w.postMessage({ type: 'SKIP_WAITING' });
          } catch (_) {
            /* ignore */
          }
          setTimeout(function () {
            if (!_swReloaded) _atotemawashi('入れ替え 5秒');
          }, 5000);
        }
        function _vuOsu() {
          if (!_swYominaoshiteYoiKa().ok) return;
          _vuMatsuHan(_vu.reg).then(function (w) {
            if (w) return _vuIrekaeru(w);
            // 押した時 待っている 版が 無い → update して 30秒 待つ
            _vuBand('新しい版を取り込み中', null, null);
            try {
              _vu.reg.update().catch(function () {});
            } catch (_) {
              /* ignore */
            }
            let n = 0;
            let owari = false;
            const t = setInterval(function () {
              n++;
              _vuMatsuHan(_vu.reg).then(function (w2) {
                if (owari) return;
                if (w2) {
                  owari = true;
                  clearInterval(t);
                  if (_swYominaoshiteYoiKa().ok) _vuIrekaeru(w2);
                  else _vuBandKesu();
                } else if (n >= 30) {
                  owari = true;
                  clearInterval(t);
                  if (_swYominaoshiteYoiKa().ok)
                    _vuBand('取り込めませんでした（電波）', '入れ替える', _vuOsu);
                  else _vuBandKesu();
                }
              });
            }, 1000);
          });
        }
        // ★見直す★（見つけた時・5秒・画面に 戻った時）
        function _vuMiru() {
          if (_vu.okutta || _swReloaded || !_vu.reg || _vu.matsuMiru) return;
          _vu.matsuMiru = true;
          _vuMatsuHan(_vu.reg).then(
            function (w) {
              _vu.matsuMiru = false;
              if (!w) return;
              if (!_swYominaoshiteYoiKa().ok) {
                _vuBandKesu(); // 業務中は 何も 出さない
                return;
              }
              if (_vuSawattenai()) {
                _vuIrekaeru(w); // 戻った・開いた ばかりで 触っていない＝自分で 入れ替える
                return;
              }
              if (!_vu.band || _vu.band.hidden || _vu.btn.textContent !== '入れ替える')
                _vuBand('新しい版があります', '入れ替える', _vuOsu);
            },
            function () {
              _vu.matsuMiru = false;
            }
          );
        }
        navigator.serviceWorker
          .register('/sw.js')
          .then(function (reg) {
            dlog('[SW] 登録完了:', reg.scope);
            // ★VERUP★ 待っている 版を 見張る（見つけた時・5秒ごと・画面に 戻った時）
            _vu.reg = reg;
            try {
              reg.addEventListener('updatefound', function () {
                const w = reg.installing;
                if (w)
                  w.addEventListener('statechange', function () {
                    if (w.state === 'installed') _vuMiru();
                  });
              });
            } catch (_) {
              /* ignore */
            }
            _vuMiru();
            setInterval(_vuMiru, 5000);
            try {
              document.addEventListener('visibilitychange', function () {
                if (document.visibilityState !== 'visible') return;
                _vu.modottaAt = Date.now();
                // 別の 画面で 入れ替え済みで 戻った（まだ 触っていない）＝自分で 読み直す
                if (_vu.betsu) {
                  _atotemawashi('戻った（別の 画面で 入れ替え済み）');
                  return;
                }
                _vuMiru();
              });
            } catch (_) {
              /* ignore */
            }
            // ★設計変更宣言 (2026-05-19・Sentry ノイズ抑制・reg.update() Promise reject 握り潰し):
            //   reg.update() は Promise 返却・try/catch は同期 throw のみ捕捉。
            //   network blip 等で reject すると onunhandledrejection で Sentry 通知発火。
            //   .catch() で握り潰し・他 error は引き続き Sentry に届く。
            reg.update().catch(function () {
              /* network blip 等で reject する場合あり・無害なので握り潰す */
            });
            // ★設計変更宣言 (2026-05-15・SW 自動更新確実化):
            //   旧: register 直後の reg.update() 1 回のみ・以降は browser 任せ (24h cycle)
            //       → iOS PWA 長時間起動で新版 SW を取得し損ねる事象 (司さん「キャッシュクリア
            //         手動」必要だった件) を解消するため、visibilitychange + 5 分間隔 polling
            //         で能動的に update check する。
            //   挙動: タスクキル復帰 / 別タブ復帰 / 5 分経過 のいずれかで reg.update() 発火。
            //         新 SW があれば install → skipWaiting → activate → controllerchange →
            //         location.reload (既存 handler L7621-7627) で自動切替。
            //   業務影響: reg.update() は HEAD 相当の軽量チェック・通信 100KB 未満・
            //             業務継続 (GPS / Meter / Worker B) には影響なし。
            try {
              document.addEventListener('visibilitychange', function () {
                if (document.visibilityState === 'visible') {
                  reg.update().catch(function () {
                    /* network blip 握り潰し */
                  });
                }
              });
            } catch (_) {}
            try {
              setInterval(
                function () {
                  reg.update().catch(function () {
                    /* network blip 握り潰し */
                  });
                },
                5 * 60 * 1000
              );
            } catch (_) {}
          })
          .catch(function (err) {
            dlog('[SW] 登録失敗（開発環境では正常）:', err.message);
          });
        // ★設計変更宣言 (2026-05-13・Phase 6-6): cachePutFailed handler 整理
        //   旧: DakomeDL.markPrefUndone + _mmPipeline.enqueueRetry の両経路
        //   新: DakomeDL 廃止 (Phase 6-2) に伴い markPrefUndone 経路を削除
        //       _mmPipeline.enqueueRetry のみで cache.put 失敗を救済
        //   _loadOne 内の 3 回 retry (Phase 1 修正1-A) + 60 秒 cooldown で
        //   重複防止しながら再 load を試行する。
        navigator.serviceWorker.addEventListener('message', function (ev) {
          try {
            const m = ev && ev.data;
            if (!m || m.type !== 'cachePutFailed' || !m.url) return;
            // 新パイプライン経路: enqueueRetry で再 load (3 回 retry 自動・cooldown 60 秒)
            if (window._mmPipeline && typeof window._mmPipeline.enqueueRetry === 'function') {
              window._mmPipeline.enqueueRetry(m.url).catch(function (e) {
                if (typeof dlog === 'function')
                  dlog('[SW] enqueueRetry エラー: ' + (e && e.message));
              });
            } else {
              if (typeof dlog === 'function')
                dlog('[SW] _mmPipeline 未初期化・enqueueRetry skip: ' + m.url);
            }
          } catch (_) {}
        });
      }

      // P13 (2026-05-09) 停車 5 分以上で実車終了候補バナー setInterval:
      //   2026-05-24 お節介ルール (= 2026-05-23 制定) 適用・完全削除済。
      //   ★ isStationary 判定本体 (= window._lastStationary / Meter._isStationary) は・触らず ★
      //   関連 HTML 要素 (= stopCandidateBanner / stopCandidateMin) + 変数 (= _stopStartedAt /
      //   STOP_CANDIDATE_THRESHOLD_MS) も同時削除。実車終了の・確定操作経路は・既存 btn-row 維持。

