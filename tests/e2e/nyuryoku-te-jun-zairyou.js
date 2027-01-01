// ============================================================
// ★手入力の 額と メーターの 字の 材料★ 2027-01-02 M1c-c（紙 reports/daikome_kotoba_2027-01-01/sadame_m1c_c_v8.md の「出来事」）
//   e2e（nyuryoku-te-jun.spec.js）と 単体（tests/integration/nyuryoku-te-jun.test.js）が 同じ 材料・同じ 期待値を 使う。
//   ★期待値は 紙から 手で 書いた（式から 作らない）★。欄＝[薄い 字, 下の 字]
// ============================================================
const K = require('./nyuryoku-souko.js');

const HI = '2026-08-01';
const A = K.CAR2;
const R1 = '00000000-0000-4000-a000-0000000000a1'; // 早い 回
const R2 = '00000000-0000-4000-a000-0000000000a2'; // 遅い 回
const GAKU = { denshi_jun: 'gaku', seikyu_jun: 'gaku', denshi_ato: 0, seikyu_ato: 0 };
const MAKE = { denshi_jun: 'make', seikyu_jun: 'make', denshi_ato: 0, seikyu_ato: 0 };
const OCHI = { denshi_jun: 'ochi', seikyu_jun: 'ochi', denshi_ato: 0, seikyu_ato: 0 };

const kai = (id, ji, o) =>
  Object.assign(
    {
      shift_id: id,
      device_id: A,
      started_at: '2026-08-01 ' + ji + ':00:00+00',
      ended_at: '2026-08-01 ' + ji + ':50:00+00',
      elapsed_sec: 3000,
      fare_total_yen: 20000,
      trip_count: 3,
      denshi_meter_yen: 0,
      denshi_uchi_ochi_at: null,
    },
    o
  );
const te = (o) =>
  Object.assign(
    {
      company_id: K.CO,
      work_date: HI,
      device_id: A,
      sales_yen: 0,
      hours: 0,
      trip_count: 0,
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      denshi_yen: 0,
      seikyu_yen: 0,
      expenses: {},
    },
    o
  );
