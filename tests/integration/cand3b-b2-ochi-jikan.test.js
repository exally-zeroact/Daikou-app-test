'use strict';
// ============================================================
// ★CAND3b-B2（12-19 司さん「落ちて 戻した 便は 終わった 時刻を 訊く」）★
//   紙＝reports/daikome_cand3b_B2_v17.md。本物の meter.js と、index.html から 切り出した
//   本物の B2 の 塊（// ★★CAND3b-B2 〜 前の日の業務）を 回す。起動順は e2e の cand3b-b2-ochi.spec.js。
//
//   期待値は 手で 書いた 金額（cand4c と 同じ 料金表）：
//     3,000m＝1,300円＋ceil(2,000/420)=5×100円＝1,800円。深夜 ×1.2＝2,160円。
//     2,000m＝1,300円＋ceil(1,000/420)=3×100円＝1,600円。
//     土日 ×1.1 と 深夜 ×1.2 の 両方＝1,800×1.32＝2,376→10円で 丸めて 2,380円（fare-calc.js:243）。
// ============================================================
/* global vi, test */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const METER = path.join(ROOT, 'js', 'meter.js');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const jst = (s) => new Date(s + '+09:00').getTime();
const NIGHT = { autoSurcharges: { night: { enabled: true, from: 22, to: 5, rate: 1.2 } } };
const doniti = (kijun) => ({
  autoSurcharges: {
    hiNoKijun: kijun,
    night: { enabled: true, from: 22, to: 5, rate: 1.2 },
    weekend: { enabled: true, rate: 1.1 },
  },
});

let store;
let els;
beforeEach(() => {
  vi.useFakeTimers();
  store = {};
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
  els = {};
});
afterEach(() => {
  vi.useRealTimers();
  delete globalThis.localStorage;
});

function ima(s) {
  vi.setSystemTime(jst(s));
}
function el(id) {
  if (!els[id]) {
    const cls = new Set();
    els[id] = {
      value: '',
      textContent: '',
      disabled: false,
      classList: {
        add: (c) => cls.add(c),
        remove: (c) => cls.delete(c),
        contains: (c) => cls.has(c),
      },
    };
  }
  return els[id];
}
function freshMeter(cfg, gyomu) {
  delete require.cache[require.resolve(METER)];
  const m = require(METER);
  m.setFareConfig(cfg || NIGHT);
  m.setBusinessActive(true);
  m.start();
  if (gyomu != null) {
    // _gyomuHajime は Business を 読む
    globalThis.Business = { getState: () => ({ active: true, start_time: gyomu }) };
  }
  return m;
}

// 本物の 塊を 切り出して 回す
function b2(m, o) {
  const at = HTML.indexOf('// ★★CAND3b-B2');
  const end = HTML.indexOf('// ★前の日の業務が終わっていないことを知らせる', at);
  expect(at, 'B2 の 塊が index.html に 無い').toBeGreaterThan(0);
  const calls = { onSend: 0, cancel: [] };
  // eslint-disable-next-line no-new-func
  const f = new Function(
    'Meter',
    'Business',
    'document',
    'window',
    'appState',
    'onSend',
    'cancelFare',
    'blockIfSensorNotGranted',
    HTML.slice(at, end) +
      '\nreturn { _ochitaBinWoKiku, _ochiMadoKakutei, _ochiMadoMada, _ochiMadoWoMataDasu, _ashiatoWoNokosu, _ochiJikanWoHiNi };'
  );
  const api = f(
    m,
    { getCurrentTrip: () => ({ start_time: o.trip }) },
    { getElementById: el },
    o.win || {},
    o.appState || 'driving',
    () => {
      calls.onSend++;
    },
    (opt) => {
      calls.cancel.push(opt);
      m.unfreezeBilling();
    },
    () => false
  );
  return { api, calls };
}
const mado = () => el('ochiMado').classList.contains('show');
const ireru = (hhmm) => {
  el('ochiMadoJikan').value = hhmm;
};

