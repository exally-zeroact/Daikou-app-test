// ============================================================
// 月次集計が 止まる 時の 本当の 訳の 試験の 場面 2026-12-27（9aw）
//   単体（tests/unit/tome-riyuu.test.js）と 画面（tests/e2e/tome-riyuu.spec.js）が 同じ 物を 使う。全部 作り物。
//   2027-01-01 J9e4c：読みの 失敗（通信）だけ「もう一度読む」と 書く・訳の 末尾の「。」は 1つ
//   bad＝読めない（通信）表／err・kami＝#err・#kamiMsg の 字（全部 手で 書いた・コードから 作らない）
// ============================================================
const { hyou } = require('./buhin-bamen.js');

const TOMARI = '直るまで、数字とPDFは出しません';
const OSU = '。「もう一度読む」を押してください';
const SETTEI = {
  bad: ['dk_payroll_settings'],
  err: '給料の設定を読めませんでした。「もう一度読む」を押してください',
  kami: '給料の設定を読めないので、PDFを出せません。「もう一度読む」を押してください',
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
    err: '売上の数が正しくない記録が1件あります。「入力」で直してください。' + TOMARI,
    kami: '売上の数が正しくない記録があるので、PDFを出せません',
  },
  '人の 記録を 読めない（rireki）': {
    bad: ['dk_hito_rireki'],
    err: '従業員の歩合の履歴を読めませんでした。' + TOMARI + OSU,
    kami: '従業員の歩合の履歴を読めないので、PDFを出せません。「もう一度読む」を押してください',
  },
  '役割の 記録を 読めない（yakuRireki）': {
    bad: ['dk_yaku_rireki'],
    err: '役割の歩合の履歴を読めませんでした。' + TOMARI + OSU,
    kami: '役割の歩合の履歴を読めないので、PDFを出せません。「もう一度読む」を押してください',
  },
  '決まりに 無い 役割の 記録（yakuNokori）': {
    te: heiNoKiroku,
    err:
      '設定に無い役割「丙」の履歴が残っているので、給料を止めています。' +
      '開き直して「給料の設定」で「保存する」を押してください。まだ出る時だけ、その履歴を消してください。' +
      TOMARI,
    kami: '設定に無い役割の履歴があるので、PDFを出せません',
  },
  '決まりに 無い 役割の 人（yaku）': {
    te(t) {
      t.dk_employees[0].role = '丙';
    },
    err:
      '設定に無い役割の人がいるので、給料を止めています：甲（丙）（2日分）。' +
      '「給料の設定」で役割を足すか、「従業員」で役割を変えてください。' +
      TOMARI,
    kami: '設定に無い役割の人がいるので、PDFを出せません',
  },
  '締めの 記録を 読めない': {
    bad: ['dk_shime_rireki'],
    err: '給料の締め日の履歴を読めませんでした。「もう一度読む」を押してください',
    kami: '給料の締め日の履歴を読めないので、PDFを出せません。「もう一度読む」を押してください',
  },
  '電子決済の 打った 額を 読めない': {
    te: denshiYomenai,
    jippi: true,
    err: '電子決済の額を読めません。' + TOMARI + OSU,
    kami: '電子決済の額を読めません。PDFを出せません。「もう一度読む」を押してください',
  },
  // 打った 車日が 空に なり メーターまで おかしく 見える＝通信の 訳が 先
  '電子決済の 打った 額も メーターも 読めない': {
    te(t) {
      denshiYomenai(t);
      t.dk_shifts[0].denshi_meter_yen = -1;
    },
    jippi: true,
    err: '電子決済の額を読めません。' + TOMARI + OSU,
    kami: '電子決済の額を読めません。PDFを出せません。「もう一度読む」を押してください',
  },
};

// 本物の 倉庫の 行では 起こせなかった 訳（数えの 途中で 転んだ 時）＝buildCtx の 返りを 差し替えて 作る
const YOMENAI = {
  riyuu: '役割の歩合を読めないので、給料を止めています。開き直してください',
  err: '役割の歩合を読めませんでした。' + TOMARI,
  kami: '役割の歩合を読めないので、PDFを出せません',
};

function tsukuru(b) {
  const t = hyou({ yaku: true });
  if (b.te) b.te(t);
  return t;
}

module.exports = { BAMEN, SETTEI, YOMENAI, jibunYaku, tsukuru };
