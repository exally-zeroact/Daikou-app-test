'use strict';
// ============================================================
// ★★打った 請求書より 後に メーターが 変わって いたら メーターを 使う★★ 2027-01-02 M2b1
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m2b1_v2.md（「状態」の 表の 全行 と「試験」の 行）
//   月次（shukei.html の recalc）と 売上表（uriage.html の kaneInTsukuru・kaneKeisan）の 本物の 字を 切り出して 走らせる
//   期待の 額は 手で 書いた（式から 作らない）。画面 丸ごとは tests/e2e/seikyu-mita.spec.js
//   ★わざと壊して 赤を 見た（2027-01-02・この 単体）★ 直す 前＝25本 赤。直した 後に 1つずつ：控えなしを 残す 2・saigo を 見ない 2・
//     合計を 見ない 2・打った 額の 違いを 見ない 2・外した 回も 数える 2・範囲を 見ない 1・時刻が 読めなくても 止めない 1・
//     月次が 写しを 渡さない 11・売上表が 写しを 渡さない 10・月次の select から saigo を 外す 1
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const sk = yomu('shukei.html');
const ur = yomu('uriage.html');
const JS = ['car-name', 'uriage-agg', 'daiko-payroll', 'payroll-period', 'payroll-daily'].concat([
  'jippi-hozon',
  'getsuji-agg',
  'kane-hi',
]);
const kansuu = (src, na) => {
  const a = src.indexOf('        function ' + na + '(');
  const b = src.indexOf('\n        }\n', a);
  expect(a, na).toBeGreaterThan(0);
  return src.slice(a, b + 11);
};
function hako() {
  const c = vm.createContext({ console });
  vm.runInContext('var window = this;', c);
  JS.forEach((na) => vm.runInContext(yomu('js/' + na + '.js'), c, { filename: na + '.js' }));
  return c;
}

// ── 倉庫の 形（窓の saigo は 字・控えは ミリ秒）──
const H = '2026-10-03';
const T1 = '2026-10-03T12:00:00.5+00:00';
const M1 = Date.UTC(2026, 9, 3, 12, 0, 0, 500);
const T2 = '2026-10-03T15:00:00+00:00';
const gyo = (id, hi, f) =>
  Object.assign(
    {
      shift_id: id,
      device_id: 'd1',
      started_at: (hi || H) + 'T20:00:00+09:00',
      ended_at: (hi || H) + 'T23:00:00+09:00',
      elapsed_sec: 10800,
      fare_total_yen: 30000,
      trip_count: 1,
      actual_total_m: 1000,
      total_distance_m: 2000,
      excluded: false,
      denshi_meter_yen: null,
    },
    f
  );
const ed = (id, seikyu, mita, f) =>
  Object.assign(
    {
      shift_id: id,
      seikyu_yen: seikyu,
      seikyu_mita: mita,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
    },
    f
  );
const mado = (id, goukei, saigo, hi) => ({ shift_id: id, date: hi || H, goukei, saigo });
const hikae = (goukei, utta, ms) =>
  [goukei, ms === undefined ? M1 : ms, utta, 1790000000000].join('@');
const KARE = '10月3日 4987 メーターが変わったので、打った請求書（';

