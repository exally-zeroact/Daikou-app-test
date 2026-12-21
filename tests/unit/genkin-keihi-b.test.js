// ============================================================
// GENKIN-KEIHI B 2026-12-22（計算と 止めの 字・紙＝reports/daikome_genkin_keihi_v7B.md）
//   司さん 12-21「ETC・橋代は 売上から 引くが 現金からは 引かない」
//   現金＝メーター合計 − 請求書 − 電子決済 − 「その場で 現金（pay_how='genkin'）」の 経費
//   後払い（'atobarai'・表に 無い 鍵）の 経費は 現金から 引かない。給料・売上・経費は 1円も 変えない。
//   払い方が 読めない（表が 読めない・pay_how が genkin/atobarai 以外）⇒ 月を 止める（0円に 倒さない）
//   期待値は 全部 手の 数。
// ============================================================
const fs = require('fs');
const path = require('path');
const U = require('../../js/uriage-agg.js');
const D = require('../../js/payroll-daily.js');
const G = require('../../js/getsuji-agg.js');
require('../../js/payroll-period.js');
const K = require('../../js/kane-hi.js');

const ROOT = path.resolve(__dirname, '..', '..');
const yomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

const SET = { period_end_mode: 'thirds', period_start_day: 1 };
const KIND = (id, how) => ({ company_id: 'c1', kind_id: id, label: id, pay_how: how });
const ATO3 = [KIND('toll', 'atobarai'), KIND('bridge', 'atobarai'), KIND('other', 'atobarai')];
const GEN3 = [KIND('toll', 'genkin'), KIND('bridge', 'genkin'), KIND('other', 'genkin')];

// ★本番 12-07 の 形★：メーター 26,300・経費 2,220（高速代）・請求書＋電子決済 24,700
const HI = '2026-12-07';
function raw1207(kinds, extra) {
  return Object.assign(
    {
      payrollSettings: SET,
      shifts: [
        {
          shift_id: 's1',
          device_id: 'A',
          started_at: '2026-12-07T20:00:00+09:00',
          ended_at: '2026-12-08T02:00:00+09:00',
          fare_total_yen: 26300,
        },
      ],
      edits: [{ shift_id: 's1', toll_yen: 2220, bridge_yen: 0, other_yen: 0 }],
      expenseKinds: kinds,
    },
    extra || {}
  );
}
const PAYS = [{ pay_date: HI, invoice_yen: 20000, denshi_yen: 4700 }];
const kikan12 = () => {
  const out = [];
  for (let d = 1; d <= 31; d++) out.push('2026-12-' + String(d).padStart(2, '0'));
  return out;
};

describe('UriageAgg.genkinKeihiOf（その場で 現金の 経費）', () => {
  it('genkin の 種類だけ 足す・表に 無い 鍵＝後払い', () => {
    const ph = { toll: 'atobarai', bridge: 'genkin', p1: 'genkin' };
    const e = { toll_yen: 1000, bridge_yen: 300, other_yen: 50, expenses: { p1: 700, p2: 9 } };
    // bridge 300 ＋ p1 700（other・p2 は 表に 無い＝後払い）
    expect(U.genkinKeihiOf(e, ph)).toBe(1000);
  });
  it('toll 後払い ＋ 新しい 鍵 genkin の 混ぜ', () => {
    const ph = { toll: 'atobarai', bridge: 'atobarai', other: 'atobarai', kabc: 'genkin' };
    expect(U.genkinKeihiOf({ toll_yen: 2220, expenses: { kabc: 500 } }, ph)).toBe(500);
  });
  it('expenses.toll と toll_yen が 両方 在っても 1回だけ（deductOf と 同じ）', () => {
    const ph = { toll: 'genkin' };
    const e = { toll_yen: 1200, expenses: { toll: 1200 } };
    expect(U.genkinKeihiOf(e, ph)).toBe(1200);
    expect(U.deductOf(e)).toBe(1200);
  });
  it('表に 在る 行の pay_how が 読めない（null・無い・字が 違う）⇒ null', () => {
    expect(U.genkinKeihiOf({ toll_yen: 100 }, { toll: null })).toBeNull();
    expect(U.genkinKeihiOf({ toll_yen: 100 }, { toll: undefined })).toBeNull();
    expect(U.genkinKeihiOf({ toll_yen: 100 }, { toll: 'cash' })).toBeNull();
    // 額が 0 の 鍵でも 読めない 行は 止める
    expect(U.genkinKeihiOf({ toll_yen: 0 }, { toll: null })).toBeNull();
  });
  it('payHow が 形で ない ⇒ null（0円に 倒さない）', () => {
    expect(U.genkinKeihiOf({ toll_yen: 100 }, null)).toBeNull();
    expect(U.genkinKeihiOf({ toll_yen: 100 }, undefined)).toBeNull();
  });
  it('空の 表＝全部 後払い＝0', () => {
    expect(U.genkinKeihiOf({ toll_yen: 100, expenses: { x: 5 } }, {})).toBe(0);
  });
});

