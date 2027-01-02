'use strict';
// ★1倍より 小さい「手で 押す 割増」も 効く・0や 負は 掛けない／保存させない★ 2027-01-01
//   前は「×0.9」と 出て 押せるのに 運賃が 同じ だった（使う 会社は 0・見つけて 直した）。
//   期待値は 手で 書く。画面の 動きは tests/e2e/jimusho-ryokinhyou.spec.js の ⑰。
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const F = require('../../js/fare-calc.js');

const HIRU = new Date('2027-01-06T12:00:00+09:00'); // 水曜の 昼
const DO = new Date('2027-01-09T12:00:00+09:00'); // 土曜の 昼
const hyou = (rates, hoka) =>
  Object.assign(
    {
      base_fare: 1000,
      base_distance_m: 1000,
      add_distance_m: 1000,
      add_fare: 100,
      tiers: [],
      surcharges: rates.map((rate, i) => ({ id: 's' + i, rate })),
    },
    hoka
  );
const unchin = (c, ids, wait, now) => F.keisan(500, c, null, ids, wait || 0, now || HIRU, null);
const donichi = (rate) => ({ autoSurcharges: { weekend: { enabled: true, rate } } });

describe('手で 押す 割増の 計算（keisan）', () => {
  it('1未満も 効く', () => {
    expect(unchin(hyou([0.9]), ['s0'])).toBe(900);
    expect(unchin(hyou([0.9]), [])).toBe(1000); // 押して いなければ 前の まま
    expect(unchin(hyou([0.9, 1.2]), ['s0', 's1'])).toBe(1080);
    expect(unchin(hyou([0.9], donichi(0.9)), ['s0'], 0, DO)).toBe(810);
    expect(unchin(hyou([1.2]), ['s0'])).toBe(1200);
  });
  it('下限より 下げない・待ち料金には 掛けない', () => {
    expect(unchin(hyou([0.9], { minFare: 950 }), ['s0'])).toBe(950);
    const machi = { wait: { enabled: true, freeMins: 5, ratePerMin: 100 } };
    expect(unchin(hyou([0.9], machi), ['s0'], 7 * 60)).toBe(1100);
  });
  it.each([[0], [-1], [NaN], [Infinity], ['0.9'], [null], [undefined]])(
    '%s は 掛けない',
    (rate) => {
      expect(unchin(hyou([rate]), ['s0'])).toBe(1000);
    }
  );
  it('無い id は 掛けない・同じ id が 2行 在れば 最初の 1件だけ', () => {
    expect(unchin(hyou([0.9]), ['nai'])).toBe(1000);
    const c = hyou([1.2, 1.5]);
    c.surcharges[1].id = 's0';
    expect(unchin(c, ['s0'])).toBe(1200);
  });
  it('押した 順に 掛ける（直す 前の 木 5cb21c790 で 出した 額）', () => {
    const c = hyou([1.15, 1.15, 1.25], { base_fare: 1600, rounding: 10 });
    const gaku = (o) =>
      unchin(
        c,
        [...o].map((n) => 's' + n)
      );
    expect(['012', '021', '102', '120', '201', '210'].map(gaku)).toEqual([
      2640, 2650, 2640, 2650, 2650, 2650,
    ]);
  });
  it.each([[0], [-1], [NaN]])('土日の %s も 掛けない（0円・負に しない）', (rate) => {
    expect(unchin(hyou([], donichi(rate)), [], 0, DO)).toBe(1000);
  });
  it('土日の 0.9 は 前の まま 900円', () => {
    expect(unchin(hyou([], donichi(0.9)), [], 0, DO)).toBe(900);
  });
});

describe('画面の「×」（meter.js の getSurchargeMultiplier）', () => {
  const bai = (rates) => {
    const src = fs.readFileSync(path.join(ROOT, 'js/meter.js'), 'utf8').replace(/\r\n/g, '\n');
    const m = src.match(/ {2}function getSurchargeMultiplier\(\) \{[\s\S]*?\n {2}\}/);
    const c = hyou(rates);
    return new Function(
      '_FareCalc',
      'fareConfig',
      '_activeSurchargeIds',
      '_calcAutoSurchargeMultiplier',
      '_fareNow',
      m[0] + '\nreturn getSurchargeMultiplier();'
    )(
      () => F,
      c,
      new Set(c.surcharges.map((s) => s.id)),
      () => 1,
      () => HIRU
    );
  };
  it('計算と 同じ 倍率', () => {
    expect(bai([0.9])).toBe(0.9);
    expect(bai([0])).toBe(1);
    expect(bai([0.9, 1.2])).toBeCloseTo(1.08, 10);
  });
});

