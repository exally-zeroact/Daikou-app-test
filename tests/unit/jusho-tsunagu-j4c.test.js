// ============================================================
// ★J4c v2（2026-12-21）住所の 置き場を 画面に 繋ぐ★
//   定め＝C:/Users/zeroa/reports/daikome_j4c_v2_2026-12-21.md（要件1〜5）
//   見る 事：
//     要件1 business の 押した 時＝pick が 字の 時だけ それ・他（null／空／物／Promise／投げる／無い）＝今の 道・便は 作られ 保存
//     要件2 jushoIdle＝読む だけ（写し）
//     要件3 ban.json → sets/<id>.json（sha）→ meta v3 → RUN6 → setMeta。読めない／古い（表 48時間・裏 72時間）→ off
//     要件1 shadow＝null を 返し 後で 数える・20 で sum を 1回
//     送り＝K1b v2（12-25・自分の 倉庫の 関数へ 11個・200 で 中身が true だけ 受かった）
//     RUN6＝scripts/jusho-run.mjs と 同じ 数・runTag＝jusho-ban と 同じ
//   わざと壊す：hook の typeof を 外す → Promise／物 が 住所に なり 赤／fresh を 見ない → 48時間 で 赤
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
    JSON.stringify({ v: 3, files: { 'kaku.bin': '1'.repeat(64) }, hdr: {}, run: RUN, ...o })
  );
}
function banOf(mb, o = {}) {
  return Buffer.from(
    JSON.stringify({
      v: 4,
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
    send: (m, t, b) => {
      sent.push([m, t, b]);
      return Promise.resolve(true);
    },
    dev: () => 'd'.repeat(16),
    rnd16: () => 'e'.repeat(16),
    run: o.run === undefined ? RUN : o.run,
    os: 'ios',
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
  it('48時間 古い → null（1秒前 は 字）・読めない 網 は 48時間 まで 保つ（A1 S3）', async () => {
    const r = rig();
    await r.p.read();
    r.p._inner.answer = ok('丸の内');
    r.clock.t += 48 * 3600000 - 1000;
    expect(r.p.pick(SP)).toBe('丸の内');
    r.clock.t += 2000;
    expect(r.p.pick(SP)).toBeNull();
    // 網が 落ちて いる 間の 読み → 48時間 を 越えたら off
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
    r.p._inner.answer = ok(null);
    r.p.pick(SP);
    r.flush();
    r.p._inner.answer = () => ({ ok: false, why: 'throw' }); // 最後（投げたら 止まる＝P2a）
    r.p.pick(SP);
    r.flush();
    const c = JSON.parse(r.env.ls.getItem('jusho-kazu'))[0].sum;
    expect(c).toMatchObject({ n: 4, town: 2, diff: 1, throw: 1 });
    expect(r.sent.filter((s) => s[0] === 'jusho-shadow-sum').length).toBe(0);
  });
  it('数は 30分 後の 良い 読みで 1通（札・set/at/run/dev つき・A2a）', async () => {
    const r = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    await r.p.setRun(RUN);
    await r.p.read();
    r.p._inner.answer = ok('架空市見本台');
    for (let i = 0; i < 20; i++) r.p.pick(SP);
    r.flush();
    r.clock.t += 30 * 60000;
    await r.p.read();
    await new Promise((d) => setImmediate(d));
    const s = r.sent.filter((x) => x[0] === 'jusho-shadow-sum');
    expect(s.length).toBe(1);
    expect(s[0][1]).toEqual({ 'jusho.n': 20, 'jusho.throw': 0, 'jusho.diff': 0, 'jusho.town': 20 });
    expect(s[0][2]).toEqual({ set: SET, at: AT, run: r.p._ps.runTag, dev: 'd'.repeat(16) });
  });
  it('数えは 読み直しを 越えて 続く（ls）・別の at で 0 から', async () => {
    const r = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    await r.p.setRun(RUN);
    await r.p.read();
    r.p._inner.answer = ok(null);
    r.p.pick(SP);
    r.flush();
    const r2 = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    r2.env.ls.setItem('jusho-kazu', r.env.ls.getItem('jusho-kazu'));
    await r2.p.setRun(RUN);
    await r2.p.read();
    r2.p._inner.answer = ok(null);
    r2.p.pick(SP);
    r2.flush();
    expect(JSON.parse(r2.env.ls.getItem('jusho-kazu')).map((x) => x.sum.n)).toEqual([2]);
    const r3 = rig({ ban: banOf(metaOf(), { state: 'shadow', at: '2026-12-22T00:00:00.000Z' }) });
    r3.env.ls.setItem('jusho-kazu', r.env.ls.getItem('jusho-kazu'));
    await r3.p.setRun(RUN);
    await r3.p.read();
    r3.p._inner.answer = ok(null);
    r3.p.pick(SP);
    r3.flush();
    expect(JSON.parse(r3.env.ls.getItem('jusho-kazu')).map((x) => x.sum.n)).toEqual([1, 1]);
  });
});

// ---------- 送り（K1b v2・自分の 倉庫へ）----------
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1b_tanmatsu_v2_2026-12-25.md
//   鍵の 一覧は 手で 書く（コードの 一覧を 読まない）
const T0 = Date.UTC(2026, 11, 25, 3, 0, 0);
const DEV_A = '0123456789abcdef';
function sRig(o = {}) {
  const posts = [];
  const timers = [];
  const clock = { t: T0 };
  const net = { fn: st(200) };
  const g = {
    SENTRY_DSN: 'https://k@o1.ingest.example/12', // 在っても 使わない
    DKConfig: 'DK' in o ? o.DK : { ENV: 'test', SB_URL: 'https://souko.example', ANON_KEY: 'ANON' },
    navigator: { userAgent: o.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', webdriver: !!o.wd },
    AbortController,
    setTimeout: (f, ms) => timers.push({ f, ms }),
    clearTimeout: (n) => {
      if (timers[n - 1]) timers[n - 1].cut = true;
    },
    fetch: (url, opt) => {
      posts.push({ url, opt });
      return net.fn(url, opt);
    },
  };
  const ls = 'ls' in o ? o.ls : makeLs();
  let c = 0;
  const rnd16 = o.rnd16 || (() => (++c).toString(16).padStart(16, '0'));
  const snd = T.sender({ root: g, ls, now: () => clock.t, rnd16 });
  const body = (i) => JSON.parse(posts[i].opt.body);
  return { snd, g, ls, posts, timers, clock, net, body };
}
// 倉庫の 返事（v＝中身・200 で なければ 中身は 読まれない＝読んだら 赤に なる 投げ）
const st =
  (status, h, v = true) =>
  async () => ({
    status,
    headers: { get: (k) => (h || {})[k] || null },
    json: async () => {
      if (status !== 200) throw new Error('200 で ないのに 中身を 読んだ');
      return v;
    },
  });
const BASE = { set: SET, at: AT, run: 'r'.repeat(64) };
const MSGS = ['jusho-prepare-start', 'jusho-shadow-sum', 'jusho-why'];
const KAZU = { 'jusho.n': 20, 'jusho.throw': 0, 'jusho.diff': 2, 'jusho.town': 19 };
const FUDA = { 'jusho-shadow-sum': KAZU, 'jusho-why': { 'jusho.why': 'run' } };
const RPC = 'https://souko.example/rest/v1/rpc/dk_jusho_kage_ireru';
const KYOTSU = {
  p_set: SET,
  p_at: AT,
  p_run: 'r'.repeat(64),
  p_dev: '0000000000000001',
  p_os: 'ios',
};
const NASHI = { p_n: null, p_throw: null, p_diff: null, p_town: null };

describe('K1b 送り（自分の 倉庫の 関数へ）', () => {
  it('宛先・頭・中身11個が 手書きと 完全に 同じ（数は 数の まま・ログインの 札 無し）', async () => {
    const r = sRig();
    expect(await r.snd.send('jusho-shadow-sum', KAZU, BASE)).toBe(true);
    expect(r.posts.length).toBe(1);
    expect(r.posts[0].url).toBe(RPC);
    const { signal, body, ...opt } = r.posts[0].opt;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(typeof body).toBe('string');
    expect(opt).toEqual({
      method: 'POST',
      headers: { apikey: 'ANON', Authorization: 'Bearer ANON', 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    expect(r.body(0)).toEqual({
      ...KYOTSU,
      p_msg: 'sum',
      p_why: '',
      p_n: 20,
      p_throw: 0,
      p_diff: 2,
      p_town: 19,
    });
  });
  it('start と why も いつも 11個（要らない 数は null）・共通の 物は 呼ぶ側が 変えられない・at は 切らない', async () => {
    const r = sRig();
    const at = 'a'.repeat(200);
    const hoka = { ...KAZU, company_id: 'C1', user: 'u', 'jusho.dev': 'nise', 'jusho.set': 'nise' };
    await r.snd.send('jusho-prepare-start', { ...hoka, 'jusho.why': 'x' }, { ...BASE, at });
    await r.snd.send('jusho-why', { ...hoka, 'jusho.why': 'sha' }, { ...BASE, at });
    expect(r.body(0)).toEqual({ ...KYOTSU, p_at: at, p_msg: 'start', p_why: '', ...NASHI });
    expect(r.body(1)).toEqual({ ...KYOTSU, p_at: at, p_msg: 'why', p_why: 'sha', ...NASHI });
    for (const m of ['hoka', 'toString', '__proto__'])
      expect(await r.snd.send(m, {}, BASE)).toBe(false);
    expect(r.posts.length).toBe(2);
  });
  it('sum の 数が 整数で ない → 送らず false', async () => {
    const r = sRig();
    for (const k of Object.keys(KAZU))
      for (const v of [undefined, null, NaN, '20', 1.5])
        expect(await r.snd.send('jusho-shadow-sum', { ...KAZU, [k]: v }, BASE)).toBe(false);
    expect(await r.snd.send('jusho-shadow-sum', undefined, BASE)).toBe(false);
    expect(r.posts.length).toBe(0);
  });
  it('200 でも 中身が true で なければ 受かって いない（false・字の true・1・null・読めない）', async () => {
    const yomenai = async () => ({
      status: 200,
      headers: { get: () => null },
      json: async () => {
        throw new SyntaxError('x');
      },
    });
    for (const fn of [...[false, 'true', 1, null, [true]].map((v) => st(200, {}, v)), yomenai]) {
      const r = sRig();
      r.net.fn = fn;
      for (const m of MSGS) expect(await r.snd.send(m, FUDA[m], BASE)).toBe(false);
      expect(r.ls.getItem('jusho-sent')).toBeNull();
      r.net.fn = st(200);
      expect(await r.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
      expect(r.posts.length).toBe(4);
    }
  });
  it('start は set＋at で 1回（受かった 後は 送らず true・頁を 開き直しても）・at が 違えば また・sum は 呼ぶ 度に 送る（段は page が 数える＝P2a）', async () => {
    const r = sRig();
    expect(await r.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
    expect(await r.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
    expect(r.posts.length).toBe(1);
    expect(await r.snd.send('jusho-shadow-sum', KAZU, BASE)).toBe(true);
    expect(await r.snd.send('jusho-shadow-sum', KAZU, BASE)).toBe(true);
    expect(r.posts.length).toBe(3);
    const r2 = sRig({ ls: r.ls });
    expect(await r2.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
    expect(r2.posts.length).toBe(0);
    expect(await r2.snd.send('jusho-prepare-start', {}, { ...BASE, at: 'x2' })).toBe(true);
    expect(r2.posts.length).toBe(1);
  });
  it('送らない：webdriver・向き先か 鍵が 無い／字で ない・base 欠け', async () => {
    const dame = [
      { wd: true },
      { DK: undefined },
      { DK: {} },
      { DK: { SB_URL: '', ANON_KEY: 'ANON' } },
      { DK: { SB_URL: '/', ANON_KEY: 'ANON' } },
      { DK: { SB_URL: 5, ANON_KEY: 'ANON' } },
      { DK: { SB_URL: 'https://souko.example' } },
      { DK: { SB_URL: 'https://souko.example', ANON_KEY: '' } },
    ];
    for (const o of dame) {
      const r = sRig(o);
      for (const m of MSGS)
        expect(await r.snd.send(m, FUDA[m], BASE), JSON.stringify(o)).toBe(false);
      expect(r.posts.length).toBe(0);
    }
    const r = sRig();
    for (const b of [null, { ...BASE, set: '' }, { ...BASE, at: null }, { ...BASE, run: null }])
      expect(await r.snd.send('jusho-why', {}, b)).toBe(false);
    expect(r.posts.length).toBe(0);
  });
  it('向き先の 末尾の / は 落とす', async () => {
    const r = sRig({ DK: { SB_URL: 'https://souko.example//', ANON_KEY: 'ANON' } });
    expect(await r.snd.send('jusho-why', { 'jusho.why': 'run' }, BASE)).toBe(true);
    expect(r.posts[0].url).toBe(RPC);
  });
  const shippai = {
    投げる: () => {
      throw new Error('x');
    },
    圏外: async () => {
      throw new TypeError('net');
    },
    500: st(500),
    202: st(202),
    400: st(400),
  };
  for (const [name, fn] of Object.entries(shippai)) {
    it(`${name} → false・札 無し・次に また 送れる`, async () => {
      const r = sRig();
      r.net.fn = fn;
      for (const m of MSGS) expect(await r.snd.send(m, FUDA[m], BASE)).toBe(false);
      expect(r.ls.getItem('jusho-sent')).toBeNull();
      r.net.fn = st(200);
      for (const m of MSGS) expect(await r.snd.send(m, FUDA[m], BASE)).toBe(true);
      expect(r.posts.length).toBe(6);
    });
  }
  it('10秒 返らない → 切って false・札 無し', async () => {
    const r = sRig();
    r.net.fn = () => new Promise(() => {});
    const p = r.snd.send('jusho-prepare-start', {}, BASE);
    expect(r.timers.map((x) => x.ms)).toEqual([10000]);
    expect(r.posts[0].opt.signal.aborted).toBe(false);
    r.timers[0].f();
    expect(await p).toBe(false);
    expect(r.posts[0].opt.signal.aborted).toBe(true);
    expect(r.ls.getItem('jusho-sent')).toBeNull();
  });
  it('頭だけ 来て 中身が 止まる → 10秒で 切る・後から 来た 投げは 飲む・次に また 送れる', async () => {
    const more = [];
    const kiku = (e) => more.push(e);
    process.on('unhandledRejection', kiku);
    try {
      for (const ato of ['nageru', 'kuru']) {
        const r = sRig();
        let ok, dame;
        let yonda;
        const yomu = new Promise((d) => (yonda = d));
        r.net.fn = async () => ({
          status: 200,
          headers: { get: () => null },
          json: () => {
            yonda();
            return new Promise((a, b) => {
              ok = a;
              dame = b;
            });
          },
        });
        const p = r.snd.send('jusho-prepare-start', {}, BASE);
        await yomu;
        expect(r.timers.map((x) => [x.ms, !!x.cut])).toEqual([[10000, false]]);
        r.timers[0].f();
        expect(await p).toBe(false);
        if (ato === 'nageru') dame(new Error('AbortError'));
        else ok(true);
        await new Promise((d) => setTimeout(d, 5));
        expect(r.ls.getItem('jusho-sent')).toBeNull();
        r.net.fn = st(200);
        expect(await r.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
        expect(r.posts.length).toBe(2);
      }
      expect(more).toEqual([]);
    } finally {
      process.off('unhandledRejection', kiku);
    }
  });
  it('429 → Retry-After の 間は 0通（数で 読めない → 60秒）', async () => {
    for (const [h, ms] of [
      [{ 'retry-after': '120' }, 120000],
      [{ 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' }, 60000],
      [{}, 60000],
    ]) {
      const r = sRig();
      r.net.fn = st(429, h);
      expect(await r.snd.send('jusho-why', { 'jusho.why': 'run' }, BASE)).toBe(false);
      r.net.fn = st(200);
      r.clock.t += ms - 1;
      expect(await r.snd.send('jusho-why', { 'jusho.why': 'sha' }, BASE)).toBe(false);
      expect(r.posts.length).toBe(1);
      r.clock.t += 1;
      expect(await r.snd.send('jusho-why', { 'jusho.why': 'sha' }, BASE)).toBe(true);
      expect(r.posts.length).toBe(2);
    }
  });
  it('同時：違う why は 2通・同じ why の 2つ目は 0・同じ 知らせでも at が 違えば 別', async () => {
    const r = sRig();
    const w = (x, b) => r.snd.send('jusho-why', { 'jusho.why': x }, b || BASE);
    const a = await Promise.all([w('sha'), w('range'), w('sha'), w('sha', { ...BASE, at: 'x2' })]);
    expect(a).toEqual([true, true, false, true]);
    expect(r.posts.length).toBe(3);
  });
  it('端末の 番号：公開ごとに 替わる・同じ 公開は 開き直しても 同じ・前の 形は 作り直す', async () => {
    const dev = (r, i) => r.body(i).p_dev;
    const ls = makeLs();
    ls.setItem('jusho-dev', DEV_A); // 前の 形（字 だけ・公開を またぐ）
    const r = sRig({ ls });
    await r.snd.send('jusho-why', {}, BASE);
    await r.snd.send('jusho-why', {}, BASE);
    expect(dev(r, 0)).not.toBe(DEV_A);
    expect(dev(r, 1)).toBe(dev(r, 0));
    expect(JSON.parse(ls.getItem('jusho-dev'))).toEqual({ k: `${SET}|${AT}`, d: dev(r, 0) });
    const r2 = sRig({ ls, rnd16: () => 'f'.repeat(16) });
    await r2.snd.send('jusho-why', {}, BASE);
    await r2.snd.send('jusho-why', {}, { ...BASE, at: 'x2' });
    expect(dev(r2, 0)).toBe(dev(r, 0));
    expect(dev(r2, 1)).toBe('f'.repeat(16));
  });
  it('箱が 無い／書けない → 頁の 間は 同じ 番号・受かった 札も memory で 1回', async () => {
    const kaku = makeLs();
    kaku.setItem = () => {
      throw new Error('full');
    };
    for (const ls of [null, kaku]) {
      const r = sRig({ ls });
      await r.snd.send('jusho-why', {}, BASE);
      expect(await r.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
      expect(await r.snd.send('jusho-prepare-start', {}, BASE)).toBe(true);
      expect(r.posts.length).toBe(2);
      expect(r.body(1).p_dev).toBe(r.body(0).p_dev);
    }
  });
  it('札は 箱を 読み直して 足す（送っている 間に 別の 札が 入っても 消さない）', async () => {
    const r = sRig();
    let ok200;
    r.net.fn = () => new Promise((d) => (ok200 = d));
    const p = r.snd.send('jusho-prepare-start', {}, BASE);
    r.ls.setItem('jusho-sent', JSON.stringify({ hoka: 5 }));
    ok200(await st(200)());
    expect(await p).toBe(true);
    expect(JSON.parse(r.ls.getItem('jusho-sent'))).toEqual({
      hoka: 5,
      [`jusho-prepare-start|${SET}|${AT}`]: T0,
    });
  });
  it('向き先は 送る 時に 読む（後で 変わる → 新しい 値）', async () => {
    const r = sRig();
    r.g.DKConfig = { SB_URL: 'https://hoka.example', ANON_KEY: 'B' };
    await r.snd.send('jusho-why', { 'jusho.why': 'run' }, BASE);
    expect(r.posts[0].url).toBe('https://hoka.example/rest/v1/rpc/dk_jusho_kage_ireru');
    expect(r.posts[0].opt.headers.apikey).toBe('B');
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

describe('P1a 要件6 受からなかった 時の 次（画面の 側）', () => {
  it('page の why：受からない → 札 無し・60秒 未満は 0・60秒で また・受かれば その日は 0', async () => {
    const r = rig({ ban: banOf(metaOf(), { metaSha: '9'.repeat(64) }) });
    let kotae = false;
    r.env.send = async (m, t, b) => {
      r.sent.push([m, t, b]);
      return kotae;
    };
    await r.p.setRun(RUN);
    const yomu = async (ms) => {
      r.clock.t += ms;
      await r.p.read();
      await new Promise((d) => setImmediate(d));
      return r.sent.length;
    };
    expect(await yomu(0)).toBe(1);
    expect(r.env.ls.getItem('jusho-why-page')).toBeNull();
    expect(await yomu(59999)).toBe(1);
    kotae = true;
    expect(await yomu(1)).toBe(2);
    expect(await yomu(120000)).toBe(2);
    expect(await yomu(24 * 3600 * 1000)).toBe(3);
  });
  it('sum：受からない → 30分 後に また・受かったら 増えるまで 送らない（A2a）', async () => {
    const r = rig({ ban: banOf(metaOf(), { state: 'shadow' }) });
    let kotae = false;
    r.env.send = async (m, t, b) => {
      r.sent.push([m, t, b]);
      return kotae;
    };
    await r.p.setRun(RUN);
    await r.p.read();
    r.p._inner.answer = ok('架空市見本台');
    for (let i = 0; i < 21; i++) r.p.pick(SP);
    r.flush();
    const yomu = async () => {
      r.clock.t += 30 * 60000;
      await r.p.read();
      await new Promise((d) => setImmediate(d));
      return r.sent.map((x) => x[1]['jusho.n']);
    };
    expect(await yomu()).toEqual([21]);
    kotae = true;
    expect(await yomu()).toEqual([21, 21]);
    expect(await yomu()).toEqual([21, 21]);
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
