'use strict';
// ============================================================
// ★★js/kane-hi.js（お金の 日ごと）＝元の 本体と 1円も 違わない★★ 2026-12-20 U2a
//   紙 reports/daikome_uriage_a4_u2a_v3.1_2026-12-20.md R4
//   物差し＝tests/unit/_kane-hi-mae.js（6994d6bad の shukei.html から 1回だけ 切った 元の 本体・触らない）
//   ①mae==kane-hi の 場合分け ②電子決済の 4つの 入り口を 別の 値で（優先が 効く 月・20日締めの 月ごとだけ）
//   ③繋ぎの 字（shukei.html が 正しい 物を 渡す）④売上表の 請求書の 欄 ⑤空の グローバルで 読める
//   期待値は 手で 書いた 物も 置く（式から 作らない）。わざと壊して 赤に なった 記録は 紙の 末
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');

globalThis.window = globalThis;
const ROOT = path.resolve(__dirname, '..', '..');
const PD = require('../../js/payroll-daily.js');
require('../../js/jippi-hozon.js');
const KK = require('../../js/payroll-period.js').KaishaKikan;
const J = globalThis.JippiHozon;
const KANE_SRC = fs.readFileSync(path.join(ROOT, 'js', 'kane-hi.js'), 'utf8');
const K = require('../../js/kane-hi.js');
const M = require('./_kane-hi-mae.js');
const sk = fs.readFileSync(path.join(ROOT, 'shukei.html'), 'utf8').replace(/\r\n/g, '\n');

// shukei.html の num（1か所）を そのまま 使う
const num = (() => {
  const a = sk.indexOf('        function num(');
  const b = sk.indexOf('\n        }\n', a);
  expect(a).toBeGreaterThan(0);
  // eslint-disable-next-line no-new-func
  return new Function(sk.slice(a, b + 11) + '\nreturn num;')();
})();

// ── 場面を 作る：同じ 物から 元（maePays）と 新（KaneHi.paysTsukuru）の 入りを 作る ──
function bamen(x) {
  const YEAR = x.year || 2026;
  const hi = x.shime === undefined ? null : x.shime;
  const kikanOf = (t) => KK.kikan(YEAR, t, hi);
  const tsukiNoHi = (d) => {
    const t = KK.tsukiOf(d, hi);
    return t && t.year === YEAR ? t.month : 0;
  };
  const tsukiKagi = (d) => {
    const t = KK.tsukiOf(d, hi);
    return t ? t.year + '-' + ('0' + t.month).slice(-2) : '';
  };
  const RAW = {
    shifts: x.shifts || [],
    edits: x.edits || [],
    manualDays: x.manualDays || [],
    gyoumuSeikyu: x.gyoumuSeikyu || [],
  };
  const CTX = { byDate: x.byDate || {} };
  const MEISAI_HI = x.meisai || {};
  const DENSHI_HI = x.denshiHi || {};
  const PP = x.pp || {};
  const METER = { hi: x.meterHi || {}, dame: '' };
  const DENSHI = { uchi: x.uchi || {} };
  const PAYMENTS = x.payments || [];
  const KAZU = x.kaishaKazu === undefined ? 1 : x.kaishaKazu;
  // 元の 本体は 手の行の 請求書を 古い 名で 読む（2027-01-02 B5 で 窓の 名が seikyu_hi_yen に なった・額は 同じ）
  const RAW_MAE = Object.assign({}, RAW, {
    manualDays: RAW.manualDays.map((m) => Object.assign({ seikyu_yen: m.seikyu_hi_yen }, m)),
  });
  const mae = () =>
    M.maePays(
      PAYMENTS,
      RAW_MAE,
      PD,
      num,
      J,
      KAZU,
      CTX,
      MEISAI_HI,
      tsukiNoHi,
      tsukiKagi,
      kikanOf,
      DENSHI_HI,
      PP,
      METER,
      DENSHI,
      YEAR
    );
  const o = {
    shifts: RAW.shifts,
    edits: RAW.edits,
    manualDays: RAW.manualDays,
    gyoumuSeikyu: RAW.gyoumuSeikyu,
    ctxByDate: CTX.byDate,
    meisaiHi: MEISAI_HI,
    kaishaKazu: KAZU,
    tsukiNoHi,
    tsukiKagi,
    kikanStart: (km) => kikanOf(km).start,
    year: YEAR,
    denshiHi: DENSHI_HI,
    pp: PP,
    meterHi: METER.hi,
    uchi: DENSHI.uchi,
    basePays: PAYMENTS,
    num,
    dateOf: PD.dateOf,
    kinmuHi: PD.kinmuHi,
    te: K.teJunHantei({
      shifts: RAW.shifts,
      edits: RAW.edits,
      manualDays: RAW.manualDays,
      denshiUtta: () => false,
      num,
      dateOf: PD.dateOf,
      ireru: tsukiNoHi,
      kinmuHi: PD.kinmuHi,
      seikyuUtta: J.seikyuUtta,
      na: (d) => d,
    }),
  };
  return { mae, o, kikanOf, CTX, tsukiNoHi };
}
function onaji(b) {
  const m = b.mae();
  const r = K.paysTsukuru(b.o);
  expect(Object.keys(r).sort()).toEqual(['kuichigai', 'kurumaNoHi', 'pays', 'shaHi', 'uriNashi']);
  expect(r.pays, 'pays（並びも）').toEqual(m.pays);
  expect(r.kuichigai, 'kuichigai').toEqual(m.kuichigai);
  expect(r.uriNashi, 'uriNashi').toEqual(m.uriNashi);
  expect(r.shaHi, 'shaHi').toEqual(m.shaHi);
  expect(r.kurumaNoHi, 'kurumaNoHi').toEqual(m.kurumaNoHi);
  return r;
}
const sumBy = (pays, d, k) =>
  pays.filter((p) => p.pay_date === d).reduce((a, p) => a + (p[k] || 0), 0);
const gyo = (id, hi, dev, ex) => ({
  shift_id: id,
  device_id: dev,
  started_at: hi + 'T20:00:00+09:00',
  fare_total_yen: 20000,
  excluded: ex || false,
});
const ed = (id, f) =>
  Object.assign(
    { shift_id: id, seikyu_yen: null, denshi_uchi_yen: null, denshi_uchi_kieta: null },
    f
  );
const uri = (hi, dev, sales) => ({ [hi]: { [dev]: { sales, expense: 0 } } });

