// 6番 6b 駐車場代（立替）の 事務所の 見せ方 2026-12-14
//   入力（nyuryoku）：その日の 合計を 読む chushaYomu・読めない＝null（0円に 倒さない）
//   月次（shukei）：日ごとに する chushaHiTsukuru・お金の 読み meisaiZenbu とは 別に 読む
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
function kansuu(src, na, mae) {
  const a = src.indexOf('function ' + na + '(');
  const b = src.indexOf('\n        }\n', a);
  expect(a).toBeGreaterThan(0);
  // eslint-disable-next-line no-new-func
  return new Function((mae || '') + src.slice(a, b + 11) + '\nreturn ' + na + ';')();
}

describe('6b 入力の 画面の 駐車場代', () => {
  const ny = yomu('nyuryoku.html');
  const f = kansuu(ny, 'chushaYomu', "var HI = '2026-12-10';\n");
  it('その日の 額と 件数（期待値）', () => {
    expect(f(false, [{ date: '2026-12-10', chusha: 1100, chusha_kensuu: 2 }])).toEqual({
      yen: 1100,
      kensuu: 2,
    });
    // 別の 日の 行は 足さない・行が 無い 日＝0円
    expect(f(false, [{ date: '2026-12-09', chusha: 500, chusha_kensuu: 1 }])).toEqual({
      yen: 0,
      kensuu: 0,
    });
    expect(f(false, [])).toEqual({ yen: 0, kensuu: 0 });
  });
  it('読めない 時は null（0円と 出さない）', () => {
    expect(f(true, [{ date: '2026-12-10', chusha: 1100, chusha_kensuu: 2 }])).toBe(null);
    expect(f(false, null)).toBe(null);
    // 列が 無い 線・数で ない 値
    expect(f(false, [{ date: '2026-12-10' }])).toBe(null);
    expect(f(false, [{ date: '2026-12-10', chusha: 'x', chusha_kensuu: 1 }])).toBe(null);
  });
  it('読みは 末に 足す（res の 番号を ずらさない）・明細の 行に 印', () => {
    expect(ny).toContain('CHUSHA = chushaYomu(stChusha.failed > 0, res[15]);');
    const a = ny.indexOf('stKesu\n            ),');
    const b = ny.indexOf("'dk_meisai_hi_goukei?select=date,chusha,chusha_kensuu&date=eq.'");
    const c = ny.indexOf('          ]);\n          return {\n            co: COMPANY.company_id,');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(ny).toContain('(x.chusha === true');
    expect(ny).toContain('<span class="chusha-in" data-meisai-chusha="1">立替</span>');
    expect(ny).toContain("'円（売上に入れない）'");
  });
});

describe('6b 月次の 駐車場代', () => {
  const sk = yomu('shukei.html');
  const f = kansuu(sk, 'chushaHiTsukuru');
  it('日ごとに 足す・0円の 日は 出さない（期待値）', () => {
    expect(
      f([
        { date: '2026-12-01', chusha: 1100, chusha_kensuu: 2 },
        { date: '2026-12-02', chusha: 0, chusha_kensuu: 0 },
        { date: '2026-12-03', chusha: 300, chusha_kensuu: 1 },
      ])
    ).toEqual({ '2026-12-01': { yen: 1100, kensuu: 2 }, '2026-12-03': { yen: 300, kensuu: 1 } });
  });
  it('読めない＝null・会社 2つ 以上＝kaisha', () => {
    expect(f(null)).toBe(null);
    expect(f([{ date: '2026-12-01', goukei: 5 }])).toBe(null);
    expect(f('kaisha')).toBe('kaisha');
  });
  it('お金の 読み（meisaiZenbu）には 列を 足さない＝400 でも 現金は 今まで通り', () => {
    expect(sk).toContain("'dk_meisai_hi_goukei?select=date,goukei&date=gte.'");
    expect(sk).toContain(
      // DENSHI1（12-19）は 後ろに res[19]・res[20] を 足した＝駐車場は res[18] の まま・帯の 数 ky に 入れない
      'chushaZenbu({ tried: 0, failed: 0 }),\n            // ★DENSHI1 電子決済の 打った 額の 列が 在るか★＝res[19]'
    );
    expect(sk).toContain('CHUSHA_HI = chushaHiTsukuru(res[18]);');
  });
});
