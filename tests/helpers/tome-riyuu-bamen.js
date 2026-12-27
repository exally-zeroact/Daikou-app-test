// ============================================================
// 月次集計が 止まる 時の 本当の 訳の 試験の 場面 2026-12-27（9aw）
//   単体（tests/unit/tome-riyuu.test.js）と 画面（tests/e2e/tome-riyuu.spec.js）が 同じ 物を 使う。全部 作り物。
//   bad＝読めない（通信）表／err・kami＝#err・#kamiMsg の 字（全部 手で 書いた・コードから 作らない）
// ============================================================
const { hyou } = require('./buhin-bamen.js');

const TOMARI = '。それまで 月次の 売上・給料・紙は 出しません。';
const SETTEI = {
  bad: ['dk_payroll_settings'],
  err: '給料の 設定を 読めなかったので 止めました（通信）。もう一度 開いてください。',
  kami: '給料の 設定を 読めなかったので 紙は 出せません（もう一度 開いてください）',
};

// 会社が 自分で 足した 役割「丙」の 人（決まりにも 在る＝正しい 会社）
function jibunYaku(t) {
  t.dk_employees[0].role = '丙';
  t.dk_payroll_settings[0].roles = { 丙: { rate: 0.3, floor: 1000 } };
}
function heiNoKiroku(t) {
  t.dk_yaku_rireki = hyou({ kiroku: true }).dk_yaku_rireki.map((r) => ({ ...r, yaku: '丙' }));
}
// 列の 鍵が 無い＝電子決済の 打った 額を 読めない
function denshiYomenai(t) {
  delete t.dk_shift_edits[0].denshi_uchi_kieta;
}

const BAMEN = {
  '設定 500・自分の 役割': { ...SETTEI, te: jibunYaku },
  '設定 500・自分の 役割・役割の 記録': {
    ...SETTEI,
    te(t) {
      jibunYaku(t);
      heiNoKiroku(t);
    },
  },
  '設定 500・元からの 役割': { ...SETTEI },
  '設定 500・売上の 直しも 読めない': {
    bad: ['dk_payroll_settings'],
    te(t) {
      jibunYaku(t);
      t.dk_shift_edits[0].uriage_yen = -1;
    },
    err:
      '売上の 直しが 読めない 業務が 1件 あります。下の 帯の「入力」で その 日の 車を 開いて 直してください' +
      TOMARI,
    kami: '売上の 直しが 読めない 業務が 在るので 紙は 出せません',
  },
  '人の 記録を 読めない（rireki）': {
    bad: ['dk_hito_rireki'],
    err:
      '歩合・最低保証・役割の 変えた 記録を 読めませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。' +
      TOMARI,
    kami: '歩合・最低保証・役割の 変えた 記録を 読めなかったので 紙は 出せません（もう一度 開いてください）',
  },
  '役割の 記録を 読めない（yakuRireki）': {
    bad: ['dk_yaku_rireki'],
    err:
      '役割の 決まりの 変えた 記録を 読めませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。' +
      TOMARI,
    kami: '役割の 決まりの 変えた 記録を 読めなかったので 紙は 出せません（もう一度 開いてください）',
  },
  '決まりに 無い 役割の 記録（yakuNokori）': {
    te: heiNoKiroku,
    err:
      '設定に 無い 役割 「丙」 の 変えた 記録が 在ります。給料の 明細・紙は 止めています。' +
      '開き直しても 出る 時だけ、「給料の 設定」の 役割ごとの 決まりで その 記録を 消してください（名前を 直した 後なら「保存する」で 直ります）。' +
      TOMARI,
    kami: '設定に 無い 役割の 変えた 記録が 在るので 紙は 出せません',
  },
  '決まりに 無い 役割の 人（yaku）': {
    te(t) {
      t.dk_employees[0].role = '丙';
    },
    err:
      '役割の 決まりが 無くて 給料を 計算できない 人が 居ます：甲（丙）（2日ぶん）。給料の 明細・紙は 止めています。' +
      '「給料の 設定 → 役割ごとの 決まり」で その 役割を 足すか、その 人の 歩合と 最低保証を 両方 打つか、' +
      '「従業員」で 役割を 決まりに 在る 物に 直してください。' +
      TOMARI,
    kami: '役割の 決まりが 無くて 給料を 計算できない 人が 居るので 紙は 出せません',
  },
  '締めの 記録を 読めない': {
    bad: ['dk_shime_rireki'],
    err: '締めの 変えた 記録を 読めなかったので 止めました（通信）。もう一度 開いてください。',
    kami: '締めの 変えた 記録を 読めなかったので 紙は 出せません（もう一度 開いてください）',
  },
  '電子決済の 打った 額を 読めない': {
    te: denshiYomenai,
    jippi: true,
    err:
      '電子決済の 打った 額を 読めません（通信）。もう一度 読んでください' +
      TOMARI +
      '上の「もう一度読む」を 押してください。',
    kami: '電子決済の 打った 額を 読めません（通信）。もう一度 読んでください。紙は 出せません',
  },
  '電子決済の 打った 額も メーターも 読めない': {
    te(t) {
      denshiYomenai(t);
      t.dk_shifts[0].denshi_meter_yen = -1;
    },
    jippi: true,
    err:
      'メーターの 電子決済が 読めません（12月5日の 業務）' +
      TOMARI +
      '上の「もう一度読む」を 押してください。',
    kami: 'メーターの 電子決済が 読めません（12月5日の 業務）。紙は 出せません',
  },
};

// 本物の 倉庫の 行では 起こせなかった 訳（数えの 途中で 転んだ 時）＝buildCtx の 返りを 差し替えて 作る
const YOMENAI = {
  riyuu:
    '役割の 決まりを 確かめられませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。',
  err:
    '役割の 決まりを 確かめられませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。' +
    TOMARI,
  kami: '役割の 決まりを 確かめられなかったので 紙は 出せません（もう一度 開いてください）',
};

function tsukuru(b) {
  const t = hyou({ yaku: true });
  if (b.te) b.te(t);
  return t;
}

module.exports = { BAMEN, SETTEI, YOMENAI, jibunYaku, tsukuru };
