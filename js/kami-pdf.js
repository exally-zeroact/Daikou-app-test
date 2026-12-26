'use strict';
// ============================================================
// ★★紙（A4）を PDF に して 出す — ★どの画面からも 同じ この1本★★★ 2026-09-25
//
//   ★司さん★「集計全部を 代行請求書や Castally のように 月で選んだら
//             項目別で その場で A4サイズPDFで 見せれるようにしろ」
//
//   ★なぜ 自前で PDF を 組むか（司さん 2026-08-05 決定・蒸し返さない）★
//     `window.print()` だと ★紙の 下に URL・日付・ページ番号が 必ず 出て 消せない★。
//     `@page{margin:0}` でも CSS でも 消えない（iPhone も PC も）。
//     ⇒ ★自分で A4 を 組んで PDF に する★＝足跡が 出ない。
//     ⇒ ★新しい 窓を 開かない★（開くと 戻れない）。blob を 新しいタブで 開く。
//
//   ★★作り方を 変えた★★ 2026-09-26（司さん「なんで完成形があるのに確かめてやらんのど」）
//     ★前★ html2canvas で ★絵にして★ jsPDF に 貼っていた。
//        実測（2026-09-25）… 1枚 224,518〜567,182B／給料の日ごと 2枚で 1,134,363B
//        司さんの 線「ええとこ200kBぐらい」を ★9種 全部 超えていた★。
//        絵なので ★字を 選べない・探せない★し、拡大すると ぼける。
//     ★今★ 代行請求書・Rakually と 同じ★pdf-lib で 本物の 字を 描く★
//        ＋ lib/font-slim.js で 字体を 軽くする（道具は 4repo と 同じバイト）
//        ⇒ js/kami-egaku.js。この 1本は ★段取りだけ★ を 持つ。
//
//   ★寸法（給料画面 kyuryo.html で 実証済みの 数字を そのまま）★
//     1px = 0.75pt。★板の 12px = 紙の 9pt★ だから 板では 13px 以上を 使う。
//       A4縦 … 595×842pt ＝ 板 794×1123px
//       A4横 … 842×595pt ＝ 板 1123×794px
//
//   ★見張り★ tests/unit/kami-pdf.test.js ・ tests/e2e/kami-pdf-dasu.spec.js
// ============================================================

