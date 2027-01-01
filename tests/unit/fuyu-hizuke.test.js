'use strict';
// ★料金表の 冬の 割増の 日付＝読めない 字・逆さは 保存も 戻しも させない★ 2027-01-01
//   「12/15」は 字の 比べで 黙って 1/1〜3/15 だけに 掛かっていた（使う 会社は 0・見つけて 直した）。
//   画面の 動きは tests/e2e/jimusho-ryokinhyou.spec.js の ⑮⑯。期待値は 手で 書く。
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');

function yomi() {
  const src = fs.readFileSync(path.join(ROOT, 'js/fare-calc.js'), 'utf8');
  return new Function('module', 'window', src + '\n;return FareCalc;')({ exports: {} }, {});
}
const F = yomi();
const fuyu = (from, to, hoka) => ({
  autoSurcharges: { winter: Object.assign({ enabled: true, from, to, rate: 1.1 }, hoka) },
});
const KATACHI = '冬の 日付は 12-15 の ように 半角の 月-日で 入れてください。';
const SAKASA = '冬に 夏の 日が 入っています。始めと 終わりが 逆に なって いませんか。';

describe('冬の 日付の 確かめ（fuyuNoKatachi）', () => {
  it.each([
    ['12-15', '03-15'],
    ['10-15', '04-30'],
    ['10-01', '04-30'],
    ['01-05', '02-28'],
  ])('%s〜%s は 通る', (a, b) => {
    expect(F.fuyuNoKatachi(fuyu(a, b))).toBe('');
  });
  it.each([
    ['12/15', '03-15'],
    ['12-15', '3/15'],
    ['', '03-15'],
    ['12-15', ''],
    ['1-5', '03-15'],
    ['2026-12-15', '2027-03-15'],
    [' 12-15', '03-15'],
    ['12-15 ', '03-15'],
    ['１２－１５', '03-15'],
    ['冬', '03-15'],
    [undefined, '03-15'],
  ])('「%s」〜「%s」は 形で 止まる', (a, b) => {
    expect(F.fuyuNoKatachi(fuyu(a, b))).toBe(KATACHI);
  });
  it.each([
    ['03-15', '12-15'],
    ['06-30', '07-01'],
  ])('%s〜%s は 夏が 入るので 止まる', (a, b) => {
    expect(F.fuyuNoKatachi(fuyu(a, b))).toBe(SAKASA);
  });
  it('冬が 切・冬が 無い・倍率が 無い 時は 止めない', () => {
    expect(F.fuyuNoKatachi(fuyu('冬', '', { enabled: false }))).toBe('');
    expect(F.fuyuNoKatachi({})).toBe('');
    expect(F.fuyuNoKatachi(null)).toBe('');
    expect(F.fuyuNoKatachi({ autoSurcharges: {} })).toBe('');
    expect(F.fuyuNoKatachi(fuyu('12-15', '03-15', { rate: undefined }))).toBe('');
  });
});

describe('料金表の 画面への 繋ぎ（動きは e2e ⑮⑯）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'ryokinhyou.html'), 'utf8').replace(/\s+/g, ' ');
  const naka = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
  it('保存の 確かめが 冬を 見て、だめなら その字を 返す', () => {
    expect(naka('function tashikame()', 'function kakinaosu()')).toMatch(
      /var fuyu = FareCalc\.fuyuNoKatachi\(h\); if \(fuyu\) return fuyu;/
    );
  });
  it('「1つ前に 戻す」が 確かめを 渡す', () => {
    expect(
      naka('FareConfigStore .modosu(', '.then(') || naka('FareConfigStore.modosu(', '.then(')
    ).toMatch(/dareNoNamae\(\), FareCalc\.fuyuNoKatachi/);
  });
  it('冬が 入の 時に 空の 日付を 黙って 埋めない', () => {
    expect(html).not.toMatch(/\$\('fWin(From|To)'\)\.value \|\| '\d/);
  });
});
