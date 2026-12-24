// ★J4b2 v4 住所の 置き場の 繋ぎ（js/jusho-tsunagu.js）の 試験★ 2026-12-21
//   定め＝C:/Users/zeroa/reports/daikome_j4b2_v4_2026-12-21.md（## Tests 2〜5・1 の SW は e2e jusho-f-sw-nokoru.spec.js）
//   網・箱・localStorage・時計は 試験の 偽物。タイルは 試験の 中で 作る（形は jusho-sochi-b1.test.js と 同じ）
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const S = require(path.join(ROOT, 'js', 'jusho-sochi.js'));
const T = require(path.join(ROOT, 'js', 'jusho-tsunagu.js'));

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const nodeIo = {
  inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
  sha256: async (u) => sha(u),
};

function varint(out, v) {
  do {
    let c = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) c |= 128;
    out.push(c);
  } while (v > 0);
}
const zz = (v) => (v >= 0 ? 2 * v : -2 * v - 1);
function makeTile(pref, towns, leaves, tenSha) {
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

const LA = 3568000;
const LO = 13976000;
const TOWNS = ['千代田区丸の内', 'M:千代田区大手町'];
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
const T13 = 'a'.repeat(64);
const GRID = {
  v: 1,
  srcs: { 13: T13 },
  cells: [[Math.floor(LA / 1000), Math.floor(LO / 1000), ['13']]],
};
const { packKaku } = require(path.join(ROOT, 'scripts', 'build-jusho-kaku.js'));
const KAKU = new Uint8Array(packKaku(GRID));
const KSHA = sha(KAKU);
const BASE = 'https://st.example/jusho/f/';

function setOf(tile) {
  const len = TL.hdrEnd(tile.subarray(0, 12));
  const tsha = sha(tile);
  return {
    set: tsha.slice(0, 16),
    tsha,
    tile,
    meta: {
      v: 3,
      files: { 'kaku.bin': KSHA, 'tile-13.dkjt': tsha },
      hdr: { 'tile-13.dkjt': { sha: sha(tile.subarray(0, len)), len } },
    },
  };
}
const A = setOf(makeTile('13', TOWNS, LEAVES, T13));
const B = setOf(makeTile('13', ['千代田区丸の内', 'M:千代田区大手町', 'x'], LEAVES, T13));

// ---------- 偽物 ----------
function fakeCaches() {
  const boxes = new Map();
  return {
    boxes,
    async open(name) {
      if (!boxes.has(name)) boxes.set(name, new Map());
      const m = boxes.get(name);
      return {
        async match(k) {
          const e = m.get(k);
          return e ? new Response(e.b.slice(), { status: e.status }) : undefined;
        },
        async put(k, res) {
          m.set(k, { b: new Uint8Array(await res.arrayBuffer()), status: res.status });
        },
        async delete(k) {
          return m.delete(k);
        },
        async keys() {
          return [...m.keys()].map((url) => ({ url }));
        },
      };
    },
  };
}
function fakeLs() {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
  };
}
// files＝{sha: bytes}。mode＝'ok'|'200'|'long'|'down'
function fakeNet(files) {
  const net = {
    mode: 'ok',
    served: [],
    calls: [],
    inFlight: 0,
    maxIn: 0,
    pulls: 0,
    hold: null,
    signals: [],
  };
  net.fetch = async (url, opt) => {
    net.calls.push({ url, range: opt && opt.headers && opt.headers.Range });
    net.signals.push(opt.signal);
    net.inFlight++;
    net.maxIn = Math.max(net.maxIn, net.inFlight);
    try {
      if (net.delay) await new Promise((res) => setTimeout(res, net.delay));
      if (net.hold) await net.hold;
      if (opt.signal && opt.signal.aborted) {
        const e = new Error('aborted');
        e.name = 'AbortError';
        throw e;
      }
      if (net.mode === 'down') throw new TypeError('network');
      const b = files[url.slice(BASE.length)];
      if (!b) return new Response('nf', { status: 404 });
      const rg = opt.headers && opt.headers.Range;
      const stream = (u8, asked) => {
        const sv = { asked, n: 0 };
        net.served.push(sv);
        return new ReadableStream({
          start() {},
          pull(c) {
            net.pulls++;
            const at = c._at || 0;
            if (at >= u8.length) return c.close();
            c.enqueue(u8.slice(at, at + 4));
            sv.n += Math.min(4, u8.length - at);
            c._at = at + 4;
          },
        });
      };
      if (!rg || net.mode === '200') return new Response(stream(b), { status: 200 });
      const m = /bytes=(\d+)-(\d+)/.exec(rg);
      const s = +m[1];
      const e = +m[2] + 1 + (net.mode === 'long' ? 400 : 0);
      return new Response(stream(b.slice(s, e), +m[2] + 1 - s), { status: 206 });
    } finally {
      net.inFlight--;
    }
  };
  return net;
}
function rig(o = {}) {
  const files = { [KSHA]: KAKU, [A.tsha]: A.tile, [B.tsha]: B.tile };
  const net = fakeNet(files);
  const clock = { t: Date.UTC(2026, 11, 21, 3, 0, 0) };
  const reps = [];
  const env = {
    fetch: net.fetch,
    caches: o.caches || fakeCaches(),
    ls: o.ls || fakeLs(),
    now: () => clock.t,
    setTimeout: () => 0,
    clearTimeout: () => {},
    base: BASE,
    io: nodeIo,
    report: async (m, t) => {
      reps.push([m, t]);
      return o.uke ? o.uke.v : true;
    },
    visible: () => (o.vis ? o.vis.v : true),
    pos: () => ({
      lat: (o.at || {}).lat || LA / 1e5,
      lng: (o.at || {}).lng || LO / 1e5,
      at: clock.t,
    }),
    trip: () => (o.trip ? o.trip.v : null),
  };
  if (o.pos) env.pos = o.pos;
  const tn = T.create(env);
  return { tn, net, clock, reps, env };
}
const sp = (la, lo) => ({ lat: la / 1e5, lng: lo / 1e5 });
const tileGets = (net) => net.calls.filter((c) => c.range);