(function (global) {
  const PX2PT = 0.75;
  const A4 = {
    tate: { w: 595, h: 842, bw: 794, bh: 1123, muki: 'portrait' },
    yoko: { w: 842, h: 595, bw: 1123, bh: 794, muki: 'landscape' },
  };

  // ★字体や 道具が 返らない 時の 時間切れ★（給料画面と 同じ 30秒）
  const MACHI_MS = 30000;

  function _matsu(p, ms, na) {
    return new Promise(function (ok, ng) {
      const t = setTimeout(function () {
        ng(new Error(na + ' が ' + Math.round(ms / 1000) + '秒で 返りませんでした'));
      }, ms);
      p.then(
        function (v) {
          clearTimeout(t);
          ok(v);
        },
        function (e) {
          clearTimeout(t);
          ng(e);
        }
      );
    });
  }

  let _egaku = null;

  // ★描く 1本を 読む★（押した 時だけ）
  function yomu() {
    if (_egaku) return _egaku;
    _egaku = new Promise(function (ok, ng) {
      if (global.KamiEgaku) return ok(global.KamiEgaku);
      const el = document.createElement('script');
      el.src = 'js/kami-egaku.js';
      el.onload = function () {
        global.KamiEgaku ? ok(global.KamiEgaku) : ng(new Error('js/kami-egaku.js'));
      };
      el.onerror = function () {
        ng(new Error('js/kami-egaku.js'));
      };
      document.head.appendChild(el);
    })
      .then(function (E) {
        return E.yomu().then(function () {
          return E;
        });
      })
      .catch(function (e) {
        _egaku = null; // ★失敗は 次に 押した時に 取り直す★
        throw e;
      });
    return _egaku;
  }

  // ============================================================
  // ★出す★ itas … [{ el: 板のdiv, muki: 'tate'|'yoko' }, …]
  //   ★何枚でも 1つの PDF★（複数人＝複数ページ／給料画面と 同じ 決まり）
  // ============================================================
  //   opt.kai＝押した 時の PdfOkuru.kesu() の 数（js/pdf-okuru.js・間に 選び直したら 送らない）
  //   ★時間切れは 作る 所だけ★（渡す＝共有の 画面の 待ちは 包まない・設計前 対立役 止1 2026-11-06）
  // ★作り終えるまでの 時間切れ★（dekita が 呼ばれたら 止める＝共有の 画面の 待ちは 数えない）
  function _matsuDekita(hajimeru, ms) {
    let tid = null;
    return new Promise(function (ok, ng) {
      tid = setTimeout(function () {
        ng(new Error('PDF が ' + Math.round(ms / 1000) + '秒で 返りませんでした'));
      }, ms);
      hajimeru(function () {
        clearTimeout(tid);
      }).then(
        function (v) {
          clearTimeout(tid);
          ok(v);
        },
        function (e) {
          clearTimeout(tid);
          ng(e);
        }
      );
    });
  }
  function dasu(itas, namae, opt) {
    itas = [].concat(itas || []);
    if (!itas.length) return Promise.reject(new Error('出す 紙が ありません'));
    //   道具の 読み込みは ここで・作る 所は dasu の machi で（給料の 画面の 明細と 同じ 道＝e2e kami-pdf-okuru ⑤ が 両方を 見る）
    return _matsu(yomu(), MACHI_MS, 'PDF').then(function (E) {
      return _matsuDekita(function (dekita) {
        // 呼ぶ 側の opt.dekita も 呼ぶ（売上表の PDF の 釦を 戻す・2026-12-27 J8a）＝渡さない 画面は 前と 同じ
        const ato = function () {
          dekita();
          if (opt && typeof opt.dekita === 'function') {
            try {
              opt.dekita();
            } catch (_) {
              /* 釦を 戻せなくても PDF は 渡す */
            }
          }
        };
        return E.dasu(itas, namae, A4, Object.assign({}, opt, { dekita: ato }));
      }, MACHI_MS);
    });
  }

  // ★紙を 入れた 後に 箱の 幅が 縮んだら 縮め直す★ 2026-10-21（事務所の 給料画面 kamiMadoNuru と 同じ 穴）
  //   紙を 入れる 前に 幅を 測る＝PC で 紙を 入れた 後に 縦の 巻き棒が 出て 幅が 縮む（resize は 起きない）
  //   ＝800px で 売上表・月次集計の 紙の 右が 14px 切れた（測った）
  //   縮める 向きだけ（広げると 巻き棒が 消えて また 出る＝描き直しが 回り続ける）。広がった 時は 各 画面の resize の 描き直しに 任せる
  //   ★残る 隙間★ ページが 一時だけ 伸びて 戻る（巻き棒が 出て 消える）と、紙は 縮めた まま 右に 約15px の 隙間が 残る
  //   （窓の 大きさを 変えるか 月・紙を 選び直すと 戻る。切れは しない・対立役が 48形で 測った）
  function chijimeru(mado) {
    const haba2 = mado.clientWidth;
    if (!haba2) return;
    Array.prototype.forEach.call(mado.querySelectorAll('.kami-mise-waku'), function (w) {
      const bw = Number(w.getAttribute('data-bw')) || 0;
      const bh = Number(w.getAttribute('data-bh')) || 0;
      const sc1 = Number(w.getAttribute('data-sc')) || 0;
      if (!bw || !bh || !sc1) return;
      const sc2 = Math.min(1, (haba2 - 2) / bw);
      if (sc2 >= sc1) return;
      w.setAttribute('data-sc', String(sc2));
      w.firstElementChild.style.transform = 'scale(' + sc2 + ')';
      w.style.height = Math.ceil(bh * sc2) + 'px';
    });
  }
  // 見張りの 中で その場で 高さを 変えると「ResizeObserver loop」が window の error に 出る＝次の 絵で 縮める
  const MIHARI =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(function (ents) {
          requestAnimationFrame(function () {
            ents.forEach(function (e) {
              chijimeru(e.target);
            });
          });
        })
      : null;

  // ★★紙を そのまま 画面に 見せる★★ 2026-10-05
  //   司さん「PDFつくっとんやけんそれを見せろや」「見切れてめちゃくちゃな所あるし」
  //   ★PDF に する 紙（{el, muki}）を ★画面の 幅に ぴったり★ 縮めて 並べる★＝PDF と 同じ 見た目。
  //   押すと osu()（＝PDF を 作って 開く）。代行請求書の 請求書ページと 同じ 見せ方。
  //   ★PDF に する 時は 紙を 作り直す★こと（ここで 縮めた 板を dasu に 渡すと 測り直しが ずれる）。
  //   ★★幅は 空に する 前に 測る・高さを 保って 入れ替える★★ 2026-10-23（司さん iPhone の 写真「帯が 途中に 浮く」「上に 空白」）
  //     前は 空に した 後に clientWidth を 読んでいた＝★紙の 無い 短い ページ★で 形が 決まり、巻いた 位置が
  //     その 底へ 詰められた（webkit 390×664 で 下まで 巻いて 作り直す ⇒ 月次集計 394→0・売上表 161→0）。
  //     ⇒ 幅を 先に 測り、作り直す 間は 箱の 高さを 今の まま 保つ（紙を 入れ終えたら 外す）。
  //     描いた 時の 幅は data-haba に 残す＝各 画面の resize は ★幅が 本当に 変わった 時だけ★ 作り直す（kakuHaba）
  function mise(mado, itas, osu) {
    if (!mado) return 0;
    if (MIHARI) MIHARI.unobserve(mado);
    const haba = mado.clientWidth || 360;
    const tamotsu = mado.offsetHeight;
    if (tamotsu) mado.style.minHeight = tamotsu + 'px';
    mado.innerHTML = '';
    itas = [].concat(itas || []);
    itas.forEach(function (x) {
      const s = A4[x.muki === 'yoko' ? 'yoko' : 'tate'];
      const sc = Math.min(1, (haba - 2) / s.bw);
      const el = x.el;
      el.style.position = 'static';
      el.style.left = 'auto';
      el.style.top = 'auto';
      el.style.width = s.bw + 'px';
      el.style.minHeight = s.bh + 'px';
      el.style.background = '#fff';
      el.style.transformOrigin = 'top left';
      el.style.transform = 'scale(' + sc + ')';
      const waku = document.createElement('div');
      waku.className = 'kami-mise-waku';
      waku.setAttribute('data-takasa-soto', '紙の見本'); // 押すと 大きく 見る 紙そのもの＝ボタンの 高さの 外（2026-12-13）
      waku.setAttribute('data-bw', String(s.bw));
      waku.setAttribute('data-bh', String(s.bh));
      waku.setAttribute('data-sc', String(sc));
      waku.style.cssText =
        'height:' +
        Math.ceil(s.bh * sc) +
        'px;overflow:hidden;background:#fff;border:1px solid #dbe3ef;border-radius:10px;margin:0 0 12px;';
      if (typeof osu === 'function') {
        waku.style.cursor = 'pointer';
        waku.title = '押すと PDF で 開きます';
        waku.setAttribute('role', 'button');
        waku.onclick = osu;
      }
      waku.appendChild(el);
      mado.appendChild(waku);
    });
    // 紙を 全部 入れた 後で 測り直す（入れて 出た 巻き棒の 分）＋ 後で ページが 伸びても 見張る
    chijimeru(mado);
    mado.style.minHeight = '';
    mado.setAttribute('data-haba', String(mado.clientWidth));
    if (MIHARI) MIHARI.observe(mado);
    return itas.length;
  }

  // ★幅が 描いた 時から 変わったか★ 2026-10-23（iPhone は 帯の 伸び縮み・板の 開け閉めでも 幅の 同じ resize が 来る）
  //   前は 各 画面が「前の 幅＝0」から 数えたので、最初の resize で 幅が 同じでも 紙を 全部 作り直した
  function habaKawatta(mado) {
    if (!mado) return false;
    const w = mado.clientWidth;
    return !!w && String(w) !== mado.getAttribute('data-haba');
  }

  const api = {
    A4: A4,
    PX2PT: PX2PT,
    MACHI_MS: MACHI_MS,
    yomu: yomu,
    dasu: dasu,
    mise: mise,
    habaKawatta: habaKawatta,
  };
  if (typeof global !== 'undefined') global.KamiPdf = api;
  /* eslint-disable no-undef */
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
