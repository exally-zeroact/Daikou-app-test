'use strict';
/* global vi */
// ★RSLOG-B 止まった 側の 数え（端末）★ 2026-12-17・定め reports/daikome_rslog_B_2026-12-17.md の 6
//   (a) 左・右・道の上・向き無し・snap 古い・50m 超・穴を またぐ 向き・前後 10m 横 2m＝onroad
//   (b) 送る 物は 鍵6つだけ・座標の 数字が 無い
//   (c) 活性化 前＝0件・同意 OFF でも 活性化 後は 数える
//   (d) 200で 古い 方を 捨てる・送っている 間に 足しても 覚えた i だけ 消す・ok:false は 残す
//   (e) fetch が 投げても・固まっても sync() の 答えと 錠は 不変
//   (f) off:true で 空・24時間・done:true で 以後 0件（版が 上がれば また 数える）・送り続けない 3つ
//   (g') 数えている 時も 押した 時の 町名は 正解 20本と 1字も 同じ
const fs = require('fs');
const path = require('path');
const { S, run, C0, off } = require('./stop-side-scenarios.cjs');

const ROOT = path.join(__dirname, '..', '..');
const POLY = fs.readFileSync(path.join(ROOT, 'data/town-polygons-ehime.js'), 'utf8');
const JSP = path.join(ROOT, 'js', 'job-sync.js');
const BP = path.join(ROOT, 'js', 'business.js');

function store(init) {
  const m = Object.assign({}, init || {});
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
    setItem: (k, v) => {
      m[k] = String(v);
    },
    removeItem: (k) => {
      delete m[k];
    },
    _m: m,
  };
}
const ACT = { dk_license_company: 'tok', DAIKOME_DEVICE_ID: 'dev1' };

function loadJS(init, ver) {
  globalThis.localStorage = store(init);
  globalThis.DK_SW_CACHE = ver === undefined ? 'daikome-aaaaaaa' : ver;
  delete require.cache[require.resolve(JSP)];
  return require(JSP);
}
function loadB(JS) {
  global.window = { JobSync: JS };
  new Function('window', POLY)(global.window);
  delete require.cache[require.resolve(BP)];
  return require(BP);
}
const q = () => JSON.parse(globalThis.localStorage.getItem('dk_stopside_q') || '[]');