describe('J4b2 要件2 箱（jusho-f・鍵・読み戻し・40MB・一式の 入れ替え）', () => {
  it('2回の tick で kaku・頭・葉 → 答え。箱の 鍵は jusho.cache/<sha>/<始め>-<長さ>・値は 200', async () => {
    const r = rig();
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    expect(r.tn.answer(sp(LA, LO))).toEqual({ ok: true, town: '千代田区丸の内' });
    expect(r.tn.answer(sp(LA + 501, LO + 501))).toEqual({ ok: true, town: '千代田区大手町' });
    const box = r.env.caches.boxes.get('jusho-f');
    const ks = [...box.keys()];
    const h = TL.parseHeader(A.tile.subarray(0, A.meta.hdr['tile-13.dkjt'].len));
    expect(ks.sort()).toEqual(
      [
        T.ckey(KSHA, 0, 'all'),
        T.ckey(A.tsha, 0, A.meta.hdr['tile-13.dkjt'].len),
        T.ckey(A.tsha, ...TL.leafRange(h, 0)),
        T.ckey(A.tsha, ...TL.leafRange(h, 1)),
      ].sort()
    );
    for (const e of box.values()) expect(e.status).toBe(200);
    expect(ks.every((k) => k.startsWith('https://jusho.cache/'))).toBe(true);
  });

  it('箱に 在る → 網へ 0本（同じ 箱で 新しい 繋ぎ）', async () => {
    const caches = fakeCaches();
    const ls = fakeLs();
    const r1 = rig({ caches, ls });
    r1.tn.setMeta(A.set, A.meta);
    await r1.tn.tick();
    const r2 = rig({ caches, ls });
    r2.tn.setMeta(A.set, A.meta);
    await r2.tn.tick();
    expect(r2.net.calls.length).toBe(0);
    expect(r2.tn.answer(sp(LA, LO))).toEqual({ ok: true, town: '千代田区丸の内' });
  });

  it('箱の 葉が 壊れた → その 鍵を 消して 網から 取り直す（壊れた バイトでは 答えない）', async () => {
    const caches = fakeCaches();
    const r1 = rig({ caches });
    r1.tn.setMeta(A.set, A.meta);
    await r1.tn.tick();
    const box = caches.boxes.get('jusho-f');
    const h = TL.parseHeader(A.tile.subarray(0, A.meta.hdr['tile-13.dkjt'].len));
    const k0 = T.ckey(A.tsha, ...TL.leafRange(h, 0));
    const good = box.get(k0).b.slice();
    box.get(k0).b[0] ^= 0xff;
    const r2 = rig({ caches });
    r2.tn.setMeta(A.set, A.meta);
    await r2.tn.tick();
    expect(tileGets(r2.net).map((c) => c.range)).toEqual([
      'bytes=' + TL.leafRange(h, 0)[0] + '-' + (TL.leafRange(h, 0)[0] + TL.leafRange(h, 0)[1] - 1),
    ]);
    expect(box.get(k0).b).toEqual(good);
    expect(r2.tn.answer(sp(LA, LO))).toEqual({ ok: true, town: '千代田区丸の内' });
    // 箱の 壊れは 送らない（網の 壊れだけ）
    expect(r2.reps.filter((x) => x[0] === 'jusho-why')).toEqual([]);
  });

  it('40MB を 超えた → 一番 前に 使った 葉の 鍵から 消す（頭・kaku は 残す）', async () => {
    const caches = fakeCaches();
    const ls = fakeLs();
    const old1 = T.ckey(A.tsha, 999, 30 * 1024 * 1024);
    const old2 = T.ckey(A.tsha, 1999, 5 * 1024 * 1024);
    const bigHdr = T.ckey(A.tsha, 0, 1000);
    ls.setItem(
      'jusho-f-lru',
      JSON.stringify({
        [old1]: [1, 30 * 1024 * 1024],
        [old2]: [2, 5 * 1024 * 1024],
        [bigHdr]: [0, 6 * 1024 * 1024],
      })
    );
    const r = rig({ caches, ls });
    r.tn.setMeta(A.set, A.meta);
    await r.tn._st.cleaning;
    // cleanup は 箱に 無い 鍵を lru から 落とさない（sha が 今の 一式）→ trim が 消す
    await r.tn.tick();
    const m = JSON.parse(ls.getItem('jusho-f-lru'));
    expect(m[old1]).toBeUndefined();
    expect(m[old2]).toBeDefined();
    expect(m[bigHdr]).toBeDefined();
  });

  it('一式が 変わる → 今の meta に 無い sha の 鍵を 消す・kaku（同じ sha）は 残る', async () => {
    const caches = fakeCaches();
    const r = rig({ caches });
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    r.tn.setMeta(B.set, B.meta);
    await r.tn._st.cleaning;
    const ks = [...caches.boxes.get('jusho-f').keys()];
    expect(ks).toEqual([T.ckey(KSHA, 0, 'all')]);
    await r.tn.tick();
    expect(r.tn.answer(sp(LA, LO))).toEqual({ ok: true, town: '千代田区丸の内' });
    expect(r.net.calls.filter((c) => !c.range).length).toBe(1);
  });
});

