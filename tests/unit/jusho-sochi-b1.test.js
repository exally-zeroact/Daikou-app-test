// ★J3c-b1 端末の 置き場の 芯（jusho-sochi.js・jusho-io.js・RUN）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11a_2026-12-20.md（## Tests）
//   タイルは 試験の 中で 作る 小さい 物（形は js/jusho-tile.js の 頭の 説明の 通り）。期待は 紙から 手で 書いた
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));
const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const S = require(path.join(ROOT, 'js', 'jusho-sochi.js'));
const IO = require(path.join(ROOT, 'js', 'jusho-io.js'));

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const nodeIo = {
  inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
  sha256: async (u) => sha(u),
};

// ---------- 小さい タイルを 作る ----------
function varint(out, v) {
  do {
    let c = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) c |= 128;
    out.push(c);
  } while (v > 0);
}
const zz = (v) => (v >= 0 ? 2 * v : -2 * v - 1);
// leaves＝[[{la,lo,ti}…]…]（葉ごと・町の 番号の 順に 並べる）
function makeTile(pref, towns, leaves, tenSha = 'T' + pref) {
  const blobs = [];
  const L = [];
  let off = 0;
  for (const pts of leaves) {
    const raw = [];
    let pa = 0;
    let po = 0;
    let i = 0;
    while (i < pts.length) {
      let j = i;
      while (j < pts.length && pts[j].ti === pts[i].ti) j++;
      varint(raw, pts[i].ti);
      varint(raw, j - i);
      for (let k = i; k < j; k++) {
        varint(raw, zz(pts[k].la - pa));
        varint(raw, zz(pts[k].lo - po));
        pa = pts[k].la;
        po = pts[k].lo;
      }
      i = j;
    }
    const z = zlib.deflateRawSync(Buffer.from(raw));
    const las = pts.map((p) => p.la);
    const los = pts.map((p) => p.lo);
    L.push([
      Math.min(...las),
      Math.max(...las),
      Math.min(...los),
      Math.max(...los),
      pts.length,
      off,
      z.length,
      sha(z),
    ]);
    blobs.push(z);
    off += z.length;
  }
  const h = Buffer.from(
    JSON.stringify({ v: 1, pref, src: { tenSha256: tenSha }, towns, leaves: L }),
    'utf8'
  );
  const head = Buffer.alloc(12);
  head.write('DKJT', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(h.length, 8);
  return new Uint8Array(Buffer.concat([head, h, ...blobs]));
}

// 県 13：緯度 35.68・経度 139.76 の 辺りに 2つの 葉
const LA = 3568000;
const LO = 13976000;
const TOWNS = ['千代田区丸の内', 'M:千代田区大手町', '千代田区有楽町'];
const LEAVES = [
  [
    { la: LA, lo: LO, ti: 0 },
    { la: LA + 5, lo: LO + 5, ti: 0 },
  ],
  [
    { la: LA + 500, lo: LO + 500, ti: 1 },
    { la: LA + 502, lo: LO + 502, ti: 1 },
  ],
];
const spOf = (la, lo) => ({ lat: la / 1e5, lng: lo / 1e5 });

afterEach(() => vi.restoreAllMocks());

// ---------- J4b1 v4（daikome_j4b1_v4_2026-12-21 ## Tests）：端末の 道（prepGi・prepHdr・addLeaf・accept）----------
const MICHI = require(path.join(ROOT, 'scripts', 'jusho-michi.js'));
const T13 = 'a'.repeat(64);
const GRID3 = {
  v: 1,
  srcs: { 13: T13, 14: 'b'.repeat(64), 19: 'c'.repeat(64) },
  cells: [
    [Math.floor(LA / 1000), Math.floor(LO / 1000), ['13']],
    [Math.floor(LA / 1000) + 1, Math.floor(LO / 1000), ['13', '14', '19']],
  ],
};
const KAKU = new Uint8Array(Buffer.from(JSON.stringify(GRID3)));
const KSHA = sha(KAKU);
const TAG = { set: KSHA.slice(0, 16), gen: 1 };
const tile13 = (ten = T13) => makeTile('13', TOWNS, LEAVES, ten);
const loadAll = (tile = tile13(), io = nodeIo, tag = TAG) =>
  MICHI.loadAll(S, TL, io, tag, KAKU, KSHA, { 13: tile });
const headOf = async (b) => {
  const len = TL.hdrEnd(b.subarray(0, 12));
  const head = b.subarray(0, len);
  return { head, want: { sha: sha(head), len } };
};

describe('J4b1 要件1 hdrEnd', () => {
  const h12 = (hl) => {
    const b = Buffer.alloc(12);
    b.write('DKJT', 0, 'latin1');
    b.writeUInt32LE(1, 4);
    b.writeUInt32LE(hl, 8);
    return new Uint8Array(b);
  };
  it('良い 頭 → 12＋hl', () => expect(TL.hdrEnd(h12(100))).toBe(112));
  it('hl 0・1MB 越え・12 未満・魔法の 字 違い → null', () => {
    expect(TL.hdrEnd(h12(0))).toBe(null);
    expect(TL.hdrEnd(h12(1048577))).toBe(null);
    expect(TL.hdrEnd(h12(1048576))).toBe(12 + 1048576);
    expect(TL.hdrEnd(h12(5).subarray(0, 11))).toBe(null);
    const b = h12(5);
    b[0] = 0;
    expect(TL.hdrEnd(b)).toBe(null);
  });
});

describe('J4b1 要件2 giBytes（バイトで 読む）＝gridIndex（JSON.parse）', () => {
  const same = (grid) => {
    const a = TL.gridIndex(grid);
    const g = TL.giBytes(new Uint8Array(Buffer.from(JSON.stringify(grid))));
    expect(g).not.toBe(null);
    expect(g.srcs).toEqual(a.srcs);
    expect(g.size).toBe(a.m.size);
    for (const [k, v] of a.m) expect(g.m.get(k)).toEqual(v);
    return g;
  };
  it('3県の 枡を 含めて 全部の 枡が 同じ', () => {
    const g = same(GRID3);
    expect(g.m.get(Math.floor(LA / 1000) + 1 + ',' + Math.floor(LO / 1000))).toEqual([
      '13',
      '14',
      '19',
    ]);
    expect(g.m.get('1,1')).toBeUndefined();
  });
  it('県の 組が 255 を 越える（300 組）→ 全部 同じ', () => {
    const cells = [];
    for (let i = 0; i < 300; i++) {
      const ps = [];
      for (let k = 0; k < 47; k++)
        if ((i + 1) & (1 << (k % 9))) ps.push(String((k % 47) + 1).padStart(2, '0'));
      cells.push([
        3000 + (i % 20),
        13000 + Math.floor(i / 20),
        [...new Set(ps)].sort().concat(['x' + i]),
      ]);
    }
    const g = same({ v: 1, srcs: {}, cells });
    expect(g.combos).toBe(300);
  });
  it('同じ 枡 2回・後ろに 余り・形 違い → null', () => {
    const dup = {
      v: 1,
      srcs: {},
      cells: [
        [1, 2, ['13']],
        [1, 2, ['14']],
      ],
    };
    expect(TL.giBytes(new Uint8Array(Buffer.from(JSON.stringify(dup))))).toBe(null);
    expect(TL.giBytes(new Uint8Array(Buffer.from(JSON.stringify(GRID3) + ' ')))).toBe(null);
    expect(TL.giBytes(new Uint8Array(Buffer.from(JSON.stringify(GRID3, null, 1))))).toBe(null);
  });
  it('needBox(gi, boxOf(q))＝need(gi, q)（バイトの gi と JSON の gi で 同じ）', () => {
    const a = TL.gridIndex(GRID3);
    const g = TL.giBytes(KAKU);
    for (let d = -1500; d <= 1500; d += 37) {
      const q = { la: LA + 1000 + d, lo: LO + d };
      expect(TL.needBox(g, TL.boxOf(q))).toEqual(TL.need(a, q));
    }
  });
});

describe('J4b1 要件3 prepGi・prepHdr・addLeaf', () => {
  it('prepGi：良い → gi・set・gen／sha 違い・形 違い・tag 無し → kaku', async () => {
    const r = await S.prepGi(KAKU, KSHA, nodeIo, TAG);
    expect(r.ok && r.kind === 'gi' && r.set === TAG.set && r.gen === 1).toBe(true);
    expect(await S.prepGi(KAKU, 'f'.repeat(64), nodeIo, TAG)).toEqual({ ok: false, why: 'kaku' });
    const bad = new Uint8Array(Buffer.from('{"v":2}'));
    expect(await S.prepGi(bad, sha(bad), nodeIo, TAG)).toEqual({ ok: false, why: 'kaku' });
    expect(await S.prepGi(KAKU, KSHA, nodeIo, null)).toEqual({ ok: false, why: 'kaku' });
  });
  it('prepHdr：良い → hdr／sha 違い・len 違い・hdrEnd 違い・違う 県 → hdr', async () => {
    const { head, want } = await headOf(tile13());
    const r = await S.prepHdr('13', head, want, nodeIo, TAG);
    expect(r.ok && r.kind === 'hdr' && r.len === want.len && r.set === TAG.set).toBe(true);
    const H = { ok: false, why: 'hdr' };
    expect(await S.prepHdr('13', head, { ...want, sha: 'f'.repeat(64) }, nodeIo, TAG)).toEqual(H);
    expect(await S.prepHdr('13', head, { ...want, len: want.len + 1 }, nodeIo, TAG)).toEqual(H);
    expect(
      await S.prepHdr(
        '13',
        head.subarray(0, want.len - 1),
        { sha: sha(head.subarray(0, want.len - 1)), len: want.len - 1 },
        nodeIo,
        TAG
      )
    ).toEqual(H);
    expect(await S.prepHdr('14', head, want, nodeIo, TAG)).toEqual(H);
  });
  it('addLeaf：良い → 型付き 配列／1バイト 違い → sha／長さ 違い → sha／ほどけない → inflate／io が 投げる → throw', async () => {
    const b = tile13();
    const { head, want } = await headOf(b);
    const pr = await S.prepHdr('13', head, want, nodeIo, TAG);
    const rg = TL.leafRange(pr.h, 1);
    const blob = b.slice(rg[0], rg[0] + rg[1]);
    const r = await S.addLeaf(pr, 1, blob, nodeIo);
    expect(r.ok && r.d.la instanceof Int32Array && r.bytes === r.d.la.length * 12).toBe(true);
    const x = blob.slice();
    x[0] ^= 1;
    expect(await S.addLeaf(pr, 1, x, nodeIo)).toEqual({ ok: false, why: 'sha' });
    expect(await S.addLeaf(pr, 1, blob.subarray(1), nodeIo)).toEqual({ ok: false, why: 'sha' });
    expect(await S.addLeaf(pr, 9, blob, nodeIo)).toEqual({ ok: false, why: 'sha' });
    const noInf = { sha256: nodeIo.sha256, inflate: () => Promise.reject(new Error('x')) };
    expect(await S.addLeaf(pr, 1, blob, noInf)).toEqual({ ok: false, why: 'inflate' });
    const thr = {
      sha256: () => {
        throw new Error('x');
      },
      inflate: nodeIo.inflate,
    };
    expect(await S.addLeaf(pr, 1, blob, thr)).toEqual({ ok: false, why: 'throw' });
  });
  it('loadAll（端末の 道）：葉の 塊が 1バイト 違う → sha・その 葉の 番号', async () => {
    const b = tile13();
    b[b.length - 1] ^= 1;
    expect(await loadAll(b)).toMatchObject({ ok: false, why: 'sha', p: '13', li: 1 });
  });
});

describe('J4b1 要件3 answer（端末の 道で 揃えた ready）', () => {
  const ready = async (t) => (await loadAll(t)).ready;
  it('同期（Promise を 返さない）・"M:" を 外す・80m に 点が 無い → null', async () => {
    const r = await ready();
    const a = S.answer(spOf(LA, LO), r);
    expect(a.then).toBeUndefined();
    expect(a).toEqual({ ok: true, town: '千代田区丸の内' });
    expect(S.answer(spOf(LA + 501, LO + 501), r)).toEqual({ ok: true, town: '千代田区大手町' });
    expect(S.answer(spOf(LA + 250, LO + 250), r)).toEqual({ ok: true, town: null });
  });
  it('要る 県の 頭が 無い → not-ready（使えるかより 先）・decide は 呼ばない', async () => {
    const sp = vi.spyOn(J, 'decide');
    const us = vi.spyOn(TL, 'usable');
    const r = await ready();
    delete r.prep['13'];
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'not-ready' });
    expect(us).not.toHaveBeenCalled();
    expect(sp).not.toHaveBeenCalled();
  });
  it('3県の 枡で 14・19 が 無い → not-ready（一部だけで 答えない）', async () => {
    const r = await ready();
    expect(S.answer(spOf(LA + 1000, LO), r)).toEqual({ ok: false, why: 'not-ready' });
  });
  it('tenSha256 が 在り表と 違う → unusable', async () => {
    const sp = vi.spyOn(J, 'decide');
    expect(S.answer(spOf(LA, LO), await ready(tile13('d'.repeat(64))))).toEqual({
      ok: false,
      why: 'unusable',
    });
    expect(sp).not.toHaveBeenCalled();
  });
  it('箱に 掛かる 葉が 1枚 欠けた（dropLeaf）→ not-ready', async () => {
    const sp = vi.spyOn(J, 'decide');
    const r = await ready();
    S.dropLeaf(r, '13', 0);
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'not-ready' });
    expect(sp).not.toHaveBeenCalled();
    // 箱に 掛からない 葉は 無くても 答える
    expect(S.answer(spOf(LA + 501, LO + 501), r)).toEqual({ ok: true, town: '千代田区大手町' });
  });
  it('中で 投げる → throw／ready 無し → not-ready', async () => {
    const r = await ready();
    vi.spyOn(TL, 'needBox').mockImplementation(() => {
      throw new Error('x');
    });
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'throw' });
    expect(S.answer(spOf(LA, LO), null)).toEqual({ ok: false, why: 'not-ready' });
  });
  it('箱で 篩う 答え＝篩わない 答え（点を 縦横に 回す）', async () => {
    const r = await ready();
    let n = 0;
    for (let a = -300; a <= 800; a += 7)
      for (let o = -300; o <= 800; o += 13) {
        const q = { la: LA + a, lo: LO + o };
        const c1 = S.candsOf(r, q);
        const c2 = S.candsOf(r, q, true);
        expect(c1.ok).toBe(c2.ok);
        if (!c1.ok) continue;
        const d1 = J.decide(q, c1.pts);
        const d2 = J.decide(q, c2.pts);
        expect(d1 ? d1.t : null).toBe(d2 ? d2.t : null);
        n++;
      }
    expect(n).toBeGreaterThan(1000);
  });
});

