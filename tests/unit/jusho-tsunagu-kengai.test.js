// ============================================================
// ★KURABE-KENGAI A1（2027-01-01）圏外でも 最後に 良く 読めた 札と 一式で 続ける★
//   定め＝C:/Users/zeroa/reports/daikome_kengai_A1_v3_2027-01-01.md（S1〜S8）
//   偽物は 網・箱・時計だけ。地図の 中身（inner.setMeta／answer）は 受けた 事だけ 数える（中身は j4b2 が 見る）
//   わざと壊す：寿命を 180秒に 戻す → S3 赤／400 を 保つ 側に する → S2 赤／tick に visible を 戻す → S5 赤
// ============================================================
'use strict';

const crypto = require('crypto');
const T = require('../../js/jusho-tsunagu.js');
// 指紋（sha）は 別の 糸で 走る＝走って いる 本数を 数え、matsu が 0 に なるまで 待つ
let shaHashiru = 0;
const subtle = {
  digest: (...a) => {
    shaHashiru++;
    return crypto.webcrypto.subtle.digest(...a).finally(() => void shaHashiru--);
  },
};
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

const H = 3600000;
const MIN = 60000;
const HOST = 'https://st.example/';
const PAIR = T.KEY_HOST + 'meta/pair';
const RUN = {
  business: 'a'.repeat(64),
  registry: 'b'.repeat(64),
  kotae: 'c'.repeat(64),
  tile: 'd'.repeat(64),
  sochi: 'e'.repeat(64),
  io: 'f'.repeat(64),
};
const SP = { lat: 33.8, lng: 132.7 };
const SET1 = 'a'.repeat(16);
const SET2 = 'b'.repeat(16);

function ichi(set, at, state, o = {}) {
  const mb = Buffer.from(
    JSON.stringify({ v: 3, files: { 'kaku.bin': sha(set) }, hdr: {}, run: RUN, ...(o.meta || {}) })
  );
  const ban = { v: 4, state, set, at, metaSha: sha(mb), rireki: [], ...(o.ban || {}) };
  return { ban: Buffer.from(JSON.stringify(ban)), set, mb };
}

