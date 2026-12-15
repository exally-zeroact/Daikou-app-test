'use strict';
// ============================================================
// ★［PayPayで精算］→事務所の 電子決済（2026-12-15 B 2押し目・司さん ア）★
//   定め＝memory daikome_denshi_ab_sadame_2026-12-15.md の B2〜B9。
//   端末（Business の 代行）→送る形（job-sync）→倉庫の 区分と 業務の denshi_meter_yen（Edge の 決め＝meisai-row.js）
//   →明細の 外し、と 履歴の 直し（te 窓＝TripEdit）を 期待値で 縛る。料金・距離は 1円も 変えない。
// ============================================================
/* global vi */
const fs = require('fs');
const path = require('path');

const BUSINESS_JS_SOURCE = fs.readFileSync(
  path.join(__dirname, '..', '..', 'js', 'business.js'),
  'utf8'
);
const JobSync = require('../../js/job-sync.js');
const TE = require(path.resolve(__dirname, '..', '..', 'js', 'trip-edit.js'));

function makeLocalStorage() {
  const store = Object.create(null);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
    key: (i) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
  };
}

function loadBusiness() {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.Meter = {
    getState: () => ({ distance_m: 0, business_distance_m: 0, running: false }),
  };
  sandbox.localStorage = makeLocalStorage();
  sandbox.dlog = () => {};
  sandbox.console = console;
  const fn = new Function(
    'window',
    'Meter',
    'localStorage',
    'dlog',
    'console',
    BUSINESS_JS_SOURCE + '\n;return window.Business;'
  );
  return fn(sandbox, sandbox.Meter, sandbox.localStorage, sandbox.dlog, sandbox.console);
}

let MR;
beforeAll(async () => {
  MR = await import('../../supabase/functions/dk-sync-jobs/meisai-row.js');
});

describe('B2/B3 端末：［PayPayで精算］で 終えた 代行', () => {
  let Business;
  beforeEach(() => {
    Business = loadBusiness();
    Business.start();
    Business.onTripStart(33.8, 132.7, 10);
  });

  it('payment_type=denshi・相手無し・料金と 距離は そのまま', () => {
    Business.onTripEnd(3210.5, 4500, null, { payment: 'denshi' });
    const st = Business.getState();
    const t = st.trips[0];
    expect(t.payment_type).toBe('denshi');
    expect(t.customer_id).toBeNull();
    expect(t.customer_name).toBeNull();
    expect(t.customer_note).toBeNull();
    expect(t.fare_yen).toBe(4500);
    expect(t.distance_m).toBe(3210.5);
    expect(st.fare_total_yen).toBe(4500);
    expect(st.trip_count).toBe(1);
  });

  it('請求先を 選んだ 後に PayPay＝押した 方が 勝つ（請求先は 外れる）', () => {
    Business.setTripCustomer('cust-1', '○○商事', '社長');
    Business.onTripEnd(3000, 4500, null, { payment: 'denshi' });
    const t = Business.getState().trips[0];
    expect(t.payment_type).toBe('denshi');
    expect(t.customer_id).toBeNull();
    expect(t.customer_name).toBeNull();
    expect(t.customer_note).toBeNull();
  });

  it('印は 残る 旗に しない＝次の 代行は 何も 渡さなければ 現金', () => {
    Business.onTripEnd(3000, 4500, null, { payment: 'denshi' });
    Business.onTripStart(33.8, 132.7, 10);
    Business.onTripEnd(2000, 3000);
    const ts = Business.getState().trips;
    expect(ts.map((t) => t.payment_type)).toEqual(['denshi', 'cash']);
  });

  it('精算終了（印なし）は 今まで通り：請求先 在り＝請求書・無し＝現金', () => {
    Business.setTripCustomer('cust-1', '○○商事');
    Business.onTripEnd(3000, 4500);
    Business.onTripStart(33.8, 132.7, 10);
    Business.onTripEnd(3000, 2000, null, { payment: 'cash' });
    const ts = Business.getState().trips;
    expect(ts.map((t) => t.payment_type)).toEqual(['invoice', 'cash']);
  });
});