describe('CAND3b-B2 落ちた 便は 終わった 時刻で 料金・割増', () => {
  function ochita({ cfg, gyomu, trip, ochi, hiraku, dist, wait, win }) {
    ima(hiraku);
    const m = freshMeter(cfg, gyomu);
    m.setDistance(dist == null ? 3000 : dist);
    if (wait) m.setWaitSec(wait);
    const r = b2(m, { trip, win: Object.assign({ _ochiDsSavedAt: ochi }, win || {}) });
    r.api._ochitaBinWoKiku();
    return Object.assign({ m }, r);
  }

  test('22:30 落ち 23:30 開く・T 21:50 は 深夜なし 1,800円／22:10 は 深夜 2,160円', () => {
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    expect(mado()).toBe(true);
    expect(el('ochiMadoJikan').value).toBe('22:30');
    ireru('21:50');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().fare_yen).toBe(1800);
    expect(a.calls.onSend).toBe(1);

    const b = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    store = {};
    b.api._ochitaBinWoKiku();
    ireru('22:10');
    b.api._ochiMadoKakutei();
    expect(b.m.getState().fare_yen).toBe(2160);
  });

  test('hashitta：金 23:50 落ち 土 0:20・23:55 は 深夜だけ 2,160円／0:05 は 土日も 2,380円', () => {
    const base = {
      cfg: doniti('hashitta'),
      gyomu: jst('2026-12-18T20:00:00'),
      trip: jst('2026-12-18T23:30:00'),
      ochi: jst('2026-12-18T23:50:00'),
      hiraku: '2026-12-19T00:20:00',
    };
    const a = ochita(base);
    ireru('23:55');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().fare_yen).toBe(2160);
    store = {};
    const b = ochita(base);
    ireru('00:05');
    b.api._ochiMadoKakutei();
    expect(b.m.getState().fare_yen).toBe(2380);
  });

  test('hajime（金に 始めた 業務）：T 0:05 でも 土日は 付かない 2,160円', () => {
    const a = ochita({
      cfg: doniti('hajime'),
      gyomu: jst('2026-12-18T20:00:00'),
      trip: jst('2026-12-18T23:30:00'),
      ochi: jst('2026-12-18T23:50:00'),
      hiraku: '2026-12-19T00:20:00',
    });
    ireru('00:05');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().fare_yen).toBe(2160);
  });

  test('足跡：21:50 2,000m 待機0／落ち 22:30 2,600m 待機40分 → T 21:50 は 2,000m 待機0 1,600円', () => {
    store.daikou_ashiato = JSON.stringify({
      trip_start: jst('2026-12-18T21:30:00'),
      a: [
        [jst('2026-12-18T21:40:00'), 1200, 0],
        [jst('2026-12-18T21:50:00'), 2000, 0],
        [jst('2026-12-18T22:20:00'), 2600, 1800],
      ],
    });
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
      dist: 2600,
      wait: 2400,
    });
    ireru('21:50');
    a.api._ochiMadoKakutei();
    const s = a.m.getState();
    expect(s.distance_m).toBe(2000);
    expect(s.wait_sec).toBe(0);
    expect(s.fare_yen).toBe(1600);
  });

  test('足跡が 落ちた 時より 大きくても 大きく しない（min）', () => {
    store.daikou_ashiato = JSON.stringify({
      trip_start: jst('2026-12-18T21:30:00'),
      a: [[jst('2026-12-18T21:50:00'), 9000, 9999]],
    });
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    ireru('21:55');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().distance_m).toBe(3000);
  });

  test('落ちた 時刻は driving_state と 控えの 遅い 方（23:40 と 23:30 → 23:40）／先の 時刻は 使わない', () => {
    ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T23:40:00'),
      hiraku: '2026-12-19T00:30:00',
      win: { _ochiSnapSavedAt: jst('2026-12-18T23:30:00') },
    });
    expect(el('ochiMadoJikan').value).toBe('23:40');
    store = {};
    els = {};
    ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-19T05:00:00'), // 先
      hiraku: '2026-12-19T00:30:00',
      win: { _ochiSnapSavedAt: jst('2026-12-18T23:30:00') },
    });
    expect(el('ochiMadoJikan').value).toBe('23:30');
  });

  test('乗った 分と 同じ 分を 入れたら T＝乗った 時刻（22:10:30 乗り・22:10）', () => {
    const trip = jst('2026-12-18T22:10:30');
    const a = ochita({ trip, ochi: jst('2026-12-18T22:40:00'), hiraku: '2026-12-18T23:00:00' });
    ireru('22:10');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().fare_time_ms).toBe(trip);
  });

  test('範囲の 外・空は 進まない（釦は 押せない・文が 出る）', () => {
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    ireru('21:00');
    a.api._ochiMadoKakutei();
    expect(a.calls.onSend).toBe(0);
    expect(el('ochiMadoKakutei').disabled).toBe(true);
    expect(el('ochiMadoAyamari').textContent).toContain('乗った 時刻より 後');
    ireru('23:45'); // 今より 先（当日）＝前の 日の 23:45 は 乗る 前
    a.api._ochiMadoKakutei();
    expect(a.calls.onSend).toBe(0);
    ireru('');
    a.api._ochiMadoKakutei();
    expect(a.calls.onSend).toBe(0);
    expect(mado()).toBe(true);
  });

  test('T で 確定 →［走行に戻る］→ 窓（初め T）→ 同じ T で 確定＝同じ 額', () => {
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    ireru('22:10');
    a.api._ochiMadoKakutei();
    const gaku = a.m.getState().fare_yen;
    expect(a.api._ochiMadoWoMataDasu()).toBe(true);
    expect(mado()).toBe(true);
    expect(el('ochiMadoJikan').value).toBe('22:10');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().fare_yen).toBe(gaku);
  });

  test('直前 3,400m → T で 3,000m に 確定 → 戻る →［まだ乗せている］→ 3,400m・待機も 戻り 凍結が 外れる', () => {
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
      wait: 600,
    });
    a.m.setDistance(3400); // 窓の 間に 走った
    a.m.setWaitSec(900);
    ireru('22:20');
    a.api._ochiMadoKakutei();
    expect(a.m.getState().distance_m).toBe(3000);
    expect(a.m.getState().billing_frozen).toBe(true);
    a.api._ochiMadoWoMataDasu();
    a.api._ochiMadoMada();
    const s = a.m.getState();
    expect(s.distance_m).toBe(3400);
    expect(s.wait_sec).toBe(900);
    expect(s.billing_frozen).toBe(false);
    expect(a.calls.cancel).toEqual([{ ochiMada: true }]);
    expect(store.daikou_ochi).toBeUndefined();
    expect(mado()).toBe(false);
  });

  test('起動の 窓で［まだ乗せている］は 何も 変えない（鍵だけ 消す）', () => {
    const a = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    a.api._ochiMadoMada();
    expect(a.m.getState().distance_m).toBe(3000);
    expect(a.m.getState().billing_frozen).toBe(false);
    expect(a.calls.cancel).toEqual([]);
    expect(store.daikou_ochi).toBeUndefined();
  });

  test('凍結済み（確定後に 落ちた）は 窓なし', () => {
    ima('2026-12-18T23:30:00');
    const m = freshMeter();
    m.setDistance(3000);
    m.freezeBilling(jst('2026-12-18T22:10:00'));
    const r = b2(m, { trip: jst('2026-12-18T21:30:00'), win: {} });
    r.api._ochitaBinWoKiku();
    expect(mado()).toBe(false);
  });

  test('再び 落ちても 鍵が 同じ 便なら 落ちた 時刻・d0 は 変えない', () => {
    ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T22:30:00'),
      hiraku: '2026-12-18T23:30:00',
    });
    const k1 = store.daikou_ochi;
    els = {};
    const b = ochita({
      trip: jst('2026-12-18T21:30:00'),
      ochi: jst('2026-12-18T23:31:00'),
      hiraku: '2026-12-18T23:40:00',
      dist: 3500,
    });
    expect(store.daikou_ochi).toBe(k1);
    expect(el('ochiMadoJikan').value).toBe('22:30');
    ireru('22:20');
    b.api._ochiMadoKakutei();
    expect(b.m.getState().distance_m).toBe(3000);
  });

  test('端末の 時間帯が UTC でも 時分は 日本時間（22:10）', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      ochita({
        trip: jst('2026-12-18T21:30:00'),
        ochi: jst('2026-12-18T22:10:00'),
        hiraku: '2026-12-18T23:30:00',
      });
      expect(el('ochiMadoJikan').value).toBe('22:10');
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  test('足跡は 60秒に 1回・1440 を 超えたら 間引く', () => {
    ima('2026-12-18T22:00:00');
    const m = freshMeter();
    const trip = jst('2026-12-18T21:30:00');
    const r = b2(m, { trip });
    r.api._ashiatoWoNokosu();
    r.api._ashiatoWoNokosu();
    expect(JSON.parse(store.daikou_ashiato).a.length).toBe(1);
    store.daikou_ashiato = JSON.stringify({
      trip_start: trip,
      a: Array.from({ length: 1440 }, (_, i) => [i, i, 0]),
    });
    vi.setSystemTime(jst('2026-12-18T22:01:01'));
    r.api._ashiatoWoNokosu();
    expect(JSON.parse(store.daikou_ashiato).a.length).toBe(721);
  });
});
