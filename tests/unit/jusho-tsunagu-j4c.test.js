// ============================================================
// ★J4c v2（2026-12-21）住所の 置き場を 画面に 繋ぐ★
//   定め＝C:/Users/zeroa/reports/daikome_j4c_v2_2026-12-21.md（要件1〜5）
//   見る 事：
//     要件1 business の 押した 時＝pick が 字の 時だけ それ・他（null／空／物／Promise／投げる／無い）＝今の 道・便は 作られ 保存
//     要件2 jushoIdle＝読む だけ（写し）
//     要件3 ban.json → sets/<id>.json（sha）→ meta v3 → RUN6 → setMeta。読めない／古い（180秒）→ off
//     要件1 shadow＝null を 返し 後で 数える・20 で sum を 1回
//     要件5 送り＝webdriver／DKConfig.ENV 無し → 送らない・札に daikome.line・1つの 一式＋at で 1回
//     RUN6＝scripts/jusho-run.mjs と 同じ 数・runTag＝jusho-ban と 同じ
//   わざと壊す：hook の typeof を 外す → Promise／物 が 住所に なり 赤／fresh を 見ない → 181秒 で 赤
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'js', 'business.js'), 'utf8');
const T = require('../../js/jusho-tsunagu.js');
const subtle = crypto.webcrypto.subtle;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function makeLs() {
  const store = Object.create(null);
  return {
    store,
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
}

function townBundle() {
  const a = 3385000;
  const b = 13277000;
  const d = 400;
  const ring = [
    [a - d, b - d],
    [a - d, b + d],
    [a + d, b + d],
    [a + d, b - d],
    [a - d, b - d],
  ];
  return {
    v: 1,
    precision: 100000,
    bbox: [a - d, b - d, a + d, b + d],
    items: [{ n: '見本台', c: '架空市', rings: [ring], bbox: [a - d, b - d, a + d, b + d] }],
  };
}

// business を 繋ぎ（JushoTsunagu）付きで 読む。tsu＝undefined も 試す・noDecl＝名 自体 無い
function loadB(tsu, noDecl) {
  const sb = {};
  const ls = makeLs();
  sb.window = sb;
  sb.ADDRESSES_COARSE_JP = { items: [{ lat: 3385000, lng: 13277000, n: '架空市', c: '99999' }] };
  sb.TOWN_POLYGONS_KAKUU = townBundle();
  const meter = { getState: () => ({ distance_m: 0, business_distance_m: 0, running: true }) };
  const params = ['window', 'Meter', 'localStorage', 'dlog'];
  const args = [sb, meter, ls, () => {}];
  if (!noDecl) {
    params.push('JushoTsunagu');
    args.push(tsu);
  }
  const B = new Function(...params, SRC + '\n;return window.Business;')(...args);
  return { B, sb, ls };
}

const TODAY = '架空市見本台';
function pressAll(B) {
  B.start();
  B.onTripStart(33.85, 132.77, 5);
  B.onWaypoint(33.8501, 132.7701, 5);
  B.setEndAddress(33.8502, 132.7702, 5);
  return B.getCurrentTrip();
}

describe('J4c 要件1 押した 時の 口（business.js）', () => {
  it('字 → その 字（出発・経由・到着）', () => {
    const seen = [];
    const { B } = loadB({
      pick: (sp) => {
        seen.push(sp);
        return '別の町';
      },
    });
    const t = pressAll(B);
    expect(t.start_address).toBe('別の町');
    expect(t.waypoints[0].address).toBe('別の町');
    expect(t.end_address).toBe('別の町');
    expect(seen.length).toBe(3);
  });
  const bads = {
    null: () => null,
    空の字: () => '',
    物: () => ({ town: '偽町' }),
    Promise: () => Promise.resolve('偽町'),
    数: () => 7,
    投げる: () => {
      throw new Error('x');
    },
  };
  for (const [name, fn] of Object.entries(bads)) {
    it(`${name} → 今の 道・便は 作られ 保存`, () => {
      const { B, ls } = loadB({ pick: fn });
      const t = pressAll(B);
      expect(t.start_address).toBe(TODAY);
      expect(t.waypoints[0].address).toBe(TODAY);
      expect(t.end_address).toBe(TODAY);
      expect(Object.keys(ls.store).length).toBeGreaterThan(0);
    });
  }
  it('JushoTsunagu が undefined／pick が 無い／名 自体 無い → 今の 道', () => {
    for (const r of [loadB(undefined), loadB({}), loadB(null, true)]) {
      const t = pressAll(r.B);
      expect(t.start_address).toBe(TODAY);
      expect(t.end_address).toBe(TODAY);
    }
  });
});

describe('J4c 要件2 jushoIdle（読む だけ）', () => {
  it('業務・便・生の 位置の 写し', () => {
    const { B } = loadB(undefined);
    expect(B.jushoIdle()).toEqual({ active: false, trip: false, raw: null });
    B.start();
    B.notifyRawGps(33.85, 132.77);
    B.onTripStart(33.85, 132.77, 5);
    const a = B.jushoIdle();
    expect(a.active).toBe(true);
    expect(a.trip).toBe(true);
    expect(a.raw.lat).toBe(33.85);
    a.raw.lat = 0;
    expect(B.__addressFormatter.getLastRawGps().lat).toBe(33.85);
  });
});

// ---------- page（要件3）----------
const RUN = {
  business: 'a'.repeat(64),
  registry: 'b'.repeat(64),
  kotae: 'c'.repeat(64),
  tile: 'd'.repeat(64),
  sochi: 'e'.repeat(64),
  io: 'f'.repeat(64),
};
const HOST = 'https://st.example/storage/v1/object/public/jusho/';
const SET = '0123456789abcdef';
const AT = '2026-12-21T03:00:00.000Z';
function metaOf(o = {}) {
  return Buffer.from(
    JSON.stringify({ v: 3, files: { 'kaku.json': '1'.repeat(64) }, hdr: {}, run: RUN, ...o })
  );
}
function banOf(mb, o = {}) {
  return Buffer.from(
    JSON.stringify({
      v: 2,
      state: 'on',
      set: SET,
      metaSha: sha(mb),
      head: 'x',
      at: AT,
      rireki: [],
      ...o,
    })
  );
}
function res(st, buf) {
  return {
    status: st,
    ok: st >= 200 && st < 300,
    arrayBuffer: async () => {
      const b = buf || Buffer.alloc(0);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
    },
    body: null,
    headers: { get: () => null },
  };
}
function rig(o = {}) {
  const clock = { t: Date.UTC(2026, 11, 21, 3, 0, 0) };
  const mb = o.mb || metaOf();
  const files = {
    'ban.json': o.ban === undefined ? banOf(mb) : o.ban,
    [`sets/${SET}.json`]: mb,
  };
  const calls = [];
  const sent = [];
  const timers = [];
  const net = { down: false };
  const env = {
    fetch: async (url) => {
      calls.push(url);
      if (net.down) throw new TypeError('net');
      const k = url.slice(HOST.length).split('?')[0];
      const b = files[k];
      if (b === null || b === undefined) return res(404);
      return res(200, b);
    },
    caches: null,
    ls: makeLs(),
    now: () => clock.t,
    setTimeout: (f) => {
      timers.push(f);
      return timers.length;
    },
    clearTimeout: () => {},
    subtle,
    host: HOST,
    visible: () => true,
    idle: () => ({ active: false, trip: false, raw: null }),
    today: o.today || (() => '架空市見本台'),
    send: (m, t, b) => sent.push([m, t, b]),
    run: o.run === undefined ? RUN : o.run,
  };
  const p = T.page(env);
  const flush = () => {
    while (timers.length) timers.shift()();
  };
  return { p, env, clock, calls, sent, files, net, flush };
}
const SP = { lat: 33.85, lng: 132.77, n: 3 };
const ok = (town) => () => ({ ok: true, town });

describe('J4c 要件3 ban.json → meta → RUN6', () => {
  it('on・良い meta・RUN 一致 → 字', async () => {
    const r = rig();
    await r.p.setRun(RUN);
    await r.p.read();
    r.p._inner.answer = ok('丸の内');
    expect(r.p._ps.state).toBe('on');
    expect(r.p.pick(SP)).toBe('丸の内');
    expect(r.calls[0]).toMatch(/ban\.json\?t=\d+$/);
  });
  it('答えが ok:false／town null／投げる／sp 無し → null', async () => {
    const r = rig();
    await r.p.read();
    r.p._inner.answer = () => ({ ok: false, why: 'not-ready' });
    expect(r.p.pick(SP)).toBeNull();
    r.p._inner.answer = ok(null);
    expect(r.p.pick(SP)).toBeNull();
    r.p._inner.answer = () => {
      throw new Error('x');
    };
    expect(r.p.pick(SP)).toBeNull();
    r.p._inner.answer = ok('丸の内');
    expect(r.p.pick(null)).toBeNull();
  });
  const offs = {
    無い404: { ban: null },
    v1: { ban: Buffer.from(JSON.stringify({ v: 1, set: SET })) },
    壊れた字: { ban: Buffer.from('{not json') },
    知らない状態: { ban: banOf(metaOf(), { state: 'maybe' }) },
    off: { ban: banOf(metaOf(), { state: 'off' }) },
    metaSha違い: { ban: banOf(metaOf(), { metaSha: '9'.repeat(64) }) },
    metaがv2: { mb: metaOf({ v: 2 }) },
    RUNが1字違い: { mb: metaOf({ run: { ...RUN, io: 'f'.repeat(63) + '0' } }) },
    端末RUN無し: { run: null },
  };
  for (const [name, o] of Object.entries(offs)) {
    it(`${name} → off（pick null）`, async () => {
      const r = rig(o);
      await r.p.read();
      r.p._inner.answer = ok('丸の内');
      expect(r.p._ps.state).toBe('off');
      expect(r.p.pick(SP)).toBeNull();
    });
  }
  it('why：metaSha 違い → pointer・RUN 違い → run（set と at の 札つき・日に 1回）', async () => {
    const a = rig({ ban: banOf(metaOf(), { metaSha: '9'.repeat(64) }) });
    await a.p.setRun(RUN);
    await a.p.read();
    await a.p.read();
    const wa = a.sent.filter((s) => s[0] === 'jusho-why');
    expect(wa.length).toBe(1);
    expect(wa[0][1]['jusho.why']).toBe('pointer');
    expect(wa[0][2]).toEqual({ set: SET, at: AT, run: a.p._ps.runTag });
    const b = rig({ mb: metaOf({ run: { ...RUN, io: '0'.repeat(64) } }) });
    await b.p.setRun(RUN);
    await b.p.read();
    expect(b.sent.filter((s) => s[0] === 'jusho-why')[0][1]['jusho.why']).toBe('run');
  });
  it('180秒 古い → null（179秒 は 字）・読めない 網 は 180秒 まで 保つ', async () => {
    const r = rig();
    await r.p.read();
    r.p._inner.answer = ok('丸の内');
    r.clock.t += 179000;
    expect(r.p.pick(SP)).toBe('丸の内');
    r.clock.t += 2000;
    expect(r.p.pick(SP)).toBeNull();
    // 網が 落ちて いる 間の 読み → 180秒 を 越えたら off
    r.net.down = true;
    await r.p.read();
    expect(r.p._ps.state).toBe('off');
  });
  it('kesu（ban が off に 変わる）→ 次の 読みで off', async () => {
    const r = rig();
    await r.p.read();
    r.p._inner.answer = ok('丸の内');
    expect(r.p.pick(SP)).toBe('丸の内');
    r.files['ban.json'] = banOf(metaOf(), { state: 'off' });
    r.clock.t += 60000;
    await r.p.read();
    expect(r.p.pick(SP)).toBeNull();
  });
  it('同じ metaSha の 読み直しは sets/ を 取り直さない', async () => {
    const r = rig();
    await r.p.read();
    r.clock.t += 60000;
    await r.p.read();
    expect(r.calls.filter((u) => u.includes('/sets/')).length).toBe(1);
  });
  it('tick：60秒ごと・業務開始で すぐ 読む', async () => {
    const r = rig();
    let active = false;
    r.env.idle = () => ({ active, trip: false, raw: null });
    await r.p.read();
    const n0 = r.calls.length;
    r.clock.t += 5000;
    r.p.tick();
    expect(r.calls.length).toBe(n0);
    active = true;
    r.p.tick();
    await r.p.read();
    expect(r.calls.filter((u) => u.includes('ban.json')).length).toBe(2);
    r.clock.t += 60000;
    r.p.tick();
    await r.p.read();
    expect(r.calls.filter((u) => u.includes('ban.json')).length).toBe(3);
  });
});

describe('J4c 要件1 shadow（null を 返し 後で 数える）', () => {
  it('pick は null・押した 時は 答えを 呼ばない・後で n/town/diff/throw', async () => {
    const r = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    await r.p.setRun(RUN);
    await r.p.read();
    let called = 0;
    r.p._inner.answer = () => {
      called++;
      return { ok: true, town: '架空市見本台' };
    };
    expect(r.p.pick(SP)).toBeNull();
    expect(called).toBe(0);
    r.flush();
    expect(called).toBe(1);
    r.p._inner.answer = ok('違う町');
    r.p.pick(SP);
    r.flush();
    r.p._inner.answer = () => ({ ok: false, why: 'throw' });
    r.p.pick(SP);
    r.flush();
    r.p._inner.answer = ok(null);
    r.p.pick(SP);
    r.flush();
    const c = JSON.parse(r.env.ls.getItem('jusho-shadow-cnt'));
    expect(c).toMatchObject({ n: 4, town: 2, diff: 1, throw: 1 });
    expect(r.sent.filter((s) => s[0] === 'jusho-shadow-sum').length).toBe(0);
  });
  it('20 回目で sum（数は 札・set/at/run つき）', async () => {
    const r = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    await r.p.setRun(RUN);
    await r.p.read();
    r.p._inner.answer = ok('架空市見本台');
    for (let i = 0; i < 20; i++) r.p.pick(SP);
    r.flush();
    const s = r.sent.filter((x) => x[0] === 'jusho-shadow-sum');
    expect(s.length).toBe(1);
    expect(s[0][1]).toEqual({ 'jusho.n': 20, 'jusho.throw': 0, 'jusho.diff': 0, 'jusho.town': 20 });
    expect(s[0][2]).toEqual({ set: SET, at: AT, run: r.p._ps.runTag });
  });
  it('数えは 読み直しを 越えて 続く（ls）・別の at で 0 から', async () => {
    const r = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    await r.p.read();
    r.p._inner.answer = ok(null);
    r.p.pick(SP);
    r.flush();
    const r2 = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    r2.env.ls.setItem('jusho-shadow-cnt', r.env.ls.getItem('jusho-shadow-cnt'));
    await r2.p.read();
    r2.p._inner.answer = ok(null);
    r2.p.pick(SP);
    r2.flush();
    expect(JSON.parse(r2.env.ls.getItem('jusho-shadow-cnt')).n).toBe(2);
    const r3 = rig({ ban: banOf(metaOf(), { state: 'shadow', at: '2026-12-22T00:00:00.000Z' }) });
    r3.env.ls.setItem('jusho-shadow-cnt', r.env.ls.getItem('jusho-shadow-cnt'));
    await r3.p.read();
    r3.p._inner.answer = ok(null);
    r3.p.pick(SP);
    r3.flush();
    expect(JSON.parse(r3.env.ls.getItem('jusho-shadow-cnt')).n).toBe(1);
  });
});

// ---------- 送り（要件5・v2c）----------
function fakeSentry() {
  const made = [];
  const caught = [];
  class Scope {
    constructor() {
      this.tags = {};
    }
    setClient(c) {
      this.client = c;
    }
    clone() {
      const s = new Scope();
      s.client = this.client;
      s.tags = { ...this.tags };
      return s;
    }
    setTags(t) {
      Object.assign(this.tags, t);
    }
    captureMessage(m, lv) {
      caught.push({ m, lv, tags: { ...this.tags } });
    }
  }
  class BrowserClient {
    constructor(o) {
      this.o = o;
      made.push(o);
    }
    init() {}
  }
  return {
    made,
    caught,
    S: { BrowserClient, Scope, makeFetchTransport: () => 'tp', defaultStackParser: () => 'sp' },
  };
}
function sRig(o = {}) {
  const fs8 = fakeSentry();
  const g = {
    Sentry: fs8.S,
    SENTRY_DSN: 'https://k@o1.ingest.example/1',
    DKConfig: 'DK' in o ? o.DK : { ENV: 'test' },
    navigator: { userAgent: o.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', webdriver: !!o.wd },
  };
  const ls = makeLs();
  const snd = T.sender({ root: g, ls, now: () => 1, rnd16: () => '0123456789abcdef' });
  return { snd, fs8, g, ls };
}
const BASE = { set: SET, at: AT, run: 'r'.repeat(64) };

describe('J4c 要件5 送り（v2c）', () => {
  it('札＝set/at/run/dev/os/line＋数（字）・自前の client（transport・stackParser・integrations 0）', () => {
    const r = sRig();
    expect(r.snd.send('jusho-shadow-sum', { 'jusho.n': 20, 'jusho.throw': 0 }, BASE)).toBe(true);
    expect(r.fs8.made.length).toBe(1);
    expect(r.fs8.made[0]).toMatchObject({ sampleRate: 1, integrations: [], sendDefaultPii: false });
    expect(r.fs8.made[0].transport).toBe(r.fs8.S.makeFetchTransport);
    expect(r.fs8.made[0].stackParser).toBe(r.fs8.S.defaultStackParser);
    expect(r.fs8.caught[0].m).toBe('jusho-shadow-sum');
    expect(r.fs8.caught[0].tags).toEqual({
      'jusho.set': SET,
      'jusho.at': AT,
      'jusho.run': 'r'.repeat(64),
      'jusho.dev': '0123456789abcdef',
      'jusho.os': 'ios',
      'daikome.line': 'test',
      'jusho.n': '20',
      'jusho.throw': '0',
    });
  });
  it('start・sum は 1つの set＋at で 1回・why は 何回も（日に 1回は page が 見る）', () => {
    const r = sRig();
    r.snd.send('jusho-prepare-start', {}, BASE);
    r.snd.send('jusho-prepare-start', {}, BASE);
    r.snd.send('jusho-prepare-start', {}, { ...BASE, at: 'x2' });
    r.snd.send('jusho-why', { 'jusho.why': 'run' }, BASE);
    r.snd.send('jusho-why', { 'jusho.why': 'sha' }, BASE);
    expect(r.fs8.caught.map((c) => c.m)).toEqual([
      'jusho-prepare-start',
      'jusho-prepare-start',
      'jusho-why',
      'jusho-why',
    ]);
  });
  it('webdriver・DKConfig 無し・ENV 無し・base 無し・Sentry 無し → 送らない', () => {
    for (const o of [{ wd: true }, { DK: undefined }, { DK: {} }]) {
      const r = sRig(o);
      expect(r.snd.send('jusho-why', {}, BASE)).toBe(false);
      expect(r.fs8.caught.length).toBe(0);
    }
    const r = sRig();
    expect(r.snd.send('jusho-why', {}, null)).toBe(false);
    delete r.g.Sentry;
    expect(r.snd.send('jusho-why', {}, BASE)).toBe(false);
  });
  it('line は 送る 時に 読む（後で 変わる → 新しい 値）', () => {
    const r = sRig();
    r.g.DKConfig = { ENV: 'prod' };
    r.snd.send('jusho-why', {}, BASE);
    expect(r.fs8.caught[0].tags['daikome.line']).toBe('prod');
  });
  it('dev は 16桁で 1台 1つ（ls）', () => {
    const r = sRig();
    expect(r.snd._dev()).toBe('0123456789abcdef');
    expect(r.ls.getItem('jusho-dev')).toBe('0123456789abcdef');
  });
  it('os', () => {
    const n = (ua, mt) => T.osOf({ userAgent: ua, maxTouchPoints: mt || 0 });
    expect(n('Mozilla/5.0 (Linux; Android 14)')).toBe('android');
    expect(n('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe('ios');
    expect(n('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5)).toBe('ios');
    expect(n('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0)).toBe('other');
    expect(n('Mozilla/5.0 (Windows NT 10.0)')).toBe('other');
  });
});

// ---------- RUN6 と runTag が 道具と 同じ ----------
describe('J4c RUN6・runTag は 道具（jusho-run.mjs・jusho-ban.mjs）と 同じ', () => {
  it('端末の runOfPage ＝ runOfLoaded・canon の runTag ＝ jusho-ban の runTag', async () => {
    const R = await import('../../scripts/jusho-run.mjs');
    const srcs = {};
    for (const [k, p] of Object.entries(R.RUN_PATHS))
      srcs[k] = fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
    const m = R.loadRun(srcs);
    const want = R.runOfLoaded(m);
    const g = {
      Business: m.business,
      DataRegistry: m.registry,
      JushoKotae: m.kotae,
      JushoTile: m.tile,
      JushoSochi: m.sochi,
      JushoIo: m.io,
    };
    const got = await T.runOfPage(subtle, g);
    expect(got).toEqual(want);
    expect(T.sameRun6(got, want)).toBe(true);
    expect(await T.runOfPage(subtle, { ...g, JushoIo: {} })).toBeNull();
    const Bn = await import('../../scripts/jusho-ban.mjs');
    const r = rig();
    await r.p.setRun(want);
    expect(r.p._ps.runTag).toBe(Bn.runTag(want));
    expect(T.canon({ b: [1, { d: 2, c: 'x' }], a: null })).toBe(
      Bn.canon({ b: [1, { d: 2, c: 'x' }], a: null })
    );
  });
});

// ---------- 要件4 読み込み ----------
describe('J4c 要件4 index.html・sw.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const FIVE = ['jusho-kotae', 'jusho-tile', 'jusho-io', 'jusho-sochi', 'jusho-tsunagu'];
  it('business.js の 後に 5本 この 順・data-registry より 後', () => {
    const at = (n) => html.indexOf(`<script src="js/${n}.js"></script>`);
    const b = at('business');
    expect(b).toBeGreaterThan(at('data-registry'));
    let prev = b;
    for (const n of FIVE) {
      const i = at(n);
      expect(i, n).toBeGreaterThan(prev);
      prev = i;
    }
  });
  it('sw.js の 先取りに 5本', () => {
    for (const n of FIVE) expect(sw).toContain(`'/js/${n}.js'`);
  });
  it('showScreen が 画面の 名を 置く', () => {
    expect(html).toMatch(/function showScreen\(name\) \{\s*window\.__dkScreen = name;/);
  });
  it('boot：要る 物が 無い → null（pick は null のまま）', () => {
    T._reset();
    expect(T.boot({})).toBeNull();
    expect(T.pick(SP)).toBeNull();
    const ctx = vm.createContext({});
    expect(ctx.JushoTsunagu).toBeUndefined();
  });
});
