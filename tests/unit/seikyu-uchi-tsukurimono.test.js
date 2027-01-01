// ============================================================
// ★作り物の 倉庫の dk_seikyu_uchi＝SQL と 食い違わない★ 2027-01-02 M2b2c
//   場合・材料＝tests/db-tameshi/seikyu-uchi.rollback.sql の 01〜21・24 を 同じ 順に。★期待は SQL の 紙の 字を 読む★（ここに 写さない）
//   倉庫だけの 物（22 止めた 会社・23 途中で 転ぶ・25 権限・10 乗車で 戻る 引き金）は 作り物に 無い
//   見た 物は 本物の js/kane-hi.js の seikyuMitaTsukuru でも 作り、SQL が 受け取る 形と 同じ 事を 見る
// ============================================================
import { describe, it, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { seikyuUchi } = require('../e2e/nyuryoku-seikyu-uchi-souko.js');
const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const SQL = yomu('tests/db-tameshi/seikyu-uchi.rollback.sql');
const KaneHi = (() => {
  const c = {};
  vm.createContext(c);
  vm.runInContext(yomu('js/kane-hi.js'), c);
  return c.KaneHi;
})();

// 場合の 名前 → 期待（同じ 名前は 出る 順）
const KITAI = {};
for (const m of SQL.matchAll(/^insert into e \(n, v, kitai\) select '([^']+)',([\s\S]*?);$/gm)) {
  const ji = m[2].split(' from (values')[0].match(/'([^']*)'(?: from (?:pg_proc|public)[^']*.*)?$/);
  (KITAI[m[1]] = KITAI[m[1]] || []).push(ji && ji[1]);
}
const SOUKO_DAKE = /^(22|23|25|10 乗車で)/;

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