// 端末 1台：箱・印・時計・網は 頁を またいで 残る
function tanmatsu(o = {}) {
  const d = {
    t: Date.UTC(2027, 0, 1, 9, 0, 0),
    st: { ban: 200, sets: 200 }, // 200／番号／'down'／'hang'
    vis: true,
    shift: { start: null, active: false },
    pages: 0,
    gets: [],
    signals: [],
    metas: [],
    box: new Map(),
    ls: new Map(),
    now: ichi(SET1, 'A1', o.state || 'shadow'),
  };
  const res = (st, buf) => ({
    status: st,
    ok: st === 200,
    arrayBuffer: async () => new Uint8Array(buf || Buffer.alloc(0)).buffer,
    headers: { get: () => null },
  });
  const url = (r) => (typeof r === 'string' ? r : r.url);
  const cache = {
    match: async (k) => (d.box.has(url(k)) ? new Response(d.box.get(url(k))) : undefined),
    put: async (k, r) => void d.box.set(url(k), new Uint8Array(await r.arrayBuffer())),
    delete: async (k) => d.box.delete(url(k)),
    keys: async () => [...d.box.keys()].map((u) => ({ url: u })),
  };
  d.hiraku = () => {
    const jobs = [];
    const env = {
      fetch: (u, opt) => {
        const k = u.slice(HOST.length).split('?')[0];
        d.gets.push(k);
        d.signals.push(opt && opt.signal);
        const s = k === 'ban.json' ? d.st.ban : d.st.sets;
        if (s === 'down') return Promise.reject(new TypeError('net'));
        if (s === 'hang') return new Promise(() => {});
        if (s !== 200) return Promise.resolve(res(s));
        if (k === 'ban.json') return Promise.resolve(res(200, d.now.ban));
        if (k === `sets/${d.now.set}.json`) return Promise.resolve(res(200, d.now.mb));
        return Promise.resolve(res(404));
      },
      caches: { has: async () => d.box.size > 0, open: async () => cache, keys: async () => [] },
      ls: {
        getItem: (k) => (d.ls.has(k) ? d.ls.get(k) : null),
        setItem: (k, v) => void d.ls.set(k, String(v)),
        removeItem: (k) => void d.ls.delete(k),
      },
      now: () => d.t,
      setTimeout: (f, ms) => jobs.push({ f, ms }),
      clearTimeout: () => {},
      AbortController,
      subtle,
      io: {},
      host: HOST,
      visible: () => d.vis,
      idle: () => ({ active: d.shift.active, trip: false, raw: null }),
      shift: () => d.shift,
      today: () => null,
      os: 'android',
      rnd16: () => String(++d.pages).padStart(16, '0'),
      send: async () => true,
      run: o.run || RUN,
    };
    const p = T.page(env);
    p._inner.setMeta = (set) => {
      d.metas.push(set);
      return true;
    };
    p._inner.off = () => {};
    p._inner.answer = () => ({ ok: true, town: '丸の内' });
    p._jobs = jobs;
    p._ps.stopped = false;
    return p;
  };
  d.pair = () => (d.box.has(PAIR) ? JSON.parse(Buffer.from(d.box.get(PAIR)).toString()) : null);
  d.down = () => void (d.st = { ban: 'down', sets: 'down' });
  return d;
}
// 指紋が 1本も 走って いない 回が 40回 続くまで ゆずる（回数だけで 待つと 混んだ 時に 先へ 進む）
const matsu = async () => {
  for (let shizuka = 0; shizuka < 40; shizuka++) {
    await new Promise((r) => setImmediate(r));
    if (shaHashiru > 0) shizuka = -1;
  }
};
const yomu = async (p) => {
  await p.read();
  await matsu();
};

describe('S1 組は 1つ', () => {
  it('良い 読みで 残る・圏外で 開き直しても 使う', async () => {
    const d = tanmatsu();
    await yomu(d.hiraku());
    expect(d.pair()).toMatchObject({ t: d.t });
    d.down();
    d.ls.delete('jusho-iki'); // 普通に 閉じた
    d.t += 20 * H;
    const p = d.hiraku();
    await yomu(p);
    expect(p._ps.state).toBe('shadow');
    expect(d.metas).toEqual([SET1, SET1]);
  });
  it('短い 道でも t が 進む', async () => {
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    d.t += 30 * MIN;
    await yomu(p);
    expect(d.pair().t).toBe(d.t);
    expect(d.gets.filter((k) => k.startsWith('sets/')).length).toBe(1);
  });
  it('箱の 中身が 壊れて いる → 使わない・消す', async () => {
    const d = tanmatsu();
    await yomu(d.hiraku());
    const o = d.pair();
    o.set += ' ';
    d.box.set(PAIR, Buffer.from(JSON.stringify(o)));
    d.ls.delete('jusho-iki');
    d.down();
    const p = d.hiraku();
    await yomu(p);
    expect(p._ps.state).toBe('off');
    expect(d.pair()).toBeNull();
  });
});