describe('J4b1 要件4 一式の 入れ替え（set・gen）', () => {
  it.each([
    ['新しい 一式（dasu）', { set: 'NEWSET0000000000', gen: 2 }],
    ['同じ 一式で off→on（gen だけ）', { set: TAG.set, gen: 2 }],
  ])('addLeaf の 途中で %s → 古い 葉は 入らない・古い 答えを 出さない', async (_n, T2) => {
    const b = tile13();
    const { head, want } = await headOf(b);
    let ready = S.newReady(TAG.set, 1);
    expect(S.accept(ready, await S.prepGi(KAKU, KSHA, nodeIo, TAG))).toBe(true);
    const pr = await S.prepHdr('13', head, want, nodeIo, TAG);
    expect(S.accept(ready, pr)).toBe(true);
    let go;
    const gate = new Promise((res) => (go = res));
    const slow = { inflate: nodeIo.inflate, sha256: async (u) => (await gate, sha(u)) };
    const rg = TL.leafRange(pr.h, 0);
    const flying = S.addLeaf(pr, 0, b.subarray(rg[0], rg[0] + rg[1]), slow);
    // 一式が 変わる（gen＋1）。頭と 在り表は 新しい 方で 揃える
    ready = S.newReady(T2.set, T2.gen);
    expect(S.accept(ready, await S.prepGi(KAKU, KSHA, nodeIo, T2))).toBe(true);
    expect(S.accept(ready, await S.prepHdr('13', head, want, nodeIo, T2))).toBe(true);
    go();
    const late = await flying;
    expect(late.ok).toBe(true);
    expect(S.accept(ready, late)).toBe(false);
    expect(ready.prep['13'].leaf.has(0)).toBe(false);
    expect(S.answer(spOf(LA, LO), ready)).toEqual({ ok: false, why: 'not-ready' });
  });
  it('同じ set で gen だけ 違う（off→on）→ 入れない', async () => {
    const ready = S.newReady(TAG.set, 5);
    expect(S.accept(ready, await S.prepGi(KAKU, KSHA, nodeIo, TAG))).toBe(false);
    expect(ready.gi).toBe(null);
  });
  it('gi が 古い gen の まま → not-ready', async () => {
    const r = (await loadAll()).ready;
    r.gen = 2;
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'not-ready' });
  });
});

