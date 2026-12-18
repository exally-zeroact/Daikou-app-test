'use strict';
// ============================================================
// ★TORIKESHI 件3 TANMATSU（端末の 取消＋送る 形）★ 2026-12-18
//   定め＝reports/daikome_torikeshi_v8_3tanmatsu.md（net i の 答え）・MERGE RULE の 答え＝_v8_2edge.md
//   本物の business.js（同じ 倉庫を 共有する 2つの タブ）・trip-edit.js・job-sync.js・meisai-row.js を 回す。
// ============================================================
/* global vi */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const BUSINESS_JS_SOURCE = fs.readFileSync(path.join(ROOT, 'js', 'business.js'), 'utf8');
const TE = require(path.join(ROOT, 'js', 'trip-edit.js'));
const JS_PATH = path.join(ROOT, 'js', 'job-sync.js');
let JobSync = require(JS_PATH);
let MR;

function makeLocalStorage() {
  const store = Object.create(null);
  return {
    store,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
    key: (i) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
  };
}

// 1つの タブ＝1つの Business（倉庫は 共有）
function loadBusiness(ls) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.TripEdit = TE;
  sandbox.Meter = {
    getState: () => ({ distance_m: 0, business_distance_m: 10000, running: false }),
  };
  const fn = new Function(
    'window',
    'Meter',
    'localStorage',
    'dlog',
    'console',
    BUSINESS_JS_SOURCE + '\n;return window.Business;'
  );
  return fn(sandbox, sandbox.Meter, ls, () => {}, console);
}

// 2026-12-18 22:00 JST に 業務開始・22:10／22:30／22:50 に 代行（1000円／0円／2000円）
const T0 = Date.parse('2026-12-18T22:00:00+09:00');
const TRIP = [T0 + 10 * 60000, T0 + 30 * 60000, T0 + 50 * 60000];
const ROW = TRIP.map((t) => t + 2); // 行の 鍵は 代行より 1〜2ms 後（trip-edit.js:181-189）

let ls;
let A;
beforeAll(async () => {
  MR = await import(
    'file://' + path.join(ROOT, 'supabase/functions/dk-sync-jobs/meisai-row.js').replace(/\\/g, '/')
  );
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  ls = makeLocalStorage();
  A = loadBusiness(ls);
  A.start();
  [
    [1500, 1000],
    [800, 0],
    [2500, 2000],
  ].forEach(([m, yen], i) => {
    vi.setSystemTime(TRIP[i] + 5 * 60000);
    A.onTripEnd(m, yen, TRIP[i]);
  });
  vi.setSystemTime(T0 + 60 * 60000);
});
afterEach(() => {
  vi.useRealTimers();
  delete globalThis.localStorage;
  delete globalThis.DKConfig;
  delete globalThis.fetch;
});

const torikesu = (biz, row, extra) =>
  TE.torikesu(Object.assign({ rowKey: row, store: ls, business: biz, now: Date.now() }, extra));
const list = () => JSON.parse(ls.getItem('daikou_torikeshi') || 'null');

