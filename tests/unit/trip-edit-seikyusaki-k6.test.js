'use strict';
// ============================================================
// ★K6 履歴から 直すと 請求先の 宛名が 空・触らず 保存で 請求書が 現金に 化けた★ 2026-12-03
//   定め＝memory daikome_k6_sadame_2026-12-03.md（T1〜T5・変な所）
//   ★T2 の 行は customer_id:null の 鍵を 明示する★（鍵無しだと 直す 前の コードでも 緑＝空振り）
// ============================================================
/* global vi */
const fs = require('fs');
const path = require('path');
const TE = require(path.resolve(__dirname, '..', '..', 'js', 'trip-edit.js'));

const RIDE_KEY = 'daikou_history_Tue Aug 04 2026';
const TRIP = 1785835513046;
const SHIFT = 1785830000000;
const CO = { customer_id: 'co-1', customer_name: '標様建設', customer_note: '会長' };

function fakeStore(init) {
  const m = Object.assign({}, init);
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => {
      m[k] = String(v);
    },
    _json: (k) => JSON.parse(m[k] || 'null'),
  };
}

const sentTrip = (over) =>
  Object.assign(
    { start_time: TRIP, distance_m: 5362, fare_yen: 3000, payment_type: 'invoice' },
    CO,
    over || {}
  );

// 古い 履歴の 行＝請求先が 空（customer_id:null の 鍵が 在る）
const oldRide = (over) =>
  Object.assign(
    {
      trip_key: TRIP,
      distance_m: 5362,
      fare: 3000,
      meter_fare: 3000,
      extras: [],
      discounts: [],
      waypoints: [],
      customer_id: null,
      customer_name: null,
      customer_note: null,
    },
    over || {}
  );

function setup(o) {
  const opt = o || {};
  const stTrip = opt.stateTrip || sentTrip();
  const st = {
    start_time: SHIFT,
    active: true,
    trips: [stTrip],
    fare_total_yen: stTrip.fare_yen,
    trip_count: 1,
  };
  const hist = opt.histTrip ? [Object.assign({}, st, { trips: [opt.histTrip] })] : [];
  return fakeStore({
    [RIDE_KEY]: JSON.stringify([opt.ride || oldRide()]),
    daikou_business_state: JSON.stringify(st),
    daikou_business_history: JSON.stringify(hist),
    dk_synced_shifts: JSON.stringify([SHIFT]),
  });
}

const apply = (store, edit) =>
  TE.apply({ store, business: null, rideKey: RIDE_KEY, tripKey: TRIP, edit: edit });
const stTrip0 = (s) => s._json('daikou_business_state').trips[0];
const hTrip0 = (s) => s._json('daikou_business_history')[0].trips[0];
const ride0 = (s) => s._json(RIDE_KEY)[0];

