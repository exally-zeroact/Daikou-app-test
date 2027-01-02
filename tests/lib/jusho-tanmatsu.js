// 住所の 比べの 端末 1台（作り物）：本物の page と sender を 繋ぎ、倉庫は 中で 大きい 方を 1行で 持つ（A2a 2027-01-01）
//   箱（localStorage・caches）と 倉庫は 頁を 越えて 残る。使う＝tests/unit/jusho-tsunagu-a2a.test.js・jusho-tsunagu-a2b.test.js・tests/db-tameshi/jusho-a2a-kazu.mjs
'use strict';
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const TL = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const T = require(path.join(ROOT, 'js', 'jusho-tsunagu.js'));
const { makeTile } = require(path.join(ROOT, 'tests', 'fixtures', 'jusho-ita.js'));
const { packKaku } = require(path.join(ROOT, 'scripts', 'build-jusho-kaku.js'));

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// 指紋（sha）は 別の 糸で 走る＝走って いる 本数を 数え、mawasu が 0 に なるまで 待つ
let shaHashiru = 0;
const subtle = {
  digest: (...a) => {
    shaHashiru++;
    return crypto.webcrypto.subtle.digest(...a).finally(() => void shaHashiru--);
  },
};
const mawasu = async (n = 30) => {
  for (let i = 0; i < n; i++) {
    await new Promise((d) => setImmediate(d));
    if (shaHashiru > 0) i = -1; // 回数だけで 待つと 混んだ 時に 先へ 進む
  }
};
const LA = 3568000;
const LO = 13976000;
const MACHI = '千代田区丸の内';
const SP = { lat: LA / 1e5, lng: LO / 1e5, n: 3 };
// 本物の 形の 地図（1枚・町 1つ）。点＝[la, lo]（1e-5 度）
function chizu(la, lo, machi) {
  const t13 = 'a'.repeat(64);
  const tile = makeTile(
    '13',
    [machi],
    [
      [
        { la, lo, ti: 0 },
        { la: la + 5, lo: lo + 5, ti: 0 },
      ],
    ],
    t13
  );
  const kaku = new Uint8Array(
    packKaku({
      v: 1,
      srcs: { 13: t13 },
      cells: [[Math.floor(la / 1000), Math.floor(lo / 1000), ['13']]],
    })
  );
  const hlen = TL.hdrEnd(tile.subarray(0, 12));
  return {
    files: { [sha(kaku)]: kaku, [sha(tile)]: tile },
    meta: {
      v: 3,
      files: { 'kaku.bin': sha(kaku), 'tile-13.dkjt': sha(tile) },
      hdr: { 'tile-13.dkjt': { sha: sha(tile.subarray(0, hlen)), len: hlen } },
    },
  };
}
const CHIZU = chizu(LA, LO, MACHI);
const NA = ['business', 'registry', 'kotae', 'tile', 'sochi', 'io'];
const runOf = (c) => Object.fromEntries(NA.map((k, i) => [k, String(i).repeat(63) + c]));
const tagOf = (run) => sha(Buffer.from(T.canon(run)));
const RUN1 = runOf('a');
const RUN2 = runOf('b');
const HOST = 'https://st.example/storage/v1/object/public/jusho/';
// 公開：名 → {set, at, run}
const koukai = (c, run) => ({ set: c.repeat(16), at: `2027-01-0${parseInt(c, 16) - 9}T03:00:00.000Z`, run });