describe('SQL の 試験と 同じ 場合', () => {
  const F = souko();
  const tsukatta = {};
  const au = (n, v) => {
    const i = (tsukatta[n] = (tsukatta[n] || 0) + 1);
    expect(KITAI[n] && KITAI[n][i - 1], 'SQL の 紙に 無い 場合：' + n).toBeTypeOf('string');
    expect(v, n).toBe(KITAI[n][i - 1]);
  };
  const ed = (na) => F.edits.find((e) => e.shift_id === ID[na]);
  const miru = (re, goukei, saigo, akeru) => ({
    gyou: Object.keys(ID)
      .filter((na) => re.test(na))
      .sort()
      .reverse()
      .map((na) => ({
        id: ID[na],
        hazu: F.shifts.find((s) => s.shift_id === ID[na]).excluded,
        yen: ed(na) ? ed(na).seikyu_yen : null,
        mita: ed(na) ? ed(na).seikyu_mita : null,
      })),
    goukei,
    saigo,
    akeru: (akeru || []).map((na) => ID[na]),
  });
  const utsu = (na, yen, m, co) => {
    const mae = JSON.stringify(F);
    const r = seikyuUchi(
      F,
      { p_shift: na && ID[na], p_yen: yen, p_mita: m },
      co === undefined ? 'c1' : co
    );
    if (!r.ok) expect(JSON.stringify(F), '断りなら 1字も 書かない').toBe(mae);
    else expect(F.edits.every((e) => e.toll_yen === undefined || e.toll_yen === 700)).toBe(true);
    return r.ok ? 'ok' : r.reason;
  };
  const sugata = (d) =>
    Object.keys(ID)
      .filter((na) => new RegExp('^' + d + '[0-9]$').test(na))
      .sort()
      .map((na) => {
        const e = ed(na);
        if (!e) return '-';
        return (
          (e.seikyu_yen === null ? '空' : e.seikyu_yen) +
          '/' +
          (e.seikyu_mita === null ? '無' : e.seikyu_mita.replace(/@\d{13}$/, '@T'))
        );
      })
      .join(' ');
  const S = 4097178000678;
  const shift = (na, o) =>
    Object.assign(
      F.shifts.find((s) => s.shift_id === ID[na]),
      o
    );

  it('01〜21・24＝SQL の 期待の 字と 同じ', () => {
    au('01 何も 無い→回1に 4,000', utsu('a1', 4000, miru(/^a/, 5000, null)));
    au('01 姿', sugata('a'));
    au(
      '02 回1が 古い 4,000→回2に 3,000・回1を 空に',
      utsu('b2', 3000, miru(/^b/, 5000, S, ['b1']))
    );
    au('02 姿', sugata('b'));
    au('03 打つ 前', sugata('c'));
    au(
      '03 控えなし 3,000＋回2 古い 1,000→回2に 2,000・回1を 空に',
      utsu('c2', 2000, miru(/^c/, 5000, null, ['c1']))
    );
    au('03 姿', sugata('c'));
    let m = miru(/^d/, 5000, null);
    au('04 別の 画面が 回2に 3,000', utsu('d2', 3000, miru(/^d/, 5000, null)));
    au('04 前に 見た 画面が 回1に 4,000', utsu('d1', 4000, m));
    au('04 姿', sugata('d'));
    m = miru(/^e/, 5000, null);
    au('05 同じ 物を 見た 2つ（どちらも 行なし）先', utsu('e1', 4000, m));
    au('05 後', utsu('e2', 1000, m));
    au('05 姿', sugata('e'));
    const f = miru(/^f/, 5000, null);
    const g = miru(/^g/, 5000, null);
    const h = miru(/^h/, 5000, null);
    const i = miru(/^i/, 5000, null);
    const j = miru(/^j/, 5000, null);
    const te = (na) =>
      F.goukei.push({ shift_id: ID[na], date: KYOU, goukei: 1000, saigo: null, te: 1 });
    te('f1');
    te('g1');
    au('06 見た 後に 手の 行 1,000', utsu('f1', 4000, f));
    au('06 姿', sugata('f'));
    au('06 見直して 打つ（合計 6,000）', utsu('f1', 4000, miru(/^f/, 6000, null)));
    au('06 姿', sugata('f'));
    au('07 手の 行が 在る 間', utsu('g2', 1000, g));
    F.goukei = F.goukei.filter((x) => !(x.te && x.shift_id === ID.g1));
    shift('h2', { excluded: true });
    shift('i2', { excluded: false });
    shift('j2', { excluded: false });
    au('07 手の 行を 消した 後（合計も 時刻も 元）', utsu('g2', 1000, g));
    au('07 姿＝使われて いる 額は 残る', sugata('g'));
    au('08 見た 後に 回2を 外した', utsu('h1', 4000, h));
    au('09 見た 後に 回2を 戻した', utsu('i1', 4000, i));
    au('10 見た 後に 乗車で 戻った', utsu('j1', 4000, j));
    au('08-10 姿', sugata('h') + '｜' + sugata('i') + '｜' + sugata('j'));
    au('11 消した 明細（時刻に 端数）', utsu('k1', 4000, miru(/^k/, 5000, S)));
    au('11 姿', sugata('k'));
    au('12 日を 動かした 明細は 足さない', utsu('l1', 4000, miru(/^l/, 5000, null)));
    au('12 姿', sugata('l'));
    au('13 空に する', utsu('m1', null, miru(/^m/, 5000, null)));
    au('13 姿', sugata('m'));
    au('14 0', utsu('n1', 0, miru(/^n/, 5000, null)));
    au('14 姿', sugata('n'));
    au('15 p_shift なし・2行 空に（消す）', utsu(null, null, miru(/^o/, 5000, null, ['o1', 'o2'])));
    au('15 姿', sugata('o'));
    au('16 同じ 額 1度目', utsu('p1', 4000, miru(/^p/, 5000, null)));
    m = miru(/^p/, 5000, null);
    au('16 2度目（自分も akeru に 入って いる）', utsu('p1', 4000, miru(/^p/, 5000, null, ['p1'])));
    au('16 姿＝控えは 消えない', sugata('p'));
    au(
      '16 4つ目だけ 変わった',
      JSON.stringify(m) === JSON.stringify(miru(/^p/, 5000, null)) ? '1' : '0'
    );
    const q = () => miru(/^q/, 5000, null);
    const y1 = { id: ID.y1, hazu: false, yen: null, mita: null };
    au('17 別の 日を 混ぜる', utsu('r1', 1, miru(/^r/, 5000, null)));
    au('17 別の 車を 混ぜる', utsu('q1', 1, miru(/^[qz]/, 5000, null)));
    au('17 別の 会社の 回を 混ぜる', utsu('q1', 1, { ...q(), gyou: [...q().gyou, y1] }));
    au('17 別の 会社の 回だけ', utsu('y1', 1, { gyou: [y1], goukei: 0, saigo: null, akeru: [] }));
    au('17 打つ 回が 見た 物に 無い', utsu('z1', 1, q()));
    au('17 空に する 回が 見た 物に 無い', utsu('q1', 1, miru(/^q/, 5000, null, ['z1'])));
    au('17 外した 回に 打つ', utsu('x2', 1, miru(/^x/, 5000, null)));
    au('17 外した 回を 空に する', utsu('x1', 1, miru(/^x/, 5000, null, ['x2'])));
    au('17 同じ 回が 2つ', utsu('q1', 1, { ...q(), gyou: [...q().gyou, q().gyou[0]] }));
    au('17 回が 0', utsu('q1', 1, { gyou: [], goukei: 0, saigo: null, akeru: [] }));
    au(
      '17 形が 崩れた 頼み',
      [null, {}, [1], { gyou: [1], akeru: [] }, { gyou: [{ id: 'x' }], akeru: [null] }]
        .map((x) => utsu('q1', 1, x))
        .join(' ')
    );
    au('17 額 -1／100,000,000', utsu('q1', -1, q()) + ' ' + utsu('q1', 100000000, q()));
    au('17 別の 会社の 持ち主が 呼ぶ', utsu('q1', 1, q(), 'c2'));
    au('17 誰か 分からない', utsu('q1', 1, q(), null));
    au('17 姿', sugata('q') + '｜' + sugata('x') + '｜' + sugata('r'));
    au('18 額の 上限 99,999,999', utsu('q1', 99999999, q()));
    au('18 姿', sugata('q'));
    au('19 日の 境：0:00 の 回を 見て いない', utsu('r2', 4000, miru(/^r2/, 0, null)));
    au('19 日の 境：0:00 と 23:59:59.999 で 1日', utsu('r2', 4000, miru(/^r[12]/, 5000, null)));
    au('19 姿', sugata('r'));
    au('20 外した 回の 明細は 足さない', utsu('s1', 4000, miru(/^s/, 5000, null)));
    au('20 姿', sugata('s'));
    const nashi = miru(/^u/, 5000, null);
    delete nashi.saigo;
    au(
      '21 合計だけ 違う／時刻だけ 違う／時刻の 欄が 無い',
      [miru(/^u/, 5001, null), miru(/^u/, 5000, 1), nashi].map((x) => utsu('u1', 1, x)).join(' ')
    );
    au('24 触って いない 車', sugata('z') + '｜' + sugata('w'));
  });
  it('SQL の 場合を 1つも 飛ばして いない', () => {
    const nokori = Object.keys(KITAI).filter(
      (n) => !SOUKO_DAKE.test(n) && tsukatta[n] !== KITAI[n].length
    );
    expect(nokori).toEqual([]);
    expect(Object.keys(tsukatta).length).toBeGreaterThan(50);
  });
});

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
