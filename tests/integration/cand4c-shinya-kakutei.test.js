'use strict';
// ============================================================
// ★CAND4c 深夜（自動割増）は［確定］（降ろした）時刻で 固める★ 2026-12-19
//   司さん「おろしとんやったら付かんやろが」→ 全便を 確定時刻で 固める・［走行に戻る］で 外す・
//   落ちて 開き直した 便は 控えの 確定時刻。紙＝reports/daikome_cand4c_shinya_jikoku_v7.md
//
//   期待値は 手で 書いた 金額：3,000m＝1,300円＋ceil(2,000/420)=5×100円＝1,800円。
//   深夜 ×1.2＝2,160円。0m＝1,300円・深夜 1,560円。土日 ×1.5＝2,700円。
//   本物の meter.js・meter-persist.js と、index.html から 切り出した 本物の _restoreMeterSnapshot を 回す。
// ============================================================
/* global vi */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const METER = path.join(ROOT, 'js', 'meter.js');
const MP = path.join(ROOT, 'js', 'meter-persist.js');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const NIGHT = { autoSurcharges: { night: { enabled: true, from: 22, to: 5, rate: 1.2 } } };
const jst = (s) => new Date(s + '+09:00').getTime();
const BIZ = jst('2026-12-18T20:00:00');
const TRIP = jst('2026-12-18T21:30:00');

let store;
function ima(s) {
  vi.setSystemTime(jst(s));
}
function freshMeter(cfg) {
  delete require.cache[require.resolve(METER)];
  const m = require(METER);
  m.setFareConfig(cfg || NIGHT);
  m.setBusinessActive(true);
  m.start();
  return m;
}
function restoreFn() {
  const at = HTML.indexOf('function _restoreMeterSnapshot() {');
  expect(at, '_restoreMeterSnapshot が index.html に 無い').toBeGreaterThan(0);
  const end = HTML.indexOf('\n      }\n', at);
  // eslint-disable-next-line no-new-func
  return new Function(
    'Meter',
    'MeterPersist',
    '_meterCtx',
    'window',
    'dlog',
    'showToastLong',
    'appState',
    'onSend',
    HTML.slice(at, end + 8) + '\nreturn _restoreMeterSnapshot;'
  );
}
function modosu(m, opts) {
  const o = opts || {};
  const P = require(MP);
  const fn = restoreFn()(
    m,
    P,
    () => ({ businessStart: BIZ, tripStart: TRIP, now: Date.now() }),
    o.win || {},
    null,
    o.toast || (() => {}),
    'driving',
    o.onSend || (() => {})
  );
  fn();
}
function hikae(over) {
  store.dk_meter_snapshot = JSON.stringify(
    Object.assign(
      {
        v: 1,
        saved_at: jst('2026-12-18T21:55:01'),
        business_start_time: BIZ,
        trip_start_time: TRIP,
        distance_m: 3000,
        business_distance_m: 3000,
        elapsed_accumulated_sec: 0,
        fare_yen: 1800,
        wait_sec: 0,
        running: true,
        business_active: true,
        billing_frozen: true,
      },
      over || {}
    )
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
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
});
afterEach(() => {
  vi.useRealTimers();
  delete globalThis.localStorage;
});

