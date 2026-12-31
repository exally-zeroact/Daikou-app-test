'use strict';
// ============================================================
// ★月次集計が 止まる 時は 本当の 訳を 言う★ 2026-12-27（9aw）
//   起きていた 事：給料の 設定だけ 読めない（通信）と、会社が 足した 役割の 正しい 記録を「消してください」と 出た。
//   紙の 字は 2か所（紙の 札を 押した 時・描く 時）で 別々に 書いて いて 食い違った。
//   shukei.html の 本物の 字（止めの 枝・render の 止め・kamiMiseru）を 切り出し、本物の js（buildCtx・GetsujiAgg）の 上で 走らせる。
//   場面と 期待値＝tests/helpers/tome-riyuu-bamen.js（手で 書いた）。画面 丸ごとは tests/e2e/tome-riyuu.spec.js
//   ★わざと壊して 赤を 見た（2026-12-27・この 単体）★ shukei.html の 設定 500 の 枝・その KANE_HI_E の 条件・wake の 5行・
//     SHIME_TSUSHIN の 行・DENSHI の 枝を 1つずつ 外す（else の 行は 字を 変える）⇒ 9つとも 赤
//   ★わざと壊して 赤を 見た（2027-01-01 J9e4c・46本の うち）★ 電子決済の 読めない を メーターの 後ろに 回す＝3本／
//     他の 読みの 失敗（LOAD）を 見ない＝3本／列が 無い 線でも「入力で…」を 出す＝3本／末尾の「。」を 落とさない＝3本／
//     締め日を いつも A＝1本／人と 役割の 記録を いつも A＝2本
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { BAMEN, SETTEI, YOMENAI, jibunYaku, tsukuru } = require('../helpers/tome-riyuu-bamen.js');
const { jippiJi } = require('../helpers/jippi-wake.js');

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (na) => fs.readFileSync(path.join(ROOT, na), 'utf8').replace(/\r\n/g, '\n');
const sk = yomu('shukei.html');
const JUN = [
  'car-name',
  'uriage-agg',
  'daiko-payroll',
  'payroll-period',
  'payroll-daily',
  'getsuji-agg',
  'kane-hi',
];
const T = '読み込みに失敗しました。通信を確認してください。';

function kiru(kara, made) {
  const a = sk.indexOf(kara);
  const b = sk.indexOf(made, a);
  expect(a, kara).toBeGreaterThan(0);
  expect(b, made).toBeGreaterThan(a);
  return sk.slice(a, b + made.length);
}
const kansuu = (na) => kiru('        function ' + na + '(', '\n        }\n');