describe('保存の 前の 確かめ（bairituNoKatachi）', () => {
  const JI = '倍率は、0より大きい数で入れてください';
  const KASANE = '深夜・土日・冬の 割引が 重なると 料金が 0円に なります。倍率を 上げてください。';
  const auto = (key, rate, enabled) => ({
    autoSurcharges: { [key]: { enabled: enabled !== false, rate } },
  });
  const DOKO = [
    ['深夜', 'night'],
    ['土日', 'weekend'],
    ['冬', 'winter'],
  ];
  it.each([[0.05], [0.9], [1], [1.2]])('%s は 通る', (rate) => {
    expect(F.bairituNoKatachi(hyou([rate]))).toBe('');
    DOKO.forEach((d) => expect(F.bairituNoKatachi(auto(d[1], rate))).toBe(''));
  });
  it.each([[undefined], [null], [0], [-1], [NaN], [Infinity], ['1.2']])('%s は 止まる', (rate) => {
    expect(F.bairituNoKatachi(hyou([1.2, rate]))).toBe('運転手が押して付ける割増の' + JI);
    DOKO.forEach((d) => expect(F.bairituNoKatachi(auto(d[1], rate))).toBe(d[0] + 'の' + JI));
  });
  it('切の 物・項目が 無い 表は 見ない', () => {
    DOKO.forEach((d) => expect(F.bairituNoKatachi(auto(d[1], 0, false))).toBe(''));
    expect(F.bairituNoKatachi({})).toBe('');
    expect(F.bairituNoKatachi(null)).toBe('');
  });
  const kasane = (kasanari, n, w, f) => ({
    autoSurcharges: {
      kasanari,
      night: { enabled: true, rate: n },
      weekend: { enabled: true, rate: w },
      winter: { enabled: f !== undefined, rate: f },
    },
  });
  it('足し合わせで 0円以下に なる 組は 止まる', () => {
    expect(F.bairituNoKatachi(kasane('tasu', 0.5, 0.5))).toBe(KASANE);
    expect(F.bairituNoKatachi(kasane('tasu', 0.4, 0.4))).toBe(KASANE);
    expect(F.bairituNoKatachi(kasane('tasu', 0.6, 0.6, 0.7))).toBe(KASANE);
    expect(F.bairituNoKatachi(kasane('tasu', 0.9, 0.9))).toBe('');
    expect(F.bairituNoKatachi(kasane('kakeru', 0.5, 0.5))).toBe('');
  });
  it('hyouNoKatachi は 冬の 日付と 倍率の 両方を 見る', () => {
    const w = { enabled: true, from: '12/15', to: '03-15', rate: 0 };
    const c = { autoSurcharges: { winter: w } };
    expect(F.hyouNoKatachi(c)).toContain('冬の日付は');
    w.from = '12-15';
    expect(F.hyouNoKatachi(c)).toBe('冬の' + JI);
    w.rate = 0.9;
    expect(F.hyouNoKatachi(c)).toBe('');
  });
});

describe('精算の 内訳（index-src/3706.js の 距離料金の 行）', () => {
  const gyou = (unchinGaku) => {
    const src = fs.readFileSync(path.join(ROOT, 'index-src/3706.js'), 'utf8');
    const m = src.match(/const sa = rawFareForDisplay[\s\S]*?(?=\s*if \(surchargeOn\))/);
    return new Function(
      'rawFareForDisplay',
      'cfg',
      'row',
      "let html = '';" + m[0] + '\nreturn html;'
    )(unchinGaku, { base_fare: 1300 }, (a, b) => `[${a} ${b}]`);
  };
  it('基本料金より 安い 時だけ 割引の 行', () => {
    expect(gyou(1170)).toBe('[距離料金 ¥0][割引 -¥130]');
    expect(gyou(1500)).toBe('[距離料金 ¥200]');
    expect(gyou(1300)).toBe('[距離料金 ¥0]');
  });
});

it('事務所の「今の料金」の字：0.9 は「10%引き」・1.2 は「20%増」・1 は「0%増」', () => {
  const html = fs.readFileSync(path.join(ROOT, 'ryokinhyou.html'), 'utf8');
  const m = html.match(/\n( +)function wariJi\(rate\) \{[\s\S]*?\n\1\}/);
  expect(m).not.toBeNull();
  const wariJi = new Function(m[0] + ';return wariJi;')();
  expect([0.9, 0.85, 1, 1.2, undefined].map(wariJi)).toEqual([
    '10%引き',
    '15%引き',
    '0%増',
    '20%増',
    '0%増',
  ]);
  // 4つの 行（深夜・土日・冬・期間）が 全部 これを 使う（auto が 1か所で 字に する）・「%増」を 直に 付ける 所は 残らない
  const yobi = [...html.matchAll(/\bauto\(\s*[^;]*?\b(a\.night|a\.weekend|a\.winter|k)\.rate,/g)];
  expect(yobi.map((x) => x[1]).sort()).toEqual(['a.night', 'a.weekend', 'a.winter', 'k']);
  expect((html.match(/gyou\(na, wariJi\(rate\), hani\)/g) || []).length).toBe(1);
  expect((html.match(/'%増'/g) || []).length).toBe(1);
});