describe('①元の 本体（6994d6bad）と 同じ 数（mae==kane-hi）', () => {
  it('20日締め・次の 年の 1月の 期間（2027-01＝2026-12-21〜2027-01-20）と 期間の 外', () => {
    const b = bamen({
      year: 2027,
      shime: 20,
      shifts: [
        gyo('a', '2026-12-22', 'A'),
        gyo('b', '2027-01-20', 'A'),
        gyo('c', '2027-12-25', 'A'), // 2028 年 1月の 期間＝入らない
        gyo('z', '2026-12-20', 'A'), // 2026 年 12月の 期間＝入らない
      ],
      edits: [
        ed('a', { seikyu_yen: 3000 }),
        ed('c', { seikyu_yen: 9000 }),
        ed('z', { seikyu_yen: 7000 }),
      ],
      gyoumuSeikyu: [{ shift_id: 'b', date: '2027-01-20', goukei: 4000 }],
      byDate: Object.assign(
        {},
        uri('2026-12-22', 'A', 20000),
        uri('2027-01-20', 'A', 20000),
        uri('2027-12-25', 'A', 20000)
      ),
      meisai: { '2026-12-22': 3000, '2027-01-20': 4500, '2027-12-25': 9000 },
      pp: { '2027-01': 1111 },
    });
    const r = onaji(b);
    // 手で 書いた 期待値：12/22＝打った 3000・1/20＝打って いない 日＝明細 4500（会社 1つ）
    expect(sumBy(r.pays, '2026-12-22', 'invoice_yen')).toBe(3000);
    expect(sumBy(r.pays, '2027-01-20', 'invoice_yen')).toBe(4500);
    expect(sumBy(r.pays, '2027-12-25', 'invoice_yen')).toBe(0);
    expect(sumBy(r.pays, '2026-12-20', 'invoice_yen')).toBe(0);
    // 月ごとの 電子決済＝期間の 頭の 日
    expect(sumBy(r.pays, '2026-12-21', 'denshi_yen')).toBe(1111);
  });
  it('手で 入れた 日（車の 無い 日）・手で 入れた 日が メーターの 日', () => {
    const b = bamen({
      shifts: [gyo('m', '2026-03-05', 'A')],
      gyoumuSeikyu: [{ shift_id: 'm', date: '2026-03-05', goukei: 2500 }],
      manualDays: [
        { work_date: '2026-03-04', seikyu_hi_yen: 1200, denshi_yen: 300 },
        { work_date: '2026-03-05', seikyu_hi_yen: 800, denshi_yen: 0 },
      ],
      byDate: Object.assign({}, uri('2026-03-04', 'X', 5000), uri('2026-03-05', 'A', 9000)),
      meisai: { '2026-03-05': 2500 },
    });
    const r = onaji(b);
    // 3/5＝メーターの 車 2500＋手 800＝3300（明細 2500 と 違う＝食い違い）
    expect(sumBy(r.pays, '2026-03-05', 'invoice_yen')).toBe(3300);
    expect(sumBy(r.pays, '2026-03-04', 'invoice_yen')).toBe(1200);
    expect(sumBy(r.pays, '2026-03-04', 'denshi_yen')).toBe(300);
    expect(r.kuichigai).toEqual([{ hi: '2026-03-05', utta: 3300, meisai: 2500, musubenai: 0 }]);
  });
  it('古い 車ごとの 電子決済（edits.denshi_yen）・除いた 業務・明細の 日と 違う 業務の 請求書', () => {
    const b = bamen({
      shifts: [
        gyo('p', '2026-04-01', 'A'),
        gyo('q', '2026-04-01', 'B', true), // 除いた
        gyo('r', '2026-04-02', 'A'),
      ],
      edits: [
        ed('p', { denshi_yen: 600 }),
        ed('q', { seikyu_yen: 5000, denshi_yen: 400 }),
        ed('r', {}),
      ],
      gyoumuSeikyu: [
        { shift_id: 'r', date: '2026-04-03', goukei: 7000 }, // 業務の 日（4/2）と 違う＝入らない
      ],
      byDate: Object.assign({}, uri('2026-04-01', 'A', 9000), uri('2026-04-02', 'A', 9000)),
      kaishaKazu: 2,
    });
    const r = onaji(b);
    expect(r.kurumaNoHi).toEqual({ '2026-04-01': 1000 }); // 除いた 業務の 古い 電子決済も 元は 足す（元の まま）
    expect(sumBy(r.pays, '2026-04-01', 'invoice_yen')).toBe(0);
    expect(sumBy(r.pays, '2026-04-02', 'invoice_yen')).toBe(0);
  });
  it('前の 年の 12月の 明細は 数えず 知らせにも 出さない／売上の 無い 日の 明細（uriNashi）', () => {
    const b = bamen({
      shifts: [gyo('s', '2026-01-10', 'A')],
      byDate: uri('2026-01-10', 'A', 9000),
      meisai: { '2025-12-30': 5000, '2026-01-10': 2000, '2026-01-11': 900, '2026-02-01': 700 },
    });
    const r = onaji(b);
    expect(r.uriNashi).toEqual([{ hi: '2026-01-11', meisai: 900 }]);
    expect(sumBy(r.pays, '2025-12-30', 'invoice_yen')).toBe(0);
    expect(sumBy(r.pays, '2026-01-10', 'invoice_yen')).toBe(2000);
    expect(sumBy(r.pays, '2026-01-11', 'invoice_yen')).toBe(0);
  });
  it('会社 2つ・打って いない 日＝車ごとの メーターの 額（明細の 日の 額は 使わない）・食い違い', () => {
    const b = bamen({
      kaishaKazu: 2,
      shifts: [
        gyo('t', '2026-06-01', 'A'),
        gyo('u', '2026-06-01', 'B'),
        gyo('v', '2026-06-02', 'A'),
      ],
      edits: [ed('v', { seikyu_yen: 1500 })],
      gyoumuSeikyu: [
        { shift_id: 't', date: '2026-06-01', goukei: 2000 },
        { shift_id: 'u', date: '2026-06-01', goukei: 1000 },
        { shift_id: 'v', date: '2026-06-02', goukei: 900 },
      ],
      byDate: Object.assign({}, uri('2026-06-01', 'A', 9000), uri('2026-06-02', 'A', 9000)),
      meisai: { '2026-06-01': 9999, '2026-06-02': 2400 },
      payments: [{ pay_date: '2026-06-03', invoice_yen: 50, denshi_yen: 0 }],
    });
    const r = onaji(b);
    expect(sumBy(r.pays, '2026-06-01', 'invoice_yen')).toBe(3000);
    expect(sumBy(r.pays, '2026-06-02', 'invoice_yen')).toBe(1500);
    expect(r.pays[0]).toEqual({ pay_date: '2026-06-03', invoice_yen: 50, denshi_yen: 0 }); // PAYMENTS が 先頭
    expect(r.kuichigai.map((k) => k.hi)).toEqual(['2026-06-01', '2026-06-02']);
    expect(r.kuichigai[1]).toEqual({ hi: '2026-06-02', utta: 1500, meisai: 2400, musubenai: 1500 });
  });
  it('元の 4つの 関数も 同じ（meterHiTsukuru・denshiKurumaHi・denshiPaysTsukuru・uriageHi）', () => {
    const dateOf = PD.dateOf;
    const shifts = [
      Object.assign(gyo('w1', '2026-03-01', 'A'), { denshi_meter_yen: 3000 }),
      Object.assign(gyo('w2', '2026-03-02', 'B'), { denshi_meter_yen: 500 }),
      Object.assign(gyo('w3', '2026-03-03', 'A'), { denshi_meter_yen: -1 }),
    ];
    const utta = (s) => s.shift_id === 'w2';
    expect(K.meterHiTsukuru(shifts, dateOf, () => true, utta)).toEqual(
      M.meterHiTsukuru(shifts, dateOf, () => true, utta)
    );
    const ko = {
      shifts,
      edits: [ed('w1', { denshi_uchi_yen: 1200 }), ed('w2', { denshi_uchi_kieta: 1 })],
      sen: 'aru',
      ochi: [],
      dateOf,
      ireru: () => true,
      na: (d) => d,
    };
    expect(K.denshiKurumaHi(ko)).toEqual(M.denshiKurumaHi(ko));
    const b = bamen({ byDate: uri('2026-03-01', 'A', 9000) });
    const po = {
      kuruma: { '2026-03-01': 1 },
      hiDe: { '2026-03-02': 2 },
      pp: { '2026-03': 3, '2026-04': 4 },
      meter: { '2026-03-03': 5 },
      uchi: { '2026-03-04': 6 },
      tsukiNoHi: b.tsukiNoHi,
      tsukiKagi: b.o.tsukiKagi,
      kikanStart: b.o.kikanStart,
      year: 2026,
    };
    expect(K.denshiPaysTsukuru(po)).toEqual(M.denshiPaysTsukuru(po));
    const pays = [
      { pay_date: '2026-03-01', invoice_yen: 800, denshi_yen: 0 },
      { pay_date: '2026-03-01', invoice_yen: 0, denshi_yen: 300, meter: true },
      null,
    ];
    const kd = b.kikanOf(3).dates;
    expect(K.uriageHi({ pays, kikanDates: kd, byDate: b.CTX.byDate, genkinDame: false })).toEqual(
      M.maeUriageHi(b.CTX, pays, b.kikanOf, 3)
    );
  });
});

describe('②電子決済の 4つの 入り口を 別の 値で（優先＝車＞日＞月・メーター分と 打った 額は いつも 足す）', () => {
  it('3月＝車が 在る 月（日・月を 使わない）／4月＝日が 在る 月（月を 使わない）／5月＝月だけ', () => {
    const b = bamen({
      shifts: [gyo('k', '2026-03-01', 'A')],
      edits: [ed('k', { denshi_yen: 2000 })],
      byDate: uri('2026-03-01', 'A', 30000),
      denshiHi: { '2026-03-02': 500, '2026-04-02': 600 },
      pp: { '2026-03': 9999, '2026-04': 8000, '2026-05': 4000 },
      meterHi: { '2026-03-05': 300, '2026-04-07': 70 },
      uchi: { '2026-03-06': 700, '2026-04-08': 11 },
    });
    const r = onaji(b);
    const tsuki = (k) =>
      r.pays.filter((p) => p.pay_date.slice(0, 7) === k).reduce((a, p) => a + p.denshi_yen, 0);
    expect(tsuki('2026-03')).toBe(2000 + 300 + 700);
    expect(tsuki('2026-04')).toBe(600 + 70 + 11);
    expect(tsuki('2026-05')).toBe(4000);
    expect(sumBy(r.pays, '2026-05-01', 'denshi_yen')).toBe(4000);
    expect(r.pays.filter((p) => p.meter === true).map((p) => p.denshi_yen)).toEqual([300, 70]);
  });
  it('20日締め・月ごとだけ（2027-01 の 期間の 頭＝2026-12-21）', () => {
    const b = bamen({ year: 2027, shime: 20, pp: { '2027-01': 5000, '2026-12': 7777 } });
    const r = onaji(b);
    expect(r.pays).toEqual([{ pay_date: '2026-12-21', invoice_yen: 0, denshi_yen: 5000 }]);
  });
});