describe('J4b2 要件3 網（206＋長さ・4本・待ち）', () => {
  it('Range に 200 が 来た → why range・本体は 読まない・答えは not-ready', async () => {
    // 網が Range を 無視して 200 を 返す（kaku は Range 無し＝200 が 正しい）
    const r2 = rig();
    r2.tn.setMeta(A.set, A.meta);
    r2.net.mode = '200';
    await r2.tn.tick();
    const pullsAt = r2.net.pulls;
    expect(r2.tn._st.ready.gi).not.toBeNull();
    expect(r2.tn.answer(sp(LA, LO))).toEqual({ ok: false, why: 'not-ready' });
    expect(r2.reps.filter((x) => x[0] === 'jusho-why').map((x) => x[1]['jusho.why'])).toEqual([
      'range',
    ]);
    // kaku の 分（ceil(len/4)+1 回）より 多く 読んで いない＝Range の 200 の 本体は 読まない
    expect(pullsAt).toBeLessThanOrEqual(Math.ceil(KAKU.length / 4) + 1 + 3);
  });

  it('206 で 頼んだ 長さより 長い → 頼んだ 長さを 超えた 所で 読むのを やめて why range', async () => {
    const r = rig();
    r.tn.setMeta(A.set, A.meta);
    r.net.mode = 'long';
    await r.tn.tick();
    expect(r.tn.answer(sp(LA, LO))).toEqual({ ok: false, why: 'not-ready' });
    expect(r.reps.filter((x) => x[0] === 'jusho-why').map((x) => x[1]['jusho.why'])).toEqual([
      'range',
    ]);
    // 頼んだ 長さを 超えて 読まない（網は 400 バイト 余分に 送る・読みは 塊 2つ 分 まで）
    const rg = r.net.served.filter((x) => x.asked != null);
    expect(rg.length).toBeGreaterThan(0);
    for (const x of rg) expect(x.n).toBeLessThanOrEqual(x.asked + 8);
  });

  it('同時に 4本まで', async () => {
    // 葉 12枚の タイル
    const many = [];
    for (let i = 0; i < 12; i++) many.push([{ la: LA + i * 10, lo: LO + i * 10, ti: 0 }]);
    const M = setOf(makeTile('13', ['町'], many, T13));
    const r = rig();
    const files = { [KSHA]: KAKU, [M.tsha]: M.tile };
    const net = fakeNet(files);
    net.delay = 3;
    r.env.fetch = net.fetch;
    const tn = T.create(r.env);
    tn.setMeta(M.set, M.meta);
    await tn.tick();
    expect(tileGets(net).length).toBe(13);
    expect(net.maxIn).toBeLessThanOrEqual(4);
    expect(net.maxIn).toBeGreaterThan(1);
    expect(tn.answer(sp(LA, LO))).toEqual({ ok: true, town: '町' });
  });

  it('落ちた → 30・60・120・300・300秒 待って もう一度', async () => {
    const r = rig();
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick(); // kaku
    r.net.mode = 'down';
    r.tn._st.center = null;
    r.tn._st.ready.prep = {};
    // 箱を 空に（網へ 行かせる）
    r.env.caches.boxes.get('jusho-f').clear();
    const hdrGets = () => tileGets(r.net).filter((c) => c.range.startsWith('bytes=0-')).length;
    const n0 = hdrGets();
    await r.tn.tick();
    expect(hdrGets()).toBe(n0 + 1);
    const waits = [30000, 60000, 120000, 300000, 300000];
    let n = n0 + 1;
    for (const w of waits) {
      r.clock.t += w - 1000;
      await r.tn.tick();
      expect(hdrGets()).toBe(n);
      r.clock.t += 1000;
      await r.tn.tick();
      n++;
      expect(hdrGets()).toBe(n);
    }
  });
});