// x＝{ kai:[回], ed:{ 回: 行の 一部 }, te:[手の 行] }
function zai(x) {
  return K.zairyou((F) => {
    F.shifts = x.kai || [kai(R1, '01')];
    F.manualDays = x.te || [];
    F.edits = F.shifts.map((s) =>
      Object.assign(
        {
          shift_id: s.shift_id,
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
        (x.ed || {})[s.shift_id]
      )
    );
  });
}
const FUTATSU = [kai(R1, '01', { fare_total_yen: 12000 }), kai(R2, '05', { fare_total_yen: 8000 })];

const TE8 = ['3000', '空＝手入力 3,000円'];
const DAME = ['', '読めません'];
const META0 = ['0', ''];
const D3 = '手入力の電子決済 3,000円';
const D3X = '手入力の電子決済 3,000円は使っていません';
const S3 = '手入力の請求書 3,000円';
const S3X = '手入力の請求書 3,000円は使っていません';
const KOE = '売上（20,000円）より多くなっています';

// 開いた 時の 姿（出来事の 表の 行）。utsu が 在る 行は 打って 保存した 後も 見る
const SUGATA = [
  {
    na: '届いた',
    x: { te: [te({ denshi_yen: 3000, ...GAKU })] },
    ue: { denshi: TE8, seikyu: META0 },
    nokori: [D3],
  },
  {
    na: '後の 乗車 電子5,000（★「＋ その後」は 答え待ち★）',
    x: {
      kai: [kai(R1, '01', { fare_total_yen: 25000, denshi_meter_yen: 5000 })],
      te: [te({ denshi_yen: 3000, ...GAKU, denshi_ato: 5000 })],
    },
    ue: { denshi: ['8000', '空＝手入力 3,000円 ＋ その後 5,000円'], seikyu: META0 },
    nokori: [D3],
  },
  {
    na: '前の 乗車を 電子4,000 に',
    x: {
      kai: [kai(R1, '01', { denshi_meter_yen: 4000 })],
      te: [te({ denshi_yen: 3000, ...MAKE })],
    },
    ue: { denshi: ['4000', ''], seikyu: META0 },
    nokori: [D3X],
  },
  {
    na: '古い denshi_yen 2,000・メーター 1,000・欄に 500＝今の 字',
    x: {
      kai: [kai(R1, '01', { denshi_meter_yen: 1000 })],
      ed: { [R1]: { denshi_yen: 2000, denshi_uchi_yen: 500 } },
      te: [te({ denshi_yen: 3000, ...MAKE })],
    },
    ue: {
      denshi: ['', 'メーター 1,000円。前に入れた電子決済2,000円は別に足します（ここには入れない）'],
      seikyu: META0,
    },
    nokori: [D3X],
  },
  {
    na: '回が 2つで 古い denshi_yen 2,000＝合計の 欄も 今の 字・打って いない 回も 今の 字',
    x: {
      kai: [
        kai(R1, '01', { fare_total_yen: 12000, denshi_meter_yen: 1000 }),
        kai(R2, '05', { fare_total_yen: 8000 }),
      ],
      ed: { [R1]: { denshi_yen: 2000, denshi_uchi_yen: 500 } },
      te: [te({ denshi_yen: 3000, ...MAKE })],
    },
    ue: {
      denshi: ['', 'メーター 1,000円。前に入れた電子決済2,000円は別に足します（ここには入れない）'],
      seikyu: META0,
    },
    kai: [
      {
        denshi: [
          '',
          'メーター 1,000円。前に入れた電子決済2,000円は別に足します（ここには入れない）',
        ],
        seikyu: META0,
      },
      { denshi: ['0', '別の回に入れた額だけで計算します（空の回は0円）'], seikyu: META0 },
    ],
    nokori: [D3X],
  },
  {
    na: '回A 1,000・回B 500 と 打った 日',
    x: {
      kai: FUTATSU,
      ed: { [R1]: { denshi_uchi_yen: 1000 }, [R2]: { denshi_uchi_yen: 500 } },
      te: [te({ denshi_yen: 3000, ...MAKE })],
    },
    ue: { denshi: ['', '空にすると 0円'], seikyu: META0 },
    kai: [
      { denshi: ['', '空にすると 0円'], seikyu: META0 },
      { denshi: ['', '空にすると 0円'], seikyu: META0 },
    ],
    nokori: [D3X],
  },
  {
    na: '請求0を 打った 回を 外す→手 請求3,000→乗車が 来て 戻る',
    x: { ed: { [R1]: { seikyu_yen: 0 } }, te: [te({ seikyu_yen: 3000, ...GAKU })] },
    ue: { denshi: META0, seikyu: ['', '空にすると 3,000円'] },
    nokori: [S3X],
  },
  {
    na: '回が 2つ・片方に 高速代・届いただけ',
    x: {
      kai: FUTATSU,
      ed: { [R1]: { toll_yen: 900 } },
      te: [te({ denshi_yen: 3000, ...GAKU })],
    },
    ue: { denshi: TE8, seikyu: META0 },
    kai: [
      { denshi: TE8, seikyu: META0 },
      { denshi: ['0', ''], seikyu: META0 },
    ],
    nokori: [D3],
  },
  {
    na: '同じ日で ochi',
    x: {
      kai: FUTATSU,
      ed: { [R1]: { toll_yen: 900 } },
      te: [te({ denshi_yen: 3000, ...OCHI })],
    },
    ue: { denshi: DAME, seikyu: META0 },
    kai: [
      { denshi: DAME, seikyu: META0 },
      { denshi: DAME, seikyu: META0 },
    ],
    nokori: ['手入力の電子決済は読めません'],
  },
  {
    na: '請求の 欄に 18,000（電子は 手 3,000）',
    x: { ed: { [R1]: { seikyu_yen: 18000 } }, te: [te({ denshi_yen: 3000, ...GAKU })] },
    ue: { denshi: ['3000', '空＝手入力 3,000円。' + KOE], seikyu: ['', 'メーター 0円'] },
    nokori: [D3],
  },
  {
    na: '手 請求3,000・電子の 欄に 18,000',
    x: { ed: { [R1]: { denshi_uchi_yen: 18000 } }, te: [te({ seikyu_yen: 3000, ...GAKU })] },
    ue: { denshi: ['', 'メーター 0円。' + KOE], seikyu: TE8 },
    nokori: [S3],
  },
  {
    na: '欄 1,000 の 車日に trip_count>0・乗車0件の 勤務（後が 無い・make）',
    x: {
      ed: { [R1]: { denshi_uchi_yen: 1000 } },
      te: [te({ denshi_yen: 3000, ...MAKE, denshi_ato: null })],
    },
    ue: { denshi: ['', '空にすると 0円'], seikyu: META0 },
    nokori: [D3X],
  },
  {
    na: '請求0を 打って 外した 回が 戻り・明細の 乗車が 見つからない',
    x: {
      ed: { [R1]: { seikyu_yen: 0 } },
      te: [te({ seikyu_yen: 3000, ...GAKU, seikyu_ato: null })],
    },
    ue: { denshi: META0, seikyu: ['', '空にすると 読めません'] },
    nokori: [S3X],
  },
  {
    na: 'ochi',
    x: { te: [te({ denshi_yen: 3000, ...OCHI })] },
    ue: { denshi: DAME, seikyu: META0 },
    nokori: ['手入力の電子決済は読めません'],
  },
  {
    na: '電子 ochi・請求の 欄に 25,000（越えは 比べない）',
    x: {
      ed: { [R1]: { seikyu_yen: 25000 } },
      te: [te({ denshi_yen: 3000, ...OCHI })],
    },
    ue: { denshi: DAME, seikyu: ['', 'メーター 0円'] },
    nokori: ['手入力の電子決済は読めません'],
  },
  {
    na: '列が 無い 窓（古い 倉庫）＝順6',
    x: { te: [te({ denshi_yen: 3000, seikyu_yen: 1000 })] },
    ue: { denshi: DAME, seikyu: DAME },
    nokori: ['手入力の電子決済・請求書は読めません'],
  },
  {
    na: '後の 額が 無い（順7）',
    x: { te: [te({ denshi_yen: 3000, ...GAKU, denshi_ato: null })] },
    ue: { denshi: DAME, seikyu: META0 },
    nokori: ['手入力の電子決済は読めません'],
  },
  {
    na: '電子と 請求で 順が 違う＝手入力の 行は 2つ',
    x: {
      ed: { [R1]: { seikyu_yen: 500 } },
      te: [te({ denshi_yen: 3000, seikyu_yen: 3000, ...GAKU, seikyu_jun: 'make' })],
    },
    ue: { denshi: TE8, seikyu: ['', '空にすると 0円'] },
    nokori: [D3, S3X],
  },
  {
    na: '両方 手の 額を 使う＝1行・使う 額の 越えも 出す（手 18,000＋3,000）',
    x: { te: [te({ denshi_yen: 18000, seikyu_yen: 3000, ...GAKU })] },
    ue: { denshi: ['18000', '空＝手入力 18,000円。' + KOE], seikyu: TE8 },
    nokori: ['手入力の電子決済 18,000円・請求書 3,000円'],
  },
  {
    na: '回が 2つの 越え＝合計の 欄だけ',
    x: {
      kai: FUTATSU,
      ed: { [R1]: { denshi_uchi_yen: 15000 }, [R2]: { denshi_uchi_yen: 6000 } },
      te: [te({ denshi_yen: 3000, ...MAKE })],
    },
    ue: { denshi: ['', '空にすると 0円。' + KOE], seikyu: META0 },
    kai: [
      { denshi: ['', '空にすると 0円'], seikyu: META0 },
      { denshi: ['', '空にすると 0円'], seikyu: META0 },
    ],
    nokori: [D3X],
  },
  {
    na: '手の 額なし（空）',
    x: { te: [te({ hours: 5 })] },
    ue: { denshi: META0, seikyu: META0 },
    nokori: ['手入力の時間 5は使っていません'], // 2027-01-02 Y2 決め8（額の 他も 出す）
  },
  {
    na: '手の 額なし（打った 1,000・手の 行も 無い）＝今の 字',
    x: { ed: { [R1]: { denshi_uchi_yen: 1000 } } },
    ue: { denshi: ['', 'メーター 0円'], seikyu: META0 },
    nokori: [],
  },
];

// 画面の 中で 動く：車 A の 欄と 手入力の 行を 読む（e2e の page.evaluate と 単体の 両方）
function yomu(dev, doc) {
  const d = doc || document;
  const sha = d.querySelector('#shaList .sha[data-car="' + dev + '"]');
  const ran = function (box) {
    const r = {};
    [
      ['denshi', 'denshi_uchi_yen', 'data-denshi-hint'],
      ['seikyu', 'seikyu_yen', 'data-seikyu-hint'],
    ].forEach(function (k) {
      const i = box.querySelector('input[data-f="' + k[1] + '"]');
      if (!i) return;
      const h = i.closest('.frow').querySelector('[' + k[2] + ']');
      r[k[0]] = [i.getAttribute('placeholder'), h ? h.textContent : null];
    });
    return r;
  };
  return {
    ue: ran(sha.querySelector('.ran-ue')),
    kai: Array.from(sha.querySelectorAll('.kai'))
      .map(ran)
      .filter(function (x) {
        return x.denshi;
      }),
    nokori: Array.from(sha.querySelectorAll('[data-tebiki-nokori]')).map(function (x) {
      return x.textContent;
    }),
  };
}

module.exports = {
  HI,
  A,
  R1,
  R2,
  GAKU,
  MAKE,
  OCHI,
  kai,
  te,
  zai,
  SUGATA,
  TE8,
  DAME,
  META0,
  D3,
  D3X,
  S3,
  S3X,
  yomu,
};