function tanmatsu(o = {}) {
  const box = {};
  const caches = new Map();
  const d = {
    box,
    clock: { t: Date.UTC(2027, 0, 1, 12, 0, 0) },
    kou: null, // 今の 公開
    state: 'shadow',
    down: false, // 圏外（札も 地図も 送りも 届かない）
    souko: 'ok', // 送り：ok／no（200 の false）／down／lost（入るが 返事が 無い）／hang／番号
    kotowaru: new Set(), // この set は 倉庫が 断る（200 の false）
    posts: [], // 送った 中身（届かなかった 物も）
    rows: new Map(), // 倉庫の 行（大きい 方）
    matte: [], // hang の 返事の 口
    kakenai: null, // (k) → true＝その 鍵は 書けない
    onSets: null, // 一式を 返す 前に 待つ 物
    dame: null, // (送った 中身) → true＝その 1通だけ 届かない
    pages: 0, // 開いた 頁の 数（頁の 印の 元）
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)',
    c: 0,
    ...o,
  };
  d.ls = {
    getItem: (k) => (k in box ? box[k] : null),
    setItem: (k, v) => {
      const x = d.kakenai && d.kakenai(k);
      if (x === 'damaru') return; // 投げずに 残らない
      if (x) throw new Error('QuotaExceededError');
      box[k] = String(v);
    },
    removeItem: (k) => void delete box[k],
  };
  const cacheApi = {
    has: async () => caches.size > 0,
    open: async () => ({
      match: async (k) => (caches.has(k) ? new Response(caches.get(k).slice()) : undefined),
      put: async (k, r) => void caches.set(k, new Uint8Array(await r.arrayBuffer())),
      delete: async (k) => caches.delete(k),
      keys: async () => [...caches.keys()].map((url) => ({ url })),
    }),
  };
  d.fuku = () => {
    for (const k of Object.keys(box)) delete box[k];
    caches.clear();
  };
  const metaB = (kou) => Buffer.from(JSON.stringify({ ...CHIZU.meta, run: kou.run }));
  const ireru = (b) => {
    if (d.kotowaru.has(b.p_set)) return false;
    const k = [b.p_set, b.p_at, b.p_run, b.p_dev, b.p_msg, b.p_why].join('/');
    const m = d.rows.get(k) || { ...b };
    for (const x of ['p_n', 'p_throw', 'p_diff', 'p_town']) if (b[x] > m[x]) m[x] = b[x];
    d.rows.set(k, m);
    return true;
  };
  const rpc = (opt) => {
    const b = JSON.parse(opt.body);
    d.posts.push(b);
    const js = (v) => new Response(JSON.stringify(v), { status: 200 });
    if (d.dame && d.dame(b)) return Promise.reject(new TypeError('net'));
    if (d.down || d.souko === 'down') return Promise.reject(new TypeError('net'));
    if (d.souko === 'lost') {
      ireru(b);
      return Promise.reject(new TypeError('net'));
    }
    if (d.souko === 'hang') return new Promise((r) => d.matte.push(() => r(js(ireru(b)))));
    if (typeof d.souko === 'number') return Promise.resolve(new Response('', { status: d.souko }));
    return Promise.resolve(js(d.souko === 'no' ? false : ireru(b)));
  };
  // 倉庫に 在る 行（msg で 絞る）
  d.aru = (msg) => [...d.rows.values()].filter((r) => r.p_msg === msg);
  d.sums = () => d.aru('sum').map((r) => [r.p_set[0], r.p_n, r.p_town]);
  d.kiroku = () => (box['jusho-kazu'] ? JSON.parse(box['jusho-kazu']) : null);
  // po.js＝別の 版の jusho-tsunagu.js（古い 版の 窓）・po.io＝確かめの 部品の 差し替え
  d.hiraku = async (po = {}) => {
    const pg = { vis: true, zero: [], run: RUN1, js: T, ...po };
    const na = (0x9000 + ++d.pages).toString(16).padStart(16, '0');
    const g = {
      DKConfig: { SB_URL: 'https://souko.example', ANON_KEY: 'ANON' },
      navigator: { userAgent: d.ua, webdriver: !!d.wd },
      AbortController,
      setTimeout: () => 1,
      clearTimeout: () => {},
      fetch: (u, opt) => rpc(opt),
    };
    const now = () => d.clock.t;
    const rnd16 = () => (++d.c).toString(16).padStart(16, '0');
    const snd = pg.js.sender({ root: g, ls: d.ls, now, rnd16 });
    pg.devs = [];
    pg.p = pg.js.page({
      fetch: async (url, opt) => {
        if (d.down) throw new TypeError('net');
        const k = url.slice(HOST.length).split('?')[0];
        if (k === 'ban.json') {
          if (!d.kou) return new Response('x', { status: 404 });
          const ban = { v: 4, state: d.state, set: d.kou.set, at: d.kou.at, rireki: [] };
          return new Response(JSON.stringify({ ...ban, metaSha: sha(metaB(d.kou)) }));
        }
        if (/^sets\//.test(k)) {
          const m = metaB(d.kou);
          if (d.onSets) await d.onSets();
          return new Response(m);
        }
        const b = CHIZU.files[k.slice(2)];
        const m = /bytes=(\d+)-(\d+)/.exec((opt && opt.headers && opt.headers.Range) || '');
        return m ? new Response(b.slice(+m[1], +m[2] + 1), { status: 206 }) : new Response(b.slice());
      },
      caches: cacheApi,
      ls: d.ls,
      now,
      setTimeout: (f, ms) => {
        if (ms === 0) pg.zero.push(f);
        return 1;
      },
      clearTimeout: () => {},
      subtle,
      host: HOST,
      visible: () => pg.vis,
      idle: () => ({ active: false, trip: !!pg.trip, raw: { ...SP, t: d.clock.t } }),
      today: () => MACHI,
      send: snd.okuru || snd.send,
      dev: (k) => {
        pg.devs.push(k);
        return snd._dev(k);
      },
      rnd16: po.naNashi ? undefined : () => na,
      os: 'android',
      io: {
        inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
        sha256: async (u) => sha(u),
        ...po.io,
      },
    });
    await pg.p.setRun(pg.run);
    pg.jotai = () => pg.p._ps.state;
    pg.junbi = async () => {
      await pg.p._inner.tick();
      await mawasu();
    };
    // ms 後の 見張り（60秒 以上＝札を 読み直す）
    pg.yomu = async (ms = 60000) => {
      d.clock.t += ms;
      pg.p.tick();
      await pg.p._ps.reading;
      await mawasu();
    };
    pg.osu = (n) => {
      for (let i = 0; i < n; i++) pg.p.pick(SP);
      while (pg.zero.length) pg.zero.shift()();
    };
    pg.online = async () => {
      d.down = false;
      await pg.p.onOnline();
      await mawasu();
    };
    pg.kakusu = () => {
      pg.vis = false;
      pg.p.onVisible(false);
    };
    pg.miseru = async () => {
      pg.vis = true;
      pg.p.onVisible(true);
      await mawasu();
    };
    pg.tojiru = () => {
      pg.p.onPagehide();
      pg.p.stop();
    };
    await pg.p.start();
    await mawasu();
    if (!po.chizuNashi) await pg.junbi();
    return pg;
  };
  return d;
}
// T1 と 同じ 筋：つながって 開く → 圏外で 10便（20押し）→ 圏外で 開き直す → 2押し → つながる
async function suji22(d) {
  d.kou = koukai('a', RUN1);
  const a = await d.hiraku();
  d.down = true;
  a.osu(20);
  a.tojiru();
  const b = await d.hiraku();
  b.osu(2);
  await b.online();
  return b;
}

module.exports = { tanmatsu, koukai, chizu, suji22, mawasu, tagOf, RUN1, RUN2, SP, MACHI, T };