describe('J4b2 要件4 時の 決まり（5秒・60秒・500m・便・隠れる）', () => {
  it('生の 位置が 60秒より 古い → 寄せ直さない（頭も 葉も 取らない）', async () => {
    const clock0 = Date.UTC(2026, 11, 21, 3, 0, 0);
    const r = rig({ pos: () => ({ lat: LA / 1e5, lng: LO / 1e5, at: clock0 - 60001 }) });
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    expect(r.tn._st.ready.gi).not.toBeNull();
    expect(tileGets(r.net).length).toBe(0);
  });

  it('揃った 後は 500m 以内なら 取らない・500m を 超えたら 取り直す', async () => {
    const at = { lat: LA / 1e5, lng: LO / 1e5 };
    const r = rig({ at });
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    expect(r.tn._st.complete).toBe(true);
    const c0 = r.tn._st.center;
    at.lat = LA / 1e5 + 0.004; // 約 445m
    await r.tn.tick();
    expect(r.tn._st.center).toBe(c0);
    at.lat = LA / 1e5 + 0.0046; // 約 512m
    await r.tn.tick();
    expect(r.tn._st.center).not.toBe(c0);
    expect(r.tn._st.center.lat).toBeCloseTo(LA / 1e5 + 0.0046, 6);
  });

  it('窓に 無い 葉が 在る（落ちた）→ 動かなくても 次の tick で 取り直す', async () => {
    const r = rig();
    r.tn.setMeta(A.set, A.meta);
    r.net.mode = 'long';
    await r.tn.tick();
    expect(r.tn._st.complete).toBe(false);
    r.net.mode = 'ok';
    r.clock.t += 30000;
    await r.tn.tick();
    expect(r.tn._st.complete).toBe(true);
    expect(r.tn.answer(sp(LA, LO))).toEqual({ ok: true, town: '千代田区丸の内' });
  });

  it('便の 間は kaku を 取らない・kaku の 途中で 便が 始まる → やめる・便が 終わったら 取る', async () => {
    const trip = { v: { id: 1 } };
    const r = rig({ trip });
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    expect(r.net.calls.length).toBe(0);
    trip.v = null;
    let rel;
    r.net.hold = new Promise((res) => (rel = res));
    const p = r.tn.tick();
    await new Promise((res) => setTimeout(res, 5));
    expect(r.net.calls.length).toBe(1);
    trip.v = { id: 2 };
    r.tn.onTrip();
    expect(r.net.signals[0].aborted).toBe(true);
    rel();
    r.net.hold = null;
    await p;
    expect(r.tn._st.ready.gi).toBeNull();
    trip.v = null;
    await r.tn.tick();
    expect(r.tn._st.ready.gi).not.toBeNull();
  });

  it('隠れた → 網の GET を 全部 やめる（tick でも hidden() でも）', async () => {
    const vis = { v: true };
    const r = rig({ vis });
    r.tn.setMeta(A.set, A.meta);
    let rel;
    r.net.hold = new Promise((res) => (rel = res));
    const p = r.tn.tick();
    await new Promise((res) => setTimeout(res, 5));
    vis.v = false;
    await r.tn.tick();
    expect(r.net.signals[0].aborted).toBe(true);
    rel();
    r.net.hold = null;
    await p;
    expect(r.tn._st.ready.gi).toBeNull();
    expect(r.reps.filter((x) => x[0] === 'jusho-why')).toEqual([]);
  });

  it('葉の 途中で 一式が 変わる → 古い 一式の 答えは 入らない（gen）', async () => {
    const r = rig();
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    r.tn._st.ready.prep = {};
    r.tn._st.complete = false;
    r.env.caches.boxes.get('jusho-f').clear();
    let rel;
    r.net.hold = new Promise((res) => (rel = res));
    const p = r.tn.tick();
    await new Promise((res) => setTimeout(res, 5));
    r.tn.setMeta(B.set, B.meta);
    rel();
    r.net.hold = null;
    await p;
    expect(r.tn._st.ready.set).toBe(B.set);
    expect(r.tn._st.ready.prep).toEqual({});
    expect(r.tn.answer(sp(LA, LO))).toEqual({ ok: false, why: 'not-ready' });
  });

  it('meta が v3 で ない・無い → 止まる（答えは not-ready）', () => {
    const r = rig();
    expect(r.tn.setMeta(A.set, { ...A.meta, v: 2 })).toBe(false);
    expect(r.tn.answer(sp(LA, LO))).toEqual({ ok: false, why: 'not-ready' });
    expect(r.tn.setMeta(A.set, null)).toBe(false);
  });
});

