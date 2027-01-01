// ★給料の 計算（recalc）を 呼ぶ 所の 名簿★ 2027-01-01（J10h）
//   保存の 返事の 後で recalc だけ すると、先に 開いた 明細に 古い 額が 残る。
//   ⇒ 呼ぶ 所を 関数ごとに 名簿に 書く。新しい 呼び口は 赤に なる＝どの 種類かを 決めてから 足す。
//   止め＝matsu／empMatsuHajime の 中。わざと壊す：saveCar の matsu を 外す ⇒ 赤・新しい recalc() を 足す ⇒ 赤
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SRC = readFileSync(new URL('../../js/kyuryo.js', import.meta.url), 'utf8');

// 関数の 名 → [recalc() の 数, 種類]
const MEIBO = {
  empTaishoku: [1, '止め'],
  "$('btnAddEmp').onclick": [1, '止め'],
  narabiKaeru: [1, '止め'],
  saveCar: [1, '止め'],
  kurumaKesu: [1, '止め'],
  saveEmp: [1, '止め'],
  jibunKaku: [1, '止め'],
  narabiYomiNaoshi: [1, 'narabiKaeru の 止めの 中だけで 呼ぶ'],
  // 役割の 名前替えは ここを 止め無しで 呼ぶ（明細に 打って いる 字を 消さない）
  rirekiYomiNaoshi: [1, '呼ぶ 側が 止める'],
  yakuRirekiYomiNaoshi: [1, '呼ぶ 側が 止める'],
  loadPeriod: [1, '期間の 読み直し（空に して 描き直す）'],
  shimeRirekiYomiNaoshi: [1, 'この後 loadPeriod'],
  noseruDakeHozon: [1, '明細の 札が 無い 画面'],
  hnKeisan: [1, '本人の 画面'],
  hokaKaku: [1, '待たない（その場）'],
  stageRoles: [1, '待たない（その場）'],
};
function kansuu() {
  const out = {};
  let ima = '';
  SRC.split(/\r?\n/).forEach((l) => {
    const m = /^ {2}(?:async )?function (\w+)\(/.exec(l) || /^ {2}(\$\('\w+'\)\.on\w+) = /.exec(l);
    if (m) {
      ima = m[1];
      out[ima] = '';
    }
    if (ima && !/^\s*\/\//.test(l)) out[ima] += l + '\n';
  });
  return out;
}
describe('給料の 計算を 呼ぶ 所の 名簿', () => {
  const K = kansuu();
  it('recalc() を 呼ぶ 関数と 数が 名簿と 同じ', () => {
    const jissai = {};
    Object.keys(K).forEach((n) => {
      if (n === 'recalc') return;
      const kazu = (K[n].match(/\brecalc\(\)/g) || []).length;
      if (kazu) jissai[n] = kazu;
    });
    const meibo = {};
    Object.keys(MEIBO).forEach((n) => (meibo[n] = MEIBO[n][0]));
    expect(jissai).toEqual(meibo);
  });
  it('「止め」の 関数は recalc より 前で 止め始める', () => {
    Object.keys(MEIBO)
      .filter((n) => MEIBO[n][1] === '止め')
      .forEach((n) => {
        const i = K[n].search(/\b(matsu|empMatsuHajime)\(/);
        expect(i, n + ' に 止めが 無い').toBeGreaterThan(-1);
        expect(i, n).toBeLessThan(K[n].indexOf('recalc()'));
      });
  });
  it('記録の 書き込みは 全部 止めの 中（人 4つ・役割 4つ）', () => {
    const kazu = (
      SRC.match(/= empMatsuHajime\('rk\||matsu\('(rkh|rkv|rkd|ykh|ykv|ykd)'|matsu\('yk\|'/g) || []
    ).length;
    expect(kazu).toBe(8);
  });
});