// 月次：recalc を そのまま 走らせ、PAYS を 売上表と 同じ uriageHi に 通す
function getsuji(x) {
  const c = hako();
  const nen = x.nen || 2026;
  vm.runInContext(
    `var YEAR = ${nen}, KAISHA = { ok: true, hi: null }, KAISHA_KAZU = ${x.kaisha || 1};
     var YOMI0 = { tried: 0, failed: 0 }, JIPPI_YOMI = YOMI0, TEIRE_YOMI = YOMI0, KYOTSU_YOMI = YOMI0, KINDS_YOMI = YOMI0;
     var LOAD = { failed: 0 }, LOAD_HABA = { kara: '${nen - 1}-11-01', made: '${nen + 1}-01-31' };
     var METER, DENSHI, MITA, TE, DENSHI_SEN = 'aru', DENSHI_OCHI = [], DENSHI_SHIRASE = [], PAYS, CTX, CTX_KYU, YR;
     var SEIKYU_KUICHIGAI = [], SEIKYU_URI_NASHI = [], PAYMENTS = [], DENSHI_HI = {}, PP = {}, KANE_HI_E = 'x';
     var KINDS_GENKIN_DAME, SHIME_JIPPI, SHIME_DAME = '', SHIME_URIAGE, SHIME_YAKU, SHIME_TSUSHIN, SHIME_KIROKU, SHIME_AKI, SHIME_KAISHA, SHIME_HABA;
     var DAME = '';
     function tarinai() { return false; }
     function seikyuShirase() {}
     function showErr() {}
     function kaneHiDame() { DAME = 'kaneHiDame'; }
     function kamiTsukiSel() {}
     function setTimeout() {}
    ` +
      kiruVar(sk, '        var TOMARI_JI = ') +
      ['num', 'kHi', 'kikanOf', 'tsukiNoHi', 'tsukiKagi', 'toshiDake', 'denshiShaNa']
        .concat(['denshiShiraseTsukuru', 'kindsYomenai', 'yomenaiNa', 'denshiYomenai'])
        .concat(['jippiWake', 'jippiDameBun', 'recalc'])
        .map((na) => kansuu(sk, na))
        .join(''),
    c
  );
  c.MITA_SEN = x.sen || 'aru';
  c.RAW = {
    shifts: x.shifts,
    edits: x.edits,
    gyoumuSeikyu: x.mado,
    manualDays: x.te || [],
    labels: [{ device_id: 'd1', label: '4987' }],
    employees: [],
    workHours: [],
    payrollSettings: null,
    expenseKinds: [],
    rireki: [],
    yakuRireki: [],
    shimeRireki: [],
    adjustments: [],
  };
  c.MEISAI_HI = x.meisai || {};
  c.recalc();
  expect(c.DAME, '月次の 計算が 転んだ').toBe('');
  if (c.SHIME_JIPPI) return { dame: c.SHIME_DAME };
  const ki = (d) => c.PAYS.filter((p) => p.pay_date === d).reduce((a, p) => a + p.invoice_yen, 0);
  const hi = c.KaneHi.uriageHi({
    pays: c.PAYS,
    kikanDates: c.kikanOf(10).dates,
    byDate: c.CTX.byDate,
    genkinDame: false,
  });
  return {
    seikyu: hi[3] && hi[3].seikyu,
    denshi: hi[3] && hi[3].denshi,
    genkin: hi[3] && hi[3].genkin,
    ki,
    shirase: [...c.DENSHI_SHIRASE],
  };
}
function kiruVar(src, kara) {
  const a = src.indexOf(kara);
  return src.slice(a, src.indexOf(';\n', a) + 2);
}
// 売上表：読みの 返り（KaneHi.uriageYomu の 形）から kaneInTsukuru → kaneKeisan
function uriage(x) {
  const c = hako();
  vm.runInContext(
    `var MONTH = new Date(2026, 9, 1), KAISHA = { ok: true, hi: null }, KAISHA_KAZU = ${x.kaisha || 1};
     var KANE, KANE_IN, KINDS_KANE = [];
    ` +
      ['num', 'kHi', 'kikanOf', 'kaneInTsukuru', 'denshiShaNa', 'kaneKeisan']
        .map((na) => kansuu(ur, na))
        .join(''),
    c
  );
  c.RAW = { shifts: x.shifts, labels: x.labels || [] };
  c.__editsById = Object.fromEntries(x.edits.map((e) => [e.shift_id, e]));
  const meisai = Object.keys(x.meisai || {}).map((d) => ({ date: d, goukei: x.meisai[d] }));
  c.KANE_IN = c.kaneInTsukuru(
    [meisai, x.mado, [], [], 'aru', [], x.sen || 'aru'],
    { tried: 1, failed: 0 },
    x.te || [],
    false,
    { kara: '2026-09-01', made: '2026-11-01' }
  );
  c.kaneKeisan();
  if (c.KANE.dame) return { dame: c.KANE.dame };
  return { seikyu: c.KANE.hi[3].seikyu, denshi: c.KANE.hi[3].denshi, genkin: c.KANE.hi[3].genkin };
}