describe('件3 net i：3つ（1000/0/2000）の 2つ目を 取り消す', () => {
  it('業務＝代行2・売上3000・回数2・実車−800・空車+800・取消1', () => {
    const before = A.getReport();
    expect(before.actual_total_m).toBe(4800);
    expect(before.empty_distance_m).toBe(5200);
    const r = torikesu(A, ROW[1]);
    expect(r).toMatchObject({ ok: true, already: false });
    const rep = A.getReport();
    expect(rep.trips.map((t) => t.start_time)).toEqual([TRIP[0], TRIP[2]]);
    expect(rep.fare_total_yen).toBe(3000);
    expect(rep.trip_count).toBe(2);
    expect(rep.actual_total_m).toBe(4000);
    expect(rep.empty_distance_m).toBe(6000);
    expect(rep.torikeshi_trips.length).toBe(1);
    expect(rep.torikeshi_trips[0]).toMatchObject({
      start_time: TRIP[1],
      distance_m: 800,
      fare_yen: 0,
      torikeshi_at: T0 + 60 * 60000,
    });
    // 名簿は 1札・鍵は 行で なく 代行の 時刻
    expect(list()).toEqual([
      {
        trip_key: TRIP[1],
        shift_start: T0,
        distance_m: 800,
        fare_yen: 0,
        customer_id: null,
        customer_name: null,
        payment_type: 'cash',
        torikeshi_at: T0 + 60 * 60000,
      },
    ]);
    // 倉庫の 控えも 同じ
    const saved = JSON.parse(ls.getItem('daikou_business_state'));
    expect(saved.trips.length).toBe(2);
    expect(saved.torikeshi_trips.length).toBe(1);
  });

  it('送る 形＝席 1・2（取消）・3／trips[] は 生きた 代行だけ／終了の 履歴も 同じ', () => {
    torikesu(A, ROW[1]);
    vi.setSystemTime(T0 + 90 * 60000);
    A.end();
    const hist = JSON.parse(ls.getItem('daikou_business_history'));
    expect(hist[0].torikeshi_trips.length).toBe(1);
    const p = JobSync.toPayload(hist[0], list());
    expect(p.trips.map((t) => [t.start_time, t.seq])).toEqual([
      [TRIP[0], 1],
      [TRIP[2], 3],
    ]);
    expect(p.torikeshi_trips).toEqual([
      {
        trip_start_ms: TRIP[1],
        distance_m: 800,
        fare_yen: 0,
        customer_name: '',
        payment_type: 'cash',
        torikeshi_at: T0 + 60 * 60000,
        seq: 2,
      },
    ]);
    expect(p.fare_total_yen).toBe(3000);
    expect(p.trip_count).toBe(2);
    expect(p.actual_total_m).toBe(4000);
    expect(p.empty_distance_m).toBe(6000);
  });

  it('2回 押す＝2回目は ok:true already（名簿は 1札の まま）', () => {
    expect(torikesu(A, ROW[1]).ok).toBe(true);
    expect(torikesu(A, ROW[1])).toEqual({ ok: true, already: true });
    expect(list().length).toBe(1);
  });

  it('古い 控えの タブが 保存しても 取り消した 代行は 生き返らない（読むだけの タブも 当てて 書く）', () => {
    const B = loadBusiness(ls);
    B.load(); // 取消の 前の 控え
    expect(B.getState().trips.length).toBe(3);
    torikesu(A, ROW[1]);
    B.save();
    const saved = JSON.parse(ls.getItem('daikou_business_state'));
    expect(saved.trips.map((t) => t.start_time)).toEqual([TRIP[0], TRIP[2]]);
    expect(saved.fare_total_yen).toBe(3000);
    expect(B.getState().trip_count).toBe(2);
  });

  it('名簿を 書いた 直後に 落ちた＝開き直しで 揃う', () => {
    A.save();
    ls.setItem(
      'daikou_torikeshi',
      JSON.stringify([{ trip_key: TRIP[1], shift_start: T0, torikeshi_at: 1 }])
    );
    const C = loadBusiness(ls);
    C.load();
    expect(C.getState().trips.length).toBe(2);
    expect(C.getReport().fare_total_yen).toBe(3000);
  });

  it('名簿が 壊れている（"{bad"）＝字は 退けて 残り・次の 取消は 効く', () => {
    ls.setItem('daikou_torikeshi', '{bad');
    expect(torikesu(A, ROW[1]).ok).toBe(true);
    const kow = Object.keys(ls.store).filter((k) => k.startsWith('daikou_torikeshi_kowareta_'));
    expect(kow.length).toBe(1);
    expect(ls.getItem(kow[0])).toBe('{bad');
    expect(list().length).toBe(1);
    expect(A.getState().trips.length).toBe(2);
  });

  it('窓の 外（業務終了の 後・読むだけ の タブ）＝書かない', () => {
    expect(torikesu(A, ROW[1], { readOnly: true })).toMatchObject({
      ok: false,
      reason: 'yomidake',
    });
    A.end();
    expect(torikesu(A, ROW[1])).toMatchObject({ ok: false, reason: 'eigyou_owari' });
    expect(ls.getItem('daikou_torikeshi')).toBeNull();
  });

  it('保存できない＝ok:false・名簿は 書かない', () => {
    const fake = Object.assign({}, A, { save: () => false, getState: A.getState });
    expect(torikesu(fake, ROW[1])).toMatchObject({ ok: false, reason: 'hozon_dekinai' });
    expect(ls.getItem('daikou_torikeshi')).toBeNull();
  });

  it('名簿を 書けない＝ok:false・業務は 変わらない', () => {
    const real = ls.setItem;
    ls.setItem = (k, v) => {
      if (k === 'daikou_torikeshi') throw new Error('QuotaExceeded');
      return real(k, v);
    };
    expect(torikesu(A, ROW[1])).toMatchObject({ ok: false, reason: 'kakenai' });
    ls.setItem = real;
    expect(A.getState().trips.length).toBe(3);
  });

  it('同じ 時刻の 代行が 2つ＝札 1つで 両方 移す（まとめない）', () => {
    const s = {
      start_time: 5,
      fare_total_yen: 300,
      trip_count: 3,
      actual_total_m: 30,
      empty_distance_m: 1,
      trips: [
        { start_time: 100, end_time: 110, distance_m: 10, fare_yen: 100 },
        { start_time: 100, end_time: 120, distance_m: 10, fare_yen: 100 },
        { start_time: 200, end_time: 210, distance_m: 10, fare_yen: 100 },
      ],
    };
    const L = [{ trip_key: 100, shift_start: 5, torikeshi_at: 9 }];
    const a = TE.ateru(s, L);
    expect(a.trips.length).toBe(1);
    expect(a.torikeshi_trips.length).toBe(2);
    expect(a).toMatchObject({
      fare_total_yen: 100,
      trip_count: 1,
      actual_total_m: 10,
      empty_distance_m: 21,
    });
    expect(TE.ateru(a, L)).toBe(a); // 同じ 入力→同じ 出力（2回目は 動かない）
    expect(TE.ateru(s, [{ trip_key: 100, shift_start: 6 }])).toBe(s); // 別の 業務の 札は 当たらない
  });
});

