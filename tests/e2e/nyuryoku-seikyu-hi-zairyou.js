// ============================================================
// ★入力の 画面：請求書の 欄＝車×日に 1つ★ の 材料 2027-01-02 B9
//   紙 reports/daikome_kotoba_2027-01-01/sadame_b9_v10.md。e2e（nyuryoku-seikyu-hi.spec.js）と
//   単体（tests/integration/nyuryoku-seikyu-hi.test.js）が 同じ 材料を 使う。額は 紙の 表（手計算）
//   車A の 8/2＝回1 r1=5,000（11時・高速代 700 が 在る＝回ごとの 欄が 出る）と 回2 r2=3,000（14時）＝メーター 8,000・売上 30,000ずつ
//   車B（2号車）＝勤務の 無い 車（手入力・売上 3,000）
// ============================================================
const K = require('./nyuryoku-souko.js');
const U = require('./nyuryoku-ura-zairyou.js');

const { HI, A, B } = U;
const R1 = U.SA;
const R2 = '00000000-0000-4000-a000-0000000000c2';
const R3 = '00000000-0000-4000-a000-0000000000c3'; // 後の 仕事
// 画面の 字（全部 前から 在る 字）
const ATO = 'ほかで変わったので保存していません。打ち直してください';
const HI_KAWATTA = '日付が変わったので保存していません。もう一度入れてください';
const KOROBI = '保存できませんでした';
const KATACHI = '保存していません。請求書を1円単位で入れてください（マイナスは不可）';
const WAKARAN = '保存できたか分かりません。';
const KESENAI = '消せませんでした';
const YOMENAI = 'メーターの請求書を読めません。開き直してください';
const DAME = '読めません';
const shirase = (n) => 'メーターが変わったので、打った請求書（' + n + '円）は使っていません';

const gyou = (id, o) =>
  Object.assign(
    {
      shift_id: id,
      company_id: K.CO,
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      denshi_yen: 0,
      expenses: {},
      seikyu_yen: null,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
    },
    o
  );
const kai = (id, ji, o) =>
  U.kai(
    id,
    A,
    HI,
    Object.assign(
      {
        started_at: HI + 'T' + ji + ':00:00+00:00',
        ended_at: HI + 'T' + ji + ':50:00+00:00',
        fare_total_yen: 30000,
      },
      o
    )
  );
// 手の 行（請求書の 列つき）。f に 無い 列＝窓の 既定
const te = (f, dev) =>
  U.te(dev || A, HI, Object.assign({ denshi_jun: null, denshi_ato: 0, seikyu_ban: 7 }, f));
const gaku = (yen, ato) => ({ seikyu_hi_yen: yen, seikyu_jun: 'gaku', seikyu_ato: ato || 0 });
// x＝{ te（A の 手の 行の 列）, e1, e2（回の 行）, r1（回1の 明細）, tweak(F) }
function zairyou(x) {
  x = x || {};
  return U.zairyou((F) => {
    F.shifts[0].fare_total_yen = 30000;
    F.shifts.push(kai(R2, '05'));
    F.edits = [gyou(R1, Object.assign({ toll_yen: 700 }, x.e1)), gyou(R2, x.e2)];
    F.goukei = [
      { shift_id: R1, date: HI, goukei: x.r1 || 5000 },
      { shift_id: R2, date: HI, goukei: 3000 },
    ];
    if (x.te) F.manualDays.push(te(x.te));
    if (x.tweak) x.tweak(F);
  });
}
// ── 外で 起きた 事（頁の 中で 動く：e2e＝page.evaluate／単体＝そのまま）。[w は window] ──
// 後の 仕事（打った 後に 精算した 乗車）＝窓の ato と メーターの 合計が 増える
function atoShigoto([kaiGyou, hi, yen]) {
  const F = window.__F;
  F.shifts.push(kaiGyou);
  F.goukei.push({ shift_id: kaiGyou.shift_id, date: hi, goukei: yen });
  F.manualDays.forEach((m) => {
    if (m.device_id === kaiGyou.device_id && m.work_date === hi && m.seikyu_jun === 'gaku')
      m.seikyu_ato += yen;
  });
}
// 前の 乗車の 額を 直した＝メーターの 合計が 変わり 最後が make
function naosu([dev, hi, r, yen]) {
  window.__F.goukei.forEach((g) => {
    if (g.shift_id === r) g.goukei = yen;
  });
  window.__koto(hi, dev, 'make', Date.now());
}
// 別の 画面が 打つ
function betsu([dev, hi, yen, mita]) {
  return window.__hi({
    p_date: hi,
    p_device: dev,
    p_yen: yen,
    p_uchi: new Date(Date.now() + (window.__zure || 0)).toISOString(),
    p_mita: mita === undefined ? null : mita,
  });
}

module.exports = {
  ...{ HI, A, B, R1, R2, R3, ATO, HI_KAWATTA, KOROBI, KATACHI, WAKARAN, KESENAI, YOMENAI, DAME },
  ...{ shirase, gyou, kai, te, gaku, zairyou, atoShigoto, naosu, betsu },
};