describe('S2 応答ごと', () => {
  for (const s of [400, 401, 403, 404, 410, 451])
    it(`ban ${s} → すぐ off・組を 消す`, async () => {
      const d = tanmatsu();
      const p = d.hiraku();
      await yomu(p);
      d.st.ban = s;
      d.t += MIN;
      await yomu(p);
      expect(p._ps.state).toBe('off');
      expect(d.pair()).toBeNull();
      // 後で 圏外に なっても 戻らない
      d.down();
      await yomu(p);
      expect(p._ps.state).toBe('off');
    });
  for (const s of [408, 429, 500, 503, 'down'])
    it(`ban ${s} → 保つ`, async () => {
      const d = tanmatsu();
      const p = d.hiraku();
      await yomu(p);
      d.st.ban = s;
      d.t += 5 * H;
      await yomu(p);
      expect(p._ps.state).toBe('shadow');
      expect(d.pair()).not.toBeNull();
    });
  it('200 off／形違い → off・消す', async () => {
    for (const b of [{ state: 'off' }, { v: 3 }, { metaSha: 'x' }]) {
      const d = tanmatsu();
      const p = d.hiraku();
      await yomu(p);
      d.now = ichi(SET1, 'A1', 'shadow', { ban: b });
      await yomu(p);
      expect(p._ps.state).toBe('off');
      expect(d.pair()).toBeNull();
    }
  });
  it('新しい 公開・一式 良い → 組が 替わる', async () => {
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    d.now = ichi(SET2, 'A2', 'shadow');
    await yomu(p);
    expect(JSON.parse(d.pair().ban).set).toBe(SET2);
    expect(p._ps.state).toBe('shadow');
  });
  for (const s of ['down', 404, 500])
    it(`新しい 公開・一式 ${s} → 古い 組へ 戻らない・次の 読みで 取り直す`, async () => {
      const d = tanmatsu();
      const p = d.hiraku();
      await yomu(p);
      d.now = ichi(SET2, 'A2', 'shadow');
      d.st.sets = s;
      await yomu(p);
      expect(p._ps.state).toBe('off');
      expect(d.pair()).toBeNull();
      d.st = { ban: 200, sets: 200 };
      await yomu(p);
      expect(p._ps.state).toBe('shadow');
      expect(p._ps.set).toBe(SET2);
    });
  it('新しい 公開の 版が 合わない → off・消す', async () => {
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    d.now = ichi(SET2, 'A2', 'shadow', { meta: { run: { ...RUN, x: '1' } } });
    await yomu(p);
    expect(p._ps.state).toBe('off');
    expect(d.pair()).toBeNull();
  });
  it('開き直し・同じ 公開・一式だけ 圏外 → 箱の 一式を 使う', async () => {
    const d = tanmatsu();
    await yomu(d.hiraku());
    d.ls.delete('jusho-iki');
    d.st.sets = 'down';
    d.t += MIN;
    const p = d.hiraku();
    await yomu(p);
    expect(p._ps.state).toBe('shadow');
  });
  it('返らない 網 → 10秒で 切って 保つ', async () => {
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    d.st.ban = 'hang';
    const y = p.read();
    await matsu();
    const j = p._jobs.filter((x) => x.ms === 10000).pop();
    expect(j).toBeTruthy();
    j.f();
    await y;
    expect(p._ps.state).toBe('shadow');
    expect(p._ps.reading).toBeNull();
  });
});

describe('S3 寿命', () => {
  const ato = async (state, ms, shift) => {
    const d = tanmatsu({ state });
    await yomu(d.hiraku());
    const t0 = d.t;
    d.ls.delete('jusho-iki');
    d.down();
    d.t = t0 + ms;
    if (shift) d.shift = { start: t0 + shift.at, active: shift.active };
    const p = d.hiraku();
    await yomu(p);
    return p._ps.state;
  };
  it('裏 71時間59分 使う・72時間01分 off', async () => {
    expect(await ato('shadow', 72 * H - MIN)).toBe('shadow');
    expect(await ato('shadow', 72 * H + MIN)).toBe('off');
  });
  it('表 47時間59分 使う・48時間01分 off', async () => {
    expect(await ato('on', 48 * H - MIN)).toBe('on');
    expect(await ato('on', 48 * H + MIN)).toBe('off');
  });
  it('表 47時間に 始めた 業務は 50時間でも・終われば off・72時間は 越えない', async () => {
    const at = 47 * H;
    expect(await ato('on', 50 * H, { at, active: true })).toBe('on');
    expect(await ato('on', 50 * H, { at, active: false })).toBe('off');
    expect(await ato('on', 72 * H + MIN, { at, active: true })).toBe('off');
    expect(await ato('on', 50 * H, { at: 49 * H, active: true })).toBe('off');
  });
  it('押した 時も 寿命を 見る（読み直しを 待たない）', async () => {
    const d = tanmatsu({ state: 'on' });
    const p = d.hiraku();
    await yomu(p);
    d.t += 48 * H - MIN;
    expect(p.pick(SP)).toBe('丸の内');
    d.t += 2 * MIN;
    expect(p.pick(SP)).toBeNull();
  });
  it('時計が 9分 戻る＝使う・11分＝off・戻っても 読み直しは 止まらない', async () => {
    expect(await ato('on', -9 * MIN)).toBe('on');
    expect(await ato('on', -11 * MIN)).toBe('off');
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    d.t -= 5 * H;
    const n = d.gets.length;
    p.tick();
    await matsu();
    expect(d.gets.length).toBeGreaterThan(n);
    expect(p._ps.state).toBe('shadow'); // 良く 読めた＝今の 時計で 数え直す
  });
});