describe('PayrollDaily.buildCtx（payHow・genkinDame・c.genkinKeihi）', () => {
  it('expenseKinds が 配列で ない（undefined・null）⇒ genkinDame', () => {
    expect(D.buildCtx(raw1207(undefined)).genkinDame).toBe(true);
    expect(D.buildCtx(raw1207(null)).genkinDame).toBe(true);
    expect(D.buildCtx(raw1207([])).genkinDame).toBe(false);
  });
  it('消した 行・使わない 行の 払い方も 使う', () => {
    const k = [Object.assign(KIND('toll', 'genkin'), { active: false, deleted_at: '2026-12-01' })];
    const c = D.buildCtx(raw1207(k));
    expect(c.genkinDame).toBe(false);
    expect(c.byDate[HI].A.genkinKeihi).toBe(2220);
  });
  it('pay_how null の 行＝genkinDame', () => {
    expect(D.buildCtx(raw1207([KIND('toll', null)])).genkinDame).toBe(true);
  });
  it('手で 入れた 日も 積む（メーターの 日と 同じ 引き方）', () => {
    const c = D.buildCtx({
      payrollSettings: SET,
      expenseKinds: [KIND('bridge', 'genkin')],
      manualDays: [
        { device_id: 'M', work_date: HI, sales_yen: 9000, toll_yen: 400, bridge_yen: 300 },
      ],
    });
    expect(c.byDate[HI].M.expense).toBe(700);
    expect(c.byDate[HI].M.genkinKeihi).toBe(300);
  });
});

describe('★本番 12-07＝現金 26,300・経費 2,220★（後払い 1,600／genkin −620・売上 24,080 不変）', () => {
  it('後払い（初め）＝現金 1,600（−620 は 誤り）', () => {
    const m = G.month(2026, 12, D.buildCtx(raw1207(ATO3)), PAYS);
    expect(m.dame).toBeFalsy();
    expect(m.salesTotal).toBe(24080);
    expect(m.expense).toBe(2220);
    expect(m.genkinKeihi).toBe(0);
    expect(m.cash).toBe(1600);
  });
  it('種類の 表が 空（行 無し）＝全部 後払い＝1,600', () => {
    expect(G.month(2026, 12, D.buildCtx(raw1207([])), PAYS).cash).toBe(1600);
  });
  it('その場で 現金＝−620・売上・経費・給料・会社に 残る分は 同じ', () => {
    const a = G.month(2026, 12, D.buildCtx(raw1207(ATO3)), PAYS);
    const g = G.month(2026, 12, D.buildCtx(raw1207(GEN3)), PAYS);
    expect(g.cash).toBe(-620);
    expect(g.genkinKeihi).toBe(2220);
    ['salesTotal', 'expense', 'payTotal', 'ownerShare', 'reserve', 'tax', 'unpaid'].forEach((k) =>
      expect(g[k], k).toBe(a[k])
    );
  });
  it('日ごと（uriageHi）も 同じ 数（7日＝7番目の 箱）', () => {
    const kd = kikan12();
    const a = K.uriageHi({
      pays: PAYS,
      kikanDates: kd,
      byDate: D.buildCtx(raw1207(ATO3)).byDate,
      genkinDame: false,
    });
    const g = K.uriageHi({
      pays: PAYS,
      kikanDates: kd,
      byDate: D.buildCtx(raw1207(GEN3)).byDate,
      genkinDame: false,
    });
    expect(a[7]).toEqual({ uriage: 24080, keihi: 2220, seikyu: 20000, denshi: 4700, genkin: 1600 });
    expect(g[7]).toEqual({ uriage: 24080, keihi: 2220, seikyu: 20000, denshi: 4700, genkin: -620 });
  });
  it('年の 合計にも 積む', () => {
    const y = G.year(2026, D.buildCtx(raw1207(GEN3)), PAYS);
    expect(y.total.cash).toBe(-620);
    expect(y.total.genkinKeihi).toBe(2220);
    expect(y.total.genkin).toBeFalsy();
  });
});