describe('③入りの 形が 違えば throw（0円に 倒さない）', () => {
  const b = bamen({});
  it('kaishaKazu が 無い・数で ない', () => {
    const o1 = Object.assign({}, b.o);
    delete o1.kaishaKazu;
    expect(() => K.paysTsukuru(o1)).toThrow(/kaishaKazu/);
    expect(() => K.paysTsukuru(Object.assign({}, b.o, { kaishaKazu: '2' }))).toThrow(/kaishaKazu/);
    expect(() => K.paysTsukuru(Object.assign({}, b.o, { kaishaKazu: NaN }))).toThrow(/kaishaKazu/);
  });
  it('どの 鍵が 無くても throw', () => {
    Object.keys(b.o).forEach((k) => {
      const o1 = Object.assign({}, b.o);
      delete o1[k];
      expect(() => K.paysTsukuru(o1), k).toThrow();
    });
  });
  it('uriageHi は pays・kikanDates が 配列で ない⇒throw（[] に 倒さない）', () => {
    expect(() => K.uriageHi({ pays: null, kikanDates: [], byDate: {}, genkinDame: false })).toThrow(
      /pays/
    );
    expect(() =>
      K.uriageHi({ pays: [], kikanDates: undefined, byDate: {}, genkinDame: false })
    ).toThrow(/kikanDates/);
    expect(
      K.uriageHi({ pays: [], kikanDates: ['2026-03-01'], byDate: null, genkinDame: false })
    ).toEqual({});
  });
});

