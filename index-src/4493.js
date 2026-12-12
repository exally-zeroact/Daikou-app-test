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
        function all() {
          var vs = Array.prototype.slice.call(
            document.querySelectorAll('.stat-card-large .stat-value')
          );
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
        function start() {
          var vals = document.querySelectorAll('.stat-card-large .stat-value');
          if (!vals.length) return;
          if (window.MutationObserver) {
            vals.forEach(function (v) {
              new MutationObserver(function () {
                all();
              }).observe(v, { childList: true, subtree: true, characterData: true });
            });
          }
          var box = document.querySelector('.stats-dashboard');
          if (window.ResizeObserver && box) new ResizeObserver(all).observe(box);
          window.addEventListener('resize', all);
          all();
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
      })();