function gamen(kake) {
  const c = vm.createContext({});
  JUN.filter((na) => na !== kake).forEach((na) =>
    vm.runInContext(yomu('js/' + na + '.js'), c, { filename: na + '.js' })
  );
  const na = ['kindsYomenai', 'yomenaiNa', 'jippiDameBun', 'jippiKamiBun', 'kaishaKamiBun'];
  na.push('yakuKamiBun', 'kamiTomeBun', 'tsunagu', 'errAto', 'kamiAto', 'denshiYomenai');
  na.push('jippiWake', 'jippiErrBun', 'yakuWake', 'yakuErrBun');
  const src =
    `var KANE_HI_E = '${T}', SHIME_DAME = '', SHIME_JIPPI, SHIME_URIAGE, SHIME_YAKU, SHIME_TSUSHIN, SHIME_KIROKU,
      SHIME_AKI, SHIME_KAISHA, SHIME_HABA, KINDS_GENKIN_DAME = false, METER = {}, DENSHI = {}, YR, CTX_KYU,
      YOMI0 = { failed: 0 }, JIPPI_YOMI = YOMI0, TEIRE_YOMI = YOMI0, KINDS_YOMI = YOMI0, KYOTSU_YOMI = YOMI0,
      KAISHA_YOMI = YOMI0, RIREKI_YOMI = YOMI0, YAKU_RIREKI_YOMI = YOMI0, LOAD = { failed: 0 },
      DENSHI_SEN = 'aru', DENSHI_OCHI = [],
      RAW = { expenseKinds: [] }, KAMI_SHU = 'getsuji', DETA = {};
    var window = {}, document = { querySelectorAll: function () { return []; } };
    function $() { return null; }
    function kamiTsukuru() { return null; }
    function yomiKata() {}
    function hyouKesu() { DETA.kesu = (DETA.kesu || 0) + 1; }
    function showErr(t) { DETA.err = t; }
    function kamiMsg(t) { DETA.kami = t; }\n` +
    kiru('        var TOMARI_JI = ', ';\n') +
    na.map(kansuu).join('') +
    kiru('        var KAMI = {', '};\n') +
    'var BAN = 0, OSHI = null;\n' +
    ['wake1kai', 'kae', 'tsukuriChu', 'botan', 'kesuObi'].map(kansuu).join('') +
    kansuu('tsukiFuda') +
    kansuu('kamiMiseru') +
    kansuu('hyouWake') +
    kansuu('hyouTome') +
    kansuu('renderChusha') +
    'function tomeru() {\n' +
    kiru(
      'if (YR && YR.total && YR.total.dame) {',
      'YR = null;\n              return;\n            }'
    ) +
    '\n}\nfunction egaku() {\n' +
    kiru('if (SHIME_DAME) {\n            showErr(', '\n            return;\n          }') +
    '\n}\nfunction osu() { kamiMiseru(); }';
  vm.runInContext(src, c, { filename: 'shukei.html の 切り出し' });
  return c;
}
// 描いた 時の 字と、その 後 紙の 札を 押した 時の 字
function mieru(c) {
  c.egaku();
  const hiraita = { ...c.DETA };
  // ★4つの 札とも★（2026-12-27 J9c から 全部 数字）＝どれを 押しても 同じ 訳
  const osu = ['uriM', 'soukouN', 'uriY', 'getsuji'].map((shu) => {
    c.KAMI_SHU = shu;
    c.DETA.kami = '（まだ）';
    c.osu();
    return c.DETA.kami;
  });
  expect(new Set(osu).size, osu.join('／')).toBe(1);
  return { err: hiraita.err, kami: hiraita.kami, osu: osu[3] };
}
function hashiru(c, b, kae) {
  const t = tsukuru(b);
  const y = (na) => ((b.bad || []).includes(na) ? null : t[na] || []);
  c.RAW = {
    shifts: t.dk_shifts,
    edits: t.dk_shift_edits,
    labels: t.dk_device_labels,
    employees: t.dk_employees,
    workHours: t.dk_work_hours,
    manualDays: t.dk_manual_days,
    payrollSettings: y('dk_payroll_settings') ? t.dk_payroll_settings[0] : { yomenai: true },
    expenseKinds: t.dk_expense_kinds,
    rireki: y('dk_hito_rireki'),
    yakuRireki: y('dk_yaku_rireki'),
    shimeRireki: y('dk_shime_rireki'),
  };
  // 読みの 失敗の 数（画面では load が 数える）
  const bad = b.bad || [];
  if (bad.includes('dk_hito_rireki')) c.RIREKI_YOMI = { failed: 1 };
  if (bad.includes('dk_yaku_rireki')) c.YAKU_RIREKI_YOMI = { failed: 1 };
  c.LOAD = { failed: bad.length };
  if (b.jippi) {
    const P = c.PayrollDaily;
    const zen = () => true;
    c.DENSHI = c.KaneHi.denshiKurumaHi({
      shifts: t.dk_shifts,
      edits: t.dk_shift_edits,
      sen: 'aru',
      ochi: [],
      dateOf: P.dateOf,
      ireru: zen,
      na: () => '1号車',
    });
    c.METER = c.KaneHi.meterHiTsukuru(t.dk_shifts, P.dateOf, zen, () => false);
    c.SHIME_JIPPI = c.SHIME_URIAGE = true;
    c.SHIME_DAME = c.jippiDameBun();
    return mieru(c);
  }
  c.CTX_KYU = c.PayrollDaily.buildCtx(c.RAW);
  if (kae) kae(c.CTX_KYU);
  c.YR = c.GetsujiAgg.year(2026, c.CTX_KYU, [], { hi: null });
  expect(c.YR.total.dame).toBe(true); // 今日 止まる 場面は 止まった まま
  c.tomeru();
  expect(c.YR).toBe(null);
  return mieru(c);
}

