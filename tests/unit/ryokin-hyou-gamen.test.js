'use strict';
// ============================================================
// ★事務所の表・事務所の見本・メーターの表が 同じ 距離で 同じ 額★ 2027-01-02（KOKOMADE）
//   画面の 関数を そのまま 切り出して 動かす。期待の 数は 手計算。
//   端末に 古い fare-calc.js が 残って いる 日（画面だけ 新しい）も 表が 出て、後ろの 描きが 止まらない。
// ============================================================
const fs = require('fs');
const path = require('path');
const FC = require('../../js/fare-calc.js');
const yomu = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const JIMUSHO = yomu('ryokinhyou.html');
const METER = yomu('index-src/3980.js');

// 「function 名(」から 同じ 深さの 「}」まで
function kiridashi(src, na) {
  const a = src.search(new RegExp(`^ {8}function ${na}\\(`, 'm'));
  const b = src.indexOf('\n        }\n', a);
  if (a < 0 || b < 0) throw new Error(`${na} が 見つからない`);
  return src.slice(a, b + 10);
}
// 表の 入れ物（innerHTML でも appendChild でも 行を 読める だけの 物）
function hyouHako() {
  const ko = [];
  return {
    textContent: '',
    innerHTML: '',
    ko,
    appendChild: (x) => ko.push(x),
    gyou() {
      if (this.innerHTML)
        return this.innerHTML
          .split('</tr>')
          .slice(0, -1)
          .map((g) => g.replace('</td><td>', '|').replace(/<[^>]+>/g, ''));
      return ko.map((tr) => tr.ko.map((td) => td.textContent).join('|'));
    },
  };
}
function egaku(doko, c, buhin) {
  const meter = doko === 'meter';
  const tb = hyouHako();
  const d = { createElement: hyouHako };
  const src = meter ? kiridashi(METER, '_fareKmHyou') : kiridashi(JIMUSHO, 'kmKami');
  new Function(
    'document',
    '$',
    'FareCalc',
    'Meter',
    'ZENBU',
    'madoAwase',
    `${src}\n${meter ? '_fareKmHyou' : 'kmKami'}();`
  )(
    d,
    (id) => (id === (meter ? '_fare_kmhyou' : 'kmBody') ? tb : null),
    buhin,
    { getFareConfig: () => c },
    c,
    () => {}
  );
  return tb.gyou();
}
const mihon = (c, m, buhin) =>
  new Function('FareCalc', `${kiridashi(JIMUSHO, 'ikura')}\nreturn ikura;`)(buhin)(c, m);

const DAN = {
  base_distance_m: 1000,
  base_fare: 1000,
  add_distance_m: 500,
  add_fare: 100,
  rounding: 1,
  tiersEnabled: true,
  tiers: [
    { from_m: 1000, to_m: 2000, add_distance_m: 500, add_fare: 100 },
    { from_m: 2000, to_m: null, add_distance_m: 400, add_fare: 200 },
  ],
};
const DAN_GYOU = [
  '最初の 1.00 km|1,000円',
  '1.50 km|1,100円',
  '2.00 km|1,200円',
  '2.40 km|1,400円',
  '2.80 km|1,600円',
];
// 前の 並べ方＝基本の 500m ごと
const MAE_GYOU = [
  '最初の 1.00 km|1,000円',
  '1.50 km|1,100円',
  '2.00 km|1,200円',
  '2.50 km|1,600円',
  '3.00 km|1,800円',
];
const { madeNoGaku, hyouNoTen, ...FURUI } = FC;

describe.each(['jimusho', 'meter'])('%s の 表', (doko) => {
  it('段ごとの 刻みで 並ぶ・見本とも 同じ 額', () => {
    const g = egaku(doko, DAN, FC);
    expect(g.slice(0, 5)).toEqual(DAN_GYOU);
    expect(g[g.length - 1]).toMatch(
      doko === 'meter' ? /^22\.00 km\|11,200円$/ : /^100\.00 km\|50,200円$/
    );
    expect([1000, 1500, 2000, 2400, 2800].map((m) => mihon(DAN, m, FC))).toEqual([
      1000, 1100, 1200, 1400, 1600,
    ]);
  });
  it('古い 部品（2つの 関数が 無い）＝前の 表の まま', () => {
    expect(egaku(doko, DAN, FURUI).slice(0, 5)).toEqual(MAE_GYOU);
    // 片方だけ 無い 時も 前の まま
    expect(egaku(doko, DAN, { ...FURUI, madeNoGaku }).slice(0, 5)).toEqual(MAE_GYOU);
    expect(egaku(doko, DAN, { ...FURUI, hyouNoTen }).slice(0, 5)).toEqual(MAE_GYOU);
    expect(mihon(DAN, 2500, FURUI)).toBe(1600);
  });
  it('部品が 投げても 表だけ「—」で 終わる', () => {
    const nage = () => {
      throw new Error('x');
    };
    expect(egaku(doko, DAN, { ...FC, hyouNoTen: nage })).toEqual(['—|—']);
    expect(egaku(doko, DAN, { ...FC, madeNoGaku: nage })[0]).toBe('最初の 1.00 km|—');
  });
});