describe('K6 ★請求先を 触らない 保存で 請求書が 現金に 化けない★', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TRIP + 60000);
  });
  afterEach(() => vi.useRealTimers());

  it('T2 古い 行（customer_id:null）に 値引きだけ → state も 控えも invoice のまま・額は 値引き後', () => {
    const s = setup({ histTrip: sentTrip() });
    const r = apply(s, {
      discounts: [{ name: '値引き', amount: 500 }],
      customerNote: null,
      now: Date.now(),
    });
    expect(r.ok).toBe(true);
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.payment_type).toBe('invoice');
      expect(t.customer_id).toBe('co-1');
      expect(t.customer_name).toBe('標様建設');
      expect(t.fare_yen).toBe(2500);
      expect(t.distance_m).toBe(5362); // T5 距離は 動かない
    }
    // 行にも 埋め戻る（一覧に「請求書: 標様建設」が 出る）
    expect(ride0(s).customer_id).toBe('co-1');
    expect(ride0(s).fare).toBe(2500);
  });

  it('T2 ★state に 在り 控えに 無い★ 形でも 控えを 書き換えない（引数が 効く 形）', () => {
    // 控えの 同じ 代行は 請求先なし（古い 写し）＝触って いない ので そのまま
    const s = setup({
      histTrip: sentTrip({
        customer_id: null,
        customer_name: null,
        customer_note: null,
        payment_type: 'cash',
      }),
    });
    apply(s, {
      discounts: [{ name: '値引き', amount: 500 }],
      customerNote: '会長',
      now: Date.now(),
    });
    expect(stTrip0(s).payment_type).toBe('invoice');
    expect(stTrip0(s).customer_id).toBe('co-1');
    const h = hTrip0(s);
    expect(h.payment_type).toBe('cash');
    expect(h.customer_id).toBe(null);
    expect(h.customer_note).toBe(null); // 現金の 代行に 誰が乗ったかを 付けない
    expect(h.fare_yen).toBe(2500);
  });

  it('T2b 誰が乗ったかを 会長→社長 → 行・state・控えが 全部 社長。もう1回 触らず 保存しても 社長', () => {
    const s = setup({ histTrip: sentTrip() });
    apply(s, { customerNote: '社長', now: Date.now() });
    expect(ride0(s).customer_note).toBe('社長');
    expect(stTrip0(s).customer_note).toBe('社長');
    expect(hTrip0(s).customer_note).toBe('社長');
    // 2回目：画面は 行の 値（社長）で 開く＝そのまま 渡る
    apply(s, { customerNote: ride0(s).customer_note, now: Date.now() });
    for (const t of [ride0(s), stTrip0(s), hTrip0(s)]) expect(t.customer_note).toBe('社長');
    expect(stTrip0(s).payment_type).toBe('invoice');
  });

  it('T3 請求先を ✕（customer:null を 渡す）→ 現金（今の 決めの まま）', () => {
    const s = setup({ histTrip: sentTrip() });
    apply(s, { customer: null, customerNote: null, now: Date.now() });
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.payment_type).toBe('cash');
      expect(t.customer_id).toBe(null);
    }
    expect(ride0(s).customer_id).toBe(null);
  });

  it('T3 別の 会社を 選ぶ → その 会社・誰が乗ったかは 消える', () => {
    const s = setup({ histTrip: sentTrip() });
    apply(s, {
      customer: { customer_id: 'co-2', customer_name: '別会社' },
      customerNote: null,
      now: Date.now(),
    });
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.customer_id).toBe('co-2');
      expect(t.customer_name).toBe('別会社');
      expect(t.customer_note).toBe(null);
      expect(t.payment_type).toBe('invoice');
    }
  });

  it('T4 現金の 代行を 直す → 現金の まま（請求書に ならない）', () => {
    const cash = sentTrip({
      customer_id: null,
      customer_name: null,
      customer_note: null,
      payment_type: 'cash',
    });
    const s = setup({ stateTrip: cash, histTrip: cash });
    apply(s, { extras: [{ name: '追加料金', amount: 300 }], customerNote: null, now: Date.now() });
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.payment_type).toBe('cash');
      expect(t.customer_id).toBe(null);
      expect(t.fare_yen).toBe(3300);
    }
  });

  it('変な所：送る側に 代行が 無い → 行だけ 直り、請求先は 変えない・落ちない', () => {
    const s = setup({ stateTrip: sentTrip({ start_time: TRIP - 600000 }) });
    const r = apply(s, {
      discounts: [{ name: '値引き', amount: 100 }],
      customerNote: null,
      now: Date.now(),
    });
    // naoseru が 断るか 行だけ 直るか のどちらでも、送る側の 別の 代行は 触らない
    expect(stTrip0(s).fare_yen).toBe(3000);
    expect(stTrip0(s).payment_type).toBe('invoice');
    expect(typeof r.ok).toBe('boolean');
  });

  it('変な所：2回 続けて 値引きだけ 保存 → invoice のまま・額は 2回目の 値', () => {
    const s = setup({ histTrip: sentTrip() });
    apply(s, { discounts: [{ name: '値引き', amount: 500 }], customerNote: null, now: Date.now() });
    apply(s, { discounts: [{ name: '値引き', amount: 800 }], customerNote: null, now: Date.now() });
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.payment_type).toBe('invoice');
      expect(t.fare_yen).toBe(2200);
    }
  });
});