describe('★確定時刻で 割増を 判じる（meter.js）★', () => {
  it('21:55 確定→22:01 の 画面・倍率・釦の 後の 売上＝割増なし 1,800円', () => {
    ima('2026-12-18T21:40:00');
    const m = freshMeter();
    m.setDistance(3000);
    ima('2026-12-18T21:55:00');
    m.freezeBilling();
    ima('2026-12-18T22:01:00');
    expect(m.calcFare(3000)).toBe(1800);
    expect(m.getSurchargeMultiplier()).toBe(1);
    m.toggleSurcharge('nai'); // 確定後の 釦（:879）も 確定時刻
    expect(m.getState().fare_yen).toBe(1800);
    expect(m.getState().fare_time_ms).toBe(jst('2026-12-18T21:55:00'));
  });

  it('22:05 確定→翌 0:30＝深夜 2,160円', () => {
    ima('2026-12-18T21:40:00');
    const m = freshMeter();
    m.setDistance(3000);
    ima('2026-12-18T22:05:00');
    m.freezeBilling();
    ima('2026-12-19T00:30:00');
    expect(m.calcFare(3000)).toBe(2160);
    expect(m.getState().fare_yen).toBe(2160);
  });

  it('5時前 確定→5時後＝深夜が 付いたまま 2,160円', () => {
    ima('2026-12-19T04:30:00');
    const m = freshMeter();
    m.setDistance(3000);
    ima('2026-12-19T04:59:00');
    m.freezeBilling();
    ima('2026-12-19T05:10:00');
    expect(m.calcFare(3000)).toBe(2160);
  });

  it('走行に戻る（unfreeze）→ 22:01 の 今で 判じる＝2,160円・時刻 null', () => {
    ima('2026-12-18T21:40:00');
    const m = freshMeter();
    m.setDistance(3000);
    ima('2026-12-18T21:55:00');
    m.freezeBilling();
    ima('2026-12-18T22:01:00');
    m.unfreezeBilling();
    expect(m.getState().fare_time_ms).toBe(null);
    expect(m.calcFare(3000)).toBe(2160);
  });

  it('reset・start で 時刻は null', () => {
    ima('2026-12-18T21:55:00');
    const m = freshMeter();
    m.freezeBilling();
    expect(m.getState().fare_time_ms).toBe(jst('2026-12-18T21:55:00'));
    m.reset();
    expect(m.getState().fare_time_ms).toBe(null);
    m.start();
    m.freezeBilling();
    m.start();
    expect(m.getState().fare_time_ms).toBe(null);
  });

  it('2度押しは 最初の 確定時刻を 保つ・先の 時刻と 壊れた 値は 置かない', () => {
    ima('2026-12-18T21:55:00');
    const m = freshMeter();
    m.freezeBilling();
    ima('2026-12-18T22:01:00');
    m.freezeBilling();
    expect(m.getState().fare_time_ms).toBe(jst('2026-12-18T21:55:00'));
    m.unfreezeBilling();
    m.freezeBilling(jst('2026-12-18T23:00:00')); // 先の 時刻＝今で
    expect(m.getState().fare_time_ms).toBe(jst('2026-12-18T22:01:00'));
    m.unfreezeBilling();
    m.setFareTime(NaN);
    m.setFareTime(-5);
    m.setFareTime('1');
    expect(m.getState().fare_time_ms).toBe(null);
  });

  it('走った日（hashitta）の 会社：日曜 23:58 確定→月曜 0:05＝土日 ×1.5＝2,700円', () => {
    const cfg = {
      autoSurcharges: { hiNoKijun: 'hashitta', weekend: { enabled: true, rate: 1.5 } },
    };
    ima('2026-12-20T23:40:00'); // 日曜
    const m = freshMeter(cfg);
    m.setDistance(3000);
    ima('2026-12-20T23:58:00');
    m.freezeBilling();
    ima('2026-12-21T00:05:00'); // 月曜
    expect(m.calcFare(3000)).toBe(2700);
  });
});

describe('★落ちない 道：売上（s.fare_yen）＝画面の 額★', () => {
  it('最後の 距離 21:59:50・確定 22:00:10 → 画面も 売上も 深夜付き 2,160円', () => {
    ima('2026-12-18T21:40:00');
    const m = freshMeter();
    ima('2026-12-18T21:59:50');
    m.setDistance(3000);
    ima('2026-12-18T22:00:10');
    m.freezeBilling();
    const s = m.getState();
    expect(m.calcFare(s.display_distance_m || s.distance_m)).toBe(2160); // 確定画面（3740:32）
    expect(s.fare_yen).toBe(2160); // 売上（3720:221）
  });

  it('0m の 便：21:59 開始・22:00:10 確定 → 売上も 1,560円', () => {
    ima('2026-12-18T21:59:00');
    const m = freshMeter();
    ima('2026-12-18T22:00:10');
    m.freezeBilling();
    expect(m.calcFare(0)).toBe(1560);
    expect(m.getState().fare_yen).toBe(1560);
  });
});