describe('件3 MERGE RULE（_v8_2edge.md の 手書きの 答え）を 端末の toPayload で', () => {
  const tr = (st, end, yen) => ({ start_time: st, end_time: end, distance_m: 100, fare_yen: yen });
  const shift = {
    start_time: 1,
    trips: [tr(null, 1, 10), tr(1000, 2, 20), tr(2000, 3, 30), tr(3000, 4, 40), tr(3000, 5, 50)],
  };
  it('2000 を 取消・倉庫だけの 1500 を Edge が 足す＝席 6つ', () => {
    const p = JobSync.toPayload(shift, [{ trip_key: 2000, shift_start: 1, torikeshi_at: 7 }]);
    expect(p.trips.map((t) => [t.start_time, t.seq])).toEqual([
      [null, 1],
      [1000, 2],
      [3000, 4],
      [3000, 5],
    ]);
    expect(p.torikeshi_trips.map((t) => [t.trip_start_ms, t.seq])).toEqual([[2000, 3]]);
    // 受け口（同じ 関数）へ 渡す
    const z = MR.torikeshiZaseki({
      trips: p.trips,
      torikeshi: p.torikeshi_trips,
      kiroku: [{ trip_start_ms: 1500 }],
    });
    expect(z.map((x) => [x.key, x.seq, x.torikeshi ? 'cancel' : 'live', x.item.fare_yen])).toEqual([
      [null, 1, 'live', 10],
      [1000, 2, 'live', 20],
      [1500, 3, 'cancel', undefined],
      [2000, 4, 'cancel', 30],
      [3000, 5, 'live', 40],
      [3000, 6, 'live', 50],
    ]);
  });
  it('3000 を 取消＝2つとも 取消・席 5・6 は 残る', () => {
    const p = JobSync.toPayload(shift, [{ trip_key: 3000, shift_start: 1 }]);
    expect(p.trips.map((t) => t.start_time)).toEqual([null, 1000, 2000]);
    expect(p.torikeshi_trips.map((t) => t.trip_start_ms)).toEqual([3000, 3000]);
    const z = MR.torikeshiZaseki({
      trips: p.trips,
      torikeshi: p.torikeshi_trips,
      kiroku: [{ trip_start_ms: 1500 }],
    });
    expect(z.map((x) => [x.key, x.seq, x.torikeshi])).toEqual([
      [null, 1, false],
      [1000, 2, false],
      [1500, 3, true],
      [2000, 4, false],
      [3000, 5, true],
      [3000, 6, true],
    ]);
    // 端末の 席は 倉庫だけの 行を 知らない 分 ずれる＝Edge が 同じ 関数で 決め直す（index.ts は z.seq で 上書き）
    expect(p.torikeshi_trips.map((t) => t.seq)).toEqual([4, 5]);
  });
  it('名簿が 無い（null）＝送る 形は 今までと 同じ（torikeshi_trips の 欄 無し）', () => {
    globalThis.localStorage = makeLocalStorage();
    const a = JobSync.toPayload(shift);
    const b = JobSync.toPayload(shift, []);
    expect(a).toEqual(b);
    expect('torikeshi_trips' in a).toBe(false);
    expect(a.trips.map((t) => t.seq)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('件3 §3 selectUnsynced：okuranai の 門が 先・届いていない 取消は 送る', () => {
  const s = { start_time: 10, trips: [{ start_time: 11, distance_m: 1, fare_yen: 1 }] };
  const L = [{ trip_key: 11, shift_start: 10 }];
  it('送信済み＋届いていない 取消＝送る／届いた＝送らない', () => {
    expect(JobSync.selectUnsynced([s], ['10'], [], L, []).length).toBe(1);
    expect(JobSync.selectUnsynced([s], ['10'], [], L, ['10:11']).length).toBe(0);
    expect(JobSync.selectUnsynced([s], ['10'], [], [], []).length).toBe(0);
  });
  it('前の 会社の 勤務（okuranai）＋名簿の 札＝送らない', () => {
    expect(JobSync.selectUnsynced([s], ['10'], ['10'], L, []).length).toBe(0);
    expect(JobSync.selectUnsynced([s], [], ['10'], L, []).length).toBe(0);
  });
  it('勤務に 無い 鍵の 札では 送り続けない', () => {
    expect(
      JobSync.selectUnsynced([s], ['10'], [], [{ trip_key: 99, shift_start: 10 }], []).length
    ).toBe(0);
  });
});

describe('件3 §3 送って 受け取られたら 取消の 印（daikou_torikeshi_okutta）', () => {
  it('受け取られた 中身に 在った 鍵だけ 印を 付け、次は 送らない', async () => {
    torikesu(A, ROW[1]);
    A.end();
    globalThis.localStorage = ls;
    ls.setItem('dk_license_company', 'tok');
    ls.setItem('dk_sync_company', 'tok');
    ls.setItem('DAIKOME_DEVICE_ID', 'dev');
    ls.setItem('dk_resend_once_v1', '1');
    ls.setItem('daikou_torikeshi_okutta', '{broken'); // 読めない 印＝[] から
    globalThis.DKConfig = { fn: (n) => 'https://example.invalid/' + n, headers: () => ({}) };
    const bodies = [];
    globalThis.fetch = async (url, opt) => {
      const body = JSON.parse(opt.body);
      bodies.push(body);
      return { json: async () => ({ ok: true, accepted: body.shifts.map((x) => x.start_time) }) };
    };
    delete require.cache[require.resolve(JS_PATH)];
    JobSync = require(JS_PATH);
    const r = await JobSync.sync();
    expect(r.sent).toBe(1);
    expect(bodies[0].shifts[0].torikeshi_trips.map((t) => t.trip_start_ms)).toEqual([TRIP[1]]);
    expect(JSON.parse(ls.getItem('daikou_torikeshi_okutta'))).toEqual([T0 + ':' + TRIP[1]]);
    const r2 = await JobSync.sync();
    expect(r2.reason).toBe('nothing_to_send');
  });
});