describe('B6 送る形（job-sync）と 倉庫の 区分（Edge＝shiharaiKubun）は 同じ 3分け', () => {
  const shift = (trips) => ({
    start_time: 1791000000000,
    end_time: 1791003600000,
    total_distance_m: 1000,
    actual_total_m: 900,
    empty_distance_m: 100,
    fare_total_yen: trips.reduce((a, t) => a + t.fare_yen, 0),
    trip_count: trips.length,
    trips,
  });
  const T = (over) =>
    Object.assign({ distance_m: 1000, fare_yen: 1000, start_time: 1791000000000 }, over);
  const cases = [
    [{ payment_type: 'denshi', customer_id: null }, 'denshi'],
    [{ payment_type: 'invoice', customer_id: 'c1', customer_name: '見本' }, 'invoice'],
    [{ payment_type: 'cash', customer_id: null }, 'cash'],
    [{ payment_type: 'denshi', customer_id: 'c1' }, 'cash'], // 相手在りの denshi は 在り得ない＝現金に 倒す
    [{ payment_type: 'paypay', customer_id: null }, 'cash'], // 変な 値
    [{ payment_type: undefined, customer_id: null }, 'cash'], // 古い 版の 端末
    [{ payment_type: 'invoice', customer_id: null }, 'cash'],
  ];
  it.each(cases)('%j → %s', (over, want) => {
    const p = JobSync.toPayload(shift([T(over)]));
    expect(p.trips[0].payment_type).toBe(want);
    // Edge は 端末の 送った 形を もう一度 同じ 決めで 読む
    expect(MR.shiharaiKubun(p.trips[0])).toBe(want);
    expect(MR.shiharaiKubun(T(over))).toBe(want);
  });
});

describe('B9 業務の denshi_meter_yen＝同じ 送りの PayPay の 料金の 和（Edge の 決め）', () => {
  it('期待値：PayPay 2件（1200・3300）＋現金 1件＋請求書 1件 → 4500', () => {
    const trips = [
      { seq: 1, fare_yen: 1200, payment_type: 'denshi' },
      { seq: 2, fare_yen: 2000, payment_type: 'cash' },
      { seq: 3, fare_yen: 3300, payment_type: 'denshi' },
      { seq: 4, fare_yen: 5000, payment_type: 'invoice' },
    ];
    expect(MR.denshiMeterYen(trips, {})).toBe(4500);
  });
  it('PayPay が 無い（古い 端末も）→ 0', () => {
    expect(MR.denshiMeterYen([{ seq: 1, fare_yen: 2000, payment_type: 'cash' }], {})).toBe(0);
    expect(MR.denshiMeterYen([], undefined)).toBe(0);
  });
  it('事務所の 戻し（bySeq）を 当てた 後の 額で 数える（倉庫の 乗車と 同じ 額）', () => {
    const trips = [
      { seq: 1, fare_yen: 1200, payment_type: 'denshi' },
      { seq: 2, fare_yen: 3000, payment_type: 'denshi' },
    ];
    expect(MR.denshiMeterYen(trips, { 2: 2500 })).toBe(3700);
  });
});

describe('B7 明細：請求書→PayPay の 直しで 明細の 行が 外れる・変な 区分では 外さない', () => {
  const DEV = 'dev-1';
  const SS = 1791000000000;
  const row = (id, seq, over) =>
    Object.assign(
      {
        id,
        extra: { dk_ref: `${DEV}:${SS}:${seq}` },
        company: '見本商事',
        date: '2026-12-15',
        deleted_at: null,
      },
      over || {}
    );
  const plan = (trips, existing) =>
    MR.planMeisaiHazushi({ deviceId: DEV, shiftStartMs: SS, trips, existing, kiroku: [] });

  it('PayPay（相手無し）に 直した 代行の 明細は 外す', () => {
    const r = plan(
      [{ seq: 1, payment_type: 'denshi', customer_id: null, customer_name: '' }],
      [row('m1', 1)]
    );
    expect(r.hides.map((h) => h.id)).toEqual(['m1']);
  });
  it('変な 区分（paypay）・区分 無しは 触らない（請求漏れを 作らない）', () => {
    const r = plan(
      [
        { seq: 1, payment_type: 'paypay', customer_id: null, customer_name: '' },
        { seq: 2, payment_type: undefined, customer_id: null, customer_name: '' },
      ],
      [row('m1', 1), row('m2', 2)]
    );
    expect(r.hides).toEqual([]);
  });
});

