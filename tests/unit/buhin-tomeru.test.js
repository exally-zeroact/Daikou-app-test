'use strict';
// ============================================================
// ★計算の 部品が 1つ 読めない 時は 給料を 止める★ 2026-12-27（BUHIN）
//   起きていた 事：daiko-payroll.js が 届かないと 給料 0円、uriage-agg.js が 届かないと 実費を 引かない 給料が、何の 知らせも 無く 出た。
//   ★require は 使わない★＝画面と 同じく <script> の 順に vm で 読む（require が 在ると 欠けた 部品を 自分で 読み直して 緑に なる）
//   期待値は 全部 手で 書いた（場面と 手計算は tests/helpers/buhin-bamen.js）。
//   全部 読めた 時の ctx は 直す 前（1c6f6c7f1）の js で 作った 控え（tests/fixtures/buhin-ctx-1c6f6c7f1.json）と 1字も 違わない
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { BAMEN, raw, ji } = require('../helpers/buhin-bamen.js');

const ROOT = path.resolve(__dirname, '..', '..');
const HIKAE = path.join(ROOT, 'tests', 'fixtures', 'buhin-ctx-1c6f6c7f1.json');
const T = '読み込みに失敗しました。通信を確認してください。';
// shukei.html の <script> の 順
const JUN = [
  'car-name',
  'uriage-agg',
  'daiko-payroll',
  'payroll-period',
  'payroll-daily',
  'getsuji-agg',
];
const yomu = (na) => fs.readFileSync(path.join(ROOT, 'js', na + '.js'), 'utf8');

function yomikomu(kake) {
  const c = vm.createContext({});
  JUN.filter((na) => !kake.includes(na)).forEach((na) =>
    vm.runInContext(yomu(na), c, { filename: na + '.js' })
  );
  expect(vm.runInContext('typeof require', c)).toBe('undefined');
  return c;
}
const keisan = (c, o) => {
  const ctx = c.PayrollDaily.buildCtx(raw(o));
  const utsushi = JSON.parse(ji(ctx)); // 月次は ctx に 覚え書きを 足す＝その 前に 写す
  return { ctx, utsushi, nen: c.GetsujiAgg.year(2026, ctx, [], { hi: null }) };
};

describe('部品が 無い ⇒ 止める 訳は「読み込みに失敗」の 1つだけ', () => {
  for (const kake of [['daiko-payroll'], ['uriage-agg'], ['daiko-payroll', 'uriage-agg']]) {
    for (const na of Object.keys(BAMEN)) {
      it(kake.join('＋') + ' 欠け・' + na, () => {
        const { ctx, nen } = keisan(yomikomu(kake), BAMEN[na]);
        expect(JSON.parse(ji(ctx.yakuDame))).toEqual([
          { employee_id: '', name: '', date: '', role: '', wake: 'buhin' },
        ]);
        expect(ctx.uriageDame.length).toBe(0);
        expect(ctx.yakuDameRiyuu).toBe(T);
        expect(nen.total.dame).toBe(true);
        expect(nen.total.riyuu).toBe(T);
      });
    }
  }
});

it('訳の 字は 他の 訳と 混ざっても「読み込みに失敗」が 先', () => {
  const s = yomu('payroll-daily').replace(/\r\n/g, '\n');
  const a = s.indexOf('  function yakuDameBun(list, honnin) {');
  // 自分の車の止めの字（2027-01-02）も一緒に切り出す
  const c = s.indexOf('  function hiNoJi(');
  const d = s.indexOf('\n  }\n', s.indexOf('  function jibunBun('));
  expect(c).toBeGreaterThan(0);
  const b = s.indexOf('\n  }\n', a);
  expect(a).toBeGreaterThan(0);
  const bun = vm.runInNewContext(
    '(function(){function arr(v){return Array.isArray(v)?v:[];}\n' +
      s.slice(c, d + 4) +
      s.slice(a, b + 4) +
      '\nreturn yakuDameBun;})()'
  );
  const JIBUN = ['jibunBuhin', 'jibunYomenai', 'jibunRitsu', 'jibunJisuu'];
  const x = (wake) => ({ employee_id: '', name: '甲', date: '2026-12-05', role: '丙', wake });
  for (const wake of ['rireki', 'yakuRireki', 'yakuNokori', 'yomenai', 'yaku', 'hi', ...JIBUN]) {
    expect(bun([x(wake), x('buhin')]), wake).toBe(T);
    expect(bun([x(wake)]), wake).not.toBe(T);
  }
  expect(bun([])).toBe('');
});

describe('全部 読めた 時は 今まで通り', () => {
  // 会社に残る分＝売上 − 給料 − 積立
  const SEIKAI = {
    業務と手入力: { salesTotal: 67000, payTotal: 19095, reserve: 3350, ownerShare: 44555 },
    手入力だけ: { salesTotal: 38000, payTotal: 10830, reserve: 1900, ownerShare: 25270 },
    '時数 0件': { salesTotal: 67000, payTotal: 0, reserve: 3350, ownerShare: 63650 },
    '全員 自分の 率': { salesTotal: 67000, payTotal: 19095, reserve: 3350, ownerShare: 44555 },
    // 27,550×0.45＋36,100×0.45＝28,642.5 → 28,643
    役割の記録: { salesTotal: 67000, payTotal: 28643, reserve: 3350, ownerShare: 35007 },
  };
  const hikae = () => JSON.parse(fs.readFileSync(HIKAE, 'utf8'));
  for (const na of Object.keys(BAMEN)) {
    it(na + '：ctx が 直す 前の 控えと 同じ', () => {
      const { utsushi, nen } = keisan(yomikomu([]), BAMEN[na]);
      const mae = hikae()[na];
      expect(mae).toBeTruthy();
      expect(utsushi).toEqual(mae);
      expect(nen.total.dame).toBeFalsy();
      expect(nen.total).toMatchObject(SEIKAI[na]);
    });
  }
  it('控えの 場面は 5つ', () => {
    expect(Object.keys(hikae())).toEqual(Object.keys(BAMEN));
  });
});
