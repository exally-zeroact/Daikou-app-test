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
const GRID = {
  v: 1,
  srcs: { 13: 'T13' },
  cells: [[Math.floor(LA / 1000), Math.floor(LO / 1000), ['13']]],
};
const gi = TL.gridIndex(GRID);
const spOf = (la, lo) => ({ lat: la / 1e5, lng: lo / 1e5 });

afterEach(() => vi.restoreAllMocks());

describe('J3c-b1 要件1 prepare', () => {
  it('良い タイル → ok:true・葉を 全部 ほどく', async () => {
    const r = await S.prepare('13', makeTile('13', TOWNS, LEAVES), nodeIo);
    expect(r.ok).toBe(true);
    expect(r.p).toBe('13');
    expect([...r.leaf.keys()]).toEqual([0, 1]);
  });
  it('頭が 壊れている → hdr', async () => {
    const b = makeTile('13', TOWNS, LEAVES);
    b[0] = 0;
    expect(await S.prepare('13', b, nodeIo)).toEqual({ ok: false, why: 'hdr' });
  });
  it('違う 県 → pref', async () => {
    expect(await S.prepare('14', makeTile('13', TOWNS, LEAVES), nodeIo)).toEqual({
      ok: false,
      why: 'pref',
    });
  });
  it('葉 1枚の 塊が 1バイト 違う → sha（県 丸ごと）', async () => {
    const b = makeTile('13', TOWNS, LEAVES);
    b[b.length - 1] ^= 1;
    expect(await S.prepare('13', b, nodeIo)).toEqual({ ok: false, why: 'sha' });
  });
  it('ほどけない（io.inflate が 断る）→ inflate', async () => {
    const io = { sha256: nodeIo.sha256, inflate: () => Promise.reject(new Error('x')) };
    expect(await S.prepare('13', makeTile('13', TOWNS, LEAVES), io)).toEqual({
      ok: false,
      why: 'inflate',
    });
  });
  it('葉の 位置が 終わりの 外 → ok:false', async () => {
    const b = makeTile('13', TOWNS, LEAVES);
    const r = await S.prepare('13', b.subarray(0, b.length - 3), nodeIo);
    expect(r.ok).toBe(false);
  });
  it('io が 投げる → throw', async () => {
    const io = {
      sha256: () => {
        throw new Error('x');
      },
      inflate: nodeIo.inflate,
    };
    expect(await S.prepare('13', makeTile('13', TOWNS, LEAVES), io)).toEqual({
      ok: false,
      why: 'throw',
    });
  });
});

describe('J3c-b1 要件2 answer', () => {
  const ready = async () => ({
    gi,
    prep: { 13: await S.prepare('13', makeTile('13', TOWNS, LEAVES), nodeIo) },
  });

  it('同期（Promise を 返さない）', async () => {
    const r = S.answer(spOf(LA, LO), await ready());
    expect(r.then).toBeUndefined();
    expect(r).toEqual({ ok: true, town: '千代田区丸の内' });
  });
  it('"M:" の 町 → "M:" を 外した 字', async () => {
    expect(S.answer(spOf(LA + 501, LO + 501), await ready())).toEqual({
      ok: true,
      town: '千代田区大手町',
    });
  });
  it('80m に 点が 無い（decide null）→ ok:true・town null', async () => {
    expect(S.answer(spOf(LA + 250, LO + 250), await ready())).toEqual({ ok: true, town: null });
  });
  it('要る 県が 無い → not-ready（使えるかより 先）・decide は 呼ばない', async () => {
    const sp = vi.spyOn(J, 'decide');
    const us = vi.spyOn(TL, 'usable');
    expect(S.answer(spOf(LA, LO), { gi, prep: {} })).toEqual({ ok: false, why: 'not-ready' });
    expect(us).not.toHaveBeenCalled();
    expect(sp).not.toHaveBeenCalled();
  });
  it('prepare が ok:false の 県 → not-ready', async () => {
    const sp = vi.spyOn(J, 'decide');
    const bad = await S.prepare('14', makeTile('13', TOWNS, LEAVES), nodeIo);
    expect(S.answer(spOf(LA, LO), { gi, prep: { 13: bad } })).toEqual({
      ok: false,
      why: 'not-ready',
    });
    expect(sp).not.toHaveBeenCalled();
  });
  it('tenSha256 が 在り表と 違う → unusable', async () => {
    const sp = vi.spyOn(J, 'decide');
    const pr = await S.prepare('13', makeTile('13', TOWNS, LEAVES, 'OTHER'), nodeIo);
    expect(S.answer(spOf(LA, LO), { gi, prep: { 13: pr } })).toEqual({
      ok: false,
      why: 'unusable',
    });
    expect(sp).not.toHaveBeenCalled();
  });
  it('葉が 欠けた → leaf', async () => {
    const sp = vi.spyOn(J, 'decide');
    const r = await ready();
    r.prep['13'].leaf.delete(0);
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'leaf' });
    expect(sp).not.toHaveBeenCalled();
  });
  it('葉が 解けない（decodeLeaf null）→ leaf', async () => {
    const sp = vi.spyOn(J, 'decide');
    const r = await ready();
    r.prep['13'].leaf.set(0, new Uint8Array([0, 9]));
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'leaf' });
    expect(sp).not.toHaveBeenCalled();
  });
  it('中で 投げる → throw', async () => {
    const r = await ready();
    vi.spyOn(TL, 'need').mockImplementation(() => {
      throw new Error('x');
    });
    expect(S.answer(spOf(LA, LO), r)).toEqual({ ok: false, why: 'throw' });
  });
  it('ready が 無い → not-ready', () => {
    expect(S.answer(spOf(LA, LO), null)).toEqual({ ok: false, why: 'not-ready' });
  });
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
  it('io で prepare → node の io と 同じ 葉', async () => {
    const t = makeTile('13', TOWNS, LEAVES);
    const a = await S.prepare('13', t, IO);
    const b = await S.prepare('13', t, nodeIo);
    expect(a.ok).toBe(true);
    for (const li of [0, 1]) expect(sha(a.leaf.get(li))).toBe(sha(b.leaf.get(li)));
  });
  it('DecompressionStream が 無い → inflate が 断る → prepare は inflate', async () => {
    const keep = globalThis.DecompressionStream;
    try {
      delete globalThis.DecompressionStream;
      await expect(IO.inflate(new Uint8Array([1]))).rejects.toThrow();
      expect(await S.prepare('13', makeTile('13', TOWNS, LEAVES), IO)).toEqual({
        ok: false,
        why: 'inflate',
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
