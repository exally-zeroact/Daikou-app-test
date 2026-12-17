// ============================================================
// ★★KYORI0（2026-12-18 司さん）＝精算まで 進んだ 乗車は 距離・料金に 関係なく 全部 記録する★★
//   前（2026-05-05）は 距離0 を 誤タップ 扱いで 事務所へ 送る 業務の 記録（Business.onTripEnd）から 落とした。
//   手元の 履歴と 今日の 回数には 入るのに 事務所には 無い＝食い違い（12-02 事務所が 手で +1件 +5,100円）。
//   誤タップは 運転手が［キャンセル］（onCancelTrip＝記録しない）で 消す。
//   正解は 手で 書いた 期待値（距離0・料金1,500 → 1件・0m・1,500円）。
//   わざと壊す（12-18 実測）：3720.js に `tripDistanceM > 0 &&` を 戻す ⇒ ★赤★
// ============================================================
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'index-src', '3720.js'), 'utf8');
function kiridasu(head) {
  const a = SRC.indexOf(head);
  if (a < 0) throw new Error('index-src/3720.js に ' + head + ' が 無い');
  let d = 0;
  for (let i = SRC.indexOf('{', a); i < SRC.length; i++) {
    if (SRC[i] === '{') d++;
    else if (SRC[i] === '}' && --d === 0) return SRC.slice(a, i + 1);
  }
  throw new Error('括弧が 閉じない');
}
const ON_IDLE = kiridasu('function onIdle(');

// 何を 呼んでも 何を 読んでも 黙って 受ける 替え玉（画面・タイマー 等）
function nandemo() {
  const f = function () {
    return p;
  };
  const p = new Proxy(f, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : p),
    set: () => true,
    apply: () => p,
  });
  return p;
}

function hashiraseru({ distanceM, fareYen, state = 'fare', start = 1734500000000 }) {
  const trips = [];
  const ls = new Map([['daikou_last_start', String(start)]]);
  const env = {
    appState: state,
    histSaved: true,
    surchargeOn: false,
    surchargeRate: 1,
    extras: [],
    discounts: [],
    _discountTotal: () => 0,
    uiTimer: null,
    dimTimer: null,
    todayDist: 0,
    todayCount: 0,
    DIM_MINUTES: 300,
    Meter: {
      getState: () => ({ distance_m: distanceM, fare_yen: fareYen }),
      stop() {},
      reset() {},
    },
    Business: {
      getState: () => ({ active: true, start_time: 1, ended: false }),
      onTripEnd(d, f, t, opt) {
        trips.push({ d, f, t, opt });
        return true;
      },
    },
    localStorage: {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: (k) => ls.delete(k),
    },
    console: { error() {}, log() {}, warn() {} },
    parseInt,
    Math,
    JSON,
    String,
    Number,
    undefined,
  };
  const scope = new Proxy(env, {
    has: () => true,
    get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : nandemo()),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
  // eslint-disable-next-line no-new-func
  const run = new Function('scope', 'with (scope) { ' + ON_IDLE + '\n onIdle(); }');
  run(scope);
  return { trips, env };
}

describe('KYORI0 精算した 乗車は 距離0 でも 事務所へ 送る 記録に 入る', () => {
  it('距離0・料金1,500 → 1件・0m・1,500円', () => {
    const { trips, env } = hashiraseru({ distanceM: 0, fareYen: 1500 });
    expect(trips.length, '★距離0 の 乗車が 事務所へ 送る 記録から 落ちた★').toBe(1);
    expect(trips[0].d).toBe(0);
    expect(trips[0].f).toBe(1500);
    expect(trips[0].t).toBe(1734500000000);
    expect(env.appState).toBe('idle');
  });
  it('距離0・料金0 でも 1件（回数は 数える・売上は 0）', () => {
    const { trips } = hashiraseru({ distanceM: 0, fareYen: 0 });
    expect(trips.length).toBe(1);
    expect(trips[0].d).toBe(0);
    expect(trips[0].f).toBe(0);
  });
  it('距離あり（2,345m・3,100円）は 今まで 通り 1件', () => {
    const { trips } = hashiraseru({ distanceM: 2345, fareYen: 3100 });
    expect(trips).toEqual([{ d: 2345, f: 3100, t: 1734500000000, opt: undefined }]);
  });
  it('距離 NaN・料金 NaN・距離 Infinity は 記録しない（壊れた 値）', () => {
    expect(hashiraseru({ distanceM: NaN, fareYen: 1500 }).trips.length).toBe(0);
    expect(hashiraseru({ distanceM: 0, fareYen: NaN }).trips.length).toBe(0);
    expect(hashiraseru({ distanceM: Infinity, fareYen: 1500 }).trips.length).toBe(0);
  });
  it('精算画面 から 来て いない（空車で 押した）は 記録しない', () => {
    const { trips } = hashiraseru({ distanceM: 0, fareYen: 1500, state: 'idle' });
    expect(trips.length).toBe(0);
  });
  it('仕事の 始めの 時刻が 無い 時は 記録しない（今まで 通り）', () => {
    const { trips } = hashiraseru({ distanceM: 0, fareYen: 1500, start: 0 });
    expect(trips.length).toBe(0);
  });
});

describe('［キャンセル］は 記録しない（変えない）', () => {
  it('onCancelTrip は onTripEnd を 呼ばない', () => {
    const c = fs.readFileSync(path.join(__dirname, '..', '..', 'index-src', '3780.js'), 'utf8');
    const a = c.indexOf('function onCancelTrip(');
    expect(a).toBeGreaterThanOrEqual(0);
    const body = c.slice(a, c.indexOf('\n      }\n', a));
    expect(/Business\.onTripEnd\s*\(/.test(body), '★キャンセルが 記録する★').toBe(false);
  });
});