describe('④shukei.html の 繋ぎ（正しい 物を 渡す・包みを 残さない）', () => {
  const kiru = (mark) => {
    const a = sk.indexOf(mark);
    expect(a, mark).toBeGreaterThan(0);
    return sk.slice(a, sk.indexOf('});', a) + 3);
  };
  const call = kiru('var r = KaneHi.paysTsukuru({');
  it('paysTsukuru に 渡す 物（KAISHA_KAZU・CTX.byDate・DENSHI_HI・PP 等）', () => {
    [
      'shifts: RAW.shifts,',
      'edits: RAW.edits,', // 2027-01-02 M2b1＝判じた 後の 写し
      'manualDays: RAW.manualDays,',
      'gyoumuSeikyu: RAW.gyoumuSeikyu,',
      'ctxByDate: CTX.byDate,',
      'meisaiHi: MEISAI_HI,',
      'kaishaKazu: KAISHA_KAZU,',
      'tsukiNoHi: tsukiNoHi,',
      'tsukiKagi: tsukiKagi,',
      'return kikanOf(km).start;',
      'year: YEAR,',
      'denshiHi: DENSHI_HI,',
      'pp: PP,',
      'meterHi: METER.hi,',
      'uchi: DENSHI.uchi,',
      'basePays: PAYMENTS,',
      'num: num,',
      'dateOf: PayrollDaily.dateOf,',
      'kinmuHi: PayrollDaily.kinmuHi,',
      'te: TE,', // 手の 額を 使う 車日 M1c-b
    ].forEach((w) => expect(call, w).toContain(w));
    expect(call, '給料用の CTX_KYU を 渡さない').not.toContain('CTX_KYU');
  });
  it('受けて 入れる だけ（知らせの 順は 今と 同じ）', () => {
    const a = sk.indexOf('var r = KaneHi.paysTsukuru({');
    const ato = sk.slice(a, sk.indexOf('YR = GetsujiAgg.year(', a));
    const jun = [
      'SEIKYU_KUICHIGAI = r.kuichigai;',
      'SEIKYU_URI_NASHI = r.uriNashi;',
      'DENSHI_SHIRASE = denshiShiraseTsukuru(r.shaHi);',
      'seikyuShirase();',
      'var pays = r.pays;',
      'PAYS = pays;',
    ].map((w) => ato.indexOf(w));
    jun.forEach((i) => expect(i).toBeGreaterThan(0));
    expect([...jun].sort((x, y) => x - y)).toEqual(jun);
  });
  it('売上表の 日は PAYS を 渡す', () => {
    const c = kiru('KaneHi.uriageHi({');
    expect(c).toContain('pays: PAYS,');
    expect(c).toContain('kikanDates: kikanOf(tsuki).dates,');
    expect(c).toContain('byDate: CTX && CTX.byDate,');
    expect(c).toContain('genkinDame: CTX ? CTX.genkinDame === true : true,');
  });
  it('元の 関数・包みを shukei に 残さない・recalc は KaneHi.* を 直に', () => {
    [
      'meterHiTsukuru',
      'denshiKurumaHi',
      'denshiPaysTsukuru',
      'kamiUriageHi',
      'uriageHi',
      'paysTsukuru',
    ].forEach((na) => expect(sk, na).not.toMatch(new RegExp('function ' + na + '\\(')));
    expect(sk).toContain('DENSHI = KaneHi.denshiKurumaHi({');
    expect(sk).toMatch(/METER = KaneHi\.meterHiTsukuru\(/);
    expect(sk).not.toMatch(/var pays = PAYMENTS\.slice\(\)/);
    expect(sk).toContain('<script src="js/kane-hi.js"></script>');
    expect(sk.indexOf('<script src="js/kane-hi.js"></script>')).toBeLessThan(
      sk.indexOf("'use strict';", sk.indexOf('<script src="js/kami-pdf.js"></script>'))
    );
  });
  it('kane-hi が 無い・作れない⇒止めの 字（他の 止めの 印は 下ろす・前の 年の 額を 消す）', () => {
    expect(sk).toContain("var KANE_HI_E = '読み込みに失敗しました。通信を確認してください。';");
    const a = sk.indexOf('function kaneHiDame() {');
    const body = sk.slice(a, sk.indexOf('\n        }\n', a));
    [
      'SHIME_DAME = KANE_HI_E;',
      'SHIME_JIPPI = false;',
      'SHIME_URIAGE = false;',
      'SHIME_YAKU = false;',
      'SHIME_TSUSHIN = false;',
      'SHIME_KIROKU = false;',
      'SHIME_AKI = false;',
      'SHIME_KAISHA = false;',
      'SHIME_HABA = false;',
      'PAYS = [];',
      'YR = null;',
      'SEIKYU_KUICHIGAI = [];',
      'SEIKYU_URI_NASHI = [];',
      'DENSHI_SHIRASE = [];',
      'seikyuShirase();',
    ].forEach((w) => expect(body, w).toContain(w));
    // load と recalc の 頭で 無い 時は 止める・recalc の 中身は try/catch
    // 「無い」は 部品の 一覧（BUHIN）で 見る＝KaneHi も その 1つ（2027-01-01 J9e4e）
    expect(sk).toMatch(/var BUHIN = \[[^\]]*'KaneHi',[^\]]*\];/);
    expect(sk).toMatch(
      /function tarinai\(\) \{\n\s+return BUHIN\.some\(function \(na\) \{\n\s+return !window\[na\];/
    );
    expect(sk).toMatch(/function load\(\) \{\n\s+if \(tarinai\(\)\) \{\n\s+kaneHiNai\(\);/);
    expect(sk).toMatch(
      /function recalc\(\) \{\n\s+if \(tarinai\(\)\) \{\n\s+kaneHiNai\(\);\n\s+return;\n\s+\}\n\s+try \{/
    );
    expect(sk).toMatch(/\} catch \(_\) \{\n\s+kaneHiDame\(\);/);
    // render は この 字を そのまま 出す（#err＝showErr の 頭の 分かれ・紙の 所＝kamiTomeBun の 頭・2026-12-27 J9a0）
    const r = sk.indexOf('function render() {');
    const rb = sk.slice(r, r + 4000);
    expect(rb.match(/SHIME_DAME === KANE_HI_E\s+\? KANE_HI_E/g)).toHaveLength(1);
    expect(rb).toContain("kae('dame', kamiTomeBun());");
    expect(sk).toMatch(
      /function kamiTomeBun\(\) \{\n\s+if \(SHIME_DAME === KANE_HI_E\) return KANE_HI_E;/
    );
  });
});

describe('⑤売上表（月ごと）の 紙＝請求書の 欄が kane-hi の pays と 同じ', () => {
  it('請求書の 在る 日＝0で ない・pays の 和と 同じ', () => {
    const { parseHTML } = require('./_kami-dom.js');
    const saki = global.document;
    global.document = {
      createElement() {
        const el = { className: '', _html: '' };
        Object.defineProperty(el, 'innerHTML', {
          get() {
            return el._html;
          },
          set(v) {
            el._html = String(v);
            Object.assign(el, parseHTML(el._html));
          },
        });
        return el;
      },
    };
    try {
      const KU = require('../../js/kami-kumu.js');
      global.KamiKumu = KU;
      const H = require('../../js/kami-hyou.js');
      const KS = require('../../js/kami-shukei.js');
      const b = bamen({
        shifts: [gyo('i1', '2026-03-03', 'A'), gyo('i2', '2026-03-03', 'B')],
        edits: [ed('i1', { seikyu_yen: 4300 }), ed('i2', { seikyu_yen: 1700 })],
        byDate: uri('2026-03-03', 'A', 30000),
      });
      const r = K.paysTsukuru(b.o);
      const hi = K.uriageHi({
        pays: r.pays,
        kikanDates: b.kikanOf(3).dates,
        byDate: b.CTX.byDate,
        genkinDame: false,
      });
      const wa = sumBy(r.pays, '2026-03-03', 'invoice_yen');
      expect(wa).toBe(6000);
      const kaisha = {
        name: '見本',
        year: 2026,
        month: 3,
        kinds: [],
        settings: {},
        hibi: b.kikanOf(3).dates,
      };
      const el = H.uriageTsuki(kaisha, KS.uriageTsukiData({}, [], hi))[0].el;
      const t = [...el.querySelectorAll('.hiyoko')][0];
      const trs = [...t.querySelectorAll('tr')];
      const ue = [...trs[0].querySelectorAll('th')].map((x) => x.textContent);
      const col = ue.indexOf('3火'); // 2026-03-03（火）
      expect(col, '日付の 列').toBeGreaterThan(0);
      const sei = trs.find((tr) => tr.querySelectorAll('td')[0]?.textContent === '請求書');
      const v = [...sei.querySelectorAll('td')][col].textContent;
      expect(v).toBe('6,000');
      expect(Number(v.replace(/,/g, ''))).toBe(wa);
    } finally {
      global.document = saki;
    }
  });
});

// ============================================================
// ★⑦ 手入力の 日と メーターの 勤務を 足さない★ 2027-01-02 M1（紙 reports/daikome_kotoba_2027-01-01/sadame_m1_v4.md 決め2）
//   元の 本体（_kane-hi-mae.js）は 足す＝ここは mae と 比べず、期待値を 手で 書く
//   shukei.html と 同じ 道：denshiKurumaHi → meterHiTsukuru → buildCtx → paysTsukuru → uriageHi
// ============================================================
function zenbu(x) {
  const b = bamen(Object.assign({}, x));
  const D = K.denshiKurumaHi({
    shifts: b.o.shifts,
    edits: b.o.edits,
    sen: 'aru',
    ochi: [],
    dateOf: PD.dateOf,
    ireru: b.tsukiNoHi,
    na: (d) => d,
  });
  const te = K.teJunHantei({
    shifts: b.o.shifts,
    edits: b.o.edits,
    manualDays: b.o.manualDays,
    denshiUtta: D.utta,
    num,
    dateOf: PD.dateOf,
    ireru: b.tsukiNoHi,
    kinmuHi: PD.kinmuHi,
    seikyuUtta: J.seikyuUtta,
    na: (d) => d + '号車',
  });
  const T = K.meterHiTsukuru(b.o.shifts, PD.dateOf, b.tsukiNoHi, te.okikae);
  expect(D.dame + T.dame).toBe('');
  if (te.dame) return { dame: te.dame };
  const CTX = PD.buildCtx({
    shifts: b.o.shifts,
    edits: b.o.edits,
    manualDays: b.o.manualDays,
    labels: [],
    expenseKinds: [],
  });
  const r = K.paysTsukuru(
    Object.assign({}, b.o, { ctxByDate: CTX.byDate, meterHi: T.hi, uchi: D.uchi, te })
  );
  const hi = K.uriageHi({
    pays: r.pays,
    kikanDates: b.kikanOf(3).dates,
    byDate: CTX.byDate,
    genkinDame: false,
  });
  return { r, hi, tsuki: (k) => r.pays.reduce((a, p) => a + (p[k] || 0), 0) };
}
// 窓の 請求書の 列（手の 額も 事も 無い 行）2027-01-02 B5
const SEIKYU_KARA = { seikyu_hi_yen: null, seikyu_jun: null, seikyu_ato: 0, seikyu_ban: null };
describe('⑦手入力の 日と メーターの 勤務が 両方 在る 日（足さない）', () => {
  const H = '2026-03-05'; // 3月の 5日目
  const mt = (id, dev, f) => Object.assign(gyo(id, H, dev), { trip_count: 1 }, f);
  const te = (dev, f) =>
    Object.assign({ work_date: H, device_id: dev, sales_yen: 0 }, SEIKYU_KARA, f);
  const kazu = (x) => ({ denshi: x.denshi, seikyu: x.seikyu, genkin: x.genkin });
  // M1c-b（2027-01-02）：手が 負けた（make）車日＝ここの 期待は M1 の まま
  const MAKE = { denshi_jun: 'make', seikyu_jun: 'make', denshi_ato: null, seikyu_ato: null };
  const RYOUHOU = {
    shifts: [mt('a', 'A', { denshi_meter_yen: 5000 })],
    gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 3000 }],
    meisai: { [H]: 3000 },
    manualDays: [te('A', Object.assign({ denshi_yen: 5000, seikyu_hi_yen: 3000 }, MAKE))],
  };
  it('手 5,000/3,000＋メーター 5,000/3,000（売上 20,000）＝電子 5,000・請求 3,000・現金 12,000', () => {
    const x = zenbu(RYOUHOU);
    expect(kazu(x.hi[5])).toEqual({ denshi: 5000, seikyu: 3000, genkin: 12000 });
    expect(x.r.kuichigai).toEqual([]);
  });
  it('会社 2つでも 同じ', () => {
    const x = zenbu(Object.assign({ kaishaKazu: 2 }, RYOUHOU));
    expect(kazu(x.hi[5])).toEqual({ denshi: 5000, seikyu: 3000, genkin: 12000 });
  });
  it('月まとめ 30,000＋手 5,000＋メーター 5,000＝5,000（月まとめを 起こさない）', () => {
    const x = zenbu(Object.assign({ pp: { '2026-03': 30000 } }, RYOUHOU));
    expect(x.tsuki('denshi_yen')).toBe(5000);
  });
  it('日まとめ（他の 日）も 起こさない＝印は 車ごとの まま', () => {
    const x = zenbu(Object.assign({ denshiHi: { '2026-03-09': 800 } }, RYOUHOU));
    expect(x.tsuki('denshi_yen')).toBe(5000);
  });
  it('両方＋回に 4,000/2,000＝4,000/2,000・現金 14,000', () => {
    const x = zenbu(
      Object.assign({}, RYOUHOU, {
        edits: [ed('a', { denshi_uchi_yen: 4000, seikyu_yen: 2000 })],
      })
    );
    expect(kazu(x.hi[5])).toEqual({ denshi: 4000, seikyu: 2000, genkin: 14000 });
  });
  it('両方＋回に 0/0＝現金 20,000', () => {
    const x = zenbu(
      Object.assign({}, RYOUHOU, { edits: [ed('a', { denshi_uchi_yen: 0, seikyu_yen: 0 })] })
    );
    expect(kazu(x.hi[5])).toEqual({ denshi: 0, seikyu: 0, genkin: 20000 });
  });
  it('手＋外した 回だけ＝手の 額（今の まま）', () => {
    const x = zenbu({
      shifts: [mt('a', 'A', { denshi_meter_yen: 5000, excluded: true })],
      manualDays: [te('A', { sales_yen: 10000, denshi_yen: 4000, seikyu_hi_yen: 1000 })],
    });
    expect(kazu(x.hi[5])).toEqual({ denshi: 4000, seikyu: 1000, genkin: 5000 });
  });
  it('別の 車の 手の 行・device_id の 無い 手の 行＝今の まま 足す', () => {
    const x = zenbu(
      Object.assign({}, RYOUHOU, {
        manualDays: [
          te('A', Object.assign({ denshi_yen: 5000, seikyu_hi_yen: 3000 }, MAKE)),
          te('B', { sales_yen: 9000, denshi_yen: 700, seikyu_hi_yen: 600 }),
          { work_date: H, denshi_yen: 40, seikyu_hi_yen: 30 },
        ],
      })
    );
    // 電子 5,000＋700＋40・請求 3,000＋600＋30・現金＝29,000−5,740−3,630
    expect(kazu(x.hi[5])).toEqual({ denshi: 5740, seikyu: 3630, genkin: 19630 });
  });
  it('手入力 3,500＋手の行 3,500＋メーター 0＝3,500（別の 車に 打った 日・会社 2つでも）', () => {
    const o = {
      shifts: [mt('a', 'A')],
      gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 3500 }], // 3b の 後＝手の行が 結ばれる
      meisai: { [H]: 3500 },
      manualDays: [te('A', Object.assign({ seikyu_hi_yen: 3500 }, MAKE))],
    };
    expect(zenbu(o).hi[5].seikyu).toBe(3500);
    expect(zenbu(Object.assign({ kaishaKazu: 2 }, o)).hi[5].seikyu).toBe(3500);
    // 別の 車 B に 1,000 打った 日＝A 3,500＋B 1,000
    const b = Object.assign({}, o, {
      shifts: [mt('a', 'A'), mt('b', 'B')],
      edits: [ed('b', { seikyu_yen: 1000 })],
    });
    expect(zenbu(b).hi[5].seikyu).toBe(4500);
    expect(zenbu(Object.assign({ kaishaKazu: 2 }, b)).hi[5].seikyu).toBe(4500);
  });
  it('結べた 手の行 3,500＋車に 結べない 明細 2,000＝5,500（打った 日に しない＝明細の 日の 合計）', () => {
    const x = zenbu({
      shifts: [mt('a', 'A')],
      gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 3500 }],
      meisai: { [H]: 5500 },
      manualDays: [te('A', Object.assign({ seikyu_hi_yen: 3500 }, MAKE))],
    });
    expect(x.hi[5].seikyu).toBe(5500);
    expect(x.r.kuichigai).toEqual([]);
  });
  it('3b の 前（手の行が まだ 結ばれない）＝3,500', () => {
    const x = zenbu({
      shifts: [mt('a', 'A')],
      meisai: { [H]: 3500 },
      manualDays: [te('A', Object.assign({ seikyu_hi_yen: 3500 }, MAKE))],
    });
    expect(x.hi[5].seikyu).toBe(3500);
  });
  it('見分けは 1本＝PayrollDaily.kinmuHi（給料の fromMeter と 同じ 条件）', () => {
    expect(PD.kinmuHi(mt('a', 'A'))).toBe(H);
    expect(PD.kinmuHi(mt('a', 'A', { started_at: '2026-03-04T15:00:00Z' }))).toBe(H); // 日本時間 0時
    expect(PD.kinmuHi(mt('a', 'A', { excluded: true }))).toBe('');
    expect(PD.kinmuHi(mt('a', ''))).toBe('');
    expect(PD.kinmuHi(mt('a', 'A', { started_at: null }))).toBe('');
    expect(PD.kinmuHi(null)).toBe('');
    const pd = fs.readFileSync(path.join(ROOT, 'js', 'payroll-daily.js'), 'utf8');
    expect(pd).toContain('const date = kinmuHi(s);');
    expect(KANE_SRC).toContain('o.kinmuHi(');
    const ur = fs.readFileSync(path.join(ROOT, 'uriage.html'), 'utf8');
    expect(ur).toContain('kinmuHi: PayrollDaily.kinmuHi,');
  });
});

// ============================================================
// ★⑧ 手入力の 額と メーター＝後で 直した 方★ 2027-01-02 M1c-b（紙 reports/daikome_kotoba_2027-01-01/sadame_m1c_b_v51.md）
//   期待値は 紙の 表（順1〜8）と「出来事」から 手で 書いた 物。現金＝売上 − 電子 − 請求
//   倉庫の 窓の 列＝*_jun（gaku＝手が 後／make＝乗車・明細・回の 欄が 後／ochi＝分からない）・*_ato（手の 後の 乗車の 額）
// ============================================================
describe('⑧手入力の 額と メーター＝後で 直した 方（順1〜8・出来事）', () => {
  const H = '2026-03-05'; // 3月の 5日目
  const mt = (f, id, dev) =>
    Object.assign(gyo(id || 'a', H, dev || 'A'), { trip_count: 1, denshi_meter_yen: 0 }, f);
  const te = (f, dev) =>
    Object.assign(
      { work_date: H, device_id: dev || 'A', sales_yen: 0, denshi_yen: 0 },
      { denshi_jun: null, denshi_ato: null },
      SEIKYU_KARA,
      f
    );
  const teD = (yen, jun, ato) => te({ denshi_yen: yen, denshi_jun: jun, denshi_ato: ato });
  const teS = (yen, jun, ato) => te({ seikyu_hi_yen: yen, seikyu_jun: jun, seikyu_ato: ato });
  // メーターの 請求書（結べた 明細 m・車に 結べない 明細 x）
  const sei = (m, x) => ({
    gyoumuSeikyu: m ? [{ shift_id: 'a', date: H, goukei: m }] : [],
    meisai: m || x ? { [H]: (m || 0) + (x || 0) } : {},
  });
  const ba = (...f) => Object.assign({ shifts: [mt()] }, ...f);
  // [電子, 請求, 現金]／止まる 時は 字
  const deru = (x) => {
    const r = zenbu(x);
    return r.dame || [r.hi[5].denshi, r.hi[5].seikyu, r.hi[5].genkin];
  };
  const D_E = '電子決済の額を読めません（3月5日 A号車）';
  const S_E = '請求書の額を読めません（3月5日 A号車）';

  const HYOU = [
    // ── 順1〜8（電子）
    [
      '順1 外した 勤務だけ＝手の 額（列が 無くても）',
      {
        shifts: [mt({ excluded: true })],
        manualDays: [
          { work_date: H, device_id: 'A', sales_yen: 9000, denshi_yen: 4000, seikyu_hi_yen: 1000 },
        ],
      },
      [4000, 1000, 4000],
    ],
    [
      '順2 回の 欄 1,000（2回目は 空＝0・メーター 5,000 は 使わない）',
      {
        shifts: [mt(), mt({ denshi_meter_yen: 5000, fare_total_yen: 5000 }, 'b')],
        edits: [ed('a', { denshi_uchi_yen: 1000 })],
        manualDays: [teD(3000, 'gaku', 5000)],
      },
      [1000, 0, 24000],
    ],
    [
      '順2 請求の 回の 欄 700',
      ba(sei(900), { edits: [ed('a', { seikyu_yen: 700 })], manualDays: [teS(3000, 'gaku', 0)] }),
      [0, 700, 19300],
    ],
    [
      '順2 は 順6・7 より 先',
      ba({
        edits: [ed('a', { denshi_uchi_yen: 1000, seikyu_yen: 0 })],
        manualDays: [
          te({ denshi_yen: 3000, denshi_jun: 'ochi', seikyu_hi_yen: 2000, seikyu_jun: 'gaku' }),
        ],
      }),
      [1000, 0, 19000],
    ],
    [
      '順3 手の 額 0＝メーター（事が 無くても）',
      ba({ shifts: [mt({ denshi_meter_yen: 1500 })], manualDays: [te()] }, sei(500)),
      [1500, 500, 18000],
    ],
    [
      '順4 古い 電子 2,000 が 在る＝メーター 1,000＋2,000（gaku でも・後は 見ない）',
      ba({
        shifts: [mt({ denshi_meter_yen: 1000 })],
        edits: [ed('a', { denshi_yen: 2000 })],
        manualDays: [teD(5000, 'gaku', null)],
      }),
      [3000, 0, 17000],
    ],
    [
      '順4 は 電子だけ＝請求は 手の 額',
      ba({ edits: [ed('a', { denshi_yen: 2000 })], manualDays: [teS(3000, 'gaku', 0)] }),
      [2000, 3000, 15000],
    ],
    [
      '順5 make＝メーター（後は 見ない）',
      ba({ shifts: [mt({ denshi_meter_yen: 4000 })], manualDays: [teD(3000, 'make', 9000)] }),
      [4000, 0, 16000],
    ],
    [
      '順5 make＝請求は 明細の 日の 合計（結べない 明細も 残る）',
      ba(sei(1000, 4000), { manualDays: [teS(3000, 'make', 9000)] }),
      [0, 5000, 15000],
    ],
    ['順6 ochi（電子）', ba({ manualDays: [teD(3000, 'ochi', 0)] }), D_E],
    ['順6 事が 無い（電子）', ba({ manualDays: [teD(3000, null, 0)] }), D_E],
    [
      '順6 列を 読めない（電子）',
      ba({ manualDays: [{ work_date: H, device_id: 'A', sales_yen: 0, denshi_yen: 3000 }] }),
      D_E,
    ],
    ['順6 ochi（請求）', ba({ manualDays: [teS(3000, 'ochi', 0)] }), S_E],
    ['順6 事が 無い（請求）', ba({ manualDays: [teS(3000, null, 0)] }), S_E],
    [
      '順6 列を 読めない（請求）',
      ba({ manualDays: [{ work_date: H, device_id: 'A', sales_yen: 0, seikyu_hi_yen: 3000 }] }),
      S_E,
    ],
    ['順7 gaku で 後が null（電子）', ba({ manualDays: [teD(3000, 'gaku', null)] }), D_E],
    ['順7 gaku で 後が null（請求）', ba({ manualDays: [teS(3000, 'gaku', null)] }), S_E],
    [
      '順8 両方 gaku＝別々に 数える',
      ba(
        {
          shifts: [mt({ denshi_meter_yen: 5000 })],
          manualDays: [
            te({
              denshi_yen: 3000,
              denshi_jun: 'gaku',
              denshi_ato: 0,
              seikyu_hi_yen: 2000,
              seikyu_jun: 'gaku',
              seikyu_ato: 600,
            }),
          ],
        },
        sei(600)
      ),
      [3000, 2600, 14400],
    ],
    [
      '順8 勤務が 2回でも 車日に 1回',
      {
        shifts: [
          mt({ denshi_meter_yen: 100 }),
          mt({ denshi_meter_yen: 200, fare_total_yen: 5000 }, 'b'),
        ],
        manualDays: [
          te({
            denshi_yen: 3000,
            denshi_jun: 'gaku',
            denshi_ato: 200,
            seikyu_hi_yen: 1000,
            seikyu_jun: 'gaku',
            seikyu_ato: 0,
          }),
        ],
      },
      [3200, 1000, 20800],
    ],
    // ── 出来事
    [
      '手 電子3,000→届く（メーターの 電子 0）',
      ba({ manualDays: [teD(3000, 'gaku', 0)] }),
      [3000, 0, 17000],
    ],
    [
      '手 電子3,000→届く（メーターの 電子 5,000）',
      ba({ shifts: [mt({ denshi_meter_yen: 5000 })], manualDays: [teD(3000, 'gaku', 0)] }),
      [3000, 0, 17000],
    ],
    [
      'その後 前の 乗車を 電子4,000 に 直す',
      ba({ shifts: [mt({ denshi_meter_yen: 4000 })], manualDays: [teD(3000, 'make', 0)] }),
      [4000, 0, 16000],
    ],
    [
      '★答え待ち★ 後の 乗車 電子5,000 を 足す（売上 25,000）',
      ba({
        shifts: [mt({ denshi_meter_yen: 5000, fare_total_yen: 25000 })],
        manualDays: [teD(3000, 'gaku', 5000)],
      }),
      [8000, 0, 17000],
    ],
    [
      '届いた 後 回の 欄に 1,000',
      ba({
        shifts: [mt({ denshi_meter_yen: 5000 })],
        edits: [ed('a', { denshi_uchi_yen: 1000 })],
        manualDays: [teD(3000, 'make', 0)],
      }),
      [1000, 0, 19000],
    ],
    [
      '届いた 後 回の 欄に 0',
      ba({
        shifts: [mt({ denshi_meter_yen: 5000 })],
        edits: [ed('a', { denshi_uchi_yen: 0 })],
        manualDays: [teD(3000, 'make', 0)],
      }),
      [0, 0, 20000],
    ],
    [
      '欄 1,000 の 後に 前の 回（電子5,000）が 届き 欄が 空に なる',
      ba({
        shifts: [mt({ denshi_meter_yen: 5000 })],
        edits: [ed('a', { denshi_uchi_kieta: 1000 })],
        manualDays: [teD(3000, 'make', 0)],
      }),
      [5000, 0, 15000],
    ],
    [
      '手 請求3,000→明細2,000 の 回が 届く／メモだけ 直す',
      ba(sei(2000), { manualDays: [teS(3000, 'gaku', 0)] }),
      [0, 3000, 17000],
    ],
    [
      'その後 2,500 に 直す（売上 20,500）',
      ba(sei(2500), {
        shifts: [mt({ fare_total_yen: 20500 })],
        manualDays: [teS(3000, 'make', 0)],
      }),
      [0, 2500, 18000],
    ],
    ['行を 消す（売上 20,000）', ba(sei(0), { manualDays: [teS(3000, 'make', 0)] }), [0, 0, 20000]],
    [
      '手 請求3,500→手の行 3,500→届く＝1回だけ',
      ba(sei(3500), { manualDays: [teS(3500, 'gaku', 0)] }),
      [0, 3500, 16500],
    ],
    [
      '手の 請求3,000 の 日に 駐車場代 500 の 手の行＝3,000（明細の 日の 合計で ない）',
      ba(sei(0, 500), { manualDays: [teS(3000, 'gaku', 0)] }),
      [0, 3000, 17000],
    ],
    [
      'make の 車日に 乗車0件の 勤務・乗車の 無い 明細（後が null）＝月次は 出る',
      ba(sei(1200), {
        shifts: [mt({ denshi_meter_yen: 800, trip_count: 0 })],
        manualDays: [
          te({ denshi_yen: 3000, denshi_jun: 'make', seikyu_hi_yen: 2000, seikyu_jun: 'make' }),
        ],
      }),
      [800, 1200, 18000],
    ],
    [
      '手の 額なし・メーター電子 1,000・古い 電子 2,000',
      ba({ shifts: [mt({ denshi_meter_yen: 1000 })], edits: [ed('a', { denshi_yen: 2000 })] }),
      [3000, 0, 17000],
    ],
    ['手の 額なし・メーター請求 1,000・結べない 明細 4,000', ba(sei(1000, 4000)), [0, 5000, 15000]],
    [
      'gaku の 車日に 同じ 物が 在る（後が null）→欄に 3,000＝出る',
      ba({
        shifts: [mt({ denshi_meter_yen: 800 })],
        edits: [ed('a', { denshi_uchi_yen: 3000 })],
        manualDays: [teD(3000, 'make', null)],
      }),
      [3000, 0, 17000],
    ],
  ];
  // ── ★請求書＝車×日に 1額★ 2027-01-02 B5（紙 sadame_b5_v7.md「出来上がり」の 全行・r1=5,000 r2=3,000＝メーター 8,000・売上 20,000）
  const teS2 = (f) => te(Object.assign({ seikyu_ban: 7 }, f));
  const gaku = (yen, ato) => teS2({ seikyu_hi_yen: yen, seikyu_jun: 'gaku', seikyu_ato: ato });
  HYOU.push(
    ['B5-1 7,500', ba(sei(8000), { manualDays: [gaku(7500, 0)] }), [0, 7500, 12500]],
    [
      'B5-2 →新しい 仕事 1,000',
      ba(sei(9000), { manualDays: [gaku(7500, 1000)] }),
      [0, 8500, 11500],
    ],
    [
      'B5-3 走行中 2,000 に 7,500→後で 精算',
      ba(sei(10000), { manualDays: [gaku(7500, 2000)] }),
      [0, 9500, 10500],
    ],
    [
      'B5-4 0→r1 を 6,000',
      ba(sei(9000), { manualDays: [teS2({ seikyu_hi_yen: 0, seikyu_jun: 'make' })] }),
      [0, 9000, 11000],
    ],
    ['B5-5 0', ba(sei(8000), { manualDays: [gaku(0, 0)] }), [0, 0, 20000]],
    ['B5-5 0→新しい 仕事 1,000', ba(sei(9000), { manualDays: [gaku(0, 1000)] }), [0, 1000, 19000]],
    ['B5-6 送り直しの 途中（乗車 0行）', ba({ manualDays: [gaku(7500, null)] }), S_E],
    ['B5-6 0 でも 止める', ba({ manualDays: [gaku(0, null)] }), S_E],
    [
      'B5-7 手の 額が null・最後が ochi',
      ba(sei(8000), { manualDays: [teS2({ seikyu_jun: 'ochi' })] }),
      [0, 8000, 12000],
    ],
    [
      'B5-8 手の 額 7,500・最後が ochi',
      ba(sei(8000), { manualDays: [teS2({ seikyu_hi_yen: 7500, seikyu_jun: 'ochi' })] }),
      S_E,
    ],
    [
      'B5-9 手の 額 7,500・事が 1つも 無い',
      ba(sei(8000), { manualDays: [te({ seikyu_hi_yen: 7500 })] }),
      S_E,
    ],
    [
      'B5-10 手の 額 0・事が 1つも 無い（前からの 0）',
      ba(sei(8000), { manualDays: [te({ seikyu_hi_yen: 0 })] }),
      [0, 8000, 12000],
    ],
    [
      'B5-11 乗車の 無い 古い 明細 2,000 が 残る 日に 7,500',
      ba(sei(8000, 2000), { manualDays: [gaku(7500, 0)] }),
      [0, 7500, 12500],
    ],
    [
      'B5-12 勤務なしの 日に 7,500',
      { shifts: [], manualDays: [Object.assign(gaku(7500, 0), { sales_yen: 20000 })] },
      [0, 7500, 12500],
    ],
    // 判じ（決め2）の 残り
    [
      'B5 keshi＝メーター',
      ba(sei(8000), { manualDays: [teS2({ seikyu_hi_yen: 7500, seikyu_jun: 'keshi' })] }),
      [0, 8000, 12000],
    ],
    [
      'B5 回の 古い 額 2,000 が 在る＝その 額（引っ越しの 前）',
      ba(sei(8000), { edits: [ed('a', { seikyu_yen: 2000 })], manualDays: [gaku(7500, 0)] }),
      [0, 2000, 18000],
    ],
    ...[
      ['番号が 形違い', { seikyu_ban: 'x' }],
      ['番号が 0', { seikyu_ban: 0 }],
      ['ato が 形違い', { seikyu_ato: 1.5 }],
      ['ato が 字', { seikyu_ato: '0' }],
      ['額が 負', { seikyu_hi_yen: -1 }],
      ['額が 字', { seikyu_hi_yen: '7500' }],
      ['額が 上限（99,999,999）越え', { seikyu_hi_yen: 100000000 }],
      ['番号の 列が 無い（古い 倉庫）', { seikyu_ban: undefined }],
      ['額の 列が 無い（古い 倉庫）', { seikyu_hi_yen: undefined }],
    ].map(([na, f]) => [
      'B5網b ' + na + '＝止める',
      ba(sei(8000), { manualDays: [Object.assign(gaku(7500, 0), f)] }),
      S_E,
    ])
  );
  HYOU.forEach(([na, x, yoso]) => it(na, () => expect(deru(x)).toEqual(yoso)));
  it('★B12★ 古い 名 seikyu_yen は 読まない（新しい 額と 違っても 新しい 額だけ）', () => {
    const x = (f) => ba(sei(8000), { manualDays: [Object.assign(gaku(7500, 0), f)] });
    expect(deru(x({ seikyu_yen: 999 }))).toEqual([0, 7500, 12500]);
    expect(deru(x({ seikyu_yen: null }))).toEqual([0, 7500, 12500]);
    const nashi = { shifts: [], manualDays: [Object.assign(gaku(3500, 0), { sales_yen: 20000 })] };
    nashi.manualDays[0].seikyu_yen = 3500; // 窓の 古い 名＝勤務の 無い 日は 額が 出る（足さない）
    expect(deru(nashi)).toEqual([0, 3500, 16500]);
  });
  it('使って いない 額の 知らせ＝最後が make で 額が 在る 車日だけ（0円も）', () => {
    const shirase = (m, sh) =>
      K.teJunHantei({
        shifts: sh || [mt()],
        edits: [],
        manualDays: [m],
        denshiUtta: () => false,
        num,
        dateOf: PD.dateOf,
        ireru: () => true,
        kinmuHi: PD.kinmuHi,
        seikyuUtta: J.seikyuUtta,
        na: (d) => d,
      }).tsukawanai;
    const mk = (yen) => teS2({ seikyu_hi_yen: yen, seikyu_jun: 'make' });
    expect(shirase(mk(7500))).toEqual([{ hi: H, dev: 'A', n: 7500 }]);
    expect(shirase(mk(0))).toEqual([{ hi: H, dev: 'A', n: 0 }]);
    expect(shirase(mk(null))).toEqual([]);
    expect(shirase(gaku(7500, 0))).toEqual([]);
    expect(shirase(teS2({ seikyu_hi_yen: null, seikyu_jun: 'keshi' }))).toEqual([]);
    expect(shirase(mk(7500), []), '勤務が 無い＝手の 額を 使う').toEqual([]);
  });
  // 請求は 会社 2つ（明細の 日の 合計を 使わない）でも 手の 額の 車日は 同じ
  it('会社 2つでも 請求 3,000＋後 500', () => {
    const x = ba(sei(2500), { kaishaKazu: 2, manualDays: [teS(3000, 'gaku', 500)] });
    expect(deru(x)).toEqual([0, 3500, 16500]);
  });
  it('別の 車 B の メーター 900・手だけの 車 C 600 は そのまま 足す（請求）', () => {
    const x = {
      shifts: [mt(), mt({ fare_total_yen: 5000 }, 'b', 'B')],
      gyoumuSeikyu: [
        { shift_id: 'a', date: H, goukei: 2000 },
        { shift_id: 'b', date: H, goukei: 900 },
      ],
      meisai: { [H]: 2900 },
      manualDays: [
        teS(3000, 'gaku', 0),
        te({ sales_yen: 4000, seikyu_hi_yen: 600, seikyu_jun: 'gaku' }, 'C'),
      ],
    };
    expect(deru(x)).toEqual([0, 4500, 24500]);
  });
  it('順8 でも 月まとめ・日まとめの 電子は 起こさない（印は 今の まま）', () => {
    const x = ba({
      pp: { '2026-03': 30000 },
      denshiHi: { '2026-03-09': 800 },
      manualDays: [teD(3000, 'gaku', 0)],
    });
    expect(zenbu(x).tsuki('denshi_yen')).toBe(3000);
  });
  it('順8 の 車日は メーターの 電子が 読めなくても 止めない（置き換え）・使わない 車日は 止まる', () => {
    const sh = [mt({ denshi_meter_yen: -1 })];
    expect(deru(ba({ shifts: sh, manualDays: [teD(3000, 'gaku', 0)] }))).toEqual([3000, 0, 17000]);
    expect(() => deru(ba({ shifts: sh, manualDays: [teD(3000, 'make', 0)] }))).toThrow();
  });
  it('数える 期間の 外の 日は 分からなくても 止めない', () => {
    const d = '2025-12-31';
    const x = {
      shifts: [mt(), Object.assign(gyo('z', d, 'A'), { denshi_meter_yen: 0 })],
      manualDays: [{ work_date: d, device_id: 'A', sales_yen: 0, denshi_yen: 3000 }],
    };
    expect(deru(x)).toEqual([0, 0, 20000]);
  });
  it('分からないのに 進めたら throw（0円に 倒さない）', () => {
    const b = bamen({ shifts: [mt()] });
    b.o.te = { denshi: {}, seikyu: {}, dame: D_E };
    expect(() => K.paysTsukuru(b.o)).toThrow(/te/);
  });
});

// 2027-01-02 M1c-c＝入力の 画面の 1車日（紙 sadame_m1c_c_v8.md）。数は 手で 書き、★月次の 同じ 日の 数とも 比べる★
describe('⑨入力の 画面の 1車日（teShaHi）＝順・使う 額・空にした 時の 額', () => {
  const H = '2026-03-05';
  const G = { denshi_jun: 'gaku', seikyu_jun: 'gaku', denshi_ato: 0, seikyu_ato: 0, seikyu_ban: 7 };
  const MK = {
    denshi_jun: 'make',
    seikyu_jun: 'make',
    denshi_ato: null,
    seikyu_ato: 0,
    seikyu_ban: 8,
  };
  const sha = (x, yomenai) =>
    K.teShaHi({
      shifts: x.shifts,
      edits: Object.fromEntries((x.edits || []).map((e) => [e.shift_id, e])),
      te: x.manualDays && x.manualDays[0],
      num,
      denshiUtta: J.denshiUtta,
      seikyuUtta: J.seikyuUtta,
      seikyuMeter: (id) =>
        (x.gyoumuSeikyu || []).filter((g) => g.shift_id === id).reduce((a, g) => a + g.goukei, 0),
      yomenai,
    });
  const mt = (id, f) => Object.assign(gyo(id, H, 'A'), { trip_count: 1 }, f);
  const te = (f) => [Object.assign({ work_date: H, device_id: 'A', sales_yen: 0 }, SEIKYU_KARA, f)];
  // [名, 材料, 電子 [順, 額, a を 空にした 時], 請求 [順, 額]]（請求書＝車日に 1つ＝回ごとに 空に する 事は 無い・B9）
  const GYOU = [
    ['手 3,000 が 届く', { manualDays: te({ denshi_yen: 3000, ...G }) }, [8, 3000, 3000], [3, 0]],
    [
      '後の 乗車 5,000',
      {
        shifts: [mt('a', { denshi_meter_yen: 5000 })],
        manualDays: te({ denshi_yen: 3000, ...G, denshi_ato: 5000 }),
      },
      [8, 8000, 8000],
      [3, 0],
    ],
    [
      '欄に 1,000（make）・メーター 400',
      {
        shifts: [mt('a', { denshi_meter_yen: 400 })],
        edits: [ed('a', { denshi_uchi_yen: 1000 })],
        manualDays: te({ denshi_yen: 3000, ...MK }),
      },
      [2, 1000, 400],
      [3, 0],
    ],
    [
      '欄が 回 a 1,000・回 b 500',
      {
        shifts: [mt('a', { denshi_meter_yen: 400 }), mt('b')],
        edits: [ed('a', { denshi_uchi_yen: 1000 }), ed('b', { denshi_uchi_yen: 500 })],
        manualDays: te({ denshi_yen: 3000, ...MK }),
      },
      [2, 1500, 0],
      [3, 0],
    ],
    [
      '古い denshi_yen 2,000（外した 回の 分も）・メーター 1,000',
      {
        shifts: [mt('a', { denshi_meter_yen: 1000 }), mt('x', { excluded: true })],
        edits: [ed('a', { denshi_yen: 1500 }), ed('x', { denshi_yen: 500 })],
        manualDays: te({ denshi_yen: 3000, ...G }),
      },
      [4, 3000, 3000],
      [3, 0],
    ],
    [
      '請求 0 と 打った 回・手の 請求 3,000（gaku）・メーター 2,000',
      {
        gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 2000 }],
        meisai: { [H]: 2000 },
        edits: [ed('a', { seikyu_yen: 0 })],
        manualDays: te({ seikyu_hi_yen: 3000, ...G, seikyu_ato: 2000 }),
      },
      [3, 0, 0],
      [2, 0],
    ],
    [
      '手の 請求 3,000 が 負けた・メーター 2,000',
      {
        gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 2000 }],
        meisai: { [H]: 2000 },
        manualDays: te({ seikyu_hi_yen: 3000, ...MK }),
      },
      [3, 0, 0],
      [5, 2000],
    ],
    [
      '請求 7,500（gaku・後 1,000）・メーター 9,000',
      {
        gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 9000 }],
        meisai: { [H]: 9000 },
        manualDays: te({ seikyu_hi_yen: 7500, ...G, seikyu_ato: 1000 }),
      },
      [3, 0, 0],
      [8, 8500],
    ],
    [
      '請求 0（gaku）・メーター 8,000＝0円',
      {
        gyoumuSeikyu: [{ shift_id: 'a', date: H, goukei: 8000 }],
        meisai: { [H]: 8000 },
        manualDays: te({ seikyu_hi_yen: 0, ...G }),
      },
      [3, 0, 0],
      [8, 0],
    ],
  ];
  for (const [na, x0, d, s] of GYOU)
    it(na, () => {
      const x = Object.assign({ shifts: [mt('a')], edits: [] }, x0);
      const r = sha(x);
      expect([r.denshi.jun, r.denshi.yen, r.kara(['a'])]).toEqual(d);
      expect([r.seikyu.jun, r.seikyu.yen]).toEqual(s);
      // 月次の 同じ 日と 1円も 違わない
      const t = zenbu(x).hi[5];
      expect([t.denshi, t.seikyu]).toEqual([d[1], s[1]]);
    });
  it('勤務の 無い 日に 請求 3,500＝手の 額・月次も 3,500', () => {
    const x = {
      shifts: [mt('a', { excluded: true })],
      edits: [],
      manualDays: te({ seikyu_hi_yen: 3500, ...G }),
    };
    expect(sha(x).seikyu).toMatchObject({ jun: 1, yen: 3500 });
    expect(zenbu(x).hi[5].seikyu).toBe(3500);
  });
  it('順6・7・メーターを 読めない・読み直せない＝額は null（0円に しない）・月次も 止まる', () => {
    const a = (f, k) => Object.assign({ shifts: [mt('a', k)], edits: [] }, { manualDays: te(f) });
    const ochi = a({ denshi_yen: 3000, ...G, denshi_jun: 'ochi' });
    expect(sha(ochi).denshi).toMatchObject({ jun: 6, yen: null });
    expect(sha(ochi).kara(['a'])).toBe(null);
    expect(zenbu(ochi).dame).toContain('電子決済の額を読めません');
    const retsuNashi = a({ denshi_yen: 3000 });
    Object.keys(SEIKYU_KARA).forEach((k) => delete retsuNashi.manualDays[0][k]);
    expect([sha(retsuNashi).denshi.jun, sha(retsuNashi).seikyu.jun]).toEqual([6, 6]);
    const nana = a({ denshi_yen: 3000, ...G, denshi_ato: null });
    expect(sha(nana).denshi).toMatchObject({ jun: 7, yen: null });
    expect(zenbu(nana).dame).toContain('電子決済の額を読めません');
    // メーターが 読めない（売上より 多い）
    const dame = a({ denshi_yen: 3000, ...MK }, { fare_total_yen: 100, denshi_meter_yen: 900 });
    dame.edits = [ed('a', { denshi_uchi_yen: 1000 })];
    expect(sha(dame).denshi).toMatchObject({ jun: 2, yen: 1000 });
    expect(sha(dame).kara(['a'])).toBe(null);
    // 手の 行を 読み直せなかった＝手の 額が 在る 項目だけ 6
    const ok = a({ denshi_yen: 3000, ...G });
    expect([sha(ok, true).denshi.jun, sha(ok, true).seikyu.jun]).toEqual([6, 3]);
  });
});

describe('⑥空の グローバルで 読める（window も module も 無い）', () => {
  it('KaneHi が 出来て 同じ 数を 出す', () => {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(KANE_SRC, ctx);
    expect(typeof ctx.KaneHi.paysTsukuru).toBe('function');
    expect(Object.keys(ctx.KaneHi).sort()).toEqual(
      [
        'denshiKurumaHi',
        'denshiPaysTsukuru',
        'meterHiTsukuru',
        'paysTsukuru',
        'SEIKYU_JOUGEN',
        'teJunHantei',
        'teShaHi',
        'uriageHi',
        'uriageYomu',
      ].sort()
    );
    const b = bamen({ pp: { '2026-02': 1234 } });
    expect(JSON.stringify(ctx.KaneHi.paysTsukuru(b.o).pays)).toBe(
      JSON.stringify([{ pay_date: '2026-02-01', invoice_yen: 0, denshi_yen: 1234 }])
    );
  });
});