describe('K6 customerOfTrip（開く 時に 宛名を 出す）', () => {
  const st = { start_time: SHIFT, active: true, trips: [sentTrip()] };
  it('送る側の 請求先を 返す', () => {
    expect(TE.customerOfTrip(TRIP, st, [])).toEqual(CO);
  });
  it('控えから も 見つける・1〜2ms ずれた 鍵でも', () => {
    expect(TE.customerOfTrip(TRIP + 2, null, [st])).toEqual(CO);
  });
  it('現金・無い・壊れた 入力は null（落ちない）', () => {
    const cash = { start_time: SHIFT, trips: [sentTrip({ customer_id: null })] };
    expect(TE.customerOfTrip(TRIP, cash, [])).toBe(null);
    expect(TE.customerOfTrip(TRIP, null, [])).toBe(null);
    expect(TE.customerOfTrip(null, 'x', 5)).toBe(null);
  });
});

describe('K6 T1 ★getCurrentTrip が 請求先を 返す（履歴に 写る 元）★', () => {
  function loadBusiness() {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'business.js'), 'utf8');
    const m = Object.create(null);
    const ls = {
      getItem: (k) => (k in m ? m[k] : null),
      setItem: (k, v) => {
        m[k] = String(v);
      },
      removeItem: (k) => delete m[k],
      key: (i) => Object.keys(m)[i] || null,
      get length() {
        return Object.keys(m).length;
      },
    };
    const sb = {};
    sb.window = sb;
    const meter = {
      getState: () => ({
        distance_m: 0,
        business_distance_m: 0,
        distanceSource: 'mm',
        running: true,
      }),
      setDistance() {},
      setBusinessDistance() {},
    };
    const fn = new Function(
      'window',
      'Meter',
      'localStorage',
      'dlog',
      'console',
      src + '\n;return window.Business;'
    );
    return fn(sb, meter, ls, () => {}, console);
  }
  it('請求書を 選んだ 代行は customer_id・名前・誰が乗ったかを 返す／選ばない 代行は null', () => {
    const B = loadBusiness();
    B.start();
    B.onTripStart(34, 133, 10);
    expect(B.getCurrentTrip().customer_id).toBe(null);
    B.setTripCustomer('co-1', '標様建設', '会長');
    const t = B.getCurrentTrip();
    expect(t.customer_id).toBe('co-1');
    expect(t.customer_name).toBe('標様建設');
    expect(t.customer_note).toBe('会長');
    expect(typeof t.start_time).toBe('number'); // 今までの 欄も そのまま
  });
});

describe('K6 taiketsu 任意（12-03 設計前やり直し）の 守り', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TRIP + 60000);
  });
  afterEach(() => vi.useRealTimers());

  it('画面と 同じ 入力（開いた 時に 埋まった 会長を そのまま 渡す）→ 会長は 消えない・invoice', () => {
    const s = setup({ histTrip: sentTrip() });
    apply(s, {
      discounts: [{ name: '値引き', amount: 500 }],
      customerNote: '会長',
      now: Date.now(),
    });
    for (const t of [ride0(s), stTrip0(s), hTrip0(s)]) expect(t.customer_note).toBe('会長');
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.payment_type).toBe('invoice');
      expect(t.fare_yen).toBe(2500);
    }
  });

  it('行が 会社X・送る側が 会社Y → 触らない 保存で Y に X の「社長」を 付けない', () => {
    const s = setup({
      histTrip: sentTrip(),
      ride: oldRide({ customer_id: 'co-2', customer_name: '別の会社', customer_note: '社長' }),
    });
    apply(s, {
      discounts: [{ name: '値引き', amount: 500 }],
      customerNote: '社長',
      now: Date.now(),
    });
    for (const t of [stTrip0(s), hTrip0(s)]) {
      expect(t.customer_id).toBe('co-1');
      expect(t.customer_name).toBe('標様建設');
      expect(t.customer_note).toBe('会長');
      expect(t.payment_type).toBe('invoice');
    }
  });

  it('★控えに 在り state で 現金★ の 形でも state を 請求書に 化けさせない（state 側の 引数が 効く 形）', () => {
    const s = setup({
      stateTrip: sentTrip({
        customer_id: null,
        customer_name: null,
        customer_note: null,
        payment_type: 'cash',
      }),
      histTrip: sentTrip(),
    });
    apply(s, { discounts: [{ name: '値引き', amount: 500 }], customerNote: null, now: Date.now() });
    const t = stTrip0(s);
    expect(t.payment_type).toBe('cash');
    expect(t.customer_id).toBe(null);
    expect(t.fare_yen).toBe(2500);
    expect(hTrip0(s).payment_type).toBe('invoice');
  });
});

