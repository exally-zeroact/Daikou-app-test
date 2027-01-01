// ============================================================
// ★入力の 画面：請求書の 欄が 関数で 書き、使って いない 額を 知らせる★ の 材料 2027-01-02 M2b2c
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m2b2c_gamen_v2.md。e2e（nyuryoku-seikyu-uchi.spec.js）と
//   単体（tests/integration/nyuryoku-seikyu-uchi.test.js）が 同じ 材料を 使う。額は 手で 書いた
//   車A の 8/2＝回1（11時・高速代 700 が 在る＝回ごとの 欄が 出る）と 回2（14時）。メーターの 合計は 回1の 5,000
// ============================================================
const K = require('./nyuryoku-souko.js');
const U = require('./nyuryoku-ura-zairyou.js');

const { HI, A } = U;
const R1 = U.SA;
const R2 = '00000000-0000-4000-a000-0000000000c2';
const AU1 = '5000@@4000@1700000000000'; // 合計 5,000 を 見て 4,000 と 打った 控え
const CHIGAU = 'ほかで変わったので保存していません。打ち直してください';
const KOROBI = '保存できませんでした';
const KESENAI = '消せませんでした';
const YOMENAI = 'メーターの請求書を読めません。開き直してください';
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
      seikyu_mita: null,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
    },
    o
  );
const kai2 = (o) =>
  U.kai(
    R2,
    A,
    HI,
    Object.assign(
      {
        started_at: HI + 'T05:00:00+00:00',
        ended_at: HI + 'T06:00:00+00:00',
        fare_total_yen: 30000,
      },
      o
    )
  );
// x＝{ e1, e2（打って ある 列）, goukei, tweak(F) }
function zairyou(x) {
  x = x || {};
  return U.zairyou((F) => {
    F.shifts[0].fare_total_yen = 30000;
    F.shifts.push(kai2());
    F.edits = [gyou(R1, Object.assign({ toll_yen: 700 }, x.e1)), gyou(R2, x.e2)];
    F.goukei = [{ shift_id: R1, date: HI, goukei: x.goukei || 5000, saigo: null }];
    if (x.tweak) x.tweak(F);
  });
}
const UTTA = { e1: { seikyu_yen: 4000, seikyu_mita: AU1 } }; // 合計 5,000 を 見て 回1に 4,000
const KONZAI = {
  // 控えなし 3,000＋回2 古い 1,000、合計 8,000
  e1: { seikyu_yen: 3000 },
  e2: { seikyu_yen: 1000, seikyu_mita: '5000@@1000@1700000000000' },
  goukei: 8000,
};
// 別の 画面（今の 倉庫を 見て いる）が 打つ。akeru＝その 画面で 使って いなかった 回。頁の 中で 動く
function betsu([dev, hi, r, yen, akeru]) {
  const F = window.__F;
  const gyou = F.shifts
    .filter((s) => s.device_id === dev && String(s.started_at).slice(0, 10) === hi)
    .map((s) => {
      const e = F.edits.filter((x) => x.shift_id === s.shift_id)[0] || {};
      return {
        id: s.shift_id,
        hazu: !!s.excluded,
        yen: e.seikyu_yen === undefined ? null : e.seikyu_yen,
        mita: e.seikyu_mita || null,
      };
    });
  const goukei = F.goukei.reduce((a, g) => a + g.goukei, 0);
  return window.__uchi({
    p_shift: r,
    p_yen: yen,
    p_mita: { gyou: gyou, goukei: goukei, saigo: null, akeru: akeru || [] },
  });
}

module.exports = {
  HI,
  A,
  R1,
  R2,
  AU1,
  CHIGAU,
  KOROBI,
  KESENAI,
  YOMENAI,
  UTTA,
  KONZAI,
  shirase,
  gyou,
  kai2,
  zairyou,
  betsu,
};