describe('J4b1 要件3・7 持つ バイト（resident・fit）', () => {
  // 100km の 偽の 道：葉は 1km 毎・1枚 400点。上限は 試験の 大きさに 合わせて 縮める（形は 同じ・CAP は 8MB）
  const drive = async (name, la0, lo0) => {
    const towns = ['町' + name];
    const leaves = [];
    for (let k = 0; k < 100; k++) {
      const pts = [];
      for (let i = 0; i < 400; i++)
        pts.push({
          la: la0 + k * 900 + (i % 20) * 40,
          lo: lo0 + k * 900 + Math.floor(i / 20) * 40,
          ti: 0,
        });
      leaves.push(pts);
    }
    const b = makeTile('13', towns, leaves, T13);
    const { head, want } = await headOf(b);
    const ready = S.newReady(TAG.set, 1);
    S.accept(ready, await S.prepGi(KAKU, KSHA, nodeIo, TAG));
    const pr = await S.prepHdr('13', head, want, nodeIo, TAG);
    S.accept(ready, pr);
    const cap = 60000;
    let max = 0;
    let loads = 0;
    for (let s = 0; s <= 100 * 900; s += 300) {
      const q = { la: la0 + s, lo: lo0 + s };
      const B = TL.boxOf(q);
      const lis = TL.leavesBox(pr.h, B);
      const keep = new Set(lis.map((li) => '13:' + li));
      for (const li of lis)
        if (!ready.prep['13'].leaf.has(li)) {
          const rg = TL.leafRange(pr.h, li);
          expect(
            S.accept(ready, await S.addLeaf(pr, li, b.subarray(rg[0], rg[0] + rg[1]), nodeIo))
          ).toBe(true);
          loads++;
        }
      const n = S.fit(ready, q, cap, keep);
      expect(n).toBe(S.resident(ready));
      expect(n).toBeLessThanOrEqual(cap);
      max = Math.max(max, n);
      // 揃って いれば not-ready に ならない（落とした 葉は 箱の 外だけ）
      const c = S.candsOf(
        { ...ready, gi: { ...ready.gi, gi: { srcs: { 13: T13 }, m: { get: () => ['13'] } } } },
        q
      );
      expect(c.ok).toBe(true);
    }
    expect(loads).toBeGreaterThanOrEqual(100);
    expect(max).toBeGreaterThan(cap / 2);
  };
  it('東京', () => drive('東京', 3568000, 13976000));
  it('大阪', () => drive('大阪', 3469000, 13550000));
  it('札幌', () => drive('札幌', 4306000, 14135000));
  it('CAP は 8MB', () => expect(S.CAP).toBe(8 * 1024 * 1024));
});