// ── K6 本番前 taiketsu 任意1（12-06）：画面の 糊（index-src/3960.js・12-15 割り直しで 3720→3960）が「触った」印を 立てて 渡す ──
//   ✕（_te_del 'customer'）と 会社を 選ぶ（_te_pickItem の customer）で customerTouched=true、
//   開く 時は false、保存は 触った 時だけ customer を 渡す。関数は 実物の 字から 切り出して 動かす
describe('K6 画面の 糊：customerTouched', () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'index-src', '3960.js'), 'utf8');
  function kiridasu(head) {
    const a = SRC.indexOf(head);
    if (a < 0) throw new Error(head + ' が 3720.js に 無い');
    let d = 0;
    for (let i = SRC.indexOf('{', a); i < SRC.length; i++) {
      if (SRC[i] === '{') d++;
      else if (SRC[i] === '}' && --d === 0) return SRC.slice(SRC.indexOf('function', a), i + 1);
    }
    throw new Error(head + ' の 終わりが 無い');
  }
  function ugokasu(head, cur, pickMode, pickList) {
    const fn = new Function(
      '_cur',
      '_pickMode',
      '_pickList',
      '_te_render',
      'document',
      'window',
      'return (' + kiridasu(head) + ');'
    );
    const doc = { getElementById: () => ({ classList: { remove() {} } }) };
    return fn(cur, pickMode, pickList, () => {}, doc, { _te_pickClose() {} });
  }
  const atarashii = () => ({
    customerTouched: false,
    customer: { customer_id: 'co-1', customer_name: '標様建設' },
    customerNote: '会長',
    extras: [],
    discounts: [],
  });

  it('✕ で 請求先を 外す → customer=null・customerTouched=true・誰が乗ったかも 消える', () => {
    const cur = atarashii();
    ugokasu('window._te_del = function', cur)('customer');
    expect(cur.customer).toBe(null);
    expect(cur.customerTouched).toBe(true);
    expect(cur.customerNote).toBe(null);
  });
  it('値引きの ✕ では 触った 印を 立てない（請求先は そのまま）', () => {
    const cur = atarashii();
    cur.discounts.push({ name: '値引き', amount: 500 });
    ugokasu('window._te_del = function', cur)('discount', 0);
    expect(cur.customerTouched).toBe(false);
    expect(cur.customer.customer_id).toBe('co-1');
  });
  it('会社を 選ぶ → その 会社・customerTouched=true・誰が乗ったかは 消える', () => {
    const cur = atarashii();
    const pick = ugokasu('window._te_pickItem = function', cur, 'customer', [
      { customer_id: 'co-2', name: '別会社' },
    ]);
    pick(0);
    expect(cur.customer).toEqual({ customer_id: 'co-2', customer_name: '別会社' });
    expect(cur.customerTouched).toBe(true);
    expect(cur.customerNote).toBe(null);
  });
  it('誰が乗ったかだけ 選ぶ → 触った 印は 立てない', () => {
    const cur = atarashii();
    ugokasu('window._te_pickItem = function', cur, 'note', [{ name: '社長' }])(0);
    expect(cur.customerNote).toBe('社長');
    expect(cur.customerTouched).toBe(false);
  });
  it('開く 時は false・保存は 触った 時だけ customer を 渡す（字で 縛る）', () => {
    expect(SRC).toMatch(/_cur = \{[\s\S]{0,200}customerTouched: false/);
    expect(SRC).toMatch(/customer: _cur\.customerTouched \? _cur\.customer : undefined/);
  });
});
