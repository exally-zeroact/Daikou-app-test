// ============================================================
// ★画面が 作る「見た 物」（js/kane-hi.js seikyuMitaTsukuru）★ 2027-01-02 M2b2c
//   ★倉庫の 関数 dk_seikyu_uchi と その SQL・SQL と 比べる 試験は 消した（当てない 事に なった・B2 の 7）★＝画面が 替わる 件（B9）で この 紙ごと 消える
// ============================================================
import { describe, it, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { seikyuUchi } = require('../e2e/nyuryoku-seikyu-uchi-souko.js');
const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const KaneHi = (() => {
  const c = {};
  vm.createContext(c);
  vm.runInContext(yomu('js/kane-hi.js'), c);
  return c.KaneHi;
})();

const ID = {};
let NO = 0;
const id = (na) => (ID[na] = ID[na] || '00000000-0000-4000-8000-' + String(++NO).padStart(12, '0'));
const KYOU = '2099-11-01';
const AT = '2099-11-01T10:00:00.678912+09:00';
const kai = (na, dev, toki, o) => ({
  shift_id: id(na),
  company_id: 'c1',
  device_id: dev,
  started_at: KYOU + 'T' + toki + '+09:00',
  excluded: false,
  ...o,
});
function souko() {
  const F = { shifts: [], edits: [], goukei: [] };
  for (const d of 'abcdefghijklmnopqsuvwxz')
    for (const i of [1, 2])
      F.shifts.push(
        kai(d + i, d, i === 1 ? '09:00:00' : '12:00:00', {
          excluded: ['i2', 'j2', 's2', 'x2'].includes(d + i),
        })
      );
  F.shifts.push(kai('r1', 'r', '00:00:00'), kai('r2', 'r', '23:59:59.999'));
  F.shifts.push(kai('r3', 'r', '', { started_at: '2099-11-02T00:00:00+09:00' }));
  F.shifts.push(kai('y1', 'q', '10:00:00', { company_id: 'c2' }));
  for (const [na, yen, mita] of [
    ['b1', 4000, '4500@@4000@1'],
    ['c1', 3000, null],
    ['c2', 1000, '4000@@1000@1'],
    ['d2', 1000, '5000@@1000@1'],
    ['g1', 4000, '5000@@4000@1'],
    ['m1', 4000, '5000@@4000@1'],
    ['m2', 1000, '5000@@1000@1'],
    ['o1', 4000, '5000@@4000@1'],
    ['o2', 1000, null],
    ['v1', 4000, '5000@@4000@1'],
    ['v2', 1000, null],
    ['z1', 4000, '5000@@4000@1'],
  ])
    F.edits.push({
      shift_id: id(na),
      company_id: 'c1',
      seikyu_yen: yen,
      seikyu_mita: mita,
      toll_yen: 700,
    });
  for (const s of F.shifts.filter((x) => x.company_id === 'c1')) {
    const na = Object.keys(ID).find((k) => ID[k] === s.shift_id);
    if (/1$/.test(na))
      F.goukei.push({
        shift_id: s.shift_id,
        date: KYOU,
        goukei: 5000,
        saigo: na === 'b1' || na === 'k1' ? AT : null,
      });
  }
  F.goukei.push({ shift_id: id('l1'), date: '2099-11-02', goukei: 900, saigo: AT });
  F.goukei.push({ shift_id: id('s2'), date: KYOU, goukei: 700, saigo: AT });
  return F;
}

describe('画面が 作る「見た 物」（seikyuMitaTsukuru）を そのまま 渡す', () => {
  const dateOf = (x) => new Date(Date.parse(x) + 9 * 3600000).toISOString().slice(0, 10);
  const tsukuru = (F, d) => {
    const edits = {};
    F.edits.forEach((e) => (edits[e.shift_id] = e));
    return JSON.parse(
      JSON.stringify(
        KaneHi.seikyuMitaTsukuru({
          zen: F.shifts.filter(
            (s) => s.device_id === d && s.company_id === 'c1' && dateOf(s.started_at) === KYOU
          ),
          edits,
          gyoumuSeikyu: F.goukei,
          hi: KYOU,
          dateOf,
          seikyuUtta: (e) => !!e && Number.isInteger(e.seikyu_yen),
        })
      )
    );
  };
  it('行なし・古い 額・控えなし・外した 回・時刻の 端数・日を 動かした 明細', () => {
    const F = souko();
    for (const [d, goukei, saigo, akeru] of [
      ['a', 5000, null, []],
      ['b', 5000, 4097178000678, ['b1']],
      ['c', 5000, null, ['c1', 'c2']],
      ['g', 5000, null, []],
      ['l', 5000, null, []],
      ['o', 5000, null, []], // 控えが 全部 合う＝控えなしも 使う
      ['s', 5000, null, []],
    ]) {
      const m = tsukuru(F, d);
      expect([m.goukei, m.saigo, m.akeru], d).toEqual([goukei, saigo, akeru.map((x) => ID[x])]);
      const r = seikyuUchi(F, { p_shift: ID[d + 1], p_yen: 1, p_mita: m }, 'c1');
      expect(r.ok, d).toBe(true);
    }
    expect(tsukuru(souko(), 's').gyou).toEqual([
      { id: ID.s1, hazu: false, yen: null, mita: null },
      { id: ID.s2, hazu: true, yen: null, mita: null },
    ]);
  });
  it('時刻が 読めない＝作らない（送らない）', () => {
    const F = souko();
    F.goukei.find((g) => g.shift_id === ID.b1).saigo = 'x';
    expect(tsukuru(F, 'b')).toBe(null);
    F.goukei.find((g) => g.shift_id === ID.a1).saigo = 'x';
    expect(tsukuru(F, 'a'), '打った 額が 無くても').toBe(null);
  });
});