// 回1＝5,000を 見て 4,000 と 打った 控え（売上は 1回 30,000）
const KAI1 = ed('s1', 4000, hikae(5000, 4000));
const IPPON = (goukei, saigo) => ({
  shifts: [gyo('s1')],
  edits: [KAI1],
  mado: [mado('s1', goukei, saigo)],
});
const NIHON = (e2) => ({
  shifts: [gyo('s1'), gyo('s2')],
  edits: e2 ? [KAI1, e2] : [KAI1],
  mado: [mado('s1', 5000, T1), mado('s2', 3000, T2)],
});
const M2 = Date.UTC(2026, 9, 3, 15);
// [場面, 入り, 請求書, 現金, 知らせの X（null＝出ない）]
const HYOU = [
  ['5,000・同じ saigo', IPPON(5000, T1), 4000, 26000, null],
  ['6,000', IPPON(6000, T2), 6000, 24000, '4,000'],
  ['5,000に 戻ったが saigo が 新しい', IPPON(5000, T2), 5000, 25000, '4,000'],
  ['回2 3,000が 届いた（8,000）', NIHON(), 8000, 52000, '4,000'],
  [
    '回2に 合う 控え 3,000・回1 古い',
    NIHON(ed('s2', 3000, hikae(8000, 3000, M2))),
    3000,
    57000,
    '4,000',
  ],
  ['回2に 控えなし 3,000・回1 古い', NIHON(ed('s2', 3000, null)), 8000, 52000, '7,000'],
  [
    '打った 額 0の 控えが 合う',
    { shifts: [gyo('s1')], edits: [ed('s1', 0, hikae(5000, 0))], mado: [mado('s1', 5000, T1)] },
    0,
    30000,
    null,
  ],
  [
    '全部 控えなし＝今と 同じ',
    {
      shifts: [gyo('s1'), gyo('s2')],
      edits: [ed('s1', 4000, null), ed('s2', 1000, null)],
      mado: [mado('s1', 9000, T1), mado('s2', 3000, T2)],
    },
    5000,
    55000,
    null,
  ],
  // ── 「試験」の 行 ──
  // 手の行（車つき）は 時刻を 持たない＝合計だけ 変わる（窓の saigo は 同じ まま）
  ['手の行が 増えた（6,000・同じ saigo）', IPPON(6000, T1), 6000, 24000, '4,000'],
  [
    '外した 回の 古い 控え＝関わらない',
    {
      shifts: [gyo('s1', H, { excluded: true }), gyo('s2')],
      edits: [KAI1, ed('s2', 2500, null)],
      mado: [mado('s1', 6000, T2), mado('s2', 3000, T1)],
    },
    2500,
    27500,
    null,
  ],
  ...['5000@' + M1 + '@4000', 'x@' + M1 + '@4000@1', '5000@abc@4000@1', '@@@', '', 'abc'].map(
    (m) => [
      '壊れた 控え「' + m + '」＝控えなし',
      { shifts: [gyo('s1')], edits: [ed('s1', 4000, m)], mado: [mado('s1', 6000, T2)] },
      4000,
      26000,
      null,
    ]
  ),
  [
    '控えの 打った 額が 今の 額と 違う（古い 画面が 打った）＝控えなし',
    {
      shifts: [gyo('s1')],
      edits: [ed('s1', 4500, hikae(5000, 4000))],
      mado: [mado('s1', 6000, T2)],
    },
    4500,
    25500,
    null,
  ],
  [
    '4つ目（送った 時刻）は 見ない',
    {
      shifts: [gyo('s1')],
      edits: [ed('s1', 4000, '5000@' + M1 + '@4000@')],
      mado: [mado('s1', 5000, T1)],
    },
    4000,
    26000,
    null,
  ],
  [
    'メーターの 行が 無い＝0と 空（同じ）',
    { shifts: [gyo('s1')], edits: [ed('s1', 4000, '0@@4000@1')], mado: [] },
    4000,
    26000,
    null,
  ],
  [
    '消えて 行だけ 残った（0円・新しい saigo）＝古い',
    { shifts: [gyo('s1')], edits: [KAI1], mado: [mado('s1', 0, T2)] },
    0,
    30000,
    '4,000',
  ],
  [
    '業務の 日と 違う 日の 明細は 合計に 入れない',
    {
      shifts: [gyo('s1')],
      edits: [KAI1],
      mado: [mado('s1', 5000, T1), mado('s1', 900, T2, '2026-10-04')],
    },
    4000,
    26000,
    null,
  ],
  [
    '全部 使わない 日＝手の 明細も 入る（明細の 日の 合計 7,500）',
    Object.assign({ meisai: { [H]: 7500 } }, IPPON(6000, T2)),
    7500,
    22500,
    '4,000',
  ],
  [
    '会社 2つ＝車の メーターの 額（明細の 日の 合計は 使わない）',
    Object.assign({ kaisha: 2, meisai: { [H]: 7500 } }, IPPON(6000, T2)),
    6000,
    24000,
    '4,000',
  ],
  [
    '別の 車は 別に 判じる（d2 の 打った 2,000 は 残る）',
    {
      shifts: [gyo('s1'), gyo('s9', H, { device_id: 'd2' })],
      edits: [KAI1, ed('s9', 2000, null)],
      mado: [mado('s1', 6000, T2), mado('s9', 100, T2)],
    },
    8000,
    52000,
    '4,000',
  ],
  ['列が 無い 線＝今と 同じ', Object.assign({ sen: 'nai' }, IPPON(6000, T2)), 4000, 26000, null],
].map((r) => {
  // 明細の 日の 合計（本物の 窓は 両方に 出る）＝書いて いない 場面は 業務の 窓の 和
  const x = r[1];
  if (!x.meisai) {
    x.meisai = {};
    x.mado.forEach((m) => {
      const s = x.shifts.find((z) => z.shift_id === m.shift_id);
      if (s) x.meisai[m.date] = (x.meisai[m.date] || 0) + m.goukei;
    });
  }
  return r;
});

