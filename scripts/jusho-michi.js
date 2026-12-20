// ============================================================
// 端末の 道で ready を 作る（J4b1 v4 要件5・2026-12-21）
//   定め＝C:/Users/zeroa/reports/daikome_j4b1_v4_2026-12-21.md
//   G3（jusho-g3-kensa）と parity-points が 使う。端末と 同じ 順・同じ 切り方：
//     kaku の バイト → prepGi（sha）
//     県ごと：先頭 12 → TL.hdrEnd → [0,len) を 切る（Range と 同じ）→ want={sha, len} → prepHdr
//     葉ごと：TL.leafRange の [始め,長さ] で 切る（Range と 同じ）→ addLeaf
//     全部 accept（set・gen が 合う 物だけ）
//   上限（CAP）は かけない（要件7：G3 は 全部の 葉を 持つ）
//   1つでも 読めない → {ok:false, why, p, li}（呼ぶ 側が 測れない に する）
// ============================================================
'use strict';

async function loadAll(S, TL, io, tag, kakuBuf, kakuSha, tiles) {
  if (!S || typeof S.prepGi !== 'function' || typeof S.prepHdr !== 'function')
    return { ok: false, why: 'no-sochi' };
  const ready = S.newReady(tag.set, tag.gen);
  const g = await S.prepGi(kakuBuf, kakuSha, io, tag);
  if (!g.ok) return { ok: false, why: g.why };
  if (!S.accept(ready, g)) return { ok: false, why: 'accept' };
  for (const p of Object.keys(tiles)) {
    const buf = tiles[p] instanceof Uint8Array ? tiles[p] : new Uint8Array(tiles[p]);
    const len = TL.hdrEnd(buf.subarray(0, 12));
    if (len == null) return { ok: false, why: 'hdr', p };
    const head = buf.subarray(0, len);
    const want = { sha: await io.sha256(head), len };
    const pr = await S.prepHdr(p, head, want, io, tag);
    if (!pr.ok) return { ok: false, why: pr.why, p };
    if (!S.accept(ready, pr)) return { ok: false, why: 'accept', p };
    for (let li = 0; li < pr.h.leaves.length; li++) {
      const rg = TL.leafRange(pr.h, li);
      if (!rg || rg[0] + rg[1] > buf.length) return { ok: false, why: 'sha', p, li };
      const r = await S.addLeaf(pr, li, buf.subarray(rg[0], rg[0] + rg[1]), io);
      if (!r.ok) return { ok: false, why: r.why, p, li };
      if (!S.accept(ready, r)) return { ok: false, why: 'accept', p, li };
    }
  }
  return { ok: true, ready };
}

module.exports = { loadAll };