describe('読めない ⇒ 止める（salesTotal は 変えない）', () => {
  it('pay_how null の 行＝month dame・genkin・訳', () => {
    const m = G.month(2026, 12, D.buildCtx(raw1207([KIND('toll', null)])), PAYS);
    expect(m.dame).toBe(true);
    expect(m.genkin).toBe(true);
    expect(m.riyuu).toBe('経費の 種類の 記録が 読めません');
    expect(m.salesTotal).toBe(24080);
    expect(m.payTotal).toBe(0);
  });
  it('表が 読めない（null）＝month dame・year total.genkin', () => {
    const c = D.buildCtx(raw1207(null));
    expect(G.month(2026, 12, c, PAYS).genkin).toBe(true);
    const y = G.year(2026, c, PAYS);
    expect(y.total.dame).toBe(true);
    expect(y.total.genkin).toBe(true);
  });
  it('uriageHi：genkinDame を 渡さない（boolean で ない）＝throw・true＝throw', () => {
    const o = { pays: [], kikanDates: kikan12(), byDate: {} };
    expect(() => K.uriageHi(o)).toThrow(/genkinDame/);
    expect(() => K.uriageHi(Object.assign({ genkinDame: 0 }, o))).toThrow(/genkinDame/);
    expect(() => K.uriageHi(Object.assign({ genkinDame: true }, o))).toThrow(/経費の 種類/);
    expect(K.uriageHi(Object.assign({ genkinDame: false }, o))).toEqual({});
  });
  it('前の 止め（会社の 締め日・幅）と 重なる 月＝前の 字と 印の まま', () => {
    const c = D.buildCtx(raw1207(null));
    const k = G.month(2026, 12, c, PAYS, { dame: true, riyuu: '会社の 締め日が 読めません' });
    expect([k.dame, k.kaishaShime, k.genkin, k.riyuu]).toEqual([
      true,
      true,
      undefined,
      '会社の 締め日が 読めません',
    ]);
    const h = G.month(2026, 12, c, PAYS, { hi: null, kara: '2026-12-05', made: '2026-12-31' });
    expect([h.dame, h.haba, h.genkin]).toEqual([true, true, undefined]);
    expect(h.riyuu).toContain('入りきらない');
  });
  it('締めの 形が 読めない 月と 重なる＝前の 字', () => {
    const c = D.buildCtx(raw1207(null, { payrollSettings: { yomenai: true } }));
    const m = G.month(2026, 12, c, PAYS);
    expect(m.dame).toBe(true);
    expect(m.genkin).toBeUndefined();
  });
});

describe('紙と 画面の 説明の 字', () => {
  it('kami-hyou 月次集計の 紙（103-105）と 売上表（399）', () => {
    const kh = yomu('js/kami-hyou.js');
    expect(kh).toContain('メーターの 合計 − 請求書 − 電子決済 − その場で現金の経費</td>');
    expect(kh).toContain('現金 ＝ メーターの 合計 − 請求書 − 電子決済 − その場で現金の経費');
    expect(kh).not.toMatch(/売上 − 請求書 − 電子決済<\/td>/);
  });
  it('shukei の 注', () => {
    // prettier が 行を 折るので 空白を 1つに 寄せて 見る
    expect(yomu('shukei.html').replace(/\s+/g, ' ')).toContain(
      '<b>現金</b>＝メーターの合計 − 請求書 − 電子決済 − その場で現金の経費（会社が後払いの経費は引きません）。'
    );
  });
});

