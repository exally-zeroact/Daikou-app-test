'use strict';
// ============================================================
// ★月次（shukei.html の recalc）と 売上表（uriage.html の kaneKeisan）の 本物の 字を 切り出して 走らせる★
//   2027-01-02 M2b1 の 試験（tests/unit/seikyu-mita.test.js）から 出した（M2b2c の 入力の 画面の 試験も 使う）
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
  if (a < 0) throw new Error('画面に 無い：' + na);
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

// 見る 日（x.hi・2026年 2〜11月。無ければ H）
const hiBan = (x) => ({ tsuki: +(x.hi || H).slice(5, 7), hi: +(x.hi || H).slice(8) });
const tsukiHajime = (t) => '2026-' + ('0' + t).slice(-2) + '-01';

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
  if (c.DAME) throw new Error('月次の 計算が 転んだ');
  if (c.SHIME_JIPPI) return { dame: c.SHIME_DAME };
  const n = hiBan(x);
  const ki = (d) => c.PAYS.filter((p) => p.pay_date === d).reduce((a, p) => a + p.invoice_yen, 0);
  const hi = c.KaneHi.uriageHi({
    pays: c.PAYS,
    kikanDates: c.kikanOf(n.tsuki).dates,
    byDate: c.CTX.byDate,
    genkinDame: false,
  });
  return {
    seikyu: hi[n.hi] && hi[n.hi].seikyu,
    denshi: hi[n.hi] && hi[n.hi].denshi,
    genkin: hi[n.hi] && hi[n.hi].genkin,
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
  const n = hiBan(x);
  vm.runInContext(
    `var MONTH = new Date(2026, ${n.tsuki - 1}, 1), KAISHA = { ok: true, hi: null }, KAISHA_KAZU = ${x.kaisha || 1};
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
    { kara: tsukiHajime(n.tsuki - 1), made: tsukiHajime(n.tsuki + 1) }
  );
  c.kaneKeisan();
  if (c.KANE.dame) return { dame: c.KANE.dame };
  const k = c.KANE.hi[n.hi];
  return { seikyu: k.seikyu, denshi: k.denshi, genkin: k.genkin };
}

module.exports = {
  ROOT,
  yomu,
  sk,
  ur,
  kansuu,
  hako,
  H,
  T1,
  M1,
  T2,
  gyo,
  ed,
  mado,
  hikae,
  KARE,
  getsuji,
  uriage,
};