describe('止まる 訳＝描いた 時も 紙の 札を 押した 時も 同じ 本当の 字', () => {
  for (const na of Object.keys(BAMEN)) {
    it(na, () => {
      const b = BAMEN[na];
      expect(hashiru(gamen(), b)).toEqual({ err: b.err, kami: b.kami, osu: b.kami });
    });
  }
  it('役割の 決まりを 確かめられない（yomenai）', () => {
    const r = hashiru(gamen(), {}, (ctx) => {
      ctx.yakuDame = [{ employee_id: '', name: '', date: '', role: '', wake: 'yomenai' }];
      ctx.yakuDameRiyuu = YOMENAI.riyuu;
    });
    expect(r).toEqual({ err: YOMENAI.err, kami: YOMENAI.kami, osu: YOMENAI.kami });
  });
  it('設定 500 で 計算の 部品も 届かない＝部品の 訳が 先', () => {
    const r = hashiru(gamen('daiko-payroll'), { ...SETTEI, te: jibunYaku });
    expect(r).toEqual({ err: T, kami: T, osu: T });
  });
});

describe('役割の 訳の 選び', () => {
  const HOKA = '役割の 決まりが 無くて 給料を 計算できない 人が 居るので 紙は 出せません';
  const bun = (yakuDame) => {
    const c = gamen();
    c.SHIME_DAME = 'x';
    c.SHIME_URIAGE = c.SHIME_YAKU = true;
    c.CTX_KYU = yakuDame === 'ctx無し' ? undefined : { yakuDame };
    c.RIREKI_YOMI = c.YAKU_RIREKI_YOMI = { failed: 1 };
    c.kae('dame', '（まだ）');
    c.osu();
    return c.DETA.kami;
  };
  it('空・配列で ない・知らない 訳＝今まで通りの 字', () => {
    for (const x of ['ctx無し', undefined, null, [], {}, 'rireki', [null], [{ wake: 'hi' }]])
      expect(bun(x), JSON.stringify(x)).toBe(HOKA);
  });
  it('幾つも 在る 時の 順＝#err（yakuDameBun）と 同じ', () => {
    const w = (...l) => bun(l.map((wake) => ({ wake })));
    expect(w('yaku', 'yomenai', 'yakuNokori', 'yakuRireki', 'rireki')).toBe(
      BAMEN['人の 記録を 読めない（rireki）'].kami
    );
    expect(w('yaku', 'yomenai', 'yakuNokori', 'yakuRireki')).toBe(
      BAMEN['役割の 記録を 読めない（yakuRireki）'].kami
    );
    expect(w('yaku', 'yomenai', 'yakuNokori')).toBe(
      BAMEN['決まりに 無い 役割の 記録（yakuNokori）'].kami
    );
    expect(w('yaku', 'yomenai')).toBe(YOMENAI.kami);
  });
  it('読み込み中＝読み込み中… の まま', () => {
    const c = gamen();
    c.kae('yomi', '読み込み中…');
    c.osu();
    expect(c.DETA.kami).toBe('読み込み中…');
  });
  it('会社が 読めない（9a00）＝会社の 訳が 先', () => {
    const c = gamen();
    c.kae('kaisha', '会社の読み込みに失敗しました。通信を確認してください。');
    c.osu();
    expect(c.DETA.kami).toBe('会社の読み込みに失敗しました。通信を確認してください。');
  });
  // 画面では 電子決済の 描きが 先に 止まり ここまで 来ない＝駐車場代の 描き 1つだけでも 出さない 事は ここで 見る（J9a0）
  it('計算の 部品が 無い＝駐車場代の 描きも 表を 空に して 終わる', () => {
    const c = gamen();
    c.SHIME_DAME = T;
    c.renderChusha();
    expect(c.DETA.kesu).toBe(1);
  });
});