// ── shukei.html の 繋ぎ（①読めない＝帯あり・②払い方だけ 読めない＝帯なし）──
const sk = yomu('shukei.html');
function kiriDasu(src, na) {
  const a = src.indexOf('function ' + na + '(');
  const b = src.indexOf('\n        }\n', a);
  expect(a, na).toBeGreaterThan(0);
  return src.slice(a, b + 11);
}
function skFuncs(st) {
  const src = ['kindsYomenai', 'yomenaiNa', 'jippiDameBun', 'jippiKamiBun']
    .map((n) => kiriDasu(sk, n))
    .join('\n');
  // eslint-disable-next-line no-new-func
  return new Function(
    'JIPPI_YOMI',
    'TEIRE_YOMI',
    'KINDS_YOMI',
    'RAW',
    'KINDS_GENKIN_DAME',
    'METER',
    'DENSHI',
    src + '\nreturn { yomenaiNa, jippiDameBun, jippiKamiBun };'
  )(
    st.jippi || { failed: 0 },
    st.teire || { failed: 0 },
    st.kinds || { failed: 0 },
    { expenseKinds: 'ek' in st ? st.ek : [] },
    !!st.gd,
    {},
    {}
  );
}
describe('shukei.html：経費の 種類の 止め', () => {
  it('① 読めない（failed・配列で ない）＝「経費の 種類」・「もう一度読む」', () => {
    const f = skFuncs({ kinds: { failed: 1 }, ek: null });
    expect(f.yomenaiNa()).toBe('経費の 種類');
    expect(f.jippiDameBun()).toBe('経費の 種類の 記録が 読めません');
    expect(f.jippiKamiBun()).toContain('経費の 種類の 記録が 読めないので 紙は 出せません');
    expect(f.jippiKamiBun()).toContain('もう一度読む');
  });
  it('② だけ（読めたが 払い方が 読めない）＝止めの 字・「もう一度読む」は 無し', () => {
    const f = skFuncs({ gd: true });
    expect(f.yomenaiNa()).toBe('経費の 種類');
    expect(f.jippiDameBun()).toBe('経費の 種類の 記録が 読めません');
    expect(f.jippiKamiBun()).toBe('経費の 種類の 記録が 読めないので 紙は 出せません');
  });
  it('順＝実費 → 手で 入れた 日 → 経費の 種類', () => {
    expect(skFuncs({ jippi: { failed: 1 }, ek: null }).yomenaiNa()).toBe('実費');
    expect(skFuncs({ teire: { failed: 1 }, ek: null }).yomenaiNa()).toBe('手で 入れた 日');
    expect(skFuncs({}).yomenaiNa()).toBe('勤務・売上・給料の もと');
  });
  it('① SHIME_JIPPI に 配列で ない 時・読みを 帯（LOAD）に 足す・RAW.expenseKinds＝RAW.kinds', () => {
    expect(sk).toMatch(
      /KYOTSU_YOMI\.failed > 0 \|\|\n\s+!Array\.isArray\(RAW\.expenseKinds\) \|\|/
    );
    expect(sk).toContain('RAW.expenseKinds = RAW.kinds;');
    expect(sk).toMatch(
      /LOAD\.tried \+= KINDS_YOMI\.tried;\n\s+LOAD\.failed \+= KINDS_YOMI\.failed;/
    );
    // 会社で 絞った 読み（別の 会社の 行を 数えない）
    expect(sk).toContain("kaishaDake('dk_expense_kinds?select=*&order=sort_order.asc&limit=200')");
  });
  it('② YR.total.genkin ⇒ 印・SHIME_JIPPI・字／印は 計算の たびに 下ろす', () => {
    const r = sk.slice(sk.indexOf('function recalc()'));
    const i0 = r.indexOf('KINDS_GENKIN_DAME = false;');
    const i1 = r.indexOf('if (YR && YR.total && YR.total.genkin) {');
    const i2 = r.indexOf('if (YR && YR.total && YR.total.dame) {');
    expect(i0).toBeGreaterThan(0);
    expect(i1).toBeGreaterThan(i0);
    expect(i2).toBeGreaterThan(i1);
    const b = r.slice(i1, i2);
    expect(b).toContain('KINDS_GENKIN_DAME = true;');
    expect(b).toContain('SHIME_JIPPI = true;');
    expect(b).toContain("SHIME_DAME = '経費の 種類の 記録が 読めません';");
    expect(b).toContain('YR = null;');
  });
});

// ── uriage.html の 繋ぎ ──
const ur = yomu('uriage.html');
describe('uriage.html：お金の 分の 種類（KINDS_YOMI）', () => {
  it('専用の 数えで 会社に 絞って 読む・失敗＝null・帯に 足す', () => {
    expect(ur).toMatch(
      /\(KINDS_YOMI = \{ tried: 0, failed: 0 \}\),\n\s+\(KINDS_KANE = null\),\n\s+DKSession\.softList\(\n\s+SESS,\n\s+kaishaDake\('dk_expense_kinds\?select=\*&order=sort_order\.asc&limit=200'\),\n\s+KINDS_YOMI\n/
    );
    expect(ur).toContain(
      'KINDS_KANE = KINDS_YOMI.failed > 0 || !Array.isArray(res[8]) ? null : res[8];'
    );
    expect(ur).toMatch(/ld\.tried \+= KINDS_YOMI\.tried;\n\s+ld\.failed \+= KINDS_YOMI\.failed;/);
  });
  it('読めない＝uriageHi の 前に K.dame=shurui・buildCtx に expenseKinds・uriageHi に genkinDame', () => {
    const k = kiriDasu(ur, 'kaneKeisan');
    const i0 = k.indexOf("else if (!Array.isArray(KINDS_KANE)) K.dame = 'shurui';");
    const i1 = k.indexOf('expenseKinds: KINDS_KANE,');
    const i2 = k.indexOf("if (!K.dame && CTX.genkinDame) K.dame = 'shurui';");
    const i3 = k.indexOf('KaneHi.uriageHi({');
    expect(i0).toBeGreaterThan(0);
    expect(i1).toBeGreaterThan(i0);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
    expect(k.slice(i3)).toContain('genkinDame: CTX.genkinDame,');
  });
  it('紙の 字', () => {
    // eslint-disable-next-line no-new-func
    const f = new Function(kiriDasu(ur, 'kaneDameJi') + '\nreturn kaneDameJi;')();
    expect(f('shurui')).toBe('経費の 種類の 記録が 読めないので 紙は 出せません');
  });
});