describe('★控え（meter-persist.js）★', () => {
  const ctx = () => ({ businessStart: BIZ, tripStart: TRIP, now: Date.now() });

  it('save が 確定時刻を 書き、同じ 代行なら 戻る', () => {
    ima('2026-12-18T21:40:00');
    const m = freshMeter();
    m.setDistance(3000);
    ima('2026-12-18T21:55:00');
    m.freezeBilling();
    const P = require(MP);
    expect(P.save(null, m.getState(), { businessStart: BIZ, tripStart: TRIP })).toBe(true);
    expect(JSON.parse(store.dk_meter_snapshot).fare_time_ms).toBe(jst('2026-12-18T21:55:00'));
    ima('2026-12-18T22:30:00');
    const r = P.restore(null, ctx());
    expect(r.fare_time_ms).toBe(jst('2026-12-18T21:55:00'));
    expect(r.jikoku_yomenai).toBe(false);
  });

  it('v1 の 欄なし＝距離と 額は 戻る・時刻 null・確定済みなら 読めない印', () => {
    hikae();
    ima('2026-12-18T22:30:00');
    const r = require(MP).restore(null, ctx());
    expect(r.distance_m).toBe(3000);
    expect(r.fare_yen).toBe(1800);
    expect(r.fare_time_ms).toBe(null);
    expect(r.jikoku_yomenai).toBe(true);
  });

  it('確定前（走行中）の 控えは 欄なしでも 読めない印を 立てない', () => {
    hikae({ billing_frozen: false });
    ima('2026-12-18T22:30:00');
    const r = require(MP).restore(null, ctx());
    expect(r.fare_time_ms).toBe(null);
    expect(r.jikoku_yomenai).toBe(false);
  });

  it('範囲外（始めより 前・控えより 後・1）は null', () => {
    const P = require(MP);
    ima('2026-12-18T22:30:00');
    for (const ft of [TRIP - 1, jst('2026-12-18T21:55:02'), 1, 'x']) {
      hikae({ fare_time_ms: ft });
      const r = P.restore(null, ctx());
      expect(r.fare_time_ms, String(ft)).toBe(null);
      expect(r.jikoku_yomenai).toBe(true);
    }
  });

  it('別の 代行には 時刻を 返さない', () => {
    hikae({ fare_time_ms: jst('2026-12-18T21:55:00') });
    ima('2026-12-18T22:30:00');
    const r = require(MP).restore(null, {
      businessStart: BIZ,
      tripStart: TRIP + 1,
      now: Date.now(),
    });
    expect(r.fare_restored).toBe(false);
    expect(r.fare_time_ms).toBe(null);
  });
});

describe('★戻し（index.html の _restoreMeterSnapshot）★', () => {
  it('21:55 確定の 便を 22:30 に 開く → 画面も 売上も 割増なし 1,800円・確定画面へ', () => {
    hikae({ fare_time_ms: jst('2026-12-18T21:55:00') });
    ima('2026-12-18T22:30:00');
    const m = freshMeter();
    let sent = 0;
    modosu(m, { onSend: () => sent++ });
    const s = m.getState();
    expect(s.billing_frozen).toBe(true);
    expect(s.fare_time_ms).toBe(jst('2026-12-18T21:55:00'));
    expect(m.calcFare(s.display_distance_m || s.distance_m)).toBe(1800);
    expect(s.fare_yen).toBe(1800);
    expect(sent).toBe(1);
  });

  it('時刻が 読めない 確定済みの 便は 今で 固め、知らせに 1行 足す', () => {
    hikae();
    ima('2026-12-18T22:30:00');
    const m = freshMeter();
    const win = {};
    const toasts = [];
    modosu(m, { win, toast: (t) => toasts.push(t) });
    const s = m.getState();
    expect(s.billing_frozen).toBe(true);
    expect(s.fare_time_ms).toBe(jst('2026-12-18T22:30:00'));
    expect(s.fare_yen).toBe(2160);
    expect(toasts.join('\n')).toContain('割増は 開いた 時刻で 判じました');
    expect(win._fukugenNotice).toContain('割増は 開いた 時刻で 判じました');
  });

  it('戻しの 途中で 投げる → 走行の まま・時刻 null', () => {
    hikae({ fare_time_ms: jst('2026-12-18T21:55:00') });
    ima('2026-12-18T22:30:00');
    const m = freshMeter();
    const nage = Object.assign({}, m, {
      setDistance: () => {
        throw new Error('x');
      },
    });
    modosu(nage);
    const s = m.getState();
    expect(s.billing_frozen).toBe(false);
    expect(s.fare_time_ms).toBe(null);
  });
});