describe('J3c-b1 要件3 端末の io（node の DecompressionStream・crypto で 同じ 答え）', () => {
  it('64KB を 越える 塊も 終わりまで 繋ぐ', async () => {
    const raw = crypto.randomBytes(140000);
    const z = new Uint8Array(zlib.deflateRawSync(raw));
    const out = await IO.inflate(z);
    expect(out.length).toBe(140000);
    expect(sha(out)).toBe(sha(raw));
    expect(await IO.sha256(z)).toBe(sha(z));
  });
  it('端末の io で loadAll → node の io と 同じ 葉', async () => {
    const a = await loadAll(tile13(), IO);
    const b = await loadAll(tile13(), nodeIo);
    expect(a.ok && b.ok).toBe(true);
    for (const li of [0, 1]) {
      const x = a.ready.prep['13'].leaf.get(li);
      const y = b.ready.prep['13'].leaf.get(li);
      expect([...x.la, ...x.lo, ...x.t]).toEqual([...y.la, ...y.lo, ...y.t]);
    }
  });
  it('DecompressionStream が 無い → inflate が 断る → loadAll は inflate', async () => {
    const keep = globalThis.DecompressionStream;
    try {
      delete globalThis.DecompressionStream;
      await expect(IO.inflate(new Uint8Array([1]))).rejects.toThrow();
      expect(await loadAll(tile13(), IO)).toMatchObject({
        ok: false,
        why: 'inflate',
        p: '13',
        li: 0,
      });
    } finally {
      globalThis.DecompressionStream = keep;
    }
  });
});

