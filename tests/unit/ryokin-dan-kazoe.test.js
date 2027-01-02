'use strict';
// ============================================================
// ★段階の料金は基本の料金と同じ数え方（刻みちょうどは上がらない）★ 2027-01-02
//   決め（司さん 01-02）＝1,300円で2km・500mごと100円なら 2.5kmちょうど 1,400円・
//   10kmを少し超えて 3,000円・20kmを少し超えて 5,000円。紙＝reports/daikome_dan_sadame_v1_2027-01-02.md
//   ★期待値は手で書いた数★ 直す前（切り捨て＋1）は 1,500・3,100・5,200円だった。
// ============================================================
const fs = require('fs');
const path = require('path');
const FC = require('../../js/fare-calc.js');
const HIRU = new Date('2026-06-01T03:00:00Z');
const dan = (from_m, to_m, add_distance_m, add_fare) => ({
  from_m,
  to_m,
  add_distance_m,
  add_fare,
});
const KIHON = { base_fare: 1300, base_distance_m: 2000, add_fare: 100, add_distance_m: 500 };
const hyou = (tiers, o) => ({ ...KIHON, rounding: 1, tiersEnabled: true, tiers, ...o });
const en = (c, m) => FC.keisan(m, c, null, [], 0, HIRU);
const HITOTSU = hyou([dan(2000, null, 500, 100)]);
const MITTSU = hyou([
  dan(2000, 10000, 500, 100),
  dan(10000, 20000, 500, 100),
  dan(20000, null, 500, 100),
]);
const KOTAE = [
  [0, 1300],
  [2000, 1300],
  [2000.1, 1400],
  [2001, 1400],
  [2500, 1400],
  [2501, 1500],
  [10000, 2900],
  [10001, 3000],
  [20000, 4900],
  [20001, 5000],
];

describe('★段階の料金は基本と同じ数え方★', () => {
  it.each([
    ['段1つ', HITOTSU],
    ['段3つ（10km・20kmで切れる）', MITTSU],
  ])('%s：手計算の表と同じ', (_, c) => {
    expect(KOTAE.map(([m]) => [m, en(c, m)])).toEqual(KOTAE);
  });

  it('段ごとに刻みと額が違う表も手計算と同じ', () => {
    // 1km まで 1,300円。3km まで 200m ごと 50円（全部で10段＝500円）。その後 500m ごと 100円
    const c = hyou([dan(1000, 3000, 200, 50), dan(3000, null, 500, 100)], {
      base_distance_m: 1000,
    });
    const k = { 1000: 1300, 1200: 1350, 1201: 1400, 2999: 1800, 3000: 1800, 3001: 1900 };
    Object.assign(k, { 3500: 1900, 3501: 2000, 4000: 2000 });
    Object.keys(k).forEach((m) => expect([m, en(c, Number(m))]).toEqual([m, k[m]]));
  });

  it('段の長さが刻みで割り切れない表も手計算と同じ', () => {
    // 1〜5km を 420m ごと 100円（4000÷420＝9.5… ⇒ 10段）、その後も 420m ごと 100円
    const c = hyou([dan(1000, 5000, 420, 100), dan(5000, null, 420, 100)], {
      base_distance_m: 1000,
    });
    const k = { 1420: 1400, 1421: 1500, 4780: 2200, 4781: 2300, 5000: 2300, 5001: 2400 };
    Object.assign(k, { 5420: 2400, 5421: 2500 });
    Object.keys(k).forEach((m) => expect([m, en(c, Number(m))]).toEqual([m, k[m]]));
  });

  it('同じ数字なら 0〜100km の1mごと全部で、段の表と段なしの表が同じ額', () => {
    const nashi = hyou([], { tiersEnabled: false });
    const chigau = [];
    for (let m = 0; m <= 100000; m++) {
      const k = en(nashi, m);
      if (en(HITOTSU, m) !== k || en(MITTSU, m) !== k) chigau.push(m);
    }
    expect(chigau).toEqual([]);
  });

  it('試算の画面の写し（index-src/3980.js）も同じ数え方', () => {
    const s = fs.readFileSync(path.join(__dirname, '../../index-src/3980.js'), 'utf8');
    expect(s.split('Math.ceil(tierDist / ad)').length).toBe(2);
    expect(s.split('Math.ceil(extra / fc.add_distance_m)').length).toBe(2);
    expect(s).not.toMatch(/Math\.floor\((tierDist|extra) \//);
  });
});
