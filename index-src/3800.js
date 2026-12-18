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

      // ─── Phase A-1 (2026-05-20): Page Lifecycle API 初期化 ───
      // 既存 visibilitychange handler を補完して pagehide / freeze / resume / pageshow を捕捉。
      // pagehide / freeze は bfcache 直前の最終チャンス・既存 daikou_driving_state + Business.save を呼ぶ。
      // 復元は既存 Business.load + drivingState restore 経路に任せる (= 新規復元経路なし)。
      try {
        if (typeof PageLifecycle !== 'undefined' && typeof PageLifecycle.init === 'function') {
          PageLifecycle.init();
        }
      } catch (e) {
        console.error('[page-lifecycle] init error:', e);
      }

      // 起動時センサーバナー表示は「センサー未許可バナー（PWA起動時）」ロジックに統合（2026/04/30）
      // drivingState の有無に関係なく、未許可なら起動のたびにバナー表示

      // ★設計変更宣言 (2026-05-10): loadSettings() を try/catch で防御
      //   旧: 素裸で呼出・JSON.parse 失敗等で script 全体が halt
      //       → 後続 const (_isIOS 等) が TDZ → onBusinessStart で ReferenceError
      //   新: try/catch で守り、上流 halt を防止
      try {
        loadSettings();
      } catch (e) {
        console.error('[loadSettings] error:', e && e.message, e && e.stack);
      }
      try {
        FB.setIdle();
      } catch (e) {
        console.error('FB setIdle error:', e);
      }

      // ─── ★メーターの控え（端末に覚える）2026-08-04★ ───────────────
      //   司さん「オフラインで走って ★画面を閉じて★ 家で業務終了」→ 距離が0で上がった。
      //   meter.js は距離も料金も端末に保存していない（localStorage 参照3件は全部 車両プロファイル）。
      //   ここで控えて、起動時に戻す。★距離・料金の計算そのものには触っていない★。
      function _meterCtx() {
        let bs = null;
        try {
          const s = Business.getState();
          bs = s && s.start_time ? s.start_time : null;
        } catch (_) {
          bs = null;
        }
        let ts = null;
        try {
          const t = Business.getCurrentTrip && Business.getCurrentTrip();
          ts = t && typeof t.start_time === 'number' ? t.start_time : null;
        } catch (_) {
          ts = null;
        }
        return { businessStart: bs, tripStart: ts, now: Date.now() };
      }

      function _saveMeterSnapshot() {
        // 取った値を返す＝経由の記録（js/keiyu-kiroku.js）が getState をもう1回呼ばずに同じ値を写す (2026-11-13)
        //   控えの書きで throw しても、取れていた値は返す（記録の数を落とさない）
        let st = null;
        try {
          if (typeof MeterPersist === 'undefined' || typeof Meter === 'undefined') return null;
          st = Meter.getState();
          MeterPersist.save(null, st, _meterCtx());
        } catch (_) {
          /* ★控えが書けなくても業務は止めない★ */
        }
        return st;
      }

      function _restoreMeterSnapshot() {
        try {
          if (typeof MeterPersist === 'undefined' || typeof Meter === 'undefined') return;
          const cur = Meter.getState();
          const ctx = _meterCtx();
          ctx.cur = cur;
          const r = MeterPersist.restore(null, ctx);
          if (!r || !r.restored) return;
          // ★待機は 同じ 代行の 時だけ・距離より 先に 戻す★（10-11・setDistance が 待機込みで 料金を 出す）
          if (r.fare_restored && r.wait_sec != null && typeof Meter.setWaitSec === 'function') {
            Meter.setWaitSec(r.wait_sec);
          }
          // ★必ず上書き（足し算にしない）★ 2回呼んでも2倍にならない
          if (typeof Meter.setDistance === 'function' && r.distance_m != null) {
            Meter.setDistance(r.distance_m);
          }
          if (typeof Meter.setBusinessDistance === 'function' && r.business_distance_m != null) {
            Meter.setBusinessDistance(r.business_distance_m);
          }
          // ★今の 経過時間より 短い 控えでは 上書きしない★（10-11・0 で 上書きして 数え直しに なっていた）
          if (
            typeof Meter.setElapsedAccumulated === 'function' &&
            r.elapsed_accumulated_sec != null &&
            r.elapsed_accumulated_sec >= (Number(cur.elapsed_sec) || 0) * 1000
          ) {
            Meter.setElapsedAccumulated(r.elapsed_accumulated_sec);
          }
          // ★黙って金額を戻さない★ 運転手が目で見て、違えば止められるようにする
          //   ★出す 先は 走行画面の #toast（showToastLong・同じ script 塊の 関数宣言＝ここで 呼べる）★（10-11）
          //   前は window._showToast を 呼んでいたが、置かれるのは この後に 走る 設定画面の 塊で
          //   ここでは いつも undefined、箱も 設定画面の 中（_st_settingsToast）＝一度も 出ていなかった。
          if (r.fare_restored && r.notice) {
            window._fukugenNotice = r.notice; // CAND4b
            try {
              if (!window._nyuuryokuModosenai) showToastLong(r.notice);
            } catch (_) {
              /* 出せなくても業務は止めない */
            }
            if (typeof dlog === 'function') dlog('[MeterPersist] ' + r.notice);
          }
          // ★確定した 後に 落ちた 時は 確定を 戻し、確定画面へ 戻す★（10-11）
          //   checkDrivingRestore の Meter.start() で 凍結が 外れ、走行画面の まま
          //   停車中の 待機が 確定額の 上に 積み増されていた（客の 払いが 確定額より 上がる）。
          if (r.fare_restored && r.billing_frozen && typeof Meter.freezeBilling === 'function') {
            Meter.freezeBilling();
            if (appState === 'driving' && typeof onSend === 'function') onSend();
          }
        } catch (_) {
          /* ★戻せなくても業務は止めない★ */
        }
      }

      // ★前の日の業務が終わっていないことを知らせる (2026-08-05)★
      //
      //   ★何が起きていたか（司さんの指摘）★
      //     業務終了を押し忘れたまま次の日を迎えると、
      //     ★業務開始が効かない★（business.js: state.active なら return false）。
      //     画面も「業務中」のままなので前の日の業務がそのまま続き、
      //     2晩ぶんが1つの勤務にまとまって ★日付がずれる★（その日の売上表が空になる）。
      //
      //   ★決まり★
      //     ・★勝手に締めない★。締めた時刻までの距離しか残らず、そのあと走った分が飛ぶ。
      //       運転手に選ばせる。
      //     ・★普通の夜勤（18時→翌9時）では出さない★。20時間を超えた時だけ。
      //       毎晩出たら、ただのじゃまになって誰も読まなくなる。
      //     ・出せなくても業務は止めない。
      function _askCarryOver() {
        try {
          if (typeof CarryOver === 'undefined' || typeof Business === 'undefined') return;
          const info = CarryOver.check(Business.getState(), Date.now());
          if (!info || !info.carryOver) return;

          const msg = CarryOver.message(info);
          if (typeof dlog === 'function') dlog('[CarryOver] ' + msg);

          // 画面が出来てから聞く（起動直後だと押せない）
          setTimeout(function () {
            try {
              // eslint-disable-next-line no-alert
              const yes = window.confirm(
                msg + '\n\n「OK」= 終わらせて事務所に送る\n「キャンセル」= このまま続ける'
              );
              if (!yes) return; // ★続ける＝何もしない（勝手に締めない）★
              Business.end();
              _syncAfterEnd();
              appState = 'businessStart';
              if (typeof showScreen === 'function') showScreen('businessStart');
            } catch (_) {
              /* 聞けなくても業務は止めない */
            }
          }, 1500);
        } catch (_) {
          /* ★気づかせられなくても業務は絶対に止めない★ */
        }
      }

      // ★業務終了で、その場でクラウドへ送る (2026-08-04)★
      //
      //   ★直した穴★ 送る配線は job-sync.js の init() だけだった:
      //     run();                                  ← アプリを開いた時に1回
      //     addEventListener('online', run);        ← 圏外から復帰した時
      //   ＝業務終了で送る配線が無く、★上がるのは翌日アプリを開いた時★だった。
      //
      //   ★なぜ見落としたか★ job-sync.js を作った7/31時点では
      //   「業務終了で履歴に積んでいなかった」ので「開いた時に送る」で辻褄が合っていた。
      //   今日「終了で積む」に直したのに、送る側は7/31のままだった。
      //   ＝★片方だけ直して、もう片方を見なかった★。
      //
      //   ▼決まり
      //     ・オフラインなら送らずに終わる。★業務は絶対に止めない★
      //     ・送れなかった分は次に繋がった時に自動で送る（online の配線は既にある）
      //     ・★「送りました／あとで送ります」を必ず出す★
      //       運転手が「上がったのか」を知る手段が無かった。★黙って終わらない★
      // ★前の 業務を まだ 履歴に 積めていない（持ち越し）＝事務所へ 未送信★を 知らせる (2026-10-11)
      //   持ち越しが 端末に 書けて いない（mae_kakenai）時は「閉じると 消える」と 言う
      //   （「もう一度 保存します」だけだと 客は 残っていると 思って 閉じ、前の 晩が 黙って 消える）。
      function _maeShirase() {
        try {
          const bs = Business.getState();
          if (!(bs.mae_tsumenai || []).length) return;
          showToastLong(
            '前の 業務が まだ 端末に 保存できていません（アプリの 保存場所が 一杯 等）。\n事務所へ まだ 送れていません。' +
              (bs.mae_kakenai
                ? 'アプリを 閉じると 前の 業務が 消えます。閉じずに 業務終了まで 続けてください。'
                : '業務終了の 時に もう一度 保存します。アプリや サイトの データは 消さないでください。') +
              '事務所へ 連絡してください。'
          );
        } catch (_) {
          /* 知らせで 転んでも 業務は 止めない */
        }
      }