describe('状態の 表＝月次も 売上表も 手で 書いた 額', () => {
  for (const [na, x, seikyu, genkin, X] of HYOU) {
    it('月次：' + na, () => {
      const moto = JSON.stringify(x.edits);
      const r = getsuji(x);
      expect({ seikyu: r.seikyu, genkin: r.genkin }).toEqual({ seikyu, genkin });
      expect(r.shirase).toEqual(X === null ? [] : [KARE + X + '円）は使っていません']);
      expect(JSON.stringify(x.edits), '生の 行を 書き換えた').toBe(moto);
    });
    it('売上表：' + na, () => {
      const r = uriage(x);
      expect({ seikyu: r.seikyu, genkin: r.genkin }).toEqual({ seikyu, genkin });
    });
  }
});

describe('読めない 時は 止める（0円に 倒さない・古いと 決めない）', () => {
  const Y = '請求書の 打った 額を 読めません（通信）';
  it('列の 測りが 読めない', () => {
    const x = Object.assign({}, IPPON(6000, T2), { sen: 'yomenai' });
    expect(getsuji(x)).toEqual({ dame: Y });
    expect(uriage(x)).toEqual({ dame: 'yomenai' });
  });
  it('窓の 行に saigo が 無い（select の 忘れ）・時刻で ない', () => {
    for (const s of [undefined, 'kinou']) {
      const x = IPPON(5000, s);
      if (s === undefined) delete x.mado[0].saigo;
      expect(getsuji(x)).toEqual({ dame: Y });
      expect(uriage(x)).toEqual({ dame: 'yomenai' });
    }
  });
  it('止めの 字＝通信の 訳・「もう一度読む」', () => {
    const { jippiJi } = require('../helpers/jippi-wake.js');
    expect(jippiJi({ mita: Y })).toEqual({
      err: Y + '。それまで 月次の 売上・給料・紙は 出しません。「もう一度読む」を 押してください。',
      kami: Y + '。紙は 出せません（「もう一度読む」を 押してください）',
      hyou: Y,
    });
  });
  it('控えが 無い 行だけなら saigo が 無くても 今と 同じ', () => {
    const x = {
      shifts: [gyo('s1')],
      edits: [ed('s1', 4000, null)],
      mado: [{ shift_id: 's1', date: H, goukei: 6000 }],
    };
    expect(getsuji(x).seikyu).toBe(4000);
    expect(uriage(x).seikyu).toBe(4000);
  });
});