describe('J4b2 要件5 送り（prepare-start・why は 1日 1回）', () => {
  it('prepare-start は その 一式で 最初の kaku の 前に 1回', async () => {
    const r = rig();
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    await r.tn.tick();
    const ps = r.reps.filter((x) => x[0] === 'jusho-prepare-start');
    expect(ps).toEqual([['jusho-prepare-start', { 'jusho.set': A.set }]]);
    expect(r.reps[0][0]).toBe('jusho-prepare-start');
  });

  // P1a（12-25）要件6：受かるまで tick が 送り直す（60秒より 詰めない・隠れて いる 間は 0・始めて いない 一式は 0）
  it('prepare-start：受からない → 60秒 未満は 0・60秒の tick で また・受かれば もう 0', async () => {
    const uke = { v: false };
    const vis = { v: true };
    const r = rig({ uke, vis });
    const n = () => r.reps.filter((x) => x[0] === 'jusho-prepare-start').length;
    const tick = async (ms) => {
      r.clock.t += ms;
      await r.tn.tick();
      return n();
    };
    r.tn.setMeta(A.set, A.meta);
    expect(await tick(0)).toBe(1);
    expect(await tick(59999)).toBe(1);
    vis.v = false;
    expect(await tick(1)).toBe(1);
    vis.v = true;
    expect(await tick(0)).toBe(2);
    uke.v = true;
    expect(await tick(60000)).toBe(3);
    expect(await tick(60000)).toBe(3);
    expect(await tick(3600000)).toBe(3);
  });

  it('prepare-start：便の 間で 準備を 始めて いない → 0', async () => {
    const r = rig({ trip: { v: 'T1' } });
    r.tn.setMeta(A.set, A.meta);
    await r.tn.tick();
    r.clock.t += 120000;
    await r.tn.tick();
    expect(r.reps).toEqual([]);
  });

  it('why は why×一式×日 に 1回（次の 日は また 1回）', async () => {
    const ls = fakeLs();
    const r = rig({ ls });
    r.tn.setMeta(A.set, A.meta);
    r.net.mode = 'long';
    await r.tn.tick();
    for (let i = 0; i < 6; i++) {
      r.clock.t += 301000;
      await r.tn.tick();
    }
    const whys = () => r.reps.filter((x) => x[0] === 'jusho-why');
    expect(whys().length).toBe(1);
    expect(whys()[0][1]).toEqual({ 'jusho.why': 'range', 'jusho.set': A.set });
    r.clock.t += 24 * 3600 * 1000;
    await r.tn.tick();
    expect(whys().length).toBe(2);
  });
});

describe('J4b2 要件1 sw.js は jusho-f を 消さない', () => {
  it('activate の 消す 篩に JUSHO_CACHE・字は 繋ぎと 同じ', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    expect(sw).toMatch(/const JUSHO_CACHE = 'jusho-f';/);
    expect(T.CACHE).toBe('jusho-f');
    expect(sw).toMatch(/k !== CACHE_NAME && k !== CACHE_NAME_ROADS && k !== JUSHO_CACHE/);
  });
});

describe('J4b2 外の 名', () => {
  it('__src・create の 口', () => {
    expect(typeof T.__src).toBe('string');
    const tn = T.create({});
    for (const k of ['setMeta', 'off', 'tick', 'onTrip', 'hidden', 'answer', 'start', 'stop'])
      expect(typeof tn[k]).toBe('function');
    expect(S.v).toBe(2);
  });
});