afterEach(() => {
  delete global.window;
  delete globalThis.localStorage;
  delete globalThis.DK_SW_CACHE;
  delete globalThis.fetch;
  delete globalThis.JobSync;
  delete globalThis.DKConfig; // 途中で 落ちても 本物の 設定を 次の 試験に 残さない
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ─── (a) 計算 ───
describe('(a) 左右の 計算', () => {
  const NOW = 1e12;
  // 北へ 走って 来た（20m→0m を 1秒ずつ 5m）
  const north = (n0) =>
    [0, 1, 2, 3, 4].map((i) => ({ ...off(C0, n0 + i * 5, 0), t: NOW - (5 - i) * 1000 }));
  let F;
  beforeEach(() => {
    F = loadB(null).__addressFormatter.stopSideFlag;
  });
  const flag = (spNE, snapNE, ring, snapAge) =>
    F({
      press: 'start',
      sp: spNE ? off(C0, spNE[0], spNE[1]) : null,
      snap: snapNE ? { ...off(C0, snapNE[0], snapNE[1]), t: NOW - (snapAge || 0) * 1000 } : null,
      ring: ring,
      now: NOW,
    });
  it('北へ 走って 西（左）に 8m＝offroad-L 6-10', () => {
    expect(flag([20, -8], [20, 0], north(0))).toMatchObject({ kind: 'offroad-L', off: '6-10' });
  });
  it('北へ 走って 東（右）に 15m＝offroad-R 10-20', () => {
    expect(flag([20, 15], [20, 0], north(0))).toMatchObject({ kind: 'offroad-R', off: '10-20' });
  });
  it('横 25m＝20+', () => {
    expect(flag([20, -25], [20, 0], north(0))).toMatchObject({ kind: 'offroad-L', off: '20+' });
  });
  it('前後に 10m ずれて 横 2m＝onroad（横の 距離だけ）', () => {
    expect(flag([30, 2], [20, 0], north(0))).toMatchObject({ kind: 'onroad', off: '<6' });
  });
  it('向きが 無い（走った 点が 無い）＝nohead', () => {
    const still = [0, 1, 2].map((i) => ({ ...off(C0, 20, 0), t: NOW - (3 - i) * 1000 }));
    expect(flag([20, -8], [20, 0], still)).toMatchObject({ kind: 'nohead' });
  });
  it('走ったが 15m に 届かない＝nohead', () => {
    const r = [
      { ...off(C0, 0, 0), t: NOW - 2000 },
      { ...off(C0, 5, 0), t: NOW - 1000 },
    ];
    expect(flag([20, -8], [20, 0], r).kind).toBe('nohead');
  });
  it('穴を またぐ 向きは 使わない（穴の 前に 東へ 走った・穴の 後は 止まり）＝nohead', () => {
    const r = [0, 1, 2, 3, 4].map((i) => ({ ...off(C0, 0, i * 5), t: NOW - 60000 + i * 1000 }));
    r.push({ ...off(C0, 20, 0), t: NOW - 2000 }, { ...off(C0, 20, 0), t: NOW - 1000 });
    expect(flag([20, -8], [20, 0], r).kind).toBe('nohead');
  });
  it('穴の 後に 北へ 走った＝そちらの 向きで 数える', () => {
    const r = [0, 1, 2, 3, 4].map((i) => ({ ...off(C0, 0, i * 5), t: NOW - 60000 + i * 1000 }));
    r.push(...north(0));
    expect(flag([20, -8], [20, 0], r).kind).toBe('offroad-L');
  });
  it('snap が 60秒より 古い・無い・sp 無し・50m 超＝nomatch', () => {
    expect(flag([20, -8], [20, 0], north(0), 61).kind).toBe('nomatch');
    expect(flag([20, -8], null, north(0)).kind).toBe('nomatch');
    expect(flag(null, [20, 0], north(0)).kind).toBe('nomatch');
    expect(flag([20, -55], [20, 0], north(0))).toMatchObject({ kind: 'nomatch', off: '20+' });
  });
  it('どの 印も 関数の 確かめ（checkItem の 決まり）を 通る 形', () => {
    const all = [
      flag([20, -8], [20, 0], north(0)),
      flag([30, 2], [20, 0], north(0)),
      flag([20, -8], null, north(0)),
      flag([20, -8], [20, 0], []),
    ];
    for (const x of all) {
      expect(['nohead', 'nomatch', 'onroad', 'offroad-L', 'offroad-R']).toContain(x.kind);
      expect(['<6', '6-10', '10-20', '20+']).toContain(x.off);
      if (x.kind === 'onroad') expect(x.off).toBe('<6');
      if (x.kind.startsWith('offroad')) expect(x.off).not.toBe('<6');
      expect(typeof x.diff).toBe('boolean');
    }
  });
});

// ─── (b)(c) 控えに 入る 物 ───
describe('(b)(c) 送る 物と 数える 端末', () => {
  const F = { v: 1, press: 'way', kind: 'offroad-L', off: '6-10', diff: false };
  it('(b) 鍵6つだけ・座標の 数字が 無い（画面と 同じ 道で 押して 控えを 見る）', async () => {
    vi.useFakeTimers();
    const JS = loadJS(ACT);
    const B = loadB(JS);
    run(B, vi, S[0]);
    await vi.runAllTimersAsync();
    const got = q();
    expect(got.length).toBe(S[0].press === 'start' ? 1 : 2); // 出発（run が 押す）＋ その 1本の 押し
    for (const x of got) {
      expect(Object.keys(x).sort()).toEqual(['b', 'i']);
      expect(Object.keys(x.b).sort()).toEqual(['diff', 'kind', 'off', 'press', 'v', 'ver']);
      expect(x.b.ver).toBe('daikome-aaaaaaa');
      expect(JSON.stringify(x.b)).not.toMatch(/\d{2}\.\d{3}/); // 緯度・経度の 形の 数が 無い
    }
  });
  it('(c) 活性化 前＝0件（会社 無し・端末 無し）', async () => {
    expect(await loadJS({}).stopSideAdd(F)).toBe(false);
    expect(q()).toEqual([]);
    expect(await loadJS({ dk_license_company: 'tok' }).stopSideAdd(F)).toBe(false);
    expect(q()).toEqual([]);
    // 画面の 道でも 計算に 入らない
    vi.useFakeTimers();
    const B = loadB(loadJS({}));
    run(B, vi, S[0]);
    await vi.runAllTimersAsync();
    expect(q()).toEqual([]);
  });
  it('(c) 同意 OFF でも 活性化 後は 数える', async () => {
    const JS = loadJS({ ...ACT, daikome_training_enabled: 'false', dk_training_consent: '0' });
    expect(await JS.stopSideAdd(F)).toBe(true);
    expect(q().length).toBe(1);
  });
  it('版名が 取れない＝unknown で 数える（関数の 字の 決まりを 通る）', async () => {
    const JS = loadJS(ACT, null);
    await JS.stopSideAdd(F);
    expect(q()[0].b.ver).toBe('unknown');
  });
});

// ─── (d) 控えと 送り ───
function okFetch(body, hold) {
  return vi.fn(async () => {
    if (hold) await hold;
    return { json: async () => body };
  });
}
describe('(d) 控え 200・覚えた i だけ 消す', () => {
  const F = { v: 1, press: 'end', kind: 'onroad', off: '<6', diff: true };
  it('200で 古い 方を 捨てる・壊れた 控え＝空', async () => {
    const JS = loadJS({ ...ACT, dk_stopside_q: '{壊れ' });
    for (let k = 0; k < 205; k++) await JS.stopSideAdd({ ...F, press: k < 5 ? 'start' : 'end' });
    const got = q();
    expect(got.length).toBe(200);
    expect(got.every((x) => x.b.press === 'end')).toBe(true); // 頭の 5件（start）が 捨てられた
    expect(new Set(got.map((x) => x.i)).size).toBe(200);
  });
  it('頭 50件だけ 送る・送っている 間に 足した 物は 残る', async () => {
    const JS = loadJS(ACT);
    for (let k = 0; k < 60; k++) await JS.stopSideAdd(F);
    let open;
    const hold = new Promise((r) => (open = r));
    globalThis.fetch = okFetch({ ok: true, used: 50 }, hold);
    const p = JS.stopSideSend();
    await Promise.resolve();
    await JS.stopSideAdd({ ...F, press: 'start' });
    open();
    expect(await p).toBe('sent');
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.items.length).toBe(50);
    expect(Object.keys(body).sort()).toEqual(['device_id', 'items', 'url_token']);
    expect(globalThis.fetch.mock.calls[0][0]).toMatch(/\/functions\/v1\/dk-stop-side$/);
    const left = q();
    expect(left.length).toBe(11);
    expect(left[10].b.press).toBe('start');
  });
  it('ok:false（倉庫の 失敗）・投げた＝消さない', async () => {
    const JS = loadJS(ACT);
    await JS.stopSideAdd(F);
    globalThis.fetch = okFetch({ ok: false, reason: 'db_error' });
    expect(await JS.stopSideSend()).toBe('kept');
    globalThis.fetch = vi.fn(async () => {
      throw new Error('net');
    });
    expect(await JS.stopSideSend()).toBe('kept');
    expect(q().length).toBe(1);
  });
  it('同時に 1本まで', async () => {
    const JS = loadJS(ACT);
    await JS.stopSideAdd(F);
    let open;
    globalThis.fetch = okFetch({ ok: true }, new Promise((r) => (open = r)));
    const p1 = JS.stopSideSend();
    expect(await JS.stopSideSend()).toBe('busy');
    open();
    await p1;
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});

// ─── (e) 業務の 送りを 変えない ───
describe('(e) fetch が 投げても 固まっても sync() は 不変', () => {
  it('業務の 送りが nothing_to_send の 後に 送る・固まっても sync は すぐ 返り 錠も 外れる', async () => {
    vi.useFakeTimers();
    const JS = loadJS({ ...ACT, daikou_business_history: '[]' });
    globalThis.DKConfig = require(path.join(ROOT, 'js', 'dk-config.js'));
    await JS.stopSideAdd({ v: 1, press: 'way', kind: 'nohead', off: '<6', diff: false });
    globalThis.fetch = vi.fn(() => new Promise(() => {})); // 固まる
    const r = await JS.sync();
    expect(r).toMatchObject({ ok: true, sent: 0, reason: 'nothing_to_send' });
    await vi.advanceTimersByTimeAsync(0);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    // 錠は 外れている＝次の sync も 返る（業務の 送りを 待たせない）
    const r2 = await JS.sync();
    expect(r2.reason).toBe('nothing_to_send');
    // 10秒で 切れて 控えは 残る
    await vi.advanceTimersByTimeAsync(10001);
    expect(q().length).toBe(1);
  });
  it('投げても sync の 答えは 同じ・not_activated は 送らない', async () => {
    const JS = loadJS({ dk_license_company: 'tok' });
    globalThis.fetch = vi.fn(async () => {
      throw new Error('x');
    });
    const r = await JS.sync();
    expect(r).toMatchObject({ ok: false, reason: 'not_activated' });
    await new Promise((res) => setTimeout(res, 0));
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

// ─── (f) 止める 口 ───
describe('(f) off・done・送り続けない', () => {
  const F = { v: 1, press: 'way', kind: 'offroad-R', off: '20+', diff: false };
  it('off:true＝空・24時間 数えない', async () => {
    const JS = loadJS(ACT);
    await JS.stopSideAdd(F);
    globalThis.fetch = okFetch({ ok: true, off: true, used: 1 });
    expect(await JS.stopSideSend()).toBe('off24');
    expect(q()).toEqual([]);
    expect(JS.stopSideOn()).toBe(false);
    expect(await JS.stopSideAdd(F)).toBe(false);
    const until = Number(globalThis.localStorage.getItem('dk_stopside_off_until'));
    expect(until - Date.now()).toBeGreaterThan(23.9 * 3600 * 1000);
  });
  it('done:true＝空・この 版では もう 数えない・版が 上がれば また 数える', async () => {
    const JS = loadJS(ACT);
    await JS.stopSideAdd(F);
    globalThis.fetch = okFetch({ ok: true, off: true, done: true, used: 1 });
    expect(await JS.stopSideSend()).toBe('done');
    expect(q()).toEqual([]);
    expect(globalThis.localStorage.getItem('dk_stopside_done')).toBe('daikome-aaaaaaa');
    expect(JS.stopSideOn()).toBe(false);
    expect(await JS.stopSideAdd(F)).toBe(false);
    // 新しい 版
    const m = globalThis.localStorage._m;
    const JS2 = loadJS(m, 'daikome-bbbbbbb');
    expect(await JS2.stopSideAdd(F)).toBe(true);
  });
  it.each(['too_many', 'invalid_url', 'unknown_device'])(
    '%s＝空・24時間（送り続けない）',
    async (reason) => {
      const JS = loadJS(ACT);
      await JS.stopSideAdd(F);
      globalThis.fetch = okFetch({ ok: false, reason });
      expect(await JS.stopSideSend()).toBe('giveup');
      expect(q()).toEqual([]);
      expect(JS.stopSideOn()).toBe(false);
    }
  );
});

// ─── (g') 数えている 時も 町名は 同じ ───
describe("(g') 数えて いる 時も 押した 時の 町名は 正解と 1字も 同じ", () => {
  const want = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'tests/fixtures/stop-side-addr-20.json'), 'utf8')
  );
  it.each(S.map((s, i) => [i, s.name]))('%i %s', async (i) => {
    vi.useFakeTimers();
    const JS = loadJS(ACT);
    const B = loadB(JS);
    const a = run(B, vi, S[i]);
    expect({ name: S[i].name, press: S[i].press, addr: a == null ? null : a }).toEqual(want[i]);
    await vi.runAllTimersAsync();
    expect(q().length).toBe(S[i].press === 'start' ? 1 : 2);
  });
});