describe('J3c-b1 要件4・5 RUN と 外の 名', async () => {
  const R = await import(
    path
      .join(ROOT, 'scripts', 'jusho-run.mjs')
      .replace(/\\/g, '/')
      .replace(/^([A-Za-z]):/, 'file:///$1:')
  );
  const srcs = {};
  for (const [k, p] of Object.entries(R.RUN_PATHS))
    srcs[k] = fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
  const BASE = [
    'Math',
    'Number',
    'String',
    'Uint8Array',
    'Int32Array',
    'Uint16Array',
    'Float64Array', // 12-22 紙B giBytes の 並べ替え（Int32Array と 同じ 組み込み）
    'DataView',
    'TextDecoder',
    'Map',
    'Set',
    'Array',
    'Object',
    'JSON',
    'Error',
    'Promise',
    'isFinite',
  ];
  const ALLOW = {
    kotae: BASE,
    cut: BASE,
    tile: [...BASE, 'Buffer'],
    sochi: BASE,
    io: [...BASE, 'DecompressionStream', 'Blob', 'Response', 'crypto'],
  };
  const NEVER = ['globalThis', 'self', 'window', 'eval', 'Function', 'fetch'];

  it('同じ 字 → 同じ RUN・1バイト 違う → その 部品だけ 違う', () => {
    const a = R.runOfSrcs(srcs);
    expect(R.runOfSrcs({ ...srcs })).toEqual(a);
    expect(Object.keys(a).sort()).toEqual(['business', 'io', 'kotae', 'registry', 'sochi', 'tile']);
    const b = R.runOfSrcs({ ...srcs, sochi: srcs.sochi.replace('why: why', 'why:  why') });
    expect(b.sochi).not.toBe(a.sochi);
    expect(b.kotae).toBe(a.kotae);
    expect(R.sameRun(a, b)).toBe(false);
    expect(R.sameRun(a, R.runOfSrcs(srcs))).toBe(true);
  });
  it('cutChomeSuffix の 字が 変わる → kotae の RUN が 変わる', () => {
    const a = R.runOfSrcs(srcs);
    const b = R.runOfSrcs({
      ...srcs,
      business: srcs.business.replace(
        "return cut === '' ? name : cut;",
        "return cut === '' ? name :  cut;"
      ),
    });
    expect(b.kotae).not.toBe(a.kotae);
  });
  it('CR が 在る 字 → 止める', () => {
    expect(() => R.runOfSrcs({ ...srcs, io: srcs.io.replace('\n', '\r\n') })).toThrow(/CR/);
  });
  it('RUN の 部品の 外の 名は 表の 中だけ（globalThis・fetch 等は 無い）', async () => {
    const m = R.loadRun(srcs);
    const parts = {
      kotae: m.kotae.__src,
      cut: m.kotae.__cutSrc,
      tile: m.tile.__src,
      sochi: m.sochi.__src,
      io: m.io.__src,
    };
    for (const [k, s] of Object.entries(parts)) {
      const f = await R.freeIds(s);
      expect(
        f.filter((x) => !ALLOW[k].includes(x)),
        k
      ).toEqual([]);
      expect(
        f.filter((x) => NEVER.includes(x)),
        k
      ).toEqual([]);
    }
  });
  it('差し込んだ Business.x・fetch・globalThis.x は 赤', async () => {
    const s = S.__src;
    for (const bad of ['Business.x;', 'fetch("x");', 'globalThis.x = 1;']) {
      const t = s.replace("'use strict';", "'use strict'; " + bad);
      const f = await R.freeIds(t);
      expect(f.filter((x) => !ALLOW.sochi.includes(x)).length, bad).toBeGreaterThan(0);
    }
  });
});
