// ============================================================
// 料金の 画面（ryokinhyou.html）「いくらになるか」が 額の 違いを 落とさない（KARA・2027-01-02）
//   前は 30km まで・60行で 切れていて、遠い 所の 違いが「全部 同じ」に 見えた。
//   ★わざと壊して 赤（2027-01-02 実測）★ 空を 0 に・判じを 外す・「消す」で 全部 作り直す・「足す」が 420 を 入れる・
//     移る 門が 読めない 字を 見ない（e2e）／違う 行を 足さない・最大の 行を 残さない（unit） ⇒ 7通り 全部 赤
//   ★答え合わせは 1m 刻みの 総当たり★（画面の 点の 選び方を 使わない）。額は 手で 計算した 数。
// ============================================================
const fs = require('fs');
const path = require('path');
const FareCalc = require('../../js/fare-calc.js');
const HTML = fs.readFileSync(path.join(__dirname, '../../ryokinhyou.html'), 'utf8');
const toru = (na) => {
  const i = HTML.indexOf('        function ' + na + '(');
  return HTML.slice(i, HTML.indexOf('\n        }\n', i) + 11);
};
const { chigaiKyori, mihonKyori } = new Function(
  'FareCalc',
  toru('mihonKyori') + toru('chigaiKyori') + 'return { chigaiKyori, mihonKyori };'
)(FareCalc);
const HI = new Date('2026-06-10T12:00:00+09:00'); // 平日の 昼
const gaku = (c, m) => FareCalc.madeNoGaku(m, c, null, new Set(), 0, HI);
const moto = (o) => ({
  base_fare: 1300,
  base_distance_m: 2000,
  add_fare: 100,
  add_distance_m: 500,
  rounding: 10,
  tiersEnabled: false,
  tiers: [],
  ...o,
});
const chigau = (a, b) => chigaiKyori(a, b, gaku).filter((m) => gaku(a, m) !== gaku(b, m));
const dan = (from_m, to_m, add_distance_m, add_fare = 100) => ({
  from_m,
  to_m,
  add_distance_m,
  add_fare,
});

describe('いくらになるか＝違う 距離を 必ず 出す', () => {
  it('35km は 1300＋66×100＝7,900円（答えの 元）', () => {
    expect(gaku(moto(), 35000)).toBe(7900);
  });

  it('違いが 無ければ 今までの 見本の まま', () => {
    expect(chigaiKyori(moto(), moto(), gaku)).toEqual(mihonKyori(moto()));
  });

  it('1000m・420m に「高くしない 9,000円」＝30km より 先の 違いも 出る・60行まで', () => {
    const a = moto({ base_distance_m: 1000, add_distance_m: 420 });
    const b = { ...a, maxFare: 9000 };
    const li = chigaiKyori(a, b, gaku);
    expect(li.length).toBeLessThanOrEqual(60);
    // 1300＋77×100＝9,000（33,340m まで）。次の 刻みの 終わり 33,760m から 違う
    const c = chigau(a, b);
    expect(c[0]).toBe(33760);
    expect(c.length).toBeGreaterThan(30);
    expect(c[c.length - 1]).toBe(100000); // 一番 下がる 所＝最後
  });

  it('40km からの 段の 円 100→900 が 出る', () => {
    const t = (en) =>
      moto({ tiersEnabled: true, tiers: [dan(2000, 40000, 500), dan(40000, null, 500, en)] });
    expect(chigau(t(100), t(900))[0]).toBeGreaterThan(40000);
  });

  it('5000m ごと → 4000m ごと＝6,001〜7,000m の 違いが 出る', () => {
    const a = moto({ add_distance_m: 5000 });
    const b = moto({ add_distance_m: 4000 });
    expect(chigau(a, b)).toContain(7000);
  });

  it('乱数の 料金 300組＝1m 刻みで 違いが 在るのに 全部 同じ、が 0・60行まで・最大の 差も 出る', () => {
    let tane = 20270102;
    const r = (n) => {
      tane = (tane * 1103515245 + 12345) % 2147483648;
      return Math.floor((tane / 2147483648) * n);
    };
    const tsukuru = () => {
      const c = moto({
        base_fare: 1000 + r(10) * 100,
        base_distance_m: r(6) * 500,
        add_distance_m: 50 + r(60) * 10,
        add_fare: 10 + r(20) * 10,
      });
      if (r(3) === 0) c.minFare = 1000 + r(30) * 100;
      if (r(3) === 0) c.maxFare = 5000 + r(200) * 100;
      if (r(2)) {
        // わざと 重なり・すき間も 混ぜる
        const k = c.base_distance_m + 1000 + r(40) * 1000 + r(1000);
        c.tiersEnabled = true;
        c.tiers = [
          dan(c.base_distance_m, k, 50 + r(90) * 10),
          dan(k + (r(3) - 1) * 500, null, 50 + r(90) * 10, 10 + r(30) * 10),
        ];
      }
      return c;
    };
    const dame = [];
    let chigauKumi = 0;
    for (let i = 0; i < 300; i++) {
      const a = tsukuru();
      // 半分は 1か所だけ 直す
      const b = r(2)
        ? tsukuru()
        : { ...a, ...[{ maxFare: 20000 }, { add_fare: 70 }, { minFare: 1500 }][r(3)] };
      let saidai = 0;
      for (let m = 1; m <= 100000; m++)
        saidai = Math.max(saidai, Math.abs(gaku(b, m) - gaku(a, m)));
      const li = chigaiKyori(a, b, gaku);
      const deta = Math.max(0, ...li.map((m) => Math.abs(gaku(b, m) - gaku(a, m))));
      if (saidai) chigauKumi++;
      if (deta !== saidai || li.length > 60) dame.push({ i, saidai, deta, n: li.length, a, b });
    }
    expect(dame).toEqual([]);
    expect(chigauKumi).toBeGreaterThan(200);
  }, 120000);
});
