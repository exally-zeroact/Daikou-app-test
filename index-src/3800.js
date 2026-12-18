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
            try {
              if (typeof showToastLong === 'function') showToastLong(r.notice);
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

      // ★業務の 記録の 保存に 失敗したら 1回 知らせる (2026-10-11)★（Business.save が 呼ぶ・1つの 業務で 1回）
      try {
        if (typeof Business !== 'undefined' && typeof Business.onHozonShippai === 'function')
          Business.onHozonShippai(function () {
            showToastLong(
              '業務の 記録が 端末に 保存できませんでした（アプリの 保存場所が 一杯 等）。\nアプリを 閉じると 今の 業務の 記録が 消えます。事務所へ 連絡してください。'
            );
          });
      } catch (_) {
        /* 登録できなくても 業務は 止めない */
      }

      // ★掛け先が 変わったら メーターの［請求書］の 印と 一覧を 描き直す (2026-12-18 SEIKYU-CARRY)★
      //   新しい business.js＝保存/読み直しの 出口から 知らせが 来る。
      //   古い business.js が 残る 日（onKakesakiHenka が 無い）＝掛け先を 変える 公開の 関数を 包んで 描く。
      try {
        if (typeof Business !== 'undefined' && Business) {
          if (typeof Business.onKakesakiHenka === 'function') {
            Business.onKakesakiHenka(function () {
              if (typeof window._updateInvoiceBtn === 'function') window._updateInvoiceBtn();
            });
          } else {
            [
              'load',
              'start',
              'abandon',
              'restoreFromHistory',
              'onTripStart',
              'onTripEnd',
              'setTripCustomer',
              'setTripCustomerNote',
            ].forEach(function (k) {
              const moto = Business[k];
              if (typeof moto !== 'function') return;
              Business[k] = function () {
                try {
                  return moto.apply(this, arguments);
                } finally {
                  try {
                    if (typeof window._updateInvoiceBtn === 'function') window._updateInvoiceBtn();
                  } catch (_) {
                    /* 描き直しで 転んでも 業務は 止めない */
                  }
                }
              };
            });
          }
        }
      } catch (_) {
        /* 登録できなくても 業務は 止めない */
      }

      function _syncAfterEnd() {
        try {
          // ★この 業務を 履歴に 積めなかった＝事務所へ まだ 送れない★ことを 知らせる (2026-10-11)
          //   前は 「送るものはありません」と 言った（積めていない 業務は 送る 名簿に 無いので）。
          //   この時は 送る 結果の 知らせを 出さない（前の 晩の 分が 送れても「送りました」は 誤解の 元）。
          const _bs = typeof Business !== 'undefined' ? Business.getState() : null;
          const tsumenai =
            !!_bs && (_bs.history_pushed !== true || (_bs.mae_tsumenai || []).length > 0);
          if (tsumenai)
            showToastLong(
              (_bs.history_pushed !== true
                ? 'この 業務は 端末に 保存できませんでした（アプリの 保存場所が 一杯 等）。'
                : '前の 業務が まだ 端末に 保存できていません（アプリの 保存場所が 一杯 等）。') +
                '\n事務所へ まだ 送れていません。' +
                (_bs.mae_kakenai ? 'アプリを 閉じると 前の 業務が 消えます。' : '') +
                '事務所へ 連絡してください。'
            );
          if (!window.JobSync || typeof window.JobSync.sync !== 'function') return;
          const say = function (msg) {
            if (tsumenai) return;
            try {
              if (typeof window._showToast === 'function') window._showToast(msg);
            } catch (_) {
              /* 出せなくても業務は止めない */
            }
          };
          window.JobSync.sync()
            .then(function (r) {
              if (r && r.ok && r.sent > 0) say('事務所に送りました（' + r.sent + '件）');
              else if (r && r.reason === 'offline') say('圏外です。つながったら自動で送ります');
              else if (r && r.reason === 'not_activated')
                say('この端末はまだ会社に登録されていません');
              else if (r && r.ok && r.sent === 0) say('送るものはありません');
              else say('あとで自動で送ります');
            })
            .catch(function () {
              say('あとで自動で送ります');
            });
        } catch (_) {
          /* ★送れなくても業務は絶対に止めない★ */
        }
      }