// ── 直る 手順と 合う 字（2027-01-01 J9e4c）──
//   A＝読みの 失敗（「もう一度読む」と 書く）／B＝入って いる 値・列（書かない）。画面は tests/e2e/shukei-tome-kotoba.spec.js
const TOMARU = 'それまで 月次の 売上・給料・紙は 出しません。';
const OSU = '「もう一度読む」を 押してください。';
const KAMI_OSU = '（「もう一度読む」を 押してください）';

describe('もとの 記録が 読めない 止め（jippiWake）', () => {
  const M = 'メーターの 電子決済が 読めません（12月5日の 業務）';
  const D = '電子決済の 打った 額を 読めません（12月5日 1号車）';
  const KAGI = [{ shift_id: 's1', denshi_uchi_yen: null }]; // denshi_uchi_kieta が 無い
  const KAGI2 = [{ shift_id: 's1', denshi_uchi_kieta: null }];
  const kiroku = (na) => ({
    err: na + 'の 記録が 読めません。' + TOMARU + OSU,
    kami: na + 'の 記録が 読めないので 紙は 出せません' + KAMI_OSU,
    hyou: na + 'の 記録が 読めません',
  });
  const DENSHI_A = {
    err: '電子決済の 打った 額を 読めません（通信）。' + TOMARU + OSU,
    kami: '電子決済の 打った 額を 読めません（通信）。紙は 出せません' + KAMI_OSU,
    hyou: '電子決済の 打った 額を 読めません（通信）',
  };
  const LOAD_A = {
    err: '読めなかった 記録が 在ります（通信）。' + TOMARU + OSU,
    kami: '読めなかった 記録が 在ります（通信）。紙は 出せません' + KAMI_OSU,
    hyou: '読めなかった 記録が 在ります（通信）',
  };
  const METER_UTSU = {
    err: M + '。入力で その 日の 車の 電子決済を 打ってください。' + TOMARU,
    kami: M + '。紙は 出せません',
    hyou: M,
  };
  const METER_NAI = { err: M + '。' + TOMARU, kami: M + '。紙は 出せません', hyou: M };
  const DENSHI_B = { err: D + '。' + TOMARU, kami: D + '。紙は 出せません', hyou: D };
  const KINDS_B = {
    err: '経費の 種類の 記録が 読めません。' + TOMARU,
    kami: '経費の 種類の 記録が 読めないので 紙は 出せません',
    hyou: '経費の 種類の 記録が 読めません',
  };
  const zenbu = { meter: M, denshi: D, gd: true, load: 1 }; // 下の 行の 訳を 全部 載せる＝順を 見る
  const GYOU = [
    ['1 実費', { jippi: 1 }, kiroku('実費')],
    ['1 手で 入れた 日', { teire: 1 }, kiroku('手で 入れた 日')],
    ['1 勤務・売上・給料の もと', { kyotsu: 1 }, kiroku('勤務・売上・給料の もと')],
    ['1 経費の 種類（失敗）', { kinds: 1, ek: null }, kiroku('経費の 種類')],
    ['1 経費の 種類（配列で ない）', { ek: null }, kiroku('経費の 種類')],
    ['1 が 2〜7 より 先', { ...zenbu, jippi: 1, sen: 'yomenai' }, kiroku('実費')],
    ['2 線を 読めない', { sen: 'yomenai' }, DENSHI_A],
    ['2 印を 読めない', { ochi: 'yomenai' }, DENSHI_A],
    ['2 行の 鍵が 無い（kieta）', { edits: KAGI }, DENSHI_A],
    ['2 行の 鍵が 無い（yen）', { edits: KAGI2 }, DENSHI_A],
    ['2 が 3〜7 より 先（線）', { ...zenbu, sen: 'yomenai' }, DENSHI_A],
    ['2 が 3〜7 より 先（鍵）', { ...zenbu, edits: KAGI }, DENSHI_A],
    ['3 メーター＋他の 読みの 失敗', { meter: M, load: 1 }, LOAD_A],
    ['3 列が 無い 線でも 同じ', { meter: M, load: 1, sen: 'nai' }, LOAD_A],
    ['3 が 4・6・7 より 先', zenbu, LOAD_A],
    ['4 列が 在る 線', { meter: M }, METER_UTSU],
    ['4 が 6・7 より 先', { meter: M, denshi: D, gd: true }, METER_UTSU],
    ['5 列が 無い 線', { meter: M, sen: 'nai' }, METER_NAI],
    ['5 列が 無い 線は 鍵が 無くて 普通', { meter: M, sen: 'nai', edits: KAGI }, METER_NAI],
    ['5 列が 無い 線は 印も 見ない', { meter: M, sen: 'nai', ochi: 'yomenai' }, METER_NAI],
    ['6 打った 値', { denshi: D }, DENSHI_B],
    ['6 他の 読みが 失敗して いても 同じ', { denshi: D, load: 1 }, DENSHI_B],
    ['6 が 7 より 先', { denshi: D, gd: true }, DENSHI_B],
    ['7 払い方が 読めない', { gd: true }, KINDS_B],
  ];
  it.each(GYOU)('%s', (na, st, hazu) => expect(jippiJi(st)).toEqual(hazu));
});