describe('B5 履歴の 直し（te 窓＝TripEdit）：支払（現金／PayPay）', () => {
  const RIDE_KEY = 'daikou_history_Tue Dec 15 2026';
  const TRIP = 1797000000000;
  const SHIFT = 1796990000000;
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
  const ride = (over) =>
    Object.assign(
      {
        trip_key: TRIP,
        distance_m: 5000,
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
  const trip = (over) =>
    Object.assign(
      {
        start_time: TRIP,
        distance_m: 5000,
        fare_yen: 3000,
        payment_type: 'cash',
        customer_id: null,
        customer_name: null,
        customer_note: null,
      },
      over || {}
    );
  function setup(t, r) {
    const st = { start_time: SHIFT, active: true, trips: [t], fare_total_yen: 3000, trip_count: 1 };
    return fakeStore({
      [RIDE_KEY]: JSON.stringify([r || ride()]),
      daikou_business_state: JSON.stringify(st),
      daikou_business_history: JSON.stringify([]),
      dk_synced_shifts: JSON.stringify([SHIFT]),
    });
  }
  const apply = (s, edit) =>
    TE.apply({ store: s, business: null, rideKey: RIDE_KEY, tripKey: TRIP, edit });
  const t0 = (s) => s._json('daikou_business_state').trips[0];
  const r0 = (s) => s._json(RIDE_KEY)[0];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TRIP + 60000);
  });
  afterEach(() => vi.useRealTimers());

  it('今の 支払は 結んだ 代行から 読む（結べない＝null）', () => {
    const st = { start_time: SHIFT, trips: [trip({ payment_type: 'denshi' })] };
    expect(TE.paymentOfTrip(TRIP, st, [])).toBe('denshi');
    expect(TE.paymentOfTrip(TRIP, { start_time: SHIFT, trips: [trip()] }, [])).toBe('cash');
    expect(
      TE.paymentOfTrip(
        TRIP,
        { start_time: SHIFT, trips: [trip({ payment_type: 'invoice', customer_id: 'c1' })] },
        []
      )
    ).toBe('invoice');
    expect(TE.paymentOfTrip(TRIP + 999999999, st, [])).toBeNull();
  });

  it('現金→PayPay：代行が denshi・額は 同じ・行は 写し・送り直す', () => {
    const s = setup(trip());
    const r = apply(s, { payment: 'denshi', now: Date.now() });
    expect(r.ok).toBe(true);
    expect(r.resend).toBe(true);
    expect(t0(s).payment_type).toBe('denshi');
    expect(t0(s).fare_yen).toBe(3000);
    expect(t0(s).distance_m).toBe(5000);
    expect(r0(s).payment_type).toBe('denshi');
  });

  it('PayPay→現金', () => {
    const s = setup(trip({ payment_type: 'denshi' }), ride({ payment_type: 'denshi' }));
    apply(s, { payment: 'cash', now: Date.now() });
    expect(t0(s).payment_type).toBe('cash');
    expect(r0(s).payment_type).toBe('cash');
  });

  it('支払を 触らない 直し（値引きだけ）は PayPay の まま', () => {
    const s = setup(trip({ payment_type: 'denshi' }));
    apply(s, { discounts: [{ name: '値引き', amount: 500 }], now: Date.now() });
    expect(t0(s).payment_type).toBe('denshi');
    expect(t0(s).fare_yen).toBe(2500);
  });

  it('PayPay の 代行に 請求先を 選ぶ→請求書（支払の 押しより 請求先が 勝つ）', () => {
    const s = setup(trip({ payment_type: 'denshi' }));
    apply(s, {
      customer: { customer_id: 'c1', customer_name: '見本商事' },
      payment: 'denshi',
      now: Date.now(),
    });
    expect(t0(s).payment_type).toBe('invoice');
    expect(t0(s).customer_id).toBe('c1');
  });

  it('請求先を 外す：直す 前が 請求書なら 現金・押せば PayPay', () => {
    const inv = trip({ payment_type: 'invoice', customer_id: 'c1', customer_name: '見本商事' });
    const rInv = ride({ customer_id: 'c1', customer_name: '見本商事' });
    const s1 = setup(inv, rInv);
    apply(s1, { customer: null, now: Date.now() });
    expect(t0(s1).payment_type).toBe('cash');
    const s2 = setup(inv, rInv);
    apply(s2, { customer: null, payment: 'denshi', now: Date.now() });
    expect(t0(s2).payment_type).toBe('denshi');
    expect(t0(s2).customer_id).toBeNull();
  });

  it('applyToTrip：請求先を 外すと 直す 前が denshi なら denshi のまま', () => {
    const out = TE.applyToTrip(trip({ payment_type: 'denshi' }), ride({ customer_id: null }), {
      customer: true,
    });
    expect(out.payment_type).toBe('denshi');
  });
});
