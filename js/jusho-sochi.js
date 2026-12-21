// ============================================================
// 住所の 町を 端末で 決める 置き場の 芯（J3c-b1・2026-12-20 ／ J4b1 v4・2026-12-21 で 端末の 道に）
//   定め＝C:/Users/zeroa/reports/daikome_j4b1_v4_2026-12-21.md（要件2〜4・7）
//   確かめと 選びは 全部 ここ（RUN の 部品）。繋ぎ（jusho-tsunagu）は バイトを 運ぶ だけ
//
// newReady(set, gen)＝空の ready {set, gen, gi:null, prep:{}}（一式が 変わる・off＝新しい gen で 作り直す）
// prepGi(u8, wantSha, io, tag)＝kaku.bin（詰めた 在り表）の バイト（sha は 中で 見る）→ {ok, kind:'gi', gi, set, gen}
// prepHdr(p, u8, want{sha,len}, io, tag)＝タイルの 頭 [0,len) → {ok, kind:'hdr', p, h, leaf:Map, len, set, gen}
// addLeaf(pr, li, u8, io)＝葉 li の 塊（sha＝L[7]・ほどく・decodeLeaf）→ {ok, kind:'leaf', p, li, d, bytes, set, gen}
// accept(ready, r)＝set と gen が 今の ready と 同じ 時だけ 入れる（違う＝捨てる・false）
// dropLeaf(ready, p, li)・resident(ready)＝頭の len＋葉の 型付き 配列の バイト（上限 CAP は 繋ぎ 側＝fit）
// answer(sp, ready)＝同期・await 無し・読み書き 無し
//   → {ok:false, why:'not-ready'|'unusable'|'throw'}／{ok:true, town}（town＝shown(decide) か null）
//   要る 県・要る 葉が 1枚でも 無い・set が 違う → not-ready（一部だけで 答えない）＝今の 本番の 道
// why（J4b2 の jusho-why と 同じ 字）：kaku・hdr・sha・inflate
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

  function bad(why) {
    return { ok: false, why: why };
  }
  const isInt = Number.isInteger;
  const CAP = 8 * 1024 * 1024;

  function u8Of(buf) {
    return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  }
  function tagOk(tag) {
    return !!tag && typeof tag.set === 'string' && tag.set !== '' && isInt(tag.gen);
  }

  function newReady(set, gen) {
    return { set: set, gen: gen, gi: null, prep: {} };
  }

  // 要件2：在り表（sha を 見てから バイトで 読む）
  async function prepGi(buf, wantSha, io, tag) {
    try {
      if (!tagOk(tag)) return bad('kaku');
      const b = u8Of(buf);
      if ((await io.sha256(b)) !== wantSha) return bad('kaku');
      const gi = TL.giBin(b);
      if (!gi) return bad('kaku');
      return { ok: true, kind: 'gi', gi: gi, set: tag.set, gen: tag.gen };
    } catch (er) {
      return bad('kaku');
    }
  }

  // 要件3：県 p の 頭（Range [0,len) の バイト）。長さ・sha・hdrEnd・形・県 を 全部 見る
  async function prepHdr(p, buf, want, io, tag) {
    try {
      if (!tagOk(tag) || !want || !isInt(want.len) || typeof want.sha !== 'string')
        return bad('hdr');
      const b = u8Of(buf);
      if (b.length !== want.len) return bad('hdr');
      if (TL.hdrEnd(b.subarray(0, 12)) !== want.len) return bad('hdr');
      if ((await io.sha256(b)) !== want.sha) return bad('hdr');
      const h = TL.parseHeader(b);
      if (!h || h.pref !== p || h.base !== want.len) return bad('hdr');
      return {
        ok: true,
        kind: 'hdr',
        p: p,
        h: h,
        leaf: new Map(),
        len: want.len,
        set: tag.set,
        gen: tag.gen,
      };
    } catch (er) {
      return bad('hdr');
    }
  }

  // 要件3：葉 li の 塊（Range の バイト）。sha＝L[7]・ほどく・decodeLeaf（型付き 配列の まま 持つ）
  async function addLeaf(pr, li, buf, io) {
    try {
      if (!pr || pr.ok !== true || pr.kind !== 'hdr') return bad('sha');
      const L = isInt(li) && li >= 0 && li < pr.h.leaves.length ? pr.h.leaves[li] : null;
      if (!L) return bad('sha');
      const b = u8Of(buf);
      if (b.length !== L[6]) return bad('sha');
      if ((await io.sha256(b)) !== L[7]) return bad('sha');
      let raw;
      try {
        raw = await io.inflate(b);
      } catch (er) {
        return bad('inflate');
      }
      if (!(raw instanceof Uint8Array)) return bad('inflate');
      const d = TL.decodeLeaf(pr.h, li, raw, same);
      if (!d) return bad('inflate');
      return {
        ok: true,
        kind: 'leaf',
        p: pr.p,
        li: li,
        d: d,
        bytes: d.la.byteLength + d.lo.byteLength + d.t.byteLength,
        set: pr.set,
        gen: pr.gen,
      };
    } catch (er) {
      return bad('throw');
    }
  }
  const same = function (u) {
    return u;
  };

  // 要件4：set と gen が 今の ready と 同じ 時だけ 入れる（古い 一式・古い gen の 遅れて 来た 答えは 捨てる）
  function accept(ready, r) {
    if (!ready || !r || r.ok !== true) return false;
    if (r.set !== ready.set || r.gen !== ready.gen) return false;
    if (r.kind === 'gi') {
      ready.gi = r;
      return true;
    }
    if (r.kind === 'hdr') {
      ready.prep[r.p] = r;
      return true;
    }
    if (r.kind === 'leaf') {
      const pr = ready.prep[r.p];
      if (!pr || pr.set !== r.set || pr.gen !== r.gen) return false;
      pr.leaf.set(r.li, r.d);
      return true;
    }
    return false;
  }

  function dropLeaf(ready, p, li) {
    const pr = ready && ready.prep && ready.prep[p];
    if (pr && pr.leaf) pr.leaf.delete(li);
  }

  // 要件3（opt5）：持って いる バイト＝頭の len ＋ 葉の 型付き 配列
  function resident(ready) {
    let n = 0;
    if (!ready || !ready.prep) return 0;
    for (const p of Object.keys(ready.prep)) {
      const pr = ready.prep[p];
      n += pr.len || 0;
      pr.leaf.forEach(function (d) {
        n += d.la.byteLength + d.lo.byteLength + d.t.byteLength;
      });
    }
    return n;
  }

  // 要件7：CAP は ready の 持ち方（繋ぎ 側）だけ。q から 遠い 葉から 落とす（keep の 葉は 落とさない）
  function fit(ready, q, cap, keep) {
    const lim = isInt(cap) ? cap : CAP;
    let n = resident(ready);
    if (n <= lim) return n;
    const all = [];
    for (const p of Object.keys(ready.prep)) {
      const pr = ready.prep[p];
      pr.leaf.forEach(function (d, li) {
        if (keep && keep.has(p + ':' + li)) return;
        const L = pr.h.leaves[li];
        const cla = (L[0] + L[1]) / 2 - q.la;
        const clo = (L[2] + L[3]) / 2 - q.lo;
        all.push({
          p: p,
          li: li,
          far: cla * cla + clo * clo,
          b: d.la.byteLength + d.lo.byteLength + d.t.byteLength,
        });
      });
    }
    all.sort(function (x, y) {
      return y.far - x.far || (x.p < y.p ? -1 : x.p > y.p ? 1 : x.li - y.li);
    });
    for (let i = 0; i < all.length && n > lim; i++) {
      ready.prep[all[i].p].leaf.delete(all[i].li);
      n -= all[i].b;
    }
    return n;
  }

  // sp（stopPoint の 物）→ q（1e-5 度の 整数）。ここ 1か所だけ
  function qOf(sp) {
    if (!sp || !Number.isFinite(sp.lat) || !Number.isFinite(sp.lng)) return null;
    return { la: Math.round(sp.lat * 1e5), lo: Math.round(sp.lng * 1e5) };
  }

  // 要る 物が 揃って いるか（揃わない＝not-ready）→ {ok:true, B, ps} か bad
  function readyFor(ready, q) {
    if (!ready || !ready.gi || ready.gi.set !== ready.set || ready.gi.gen !== ready.gen)
      return bad('not-ready');
    const B = TL.boxOf(q);
    const ps = TL.needBox(ready.gi.gi, B);
    for (let k = 0; k < ps.length; k++) {
      const pr = ready.prep[ps[k]];
      if (!pr || pr.ok !== true || pr.set !== ready.set || pr.gen !== ready.gen)
        return bad('not-ready');
    }
    return { ok: true, B: B, ps: ps };
  }

  // 候補の 点。順は 決まり：要る 県が 揃うか → 使えるか（tenSha256）→ 要る 葉が 全部 在るか → 箱の 中の 点だけ
  //   all＝箱で 篩わない（G3 が 篩う／篩わないで 同じ 答えかを 数える 時だけ）
  function candsOf(ready, q, all) {
    const rf = readyFor(ready, q);
    if (!rf.ok) return rf;
    const B = rf.B;
    const ps = rf.ps;
    const hdrs = {};
    for (let k = 0; k < ps.length; k++) hdrs[ps[k]] = ready.prep[ps[k]].h;
    if (!TL.usable(ready.gi.gi, q, hdrs)) return bad('unusable');
    const lists = [];
    for (let k = 0; k < ps.length; k++) {
      const pr = ready.prep[ps[k]];
      const lis = TL.leavesBox(pr.h, B);
      for (let j = 0; j < lis.length; j++) {
        const d = pr.leaf.get(lis[j]);
        if (!d) return bad('not-ready');
        lists.push([pr, d]);
      }
    }
    const pts = [];
    for (let j = 0; j < lists.length; j++) {
      const towns = lists[j][0].h.towns;
      const d = lists[j][1];
      for (let i = 0; i < d.la.length; i++) {
        const la = d.la[i];
        const lo = d.lo[i];
        if (!all && (la < B[0] || la > B[1] || lo < B[2] || lo > B[3])) continue;
        pts.push({ la: la, lo: lo, t: towns[d.t[i]] });
      }
    }
    return { ok: true, pts: pts };
  }

  // 要件3：同期・読み書き 無し
  function answer(sp, ready) {
    try {
      if (!ready || !ready.gi || !ready.prep) return bad('not-ready');
      const q = qOf(sp);
      if (!q) return { ok: true, town: null };
      const c = candsOf(ready, q);
      if (!c.ok) return c;
      const di = J.decide(q, c.pts);
      return { ok: true, town: di ? TL.shown(di.t) : null };
    } catch (er) {
      return bad('throw');
    }
  }

  // 要る 県（G3 が 読む 順を 決める 時も ここを 通す）。gi＝TL の 引きの 表
  function need(gi, q) {
    return TL.need(gi, q);
  }

  return {
    v: 2,
    CAP: CAP,
    newReady: newReady,
    prepGi: prepGi,
    prepHdr: prepHdr,
    addLeaf: addLeaf,
    accept: accept,
    dropLeaf: dropLeaf,
    resident: resident,
    fit: fit,
    answer: answer,
    candsOf: candsOf,
    qOf: qOf,
    need: need,
  };
});