describe('同じ 止めでも 読みの 失敗（A）か 入って いる 値（B）か で 字が 違う', () => {
  const kowasu = (na, gyo) => ({ te: (t) => (t[na] = [gyo]) });
  it('人の 記録：B＝「もう一度読む」を 書かない', () => {
    const r = hashiru(gamen(), kowasu('dk_hito_rireki', { employee_id: 'e1', from_date: 'x' }));
    const kami = '歩合・最低保証・役割の 変えた 記録を 読めなかったので 紙は 出せません';
    expect(r).toEqual({
      err: '歩合・最低保証・役割の 変えた 記録を 読めませんでした。' + TOMARU,
      kami,
      osu: kami,
    });
  });
  it('役割の 記録：B', () => {
    const r = hashiru(gamen(), kowasu('dk_yaku_rireki', { yaku: '2種', from_date: 'x' }));
    const kami = '役割の 決まりの 変えた 記録を 読めなかったので 紙は 出せません';
    expect(r).toEqual({
      err: '役割の 決まりの 変えた 記録を 読めませんでした。' + TOMARU,
      kami,
      osu: kami,
    });
  });
  it('会社の 締め日：A・B', () => {
    const f = (failed, riyuu) => {
      const c = gamen();
      Object.assign(c, { SHIME_DAME: riyuu, SHIME_KAISHA: true, KAISHA_YOMI: { failed } });
      return mieru(c);
    };
    const a = '会社の 締め日が 読めないので 紙は 出せません' + KAMI_OSU;
    expect(f(1, '会社の 締め日を 読めませんでした（通信）')).toEqual({
      err:
        '会社の 締め日を 読めませんでした（通信）。末日には 倒さず 止めています。' + TOMARU + OSU,
      kami: a,
      osu: a,
    });
    const b = '会社の 締め日が 読めないので 紙は 出せません';
    expect(f(0, '会社の 締め日が 読めません')).toEqual({
      err: '会社の 締め日が 読めません。末日には 倒さず 止めています。' + TOMARU,
      kami: b,
      osu: b,
    });
  });
  it('入りきらない 回（HABA）＝B・訳の 末尾の「。」は 1つ', () => {
    for (const riyuu of [
      '読んだ 日に 入りきらない 給料の 回が あります',
      '読んだ 日に 入りきらない 給料の 回が あります。',
    ]) {
      const c = gamen();
      Object.assign(c, { SHIME_DAME: riyuu, SHIME_HABA: true });
      const kami = '読んだ 日に 入りきらない 給料の 回が 在るので 紙は 出せません';
      expect(mieru(c)).toEqual({
        err: '読んだ 日に 入りきらない 給料の 回が あります。' + TOMARU,
        kami,
        osu: kami,
      });
    }
  });
});