describe('合計を 読んだ 範囲の 外（月次）', () => {
  // 2027-01-05 の 行は 2026年の 月次でも 手元に 在る（給料の 為に 1月末まで 読む）が、窓は 12/31 まで
  const x = {
    shifts: [gyo('s1', '2027-01-05')],
    edits: [KAI1],
    meisai: {},
  };
  it('1月の 行を 前の 年の 月次で＝判じない・知らせも 出ない', () => {
    const r = getsuji(Object.assign({ nen: 2026, mado: [] }, x));
    expect(r.shirase).toEqual([]);
  });
  it('1月の 行を その 年の 月次で＝判じる（6,000・知らせ）', () => {
    const r = getsuji(
      Object.assign({ nen: 2027, mado: [mado('s1', 6000, T2, '2027-01-05')] }, x, {
        meisai: { '2027-01-05': 6000 },
      })
    );
    expect(r.ki('2027-01-05')).toBe(6000);
    expect(r.shirase).toEqual([
      '1月5日 4987 メーターが変わったので、打った請求書（4,000円）は使っていません',
    ]);
  });
  it('前の 年の 12月の 行（窓の 範囲の 中）＝その 年の 期間で ない＝知らせない', () => {
    const r = getsuji({
      nen: 2027,
      shifts: [gyo('s1', '2026-12-10')],
      edits: [KAI1],
      mado: [mado('s1', 6000, T2, '2026-12-10')],
    });
    expect(r.shirase).toEqual([]);
  });
  it('範囲の 外の 行は 写しにも 手を 付けない（関数）', () => {
    const c = hako();
    const o = (kara, made) => ({
      shifts: [gyo('s1', '2027-01-05')],
      edits: [KAI1],
      gyoumuSeikyu: [],
      sen: 'aru',
      kara,
      made,
      dateOf: c.PayrollDaily.dateOf,
      ireru: () => true,
      seikyuUtta: c.JippiHozon.seikyuUtta,
    });
    const soto = c.KaneHi.seikyuMitaHantei(o('2025-12-01', '2027-01-01'));
    expect([soto.edits[0].seikyu_yen, soto.tsukawanai.length]).toEqual([4000, 0]);
    const naka = c.KaneHi.seikyuMitaHantei(o('2026-12-01', '2028-01-01'));
    expect([naka.edits[0].seikyu_yen, naka.tsukawanai.length]).toEqual([null, 1]);
  });
  it('判じる 範囲＝窓を 読む 範囲（前の 年の 12/1〜その 年の 12/31）', () => {
    const q = kansuu(sk, 'gyoumuZenbu');
    expect(q).toContain(
      "(YEAR - 1) +\n              '-12-01&date=lte.' +\n              YEAR +\n              '-12-31&"
    );
    const c = kansuu(sk, 'recalc');
    expect(c).toContain("kara: YEAR - 1 + '-12-01',");
    expect(c).toContain("made: YEAR + 1 + '-01-01',");
  });
});

describe('読みの 字（窓の saigo・列の 測り）', () => {
  it('窓の select に saigo（月次・売上表）', () => {
    expect(kansuu(sk, 'gyoumuZenbu')).toContain(
      "'dk_meisai_gyoumu_goukei?select=shift_id,date,goukei,saigo&date=gte.'"
    );
    expect(yomu('js/kane-hi.js')).toContain(
      "'dk_meisai_gyoumu_goukei?select=shift_id,date,goukei,saigo' +"
    );
  });
  it('月次の 読みの 並び＝末に 足す・列の 測りは 400 かつ 42703 だけ「無い」', async () => {
    expect(sk).toContain('MITA_SEN = res[21];');
    const sen = async (kotae) => {
      const c = vm.createContext({ kiita: [] });
      vm.runInContext(
        'var SESS = {}; function kaishaDake(p) { return p + "&company_id=eq.c1"; }' +
          kansuu(sk, 'senHakaru') +
          kansuu(sk, 'seikyuMitaSenHakaru'),
        c
      );
      c.DKSession = {
        rest: (s, p) => {
          c.kiita.push(p);
          return kotae();
        },
      };
      const r = await c.seikyuMitaSenHakaru();
      expect(c.kiita).toEqual(['dk_shift_edits?select=seikyu_mita&limit=1&company_id=eq.c1']);
      return r;
    };
    const kaeshi = (ok, status, code) => () =>
      Promise.resolve({ ok, status, json: () => Promise.resolve({ code }) });
    expect(await sen(kaeshi(true, 200))).toBe('aru');
    expect(await sen(kaeshi(false, 400, '42703'))).toBe('nai');
    expect(await sen(kaeshi(false, 400, 'x'))).toBe('yomenai');
    expect(await sen(kaeshi(false, 500, '42703'))).toBe('yomenai');
    expect(await sen(() => Promise.reject(new Error('x')))).toBe('yomenai');
  });
  it('入力の 画面は この 件では 判じない', () => {
    expect(yomu('nyuryoku.html')).not.toMatch(/seikyu_mita|seikyuMitaHantei/);
  });
});

