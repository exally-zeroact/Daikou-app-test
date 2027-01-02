'use strict';
// ============================================================
// ★料金の表の 行は、実際に 額が 上がる 距離で 並ぶ★ 2027-01-02（KOKOMADE）
//   前＝段ごとに 刻みが 違っても 基本の 刻みだけで 並べて いた（2.4kmで 上がるのに 2.5kmの 行しか 無い）。
//   ★期待の 数は 手計算★（段の 数え方は DAN＝刻みちょうどは 上がらない）
// ============================================================
const FC = require('../../js/fare-calc.js');
const HIRU = new Date('2026-06-01T03:00:00Z');
const dan = (from_m, to_m, add_distance_m, add_fare) => ({
  from_m,
  to_m,
  add_distance_m,
  add_fare,
});
const hyou = (base_distance_m, base_fare, tiers, o) => ({
  base_distance_m,
  base_fare,
  add_distance_m: 500,
  add_fare: 100,
  rounding: 1,
  tiersEnabled: true,
  tiers,
  ...o,
});
const gyou = (c, max) =>
  FC.hyouNoTen(c, max).map((m) => [m, FC.madeNoGaku(m, c, null, new Set(), 0, HIRU)]);

describe('行の 距離と 額（手計算）', () => {
  it('段が2つ・刻みが 違う', () => {
    const c = hyou(1000, 1000, [dan(1000, 2000, 500, 100), dan(2000, null, 400, 200)]);
    expect(gyou(c, 3000)).toEqual([
      [1000, 1000],
      [1500, 1100],
      [2000, 1200],
      [2400, 1400],
      [2800, 1600],
      [3000, 1800],
    ]);
  });
  it('基本と 段の 間・段と 段の 間が 空いて いる', () => {
    expect(gyou(hyou(1000, 1000, [dan(3000, null, 500, 100)]), 3500)).toEqual([
      [1000, 1000],
      [3000, 1000],
      [3500, 1100],
    ]);
    const c = hyou(1000, 1000, [dan(1000, 2000, 500, 100), dan(5000, null, 500, 100)]);
    expect(gyou(c, 5500)).toEqual([
      [1000, 1000],
      [1500, 1100],
      [2000, 1200],
      [5000, 1200],
      [5500, 1300],
    ]);
  });
  it('段の 長さが 刻みで 割り切れない＝終わりの 行も 出る', () => {
    const c = hyou(1000, 1000, [dan(1000, 2000, 400, 100), dan(2000, null, 500, 100)]);
    expect(gyou(c, 2500)).toEqual([
      [1000, 1000],
      [1400, 1100],
      [1800, 1200],
      [2000, 1300],
      [2500, 1400],
    ]);
  });
  it('最後の 段が 途中で 終わる＝終わりの 行が 出て、先は 同じ 額', () => {
    expect(gyou(hyou(1000, 1000, [dan(1000, 2000, 400, 100)]), 3000)).toEqual([
      [1000, 1000],
      [1400, 1100],
      [1800, 1200],
      [2000, 1300],
      [3000, 1300],
    ]);
  });
  it('段を 使わない・印を 外した・印が 無い（＝使う）', () => {
    const kihon = [
      [1000, 1000],
      [1500, 1100],
      [2000, 1200],
      [2200, 1300],
    ];
    expect(gyou(hyou(1000, 1000, []), 2200)).toEqual(kihon);
    const d = [dan(1000, null, 400, 200)];
    expect(gyou(hyou(1000, 1000, d, { tiersEnabled: false }), 2200)).toEqual(kihon);
    expect(gyou(hyou(1000, 1000, d, { tiersEnabled: undefined }), 1800)).toEqual([
      [1000, 1000],
      [1400, 1200],
      [1800, 1400],
    ]);
  });
  it('小数の 刻み＝端数で 1段 上に こぼれない（333.3m ごと 100円）', () => {
    const c = hyou(1000, 1000, [], { add_distance_m: 333.3 });
    const gaku = gyou(c, 100000).map((x) => x[1]);
    expect(gaku.slice(0, 40)).toEqual(Array.from({ length: 40 }, (_, i) => 1000 + i * 100));
  });
});

describe('必ず 終わる・多すぎない', () => {
  it('刻み 1m＝2,000行で 切れる（max の 行は 足さない）', () => {
    const t = FC.hyouNoTen(hyou(2000, 1000, [dan(0, null, 1, 1)]), 100000);
    expect([t.length, t[0], t[1], t[1999]]).toEqual([2000, 2000, 2001, 3999]);
  });
  it('刻みが 0.001m・1e-20m でも 返る', () => {
    const a = FC.hyouNoTen(hyou(1000, 1000, [], { add_distance_m: 0.001 }), 100000);
    expect(a).toHaveLength(2000);
    const b = FC.hyouNoTen(hyou(1000, 1000, [dan(1500, null, 1e-20, 1)]), 100000);
    expect(b.length).toBeLessThanOrEqual(2000);
  });
  it('基本の 刻みが 0・負・無い＝420m ごと', () => {
    for (const add_distance_m of [0, -5, undefined]) {
      const t = FC.hyouNoTen(hyou(1000, 1000, [], { add_distance_m }), 2000);
      expect(t).toEqual([1000, 1420, 1840, 2000]);
    }
  });
  it('基本が 表より 長い＝1行・基本が 数で ない＝1000m から', () => {
    expect(FC.hyouNoTen(hyou(30000, 1000, []), 22000)).toEqual([30000]);
    expect(FC.hyouNoTen(hyou(undefined, 1000, []), 2000)).toEqual([1000, 1500, 2000]);
  });
  it('50m ごとで 100km＝切れない', () => {
    const t = FC.hyouNoTen(hyou(1000, 1000, [], { add_distance_m: 50 }), 100000);
    expect([t.length, t[t.length - 1]]).toEqual([1981, 100000]);
  });
});

it('★行と 行の 間は 次の 行の 額★（乱数の 段 3,000通り・食い違い 0）', () => {
  let tane = 20270102;
  const ran = (n) => {
    tane = (tane * 1103515245 + 12345) % 2147483648;
    return Math.floor((tane / 2147483648) * n);
  };
  let chigau = 0;
  let mita = 0;
  for (let i = 0; i < 3000; i++) {
    const base = 500 + ran(2500);
    let kara = base + (ran(2) ? 0 : ran(1500));
    const tiers = [];
    for (let j = 0, n = 1 + ran(3); j < n; j++) {
      const made = j === n - 1 && ran(2) ? null : kara + 300 + ran(3000);
      tiers.push(dan(kara, made, 100 + ran(700), 10 * (1 + ran(30))));
      if (made === null) break;
      kara = made + (ran(3) ? 0 : ran(800));
    }
    const c = hyou(base, 1000, tiers);
    const t = gyou(c, 12000);
    for (let k = 1; k < t.length; k++) {
      const [m, gaku] = t[k];
      const mae = t[k - 1][0];
      for (const d of [mae + 0.5, mae + ((m - mae) * (1 + ran(98))) / 100, m]) {
        if (d > m) continue;
        mita++;
        if (FC.keisan(d, c, null, new Set(), 0, HIRU) !== gaku) chigau++;
      }
    }
  }
  expect(mita).toBeGreaterThan(50000);
  expect(chigau).toBe(0);
});
