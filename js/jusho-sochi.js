// ============================================================
// 住所の 町を 端末で 決める 置き場の 芯（J3c-b1・2026-12-20）
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11a_2026-12-20.md（要件1・2）
//   ★J3c-b1 では どこからも 読まない（index.html・sw.js・data-registry に 載せない）＝客の 動きは 変わらない★（繋ぐのは J4）
//
// prepare(p, buf, io)＝県 p の タイル 全部を 確かめて ほどく（async）。葉の 番号を 数えるのは ここだけ
//   → {ok:true, p, h, leaf:Map(葉の番号→ほどいた 塊)} か {ok:false, why:'hdr'|'pref'|'sha'|'inflate'|'throw'}
//   葉 1枚でも 欠け・sha 違い・ほどけない → 県 丸ごと ok:false（一部だけ 使う 事は 無い）
// answer(sp, ready)＝同期・await 無し・読み書き 無し。ready＝{gi, prep:{県: prepare の 答え}}
//   → {ok:false, why:'not-ready'|'unusable'|'leaf'|'throw'}（この 順で 見る）
//   → {ok:true, town}：town＝shown(decide)（"M:" は 外した 字）か null。null と ok:false は 呼ぶ 側で 同じ＝今の 本番の 道
// 外の 物は 引数で だけ 受ける（TL＝JushoTile・J＝JushoKotae・io＝{inflate, sha256}）
// ============================================================
/* global module, require */
(function (root, factory) {
  'use strict';
  let api;
  if (typeof module !== 'undefined' && module.exports) {
    api = factory(require('./jusho-tile.js'), require('./jusho-kotae.js'));
    module.exports = api;
  } else {
    api = factory(root.JushoTile, root.JushoKotae);
    root.JushoSochi = api;
  }
  api.__src = factory.toString();
})(typeof self !== 'undefined' ? self : this, function (TL, J) {
  'use strict';

  if (!TL || typeof TL.parseHeader !== 'function')
    throw new Error('jusho-sochi: jusho-tile.js が 無い');
  if (!J || typeof J.decide !== 'function') throw new Error('jusho-sochi: jusho-kotae.js が 無い');

  const same = function (u) {
    return u;
  };

  function bad(why) {
    return { ok: false, why: why };
  }

  // 要件1：県 p の タイル 全部を 確かめて ほどく
  async function prepare(p, buf, io) {
    try {
      const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      const h = TL.parseHeader(b);
      if (!h) return bad('hdr');
      if (h.pref !== p) return bad('pref');
      const leaf = new Map();
      for (let li = 0; li < h.leaves.length; li++) {
        const L = h.leaves[li];
        const s = h.base + L[5];
        const e = s + L[6];
        if (e > b.length) return bad('sha');
        const slice = b.subarray(s, e);
        if ((await io.sha256(slice)) !== L[7]) return bad('sha');
        let raw;
        try {
          raw = await io.inflate(slice);
        } catch (er) {
          return bad('inflate');
        }
        if (!(raw instanceof Uint8Array)) return bad('inflate');
        leaf.set(li, raw);
      }
      return { ok: true, p: p, h: h, leaf: leaf, dec: new Map() };
    } catch (er) {
      return bad('throw');
    }
  }

  // sp（stopPoint の 物）→ q（1e-5 度の 整数）。ここ 1か所だけ
  function qOf(sp) {
    if (!sp || !Number.isFinite(sp.lat) || !Number.isFinite(sp.lng)) return null;
    return { la: Math.round(sp.lat * 1e5), lo: Math.round(sp.lng * 1e5) };
  }

  // ほどいた 葉 → 点の 列（同じ 葉は 1回だけ 解く）。読めない → null
  function ptsOf(pr, li) {
    if (pr.dec && pr.dec.has(li)) return pr.dec.get(li);
    const raw = pr.leaf.get(li);
    if (!raw) return null;
    const d = TL.decodeLeaf(pr.h, li, raw, same);
    if (!d) return null;
    const v = [];
    for (let i = 0; i < d.la.length; i++)
      v.push({ la: d.la[i], lo: d.lo[i], t: pr.h.towns[d.t[i]] });
    if (pr.dec) pr.dec.set(li, v);
    return v;
  }

  // 候補の 点。順は 決まり：要る 県が 揃うか → 使えるか（tenSha256）→ 葉 → 解く
  //   → {ok:true, pts} か {ok:false, why}（一部だけの 列は 返さない）
  function candsOf(gi, prep, q) {
    const ps = TL.need(gi, q);
    for (let k = 0; k < ps.length; k++) {
      const pr = prep && prep[ps[k]];
      if (!pr || pr.ok !== true) return bad('not-ready');
    }
    const hdrs = {};
    for (let k = 0; k < ps.length; k++) hdrs[ps[k]] = prep[ps[k]].h;
    if (!TL.usable(gi, q, hdrs)) return bad('unusable');
    const pts = [];
    for (let k = 0; k < ps.length; k++) {
      const pr = prep[ps[k]];
      const lis = TL.leavesFor(pr.h, q);
      for (let j = 0; j < lis.length; j++) {
        const v = ptsOf(pr, lis[j]);
        if (!v) return bad('leaf');
        for (let i = 0; i < v.length; i++) pts.push(v[i]);
      }
    }
    return { ok: true, pts: pts };
  }

  // 要件2：同期・読み書き 無し
  function answer(sp, ready) {
    try {
      if (!ready || !ready.gi || !ready.prep) return bad('not-ready');
      const q = qOf(sp);
      if (!q) return { ok: true, town: null };
      const c = candsOf(ready.gi, ready.prep, q);
      if (!c.ok) return c;
      const di = J.decide(q, c.pts);
      return { ok: true, town: di ? TL.shown(di.t) : null };
    } catch (er) {
      return bad('throw');
    }
  }

  // 要る 県（G3 が 読む 順を 決める 時も ここを 通す）
  function need(gi, q) {
    return TL.need(gi, q);
  }

  return { v: 1, prepare: prepare, answer: answer, candsOf: candsOf, qOf: qOf, need: need };
});