describe('倉庫の 紙（supabase/apply-seikyu-mita.sql）', () => {
  const { pathToFileURL } = require('url');
  const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
  let SQL;
  beforeAll(() => {
    SQL = yomu('supabase/apply-seikyu-mita.sql');
  });
  it('門を 通る・触る 棚は dk_shift_edits だけ・列は null 可の text', async () => {
    const { guard } = await imp('scripts/sql-guard.mjs');
    const g = guard(SQL);
    expect(g.reasons).toEqual([]);
    expect(g.tables).toEqual(['daikome.dk_shift_edits']);
    expect(SQL).toContain('add column if not exists seikyu_mita text;');
  });
  it('窓＝前の 19列の 並びの まま・末尾に 1列・security_invoker', () => {
    const retsu = (s) =>
      s
        .match(/create or replace view public\.dk_shift_edits as\s*select([\s\S]*?)from daikome/)[1]
        .split(',')
        .map((x) => x.trim());
    expect(retsu(SQL)).toEqual([...retsu(yomu('supabase/apply-denshi-uchi.sql')), 'seikyu_mita']);
    expect(SQL).toContain('alter view public.dk_shift_edits set (security_invoker = true);');
  });
  it('編集の 記録（INSERT の 一覧）に 列が 在る・道具の 守りを 通る', async () => {
    const R = await imp('scripts/apply-naoshi-rireki.mjs');
    const src = yomu(R.FILE);
    expect(() => R.kiridasu(src)).not.toThrow();
    expect(src).toContain("'seikyu_mita', s.j -> 'seikyu_mita'");
  });
  it('当てた 後の 確かめ（列・窓の 末尾・invoker）', async () => {
    const { ATO_NO_KAKUNIN } = await imp('scripts/apply-supabase-sql.mjs');
    const k = ATO_NO_KAKUNIN['supabase/apply-seikyu-mita.sql'];
    expect(k.length).toBe(3);
    expect(k[1].ok([{ n: 20, ato: 'denshi_uchi_yen,denshi_uchi_kieta,seikyu_mita' }])).toBe(true);
    expect(k[1].ok([{ n: 19, ato: 'denshi_uchi_yen,denshi_uchi_kieta' }])).toBe(false);
  });
});

// ── 手入力の 額と メーター＝後で 直した 方 2027-01-02 M1c-b（紙 sadame_m1c_b_v51.md）──
describe('手の 額の 車日（月次と 売上表を そのまま 走らせる・売上 30,000）', () => {
  const ba = (f, e) => ({
    shifts: [gyo('s1', H, { denshi_meter_yen: 5000 })],
    edits: [ed('s1', null, null, e)],
    mado: [mado('s1', 2000, T1)],
    meisai: { [H]: 2000 },
    labels: [{ device_id: 'd1', label: '4987' }],
    te: [Object.assign({ work_date: H, device_id: 'd1', sales_yen: 0 }, f)],
  });
  const GAKU = { denshi_yen: 3000, denshi_jun: 'gaku', denshi_ato: 0 };
  const ryou = (x, yoso) => [getsuji, uriage].forEach((f) => expect(f(x)).toMatchObject(yoso));
  it('gaku＝電子 3,000・請求 2,500＋後 500・現金 24,000', () => {
    const s = { seikyu_yen: 2500, seikyu_jun: 'gaku', seikyu_ato: 500 };
    ryou(ba(Object.assign({}, GAKU, s)), { denshi: 3000, seikyu: 3000, genkin: 24000 });
  });
  it('make＝メーター（電子 5,000・請求 2,000・現金 23,000）', () => {
    const x = { denshi_yen: 3000, denshi_jun: 'make', seikyu_yen: 2500, seikyu_jun: 'make' };
    ryou(ba(x), { denshi: 5000, seikyu: 2000, genkin: 23000 });
  });
  it('分からない＝「10月3日 4987」で 止まる・欄に 打てば 出る・給料の 計算は 止めない', () => {
    const e = { dame: '電子決済の 打った 額を 読めません（10月3日 4987）' };
    ryou(ba(Object.assign({}, GAKU, { denshi_ato: null })), e);
    ryou(ba({ denshi_yen: 3000 }), e); // 列が まだ 無い 窓
    ryou(ba({ seikyu_yen: 3000, seikyu_jun: 'ochi' }), {
      dame: '請求書の 打った 額を 読めません（10月3日 4987）',
    });
    ryou(ba({ denshi_yen: 3000 }, { denshi_uchi_yen: 3000 }), { denshi: 3000, genkin: 25000 });
    expect(yomu('js/kyuryo.js') + yomu('js/payroll-daily.js')).not.toMatch(/teJunHantei\(|_jun\b/);
  });
});
