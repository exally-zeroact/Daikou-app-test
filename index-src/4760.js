      // ★2026-12-24 URIAGE-KAKUSU★ 本日売上は 基本 隠す。
      // ★2026-12-25 URIAGE-TAP★ 司さん「「タップで表示」にして見れるようにしてそのあとどこでも触ったらまた隠れるように」「見れるのは本日の売上のボタンだけ」
      //   出すのは この札だけ。出ている 間は 画面の どこに 触れても 隠れる（触りは 止めない＝釦は いつも通り 1回で 動く）。
      //   空車の 画面が 消えた 時（代行開始・業務終了）・履歴や 設定を 開いた 時・アプリを 離れた 時は 隠れた 形に 戻す。
      //   数には 触らない（書く 所は updateBusinessDashboard の まま）。
      (function () {
        'use strict';
        var fuda = document.getElementById('uriageFuda');
        var ten = document.getElementById('uriageTen');
        var idle = document.getElementById('screenIdle');
        if (!fuda || !ten || !idle) return;
        function kaeru(miseru) {
          if (fuda.classList.contains('miseru') === miseru) return;
          fuda.classList.toggle('miseru', miseru);
          ten.textContent = miseru ? '' : 'タップで表示'; // 字が 変わる＝下の 字の 大きさ合わせも 走る
          if (miseru) fuda.removeAttribute('aria-label');
          else fuda.setAttribute('aria-label', '本日売上を見る');
        }
        function osu() {
          kaeru(!fuda.classList.contains('miseru'));
        }
        // 触れた 所で 隠す。札の 上で 隠した 時は、その 同じ 1回の click で また 出さない。
        var imaKakushita = false;
        window.addEventListener(
          'pointerdown',
          function () {
            imaKakushita = fuda.classList.contains('miseru');
            kaeru(false);
          },
          true
        );
        window.addEventListener(
          'pointercancel', // 画面を 送った 時は click が 来ない
          function () {
            imaKakushita = false;
          },
          true
        );
        window.addEventListener(
          'click',
          function (e) {
            if (fuda.contains(e.target)) return;
            imaKakushita = false;
            kaeru(false); // 読み上げの 操作など pointerdown の 無い 押し
          },
          true
        );
        fuda.addEventListener('click', function () {
          if (imaKakushita) imaKakushita = false;
          else osu();
        });
        fuda.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (!e.repeat) osu();
        });
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) kaeru(false);
        });
        if (window.MutationObserver) {
          new MutationObserver(function () {
            if (idle.style.display === 'none') kaeru(false);
          }).observe(idle, { attributes: true, attributeFilter: ['style'] });
          var mado = new MutationObserver(function (ms) {
            if (
              ms.some(function (m) {
                return m.target.classList.contains('show');
              })
            )
              kaeru(false);
          });
          document.querySelectorAll('.spa-overlay').forEach(function (o) {
            mado.observe(o, { attributes: true, attributeFilter: ['class'] });
          });
        }
      })();

      // ★2026-12-12 N3/N4★ ホームの札の数字が 札の幅を超えた時だけ 1px ずつ縮め、4つを一番小さい大きさに揃える（最小12px）。
      //   数字を書き換える所は 4か所に在る（3340/3360/3380/3420）＝そこは触らず 中身の変化を見張る。
      (function () {
        'use strict';
        function fit(v) {
          v.style.removeProperty('font-size');
          if (!v.clientWidth) return;
          var fs = parseFloat(getComputedStyle(v).fontSize) || 30;
          var n = 0;
          while (v.scrollWidth > v.clientWidth + 1 && fs > 12 && n++ < 40) {
            fs -= 1;
            v.style.setProperty('font-size', fs + 'px', 'important');
          }
        }
        // ★12-12 コンサル★ 4つの札の数は 同じ字の大きさ（一番小さい物に揃える）
        // ★12-12 N3/N4 残り★ 走行画面の［現在料金］［走行距離］も 同じ形で縮める（2つを揃える・別の組）
        var GROUPS = [
          ['.stat-card-large .stat-value', '.stats-dashboard'],
          ['.driving-grid > .meter-card .meter-value', '.driving-grid'],
        ];
        function all1(sel) {
          var vs = Array.prototype.slice.call(document.querySelectorAll(sel));
          vs.forEach(fit);
          var min = 0;
          vs.forEach(function (v) {
            if (!v.clientWidth) return;
            var f = parseFloat(getComputedStyle(v).fontSize) || 0;
            if (f && (!min || f < min)) min = f;
          });
          if (!min) return;
          vs.forEach(function (v) {
            if (v.clientWidth) v.style.setProperty('font-size', min + 'px', 'important');
          });
        }
        function all() {
          GROUPS.forEach(function (g) {
            all1(g[0]);
          });
        }
        function start() {
          GROUPS.forEach(function (g) {
            var vals = document.querySelectorAll(g[0]);
            if (!vals.length) return;
            var run = function () {
              all1(g[0]);
            };
            if (window.MutationObserver) {
              vals.forEach(function (v) {
                new MutationObserver(run).observe(v, {
                  childList: true,
                  subtree: true,
                  characterData: true,
                });
              });
            }
            var box = document.querySelector(g[1]);
            if (window.ResizeObserver && box) new ResizeObserver(run).observe(box);
          });
          window.addEventListener('resize', all);
          all();
          // 数字の字体は後から届く事がある＝届く前の幅で決めた大きさが残るので、届いたら数え直す
          if (document.fonts && document.fonts.load) {
            Promise.all([
              document.fonts.load('700 20px "DK Suji"', '0'),
              document.fonts.load('900 20px "DK Suji"', '0'),
            ]).then(all, all);
          }
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
      })();