describe('S5 隠れて いる 間・落ちて 休む 間', () => {
  it('隠れて いても 60秒ごとに 読む・組を 残す・地図は 触らない → 見えたら 圏外でも 使う', async () => {
    const d = tanmatsu();
    d.vis = false;
    const p = d.hiraku();
    p.tick();
    await matsu();
    expect(d.pair()).not.toBeNull();
    expect(d.metas).toEqual([]);
    d.t += MIN;
    const n = d.gets.length;
    p.tick();
    await matsu();
    expect(d.gets.length).toBe(n + 1);
    d.down();
    d.vis = true;
    p.onVisible(true);
    await matsu();
    expect(d.metas).toEqual([SET1]);
    expect(p._ps.state).toBe('shadow');
  });
  it('動いて いる 間に 隠れて 読んでも 持っている 地図を 捨てない', async () => {
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    d.vis = false;
    p.onVisible(false);
    d.t += MIN;
    p.tick();
    await matsu();
    d.vis = true;
    p.onVisible(true);
    expect(p._ps.state).toBe('shadow');
    expect(d.metas).toEqual([SET1]);
  });
  it('落ちた 後＝組は 残す・地図は 使わない', async () => {
    const d = tanmatsu();
    d.ls.set('jusho-iki', JSON.stringify({ k: SET1 + '|A1' }));
    const p = d.hiraku();
    await yomu(p);
    expect(p._ps.state).toBe('off');
    expect(d.metas).toEqual([]);
    expect(d.pair()).not.toBeNull();
  });
});

describe('S6 つながった 時', () => {
  it('返らない 読みを 切って すぐ 新しく 読む・切った 古い 読みは 後から 効かない', async () => {
    const d = tanmatsu();
    d.st.ban = 'hang';
    const p = d.hiraku();
    p.read();
    await matsu();
    const s = d.signals[0];
    d.st.ban = 200;
    p.onOnline();
    await matsu();
    expect(s.aborted).toBe(true);
    expect(p._ps.state).toBe('shadow');
    expect(p._ps.reading).toBeNull();
  });
  it('S8 隠れた まま 4秒だけ つながる → 組が 残る', async () => {
    const d = tanmatsu();
    d.vis = false;
    d.down();
    const p = d.hiraku();
    await yomu(p);
    d.t += 10000;
    d.st = { ban: 200, sets: 200 };
    p.onOnline();
    await matsu();
    d.down();
    expect(d.pair()).not.toBeNull();
  });
  it('地図の 待ちも 消す', async () => {
    const d = tanmatsu();
    const p = d.hiraku();
    await yomu(p);
    p._inner._st.fail = { x: { n: 4, at: d.t } };
    p.onOnline();
    await matsu();
    expect(p._inner._st.fail).toEqual({});
  });
});
