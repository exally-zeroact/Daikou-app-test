// ============================================================
// ★★料金表の 説明文は 入れた数字で 書く（決め打ちにしない）★★ 2026-09-03（司さん）
//
//   ★司さんの言葉★「説明の1000mまでの解釈が違うやろが メーターのコード確認しろ」
//
//   ★何が 間違っていたか（実測）★
//     画面の 説明 … 「例）最初 1,300円 で ★1,000m まで★、その先 420m ごとに 100円 ずつ 上がる。」
//     ⇒ この 1,300 / 1,000 / 420 / 100 は ★全部 決め打ちの 文字★でした。
//       司さんが ★999m★ と 入れても 画面は ★1,000m まで★ と 出る＝★嘘★
//
//   ★メーターの 本当の 決まり（js/fare-calc.js:71）★
//     `if (distanceM <= config.base_distance_m) fare = config.base_fare;`
//     ＝★入れた距離 ちょうども 基本料金★（≤ を 含む）。
//       999 なら ★999m ちょうどまで 1,300円／1,000m は 次の段★。
//     ⇒ 説明は「◯mまで」「◯mを超えると」と 書く（ここが 司さんの 言う「解釈」）
//
//   ★決まりは 1本★ … 文を 組み立てるのは js/fare-calc.js の setsumeiBun（メーターも 事務所も 同じ）
//
//   ★★わざと壊して 赤に なる事を 見た（2026-09-03 実測・下に 数を 書く）★★
// ============================================================
'use strict';

const path = require('path');
const fs = require('fs');
const FareCalc = require(path.join(__dirname, '..', '..', 'js', 'fare-calc.js'));

const cfg = (base_distance_m, base_fare, add_distance_m, add_fare, rounding) => ({
  base_distance_m,
  base_fare,
  add_distance_m,
  add_fare,
  rounding,
  tiers: [],
});

describe('★料金表の 説明文は 入れた数字で 書く★', () => {
  it('★① 入れた 距離が そのまま 出る（999 と 入れたら 999）★', () => {
    const s = FareCalc.setsumeiBun(cfg(999, 1300, 420, 100, 10));
    expect(s, '★入れた 距離が 出ていません★').toContain('999m');
    expect(s, '★決め打ちの 1,000m が 出ています★').not.toContain('1,000m');
  });

  it('★★② ちょうどまでは 基本・超えたら すぐ 1回目（メーターは ≤ で 判定している）★★', () => {
    expect(FareCalc.setsumeiBun(cfg(1000, 1300, 420, 100, 10))).toBe(
      '1,000mまで1,300円。1,000mを超えると＋100円、その後420mごとに＋100円'
    );
  });

  // 段が 入の 時は 基本の「上がる料金」を 使わない＝文も 段で 書く（期待値は 手で 書く）
  it('★②b 距離で変わる料金が 入の 時は 段で 書く・切なら 基本で 書く★', () => {
    const c = cfg(1000, 1300, 420, 100, 10);
    c.tiers = [
      { from_m: 2000, to_m: 10000, add_distance_m: 500, add_fare: 100 },
      { from_m: 10000, to_m: null, add_distance_m: 400, add_fare: 200 },
    ];
    c.tiersEnabled = true;
    expect(FareCalc.setsumeiBun(c)).toBe(
      '1,000mまで1,300円。2,000mを超えると＋100円、その後500mごとに＋100円（10,000mまで）。10,000mを超えると＋200円、その後400mごとに＋200円'
    );
    const now = new Date('2026-09-03T12:00:00+09:00');
    const en = (m) => FareCalc.keisan(m, c, null, [], 0, now);
    expect([1000, 2000, 2001, 2499, 2500].map(en)).toEqual([1300, 1300, 1400, 1400, 1500]);
    c.tiersEnabled = false;
    expect(FareCalc.setsumeiBun(c)).toBe(
      '1,000mまで1,300円。1,000mを超えると＋100円、その後420mごとに＋100円'
    );
  });

  it('★②c 段が 重なる 時は 違う 事を 書かない（基本だけ）★', () => {
    const c = cfg(1000, 1300, 420, 100, 10);
    c.tiersEnabled = true;
    c.tiers = [{ from_m: 500, to_m: null, add_distance_m: 400, add_fare: 200 }];
    expect(FareCalc.setsumeiBun(c)).toBe('1,000mまで1,300円');
  });

  it('★③ 入れた 金額・刻みも そのまま 出る★', () => {
    const s = FareCalc.setsumeiBun(cfg(999, 1500, 300, 120, 10));
    expect(s).toContain('1,500円');
    expect(s).toContain('300m');
    expect(s).toContain('120円');
  });

  it('★④ 説明の 中身が 実際の 計算と 合っている（ちょうどは 基本料金）★', () => {
    const c = cfg(999, 1300, 420, 100, 10);
    const now = new Date('2026-09-03T12:00:00+09:00');
    expect(FareCalc.keisan(999, c, null, [], 0, now), '★ちょうどが 基本料金では ない★').toBe(1300);
    expect(FareCalc.keisan(1000, c, null, [], 0, now), '★1m 超えて 上がっていない★').toBe(1400);
  });

  it('★⑤ 画面は 決め打ちの 文を 持っていない（同じ物を 2か所に 書かない）★', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'ryokinhyou.html'), 'utf8');
    expect(html, '★決め打ちの 説明文が 画面に 残っています★').not.toMatch(
      /例）最初 1,300円 で 1,000m まで/
    );
    // 2027-01-02 司さん（説明の 字を 消す）＝画面は 文を 出さない。同じ 事は「いくらになるか」の 表で 見える
    expect(html, '★説明の 文が 画面に 戻っています★').not.toMatch(/setsumeiBun\(|fareSetsumei/);
    expect(html, '★超えた 所の 行が 無い★').toContain("'を超えた時'");
  });

  it('★⑥ 見る 表の 字（距離・日付）は 普通の 書き方★', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'ryokinhyou.html'), 'utf8');
    const i = html.indexOf('        function km(m) {');
    const j = html.indexOf('        // ★お金の 計算は ここに 書かない★', i);
    expect(i > 0 && j > i).toBe(true);
    // eslint-disable-next-line no-new-func
    const f = new Function(html.slice(i, j) + '\nreturn { km, gotoJi, hiJi, mihonJi };')();
    expect([2000, 2500, 2420, 999].map(f.km)).toEqual(['2 km', '2.5 km', '2.42 km', '0.999 km']);
    expect([500, 1000].map(f.gotoJi)).toEqual(['500mごと', '1,000mごと']);
    expect(['12-15', '03-15', '2027-04-29', '<b>', null].map(f.hiJi)).toEqual([
      '12/15',
      '3/15',
      '2027/4/29',
      '<b>',
      null,
    ]);
    const c = cfg(2000, 1300, 500, 100, 10);
    expect([2000, 2001, 2500].map((m) => f.mihonJi(c, m))).toEqual([
      '2 km',
      '2 kmを超えた時',
      '2.5 km',
    ]);
    // 段が 入の 時だけ 段の 区切りも
    c.tiers = [{ from_m: 10000, to_m: null, add_distance_m: 400, add_fare: 200 }];
    expect(f.mihonJi(c, 10001)).toBe('10.001 km');
    c.tiersEnabled = true;
    expect(f.mihonJi(c, 10001)).toBe('10 kmを超えた時');
  });
});
