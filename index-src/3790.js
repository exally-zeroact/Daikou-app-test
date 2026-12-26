      // ─── 画面切替 ───
      // 2026/05/01 仕様：画面ごとに表示するボタンを show クラスで制御
      //   業務未開始(businessStart) : 専用画面・[業務開始] のみ
      //   業務終了画面(businessReport) : 日報 + [続ける]/[終了]
      //   待機(idle)   : btn-main [代行開始]
      //   実車(driving): btn-row [追加料金][確定]
      //   支払(fare)   : btn-back-portrait（縦画面）+ btn-back-landscape（横画面）+ btn-main [精算終了]
      // ★警告の帯の置き場所（METER-AN1 P5a）★ 席は決め打ち・探さない・見張らない。
      //   出る条件・押した時・計算には触らない。失敗したら帯は元の場所のまま出る。
      (function () {
        const TANPAN = '⚠ 距離が過小：アプリを再起動'; // 狭い所・OBDの帯と同時の時だけの短い字
        const OKURU = [
          ['driving', 'screenDriving'],
          ['fare', 'screenFare'],
        ];
        const kaku = function (e, na, v) {
          if (e.style[na] !== v) e.style[na] = v;
        };
        const mieru = function (q) {
          return Array.from(document.querySelectorAll(q))
            .map(function (e) {
              return e.getBoundingClientRect();
            })
            .filter(function (r) {
              return r.height > 0;
            });
        };
        // 代行中・精算の箱を、一番上の帯の手前で終わらせる（中の釦が帯の下に潜らない）。
        // 今の余白を足し戻して元の下端を出す＝何度測っても同じ値になる
        const yohaku = function (ima, ue) {
          OKURU.forEach(function (o) {
            const f = document.getElementById(o[1]);
            if (!f) return;
            if (o[0] !== ima || ue === null) {
              kaku(f, 'marginBottom', '');
              return;
            }
            const moto = f.getBoundingClientRect().bottom + (parseFloat(f.style.marginBottom) || 0);
            const aki = Math.ceil(moto - ue);
            kaku(f, 'marginBottom', aki > 0 ? aki + 'px' : '');
          });
        };
        // 短い知らせの下に入る分は、箱の絵だけを切る（余白だと送れる長さが変わり、消えた時に中身が動く）
        const kiru = function (ima, ue) {
          OKURU.forEach(function (o) {
            const f = document.getElementById(o[1]);
            if (!f) return;
            const n =
              o[0] === ima && ue !== null ? Math.ceil(f.getBoundingClientRect().bottom - ue) : 0;
            kaku(f, 'clipPath', n > 0 ? 'inset(0px 0px ' + n + 'px)' : '');
          });
        };
        // 横で帯が2行ぶんを超えて積もった時の印（CSS の obi-semai が料金と距離を上へ詰める）
        const semai = function (hai) {
          const f = document.getElementById('screenDriving');
          if (f && f.classList.contains('obi-semai') !== hai) f.classList.toggle('obi-semai', hai);
        };
        window._obiOku = function () {
          try {
            const obi = [
              'obdReconnectBar',
              'tripLimitWarningBanner',
              'sensorRestoreBanner',
              'calibBanner',
            ]
              .map(function (i) {
                return document.getElementById(i);
              })
              .filter(function (e) {
                return e && e.style.display !== 'none' && e.getClientRects().length;
              });
            const ima = window.__dkScreen || '';
            // 短い知らせ（P5b-1）：見えている間（薄れて消え切るまで）だけ席を決める
            const tst = document.getElementById('toast');
            const kieru = tst && getComputedStyle(tst).visibility !== 'hidden' ? tst : null;
            if (!obi.length && !kieru) {
              yohaku(ima, null);
              kiru(ima, null);
              semai(false);
              return;
            }
            const W = window.innerWidth;
            const H = window.innerHeight;
            const yoko = W > H;
            const mado = mieru('.modal-overlay').length > 0;
            // 「戻せませんでした」の知らせ（P5b-2）が挟まっている時は、その下から始める。
            // 窓・設定の後ろに居る時は使わない（席は青バーの下のまま）
            const shirase = mieru('#modosenaiShirase.show')[0];
            const ura = mado || mieru('#ochiMado,.spa-overlay').length > 0;
            const ab =
              shirase && !ura ? shirase : document.getElementById('appbar').getBoundingClientRect();
            const obdDeru = obi.length > 0 && obi[0].id === 'obdReconnectBar';
            const aka =
              window._autoCalibKDegraded === true || window._autoCalibKNotApplied === true;
            // 下の釦の列（この上に積む）
            const kutan = mieru('#btnMain,.btn-area button,.btn-main-idle-portrait').filter(
              function (r) {
                return r.top > H * (yoko ? 0.3 : 0.55);
              }
            );
            const kutanUe = kutan.length
              ? Math.min.apply(
                  null,
                  kutan.map(function (r) {
                    return r.top;
                  })
                ) - 4
              : null;
            const okuru = ima === 'driving' || ima === 'fare';
            const hi =
              ima === 'businessReport' && !(shirase && ura)
                ? mieru('#screenBusinessReport .dateTimeLine')[0]
                : null;
            let ue = hi ? Math.max(ab.bottom, hi.bottom + 2) : ab.bottom;
            const shitaMoto = yoko ? H - 4 : kutanUe;
            let shita = shitaMoto;
            obi.forEach(function (e) {
              const kousei = e.id === 'calibBanner';
              if (kousei && aka) {
                if (e.textContent !== TANPAN) e._obiMoto = e.textContent;
                const mijikai =
                  ima === 'idle' || ima === 'businessStart' || obdDeru || H < (yoko ? 380 : 600);
                const ji = mijikai ? TANPAN : e._obiMoto || TANPAN;
                if (e.textContent !== ji) e.textContent = ji;
              }
              let hidari = 'max(8px, env(safe-area-inset-left))';
              let migi = yoko ? W * 0.38 + 'px' : '8px';
              let tate = H < 330 || W < 300 ? '3px' : '5px';
              if (kousei && ima === 'businessStart') tate = '3px';
              const shu =
                kousei && ima === 'idle' ? mieru('#btnMain,.btn-main-idle-portrait')[0] : null;
              if (shu) {
                tate = '2px';
                if (yoko) {
                  hidari = shu.left + 'px';
                  migi = 'max(8px, env(safe-area-inset-right))'; // 釦の幅だと橙が3行になり画面の下へ出る
                }
              }
              kaku(e, 'left', hidari);
              kaku(e, 'right', migi);
              kaku(e, 'bottom', 'auto');
              kaku(e, 'width', 'auto');
              kaku(e, 'maxWidth', 'none');
              kaku(e, 'transform', 'none');
              kaku(e, 'boxSizing', 'border-box');
              kaku(e, 'textAlign', 'center');
              kaku(e, 'whiteSpace', 'normal');
              kaku(e, 'borderRadius', '8px');
              if (e.id !== 'sensorRestoreBanner') {
                kaku(e, 'fontSize', '13px');
                kaku(e, 'lineHeight', '16px');
                kaku(e, 'letterSpacing', '0px');
                kaku(e, 'padding', tate + ' 8px');
              }
              let h = e.getBoundingClientRect().height;
              let t;
              // 背の低い横（568x320）は釦の下に入りきらない＝すぐ上の空きへ。そこも狭ければ左下へ
              const ireru = !(shu && yoko && shu.bottom + 4 + h > H);
              const ueAki =
                !ireru &&
                mieru('.btn-business-end-landscape-idle').every(function (b) {
                  return b.bottom + 4 <= shu.top - 4 - h;
                });
              const hairanai = !ireru && !ueAki;
              if (hairanai) {
                kaku(e, 'left', 'max(8px, env(safe-area-inset-left))');
                kaku(e, 'right', W * 0.38 + 'px');
                h = e.getBoundingClientRect().height;
              }
              if (hairanai) {
                t = H - 4 - h;
              } else if (ueAki) {
                t = shu.top - 4 - h;
              } else if (shu) {
                t = shu.bottom + 4; // 較正の帯（橙・赤）＝代行開始の釦の少し下（司さん）
              } else if (!mado && shita !== null && okuru) {
                t = shita - h;
                shita = t - 2;
              } else if (kousei && ima === 'businessStart') {
                // 業務開始＝日時の字と案内の札の間（1行ぶん空いている）。OBDの帯が出ても動かない
                const d = mieru('#screenBusinessStart .dateTimeLine')[0];
                let okutta = 0; // 画面を送っても帯は付いて行かない
                let p = document.getElementById('screenBusinessStart');
                for (; p; p = p.parentElement) okutta += p.scrollTop;
                t = d ? Math.max(ue, d.bottom + okutta + 7 - h / 2) : ue;
              } else {
                t = ue;
                ue += h + 2;
              }
              kaku(e, 'top', Math.round(t) + 'px');
            });
            // 短い知らせの席（P5b-1）。帯の席は上で決まった後＝帯も余白も動かさない
            let kirime = null;
            if (kieru) {
              const maeNi = mado || mieru('#ochiMado,.spa-overlay').length > 0; // 窓・設定が開いている
              const hidariRetsu = yoko && !maeNi && ima !== 'businessStart'; // 横は左の列（右は釦の列）
              kaku(kieru, 'left', 'max(8px, env(safe-area-inset-left))');
              kaku(
                kieru,
                'right',
                hidariRetsu ? W * 0.38 + 'px' : 'max(8px, env(safe-area-inset-right))'
              );
              const takasaT = kieru.getBoundingClientRect().height;
              const tT =
                !maeNi && okuru && shitaMoto !== null
                  ? Math.max(ab.bottom, shitaMoto - takasaT)
                  : ab.bottom;
              kaku(kieru, 'top', Math.round(tT) + 'px');
              if (!maeNi && shitaMoto !== null) kirime = Math.round(tT);
            }
            yohaku(ima, okuru && shita !== shitaMoto ? shita : null);
            kiru(ima, kirime);
            semai(yoko && ima === 'driving' && shitaMoto - shita > 60);
          } catch (_e) {
            /* 置き場所だけ・帯は出たまま。距離と料金には触らない */
          }
        };
        window.addEventListener('resize', window._obiOku);
        // 知らせが薄れて消え切った所で、切った絵を戻す（来なくても 0.5秒ごとの見直しで戻る）
        document.addEventListener('transitionend', function (ev) {
          if (ev.target.id === 'toast') window._obiOku();
        });
        // 窓を開け閉めした押しの中で置き直す（500ms 待つと、帯が追加料金の釦の上に残り、次の押しを取る）
        document.addEventListener('click', window._obiOku);
        document.addEventListener(
          'click',
          function () {
            window.requestAnimationFrame(window._obiOku); // 途中で止められた押し・後から開く窓
          },
          true
        );
        setInterval(window._obiOku, 500);
      })();

      function showScreen(name) {
        window.__dkScreen = name; // J4c v2 要件2：今の 画面の 名（読む だけ）
        // 閉じた「戻せませんでした」の空いた席は、画面が替わる時に詰める
        const tojita = document.querySelector('#modosenaiShirase.tojite');
        if (tojita && tojita.dataset.gamen !== name) _modosenaiShiraseWoKesu();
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
        window._obiOku();
      }
