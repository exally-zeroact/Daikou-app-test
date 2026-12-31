// ============================================================
// ★★見張り：月次集計の 画面の 状態（読み込み中・止まった・出た）★★ 2026-12-27 J9a0
//   前：読み込み中に 細かい 表の 切り替えを 押すと、前の 年の 額が 新しい 年の 名前で 出た。
//       途中で 転ぶと「読み込み中…」の まま。計算の 部品が 無い 時に 電子決済を 押すと 額が 出た。
//   今：2026年（A）を 開き、2025年（B）へ 替えて 見る。B の 止まり方・待ち・転び方を 1つずつ 作る。
//   ★出る 字と 額は この 試験に 手で 書く★（shukei.html から 読まない）。倉庫は 偽物だけ（_kane-kura.js）。
//   HABA・AKI は 作り物の 行では 起こしにくい＝GetsujiAgg.year の 返りの 印だけ 差し替える（他の 止めは 本物の 計算）
//   ★わざと壊して 赤に なった 記録★（2026-12-27・chromium・27本の うち）
//     直す 前の shukei.html＝27本 赤
//     load の .catch の 中身を 外す＝5本／その 読みの 番号（LOAD_NO）を 見ない＝1本
//     読み込み中・会社の 止めを 見ない：売上 3本・距離 3本・電子決済 3本・駐車場代 3本
//     hyouKesu から 駐車場代を 外す＝17本／紙の 札が 読み込み中で 戻らない＝2本／通信の 訳の 枝を 外す＝1本
//     kae の 中で 表も 消す＝10本／売上の 止めを 距離にも 掛ける＝1本・電子決済にも＝1本／CTX.uriageDame を 見ない＝2本
//     部品の 行（KANE_HI_E）を 電子決済の 描きから 外す＝9本
//     駐車場代の 描きから 外す＝ここでは 0本（先に 電子決済の 描きが 止まる）・単体 tome-riyuu.test.js が 1本 赤
//     PDF の 返事で 状態を 見ない＝1本／会社の 訳の 前に 部品の 訳を 下ろさない＝1本
// ============================================================
const { test, expect } = require('@playwright/test');
const { kuraJi } = require('./_kane-kura.js');

test.use({ timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });

const CO = { company_id: '00000000-0000-4000-8000-000000000001', name: '見張り用' };
const YOMI = '読み込み中…';
const SUUJI = ''; // 数字が 出た 時＝前の 字を 残さない（J9b・4つの 札とも J9c）
const BUHIN = '読み込みに失敗しました。通信を確認してください。';
const KAISHA = '会社の読み込みに失敗しました。通信を確認してください。';
const P = '紙を 出せませんでした：もう一度 開いてください';
const TOMARI = '。それまで 月次の 売上・給料・紙は 出しません。';

const shift = (id, hi, o) => ({
  company_id: CO.company_id,
  shift_id: id,
  device_id: 'd1',
  started_at: hi + 'T20:00:00+09:00',
  ended_at: hi + 'T23:00:00+09:00',
  elapsed_sec: 10800,
  excluded: false,
  denshi_uchi_ochi_at: null,
  ...o,
});
const edit = (id, o) => ({
  company_id: CO.company_id,
  shift_id: id,
  toll_yen: 0,
  bridge_yen: 0,
  other_yen: 0,
  expenses: {},
  seikyu_yen: null,
  denshi_uchi_yen: null,
  denshi_uchi_kieta: null,
  uriage_yen: null,
  uriage_at: null,
  ...o,
});
// A＝2026年：30,000−高速 1,000＝29,000・電子 2,222・実車 10.5km・総 21.7km・駐車場 1,111（2件）
// B＝2025年：41,000・電子 3,300・7回・実車 12.0km・総 33.0km・駐車場 770（1件）
const kura = () => ({
  dk_companies: [{ ...CO, status: 'active' }],
  dk_shifts: [
    shift('sB', '2025-12-07', {
      fare_total_yen: 41000,
      trip_count: 7,
      actual_total_m: 12000,
      total_distance_m: 33000,
      denshi_meter_yen: 3300,
    }),
    shift('sA', '2026-12-05', {
      fare_total_yen: 30000,
      trip_count: 5,
      actual_total_m: 10500,
      total_distance_m: 21700,
      denshi_meter_yen: 2222,
    }),
  ],
  dk_shift_edits: [edit('sA', { toll_yen: 1000 }), edit('sB', {})],
  dk_device_labels: [{ company_id: CO.company_id, device_id: 'd1', label: '1号車', sort_order: 1 }],
  dk_employees: [
    {
      company_id: CO.company_id,
      employee_id: 'e1',
      name: '甲',
      role: '2種',
      active: true,
      sort_order: 1,
      pay_rate: null,
      pay_floor: null,
      created_at: '2024-01-01T00:00:00Z',
    },
  ],
  dk_work_hours: ['2025-12-07', '2026-12-05'].map((d) => ({
    company_id: CO.company_id,
    work_date: d,
    employee_id: 'e1',
    device_id: 'd1',
    hours: 3,
  })),
  dk_payroll_settings: [
    {
      company_id: CO.company_id,
      pool_mode: 'others_total',
      deduct_reserve_before_rate: true,
      reserve_pool_rate: 0.05,
      reserve_owner_rate: 0.05,
      period_end_mode: 'thirds',
      roles: { '2種': { rate: 0.3, floor: 1000 } },
      updated_at: '2024-01-01T00:00:00Z',
    },
  ],
  dk_expense_kinds: [
    {
      company_id: CO.company_id,
      kind_id: 'toll',
      label: '高速代',
      sort_order: 1,
      active: true,
      pay_how: 'genkin',
    },
  ],
  dk_meisai_hi_goukei: [
    { date: '2025-12-07', goukei: 0, chusha: 770, chusha_kensuu: 1 },
    { date: '2026-12-05', goukei: 0, chusha: 1111, chusha_kensuu: 2 },
  ],
});
const A_NO_KAZU = /29,000|30,000|2,222|1,111|10\.5|21\.7/;

// 読めない 表（window.__bad）・待たせる／断る（window.__mon）・計算の 止め（window.__tome）を 後から 変えられる 倉庫
function sashikae() {
  const S = window.DKSession;
  for (const na of ['softList', 'rest']) {
    const moto = S[na];
    S[na] = function (s, p, st) {
      const mon = window.__mon;
      const jiko = this;
      const go = () => {
        if (na === 'softList' && (window.__bad || []).includes(String(p).split('?')[0])) {
          st.tried++;
          st.failed++;
          return Promise.resolve([]);
        }
        return moto.call(jiko, s, p, st);
      };
      return mon ? mon.then(go) : go();
    };
  }
  const kaisha = S.myCompanies;
  S.myCompanies = function () {
    return window.__kaisha ? window.__kaisha : kaisha.apply(this, arguments);
  };
  // 門を 閉める（開ける＝__ake・断る＝__kotowaru）。前の 読みの 門は 番号で 残る
  window.__monTachi = [];
  window.__shimeru = () => {
    const m = {};
    window.__mon = new Promise((k, g) => Object.assign(m, { ake: k, kotowaru: g }));
    window.__mon.catch(() => {});
    window.__monTachi.push(m);
  };
}
async function hiraku(page, o = {}) {
  const T = kura();
  if (o.te) o.te(T);
  page.__err = [];
  page.on('pageerror', (e) => page.__err.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+09:00'));
  if (o.mae) await page.addInitScript(o.mae);
  await page.addInitScript(() => {
    let v;
    Object.defineProperty(window, 'GetsujiAgg', {
      configurable: true,
      get: () => v,
      set(x) {
        v = Object.assign({}, x, {
          year(y) {
            if (window.__nageru === 'recalc') throw new Error('boom x');
            const r = x.year.apply(x, arguments);
            const t = (window.__tome || {})[y];
            if (t) Object.assign(r.total, { dame: true }, t);
            return r;
          },
        });
      },
    });
  });
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: kuraJi(T, CO, [CO], []) + ';(' + sashikae.toString() + ')();',
    })
  );
  for (const na of o.nai || []) await page.route('**/js/' + na + '.js*', (r) => r.abort());
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
}

// 画面の 今（4つの 表＝頭と 行の 字）
const ima = async (page) => {
  const { osenai, ...x } = await page.evaluate(() => {
    const el = (id) => document.getElementById(id);
    const ji = (id) => el(id).textContent.trim();
    const hyou = (id) => [ji(id + 'Head'), ji(id + 'Body')];
    return {
      osenai: el('kamiPdf').disabled,
      err: ji('err'),
      msg: ji('msg'),
      kami: ji('kamiMsg'),
      mado: el('kamiMado').children.length,
      takasa: el('kamiMado').style.minHeight,
      nen: ji('yearLabel'),
      uri: hyou('uri'),
      kyori: hyou('kyori'),
      dk: hyou('dk'),
      chusha: hyou('chusha'),
    };
  });
  // ★どの 状態でも★ 紙が 出て いる 時だけ PDF の 釦が 押せる（J9a）
  expect(osenai, '★PDF の 釦★ 紙 ' + x.mado + '枚・' + x.kami).toBe(x.mado === 0);
  return x;
};
const KARA = { uri: ['', ''], kyori: ['', ''], dk: ['', ''], chusha: ['', ''] };
const osu = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const KIRIKAE = [
  '[data-uri="year"]',
  '[data-uri="day"]',
  '[data-uri="month"]',
  '[data-uriwake="kuruma"]',
  '[data-uriwake="zentai"]',
  '[data-kyori="year"]',
  '[data-kyori="day"]',
  '[data-kyori="month"]',
  '#dkSegD',
  '#dkSegM',
];
const KAMI = ['uriM', 'soukouN', 'uriY', 'getsuji'];
async function kamiOsu(page, mite) {
  for (const shu of KAMI) {
    await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
    await mite('紙 ' + shu);
  }
  await page.evaluate(() => {
    const s = document.getElementById('kamiTsuki');
    if (s.options.length) s.value = '6';
    s.dispatchEvent(new Event('change'));
  });
  await mite('月');
}

// ── 4つの 表に 出る 物（B＝2025年・手で 書いた）──
const URI_B = ['年売上', '2025年41,000合計41,000'];
const KYORI_B = ['年回数実車距離総走行距離', '2025年712.0 km33.0 km合計712.0 km33.0 km'];
const DK_ATAMA = '月電子決済メーター手入力';
const DK_B = [DK_ATAMA, '1月2月3月4月5月6月7月8月9月10月11月12月3,3003,300'];
const CHUSHA_B = ['12月の 日件数駐車場代', '12/7(日)1件77012月の 合計1件770'];
// 年ごとの 表に して 4つとも 描かせる
async function kirikaeB(page) {
  for (const s of ['[data-uri="year"]', '[data-kyori="year"]', '#dkSegD', '#dkSegM'])
    await osu(page, s);
}

async function hirakuA(page, o) {
  await hiraku(page, o);
  await expect(page.locator('#kamiMsg')).toHaveText(SUUJI, { timeout: 15000 });
  await expect(page.locator('#kamiMado .gm')).toContainText('29,000 円');
  // A の 額が 4つの 表に 出ている（ここが 空だと 下の「A の 額が 無い」が 空振りに なる）
  const a = await ima(page);
  expect(a.nen).toBe('2026年');
  expect(a.uri[1]).toContain('29,000');
  expect(a.kyori[1]).toContain('21.7 km');
  expect(a.dk[1]).toContain('2,222');
  expect(a.chusha[1]).toContain('1,111');
}
const bE = (page) => osu(page, '#prevY');

// ── ① 止まった 時の 字 と 表 ──
const JIPPI = '実費の 記録が 読めません';
const SHIMEBI = '会社の 締め日を 読めませんでした（通信）';
const SHIMEBI_HYOU = SHIMEBI + '（末日には 倒さず 止めています）';
const URI_DAME =
  '売上の 直しが 読めない 業務が 1件 あります。下の 帯の「入力」で その 日の 車を 開いて 直してください';
const URI_KAMI = '売上の 直しが 読めない 業務が 在るので 紙は 出せません';
const kowareta = (id, hi) => (T) => {
  T.dk_shifts.unshift(
    shift(id, hi, {
      fare_total_yen: 5000,
      trip_count: 1,
      actual_total_m: 2000,
      total_distance_m: 5000,
      denshi_meter_yen: 0,
    })
  );
  T.dk_shift_edits.push(edit(id, { uriage_yen: -1 }));
};
const DERU = { uri: URI_B, kyori: KYORI_B, dk: DK_B, chusha: CHUSHA_B };
const TOME = {
  KANE_HI_E: { nageru: 'recalc', err: BUHIN, kami: BUHIN, hyou: KARA },
  実費: {
    bad: ['dk_shift_edits'],
    err: JIPPI + TOMARI + '「もう一度読む」を 押してください。',
    kami: '実費の 記録が 読めないので 紙は 出せません（「もう一度読む」を 押してください）',
    hyou: { uri: ['', JIPPI], kyori: ['', JIPPI], dk: ['', JIPPI], chusha: CHUSHA_B },
  },
  締め日: {
    bad: ['dk_sales_settings'],
    err:
      SHIMEBI +
      '。末日には 倒さず 止めています。それまで 月次の 売上・給料・紙は 出しません。「もう一度読む」を 押してください。',
    kami: '会社の 締め日が 読めないので 紙は 出せません（「もう一度読む」を 押してください）',
    hyou: {
      uri: ['', SHIMEBI_HYOU],
      kyori: ['', SHIMEBI_HYOU],
      dk: ['', SHIMEBI_HYOU],
      chusha: [CHUSHA_B[0], SHIMEBI_HYOU],
    },
  },
  HABA: {
    tome: { haba: true, riyuu: '読んだ 日に 入りきらない 給料の 回が あります' },
    err: '読んだ 日に 入りきらない 給料の 回が あります' + TOMARI,
    kami: '読んだ 日に 入りきらない 給料の 回が 在るので 紙は 出せません',
    hyou: DERU,
  },
  'URIAGE（この 年の 業務）': {
    te: kowareta('sX', '2025-06-03'),
    err: URI_DAME + TOMARI,
    kami: URI_KAMI,
    // 売上＝訳だけ。距離＝12.0＋2.0・33.0＋5.0・7＋1回（今まで通り 出る）
    hyou: {
      ...DERU,
      uri: ['', URI_DAME],
      kyori: [KYORI_B[0], '2025年814.0 km38.0 km合計814.0 km38.0 km'],
    },
  },
  'URIAGE（前の 年の 12月だけ）': {
    te: kowareta('sX', '2024-12-20'),
    err: URI_DAME + TOMARI,
    kami: URI_KAMI,
    hyou: DERU,
  },
  AKI: {
    tome: { aki: true, riyuu: '2025年6月分の 給料が 締めの 変え方で 無くなっています' },
    err: '2025年6月分の 給料が 締めの 変え方で 無くなっています。給料の 画面の「給料の 設定」→ 明細の 期間の「記録」で 直してください。それまで 月次の 給料・紙は 出しません。',
    kami: '締めの 変え方で 給料の 無い 月が 在るので 紙は 出せません',
    hyou: DERU,
  },
  TSUSHIN: {
    bad: ['dk_payroll_settings'],
    err: '給料の 設定を 読めなかったので 止めました（通信）。「もう一度読む」を 押してください。',
    kami: '給料の 設定を 読めなかったので 紙は 出せません（「もう一度読む」を 押してください）',
    hyou: DERU,
  },
  払い方: {
    tome: { riyuu: '払い方の 設定が 読めません' },
    err: '給料の 払い方の 設定が 読めないので 止めました（払い方の 設定が 読めません）。給料の 画面の「給料の 設定」で 払い方を 選び直してください。',
    kami: '払い方の 設定が 読めないので 紙は 出せません',
    hyou: DERU,
  },
  // 役割の 字は tome-riyuu.spec.js（9aw）が 縛る＝ここは 状態と 表だけ
  YAKU: { yaku: true, hyou: DERU },
};
// B に だけ 効く 止めを 仕込む
const shikomu = (page, t) =>
  page.evaluate(
    ([bad, tome, nageru]) => {
      window.__bad = bad;
      window.__tome = tome ? { 2025: tome } : null;
      window.__nageru = nageru;
    },
    [t.bad || [], t.tome || null, t.nageru || '']
  );
// 細かい 表の 外で 見える 訳＝1つだけ（2026-12-31 J9e4a）
async function ikkai(page, id) {
  for (const x of ['err', 'msg', 'kamiMsg'])
    if (x === id) await expect(page.locator('#' + x), x).toBeVisible();
    else await expect(page.locator('#' + x), x + ' にも 訳が 見える').toBeHidden();
  await expect(page.locator('#motoHyou')).toBeVisible();
}
async function tomaru(page, t, mae) {
  const hazu = { err: t.err, msg: '', kami: t.kami, mado: 0, takasa: '', nen: '2025年' };
  await expect.poll(async () => (await ima(page)).nen, { timeout: 15000 }).toBe('2025年');
  if (t.yaku) {
    const x = await ima(page);
    expect(x.err).not.toBe('');
    expect(x.kami).toMatch(/紙は 出せません/);
    Object.assign(hazu, { err: x.err, kami: x.kami });
  }
  const mite = (hyou) => async (doko) => {
    const x = await ima(page);
    expect(x, doko).toEqual({ ...hazu, ...hyou });
    expect(JSON.stringify(x), doko + '：前の 年の 額').not.toMatch(A_NO_KAZU);
  };
  await mite(KARA)('すぐ');
  await page.waitForTimeout(500);
  await mite(KARA)('0.5秒 後');
  await kamiOsu(page, mite(KARA));
  await kirikaeB(page);
  await mite(t.hyou)('表の 切り替え');
  // 売上の 止めの 時も 押した 切り替えは 色が 変わる
  if (t.kami === URI_KAMI)
    await expect(page.locator('[data-uri="year"]')).toHaveAttribute('aria-current', 'true');
  await kamiOsu(page, mite(t.hyou)); // 紙の 札・月は 表を 消さない
  await ikkai(page, 'err'); // 訳は 上の 1つだけ
  expect(page.__err, mae).toEqual([]);
}
for (const na of Object.keys(TOME)) {
  test('① 止まる：' + na, async ({ page }) => {
    const t = TOME[na];
    if (t.yaku)
      t.te = (T) => {
        // 2025年に だけ 乗る 人の 役割が 決まりに 無い
        T.dk_employees.push({ ...T.dk_employees[0], employee_id: 'e2', name: '乙', role: '丙' });
        T.dk_work_hours[0].employee_id = 'e2';
      };
    // 2025年の 12月は 2026年の 読みにも 入る＝YAKU は A も 止まる ⇒ A の 額は 表の 切り替えで 出して おく
    if (t.yaku) {
      await hiraku(page, { te: t.te });
      await expect.poll(async () => (await ima(page)).nen, { timeout: 15000 }).toBe('2026年');
      for (const s of KIRIKAE) await osu(page, s);
    } else await hirakuA(page, { te: t.te });
    await shikomu(page, t);
    await bE(page);
    await tomaru(page, t, na);
  });
}

// ── ② 部品が 1つ 届かない ⇒ 4つの 表は どこを 押しても 空・訳は #err と 紙の 所だけ ──
for (const nai of ['kane-hi', 'daiko-payroll', 'uriage-agg']) {
  test('② 部品 ' + nai + ' が 無い ⇒ 電子決済を 押しても 額を 出さない', async ({ page }) => {
    await hiraku(page, { nai: [nai] });
    await expect(page.locator('#err')).toHaveText(BUHIN, { timeout: 15000 });
    const hazu = {
      err: BUHIN,
      msg: '',
      kami: BUHIN,
      mado: 0,
      takasa: '',
      nen: '2026年',
      ...KARA,
    };
    expect(await ima(page)).toEqual(hazu);
    for (const s of KIRIKAE) {
      await osu(page, s);
      expect(await ima(page), s).toEqual(hazu);
    }
    await kamiOsu(page, async (doko) => expect(await ima(page), doko).toEqual(hazu));
    await bE(page);
    await expect.poll(() => ima(page)).toEqual({ ...hazu, nen: '2025年' });
  });
}

test('② kane-hi.js が 無く、会社の 返事の 前に 年を 押す ⇒ 会社の 訳が 残る', async ({ page }) => {
  await hiraku(page, {
    nai: ['kane-hi'],
    mae: () => {
      window.__kaisha = new Promise((k, g) => (window.__kaishaKire = g));
    },
  });
  await osu(page, '#prevY');
  expect((await ima(page)).kami).toBe(BUHIN);
  await page.evaluate(() => window.__kaishaKire(new TypeError('Failed to fetch')));
  const wake = ['', KAISHA];
  const hyou = { uri: wake, kyori: wake, dk: wake, chusha: wake };
  await expect
    .poll(() => ima(page))
    .toEqual({ err: KAISHA, msg: '', kami: KAISHA, mado: 0, takasa: '', nen: '2025年', ...hyou });
  for (const s of [...KIRIKAE, '#prevY']) {
    await osu(page, s);
    expect(await ima(page), s).toMatchObject({ err: KAISHA, kami: KAISHA, ...hyou });
  }
});

// ── ③ 読み込み中 ──
async function yomichuu(page) {
  const hazu = { err: '', msg: YOMI, kami: YOMI, mado: 0, takasa: '', nen: '2026年', ...KARA };
  const mite = async (doko) => expect(await ima(page), doko).toEqual(hazu);
  await mite('すぐ');
  for (const s of KIRIKAE) {
    await osu(page, s);
    await mite(s);
  }
  await kamiOsu(page, mite);
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(400);
  await mite('幅を 変えた 後');
}
async function bGaDeru(page) {
  await expect(page.locator('#yearLabel')).toHaveText('2025年', { timeout: 15000 });
  await expect(page.locator('#kamiMsg')).toHaveText(SUUJI);
  await page.locator('#kamiTsuki').selectOption('12'); // 上の kamiOsu が 6月に している
  await expect(page.locator('#kamiMado .gm')).toContainText('41,000 円');
  await kirikaeB(page);
  const x = await ima(page);
  expect(x).toMatchObject({ err: '', msg: '', nen: '2025年', ...DERU });
  expect(x.mado).toBe(1);
}
test('③ 読み込み中＝どこを 押しても 前の 年の 額が 出ない・読めたら その 年が 出る', async ({
  page,
}) => {
  await hirakuA(page);
  await page.evaluate(() => window.__shimeru());
  await bE(page);
  await yomichuu(page);
  await page.evaluate(() => window.__monTachi[0].ake());
  await bGaDeru(page);
  expect(page.__err).toEqual([]);
});
test('③ 止まった 年からの 読み込み中も 同じ', async ({ page }) => {
  await hiraku(page, {
    mae: () => {
      window.__tome = { 2026: { aki: true, riyuu: '見本の 訳' } };
    },
  });
  await expect(page.locator('#yearLabel')).toHaveText('2026年', { timeout: 15000 });
  for (const s of KIRIKAE) await osu(page, s);
  expect((await ima(page)).uri[1]).toContain('29,000'); // 止まっていても 売上は 出る 年（今まで通り）
  await page.evaluate(() => window.__shimeru());
  await bE(page);
  await yomichuu(page);
  await page.evaluate(() => window.__monTachi[0].ake());
  await bGaDeru(page);
});

test('③ 年を 続けて 2回・古い 読みが 後から 転ぶ ⇒ 今の 年は そのまま', async ({ page }) => {
  await hirakuA(page);
  await page.evaluate(() => window.__shimeru());
  await osu(page, '#nextY'); // 2027年＝待たせる
  await page.evaluate(() => (window.__mon = null));
  await osu(page, '#prevY'); // 2026年
  await bE(page); // 2025年
  await bGaDeru(page);
  const mae = await ima(page);
  await page.evaluate(() => window.__monTachi[0].kotowaru(new TypeError('Failed to fetch')));
  await page.waitForTimeout(500);
  expect(await ima(page)).toEqual(mae);
  expect(page.__err).toEqual([]);
});

test('③ PDF を 作っている 間に 年を 変える ⇒ 前の 紙の 字で 上書きしない', async ({ page }) => {
  await hirakuA(page);
  await page.evaluate(() => {
    window.KamiPdf.dasu = () => new Promise((k, g) => Object.assign(window, { __ok: k, __ng: g }));
  });
  for (const na of ['__ok', '__ng']) {
    await page.evaluate(() => (window.__mon = null));
    await page.locator('#kamiPdf').click();
    await expect(page.locator('#kamiMsg')).toHaveText('紙を 作っています…');
    await page.evaluate(() => window.__shimeru());
    await bE(page);
    await page.evaluate((f) => window[f](f === '__ok' ? { mai: 1 } : new Error('boom x')), na);
    await page.waitForTimeout(200);
    expect((await ima(page)).kami, na).toBe(YOMI);
    await page.evaluate(() => window.__monTachi.forEach((m) => m.ake()));
    await expect(page.locator('#kamiMsg')).toHaveText(SUUJI);
  }
});

// ── ④ 途中で 転ぶ ──
// 描く 所の 1つを 転ばせる（空に する のは 通す）
const korobaseru = (page, id) =>
  page.evaluate((i) => {
    const el = document.getElementById(i);
    const moto = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    Object.defineProperty(el, 'innerHTML', {
      configurable: true,
      get() {
        return moto.get.call(this);
      },
      set(v) {
        if (v) throw new Error('boom x');
        moto.set.call(this, v);
      },
    });
  }, id);
const KOROBU = {
  '返事の 頭（.then）': (page) =>
    page.evaluate(() => {
      window.KaishaKikan.yomu = () => {
        throw new Error('boom x');
      };
    }),
  '計算（recalc）': (page) => page.evaluate(() => (window.__nageru = 'recalc')),
  '描く（render）': (page) => korobaseru(page, 'tbody2'),
  '駐車場代（renderChusha）': (page) => korobaseru(page, 'chushaHead'),
  '読みが 断られる（reject）': (page) =>
    page.evaluate(() => {
      window.__shimeru();
      window.__monTachi[0].kotowaru(new TypeError('Failed to fetch'));
    }),
};
for (const na of Object.keys(KOROBU)) {
  test(
    '④ 転ぶ：' + na + ' ⇒ 本当の 訳・額は 無い・読み込み中の まま に しない',
    async ({ page }) => {
      await hirakuA(page);
      await KOROBU[na](page);
      await bE(page);
      const hazu = {
        err: BUHIN,
        msg: '',
        kami: BUHIN,
        mado: 0,
        takasa: '',
        nen: '2025年',
        ...KARA,
      };
      await expect.poll(() => ima(page), { timeout: 15000 }).toEqual(hazu);
      await page.waitForTimeout(500);
      expect(await ima(page)).toEqual(hazu);
      for (const s of KIRIKAE) {
        await osu(page, s);
        expect(await ima(page), s).toEqual(hazu);
      }
      await kamiOsu(page, async (doko) => expect(await ima(page), doko).toEqual(hazu));
      const hoka = await page.evaluate(() =>
        ['tbody', 'tbody2', 'tbody3', 'kpis', 'tsukiSel', 'seikyuShirase']
          .map((id) => document.getElementById(id).innerHTML)
          .join('')
      );
      expect(hoka).toBe('');
      expect(page.__err).toEqual([]);
    }
  );
}
for (const fuda of ['getsuji', 'uriM'])
  test('④ 転ぶ：見せる 所（' + fuda + '）⇒ 訳・表は 残る・次に 押すと 出る', async ({ page }) => {
    await hirakuA(page);
    await osu(page, '#kamiSeg [data-shu="' + fuda + '"]');
    await page.evaluate(() => {
      for (const na of ['getsuji', 'uriageTsuki', 'soukouNen', 'uriageNen']) {
        const moto = window.KamiHyou[na];
        window.KamiHyou[na] = function () {
          if (!window.__naotta) throw new Error('boom x');
          return moto.apply(this, arguments);
        };
      }
    });
    await bE(page);
    await expect(page.locator('#kamiMsg')).toHaveText(P, { timeout: 15000 });
    await kirikaeB(page);
    const hazu = { err: '', msg: '', kami: P, mado: 0, takasa: '', nen: '2025年', ...DERU };
    expect(await ima(page)).toEqual(hazu);
    await kamiOsu(page, async (doko) => expect(await ima(page), doko).toEqual(hazu));
    await page.evaluate(() => (window.__naotta = true));
    await page.locator('#kamiTsuki').selectOption('12'); // 上の kamiOsu が 6月に している
    for (const [shu, ji] of [
      ['uriY', '41,000'],
      ['soukouN', '33.0'],
      ['uriM', '41,000'],
      ['getsuji', '41,000'],
    ]) {
      await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
      await expect(page.locator('#kamiMsg')).toHaveText(SUUJI);
      await expect(page.locator('#kamiMado .gm'), shu).toContainText(ji);
    }
  });
test('④ 古い 控えの kami-hyou.js（gamen が 無い）⇒ 4つの 札とも 訳が 出て 前の 数字を 残さない', async ({
  page,
}) => {
  await hirakuA(page);
  await page.evaluate(() => {
    for (const na of ['getsuji', 'uriageTsuki', 'soukouNen', 'uriageNen']) {
      const g = window.KamiHyou[na];
      window.KamiHyou[na] = function () {
        return g.apply(this, arguments).map((x) => ({ el: x.el, muki: x.muki }));
      };
    }
  });
  await page.locator('#kamiTsuki').selectOption('11');
  await expect(page.locator('#kamiMsg')).toHaveText(BUHIN);
  expect(await ima(page)).toMatchObject({ kami: BUHIN, mado: 0, takasa: '' });
  for (const shu of KAMI) {
    await page.evaluate(() => (document.getElementById('kamiMsg').textContent = '（まだ）'));
    await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
    await expect(page.locator('#kamiMsg'), shu).toHaveText(BUHIN);
    expect(await ima(page), shu).toMatchObject({ kami: BUHIN, mado: 0, takasa: '' });
  }
  expect(page.__err).toEqual([]);
});
test('④ 転ぶ：紙の 札の 色（kamiMiseru の 頭）⇒ 訳が 出る', async ({ page }) => {
  await hirakuA(page);
  await page.evaluate(() => {
    document.getElementById('kamiMonth').getAttribute = () => {
      throw new Error('boom x');
    };
  });
  await bE(page);
  await expect(page.locator('#kamiMsg')).toHaveText(P, { timeout: 15000 });
  await kirikaeB(page);
  expect(await ima(page)).toMatchObject({ err: '', msg: '', mado: 0, nen: '2025年', ...DERU });
});
test('④ 転ぶ：月の 選び（kamiTsukiSel）⇒ 訳が 出る・表は その 年', async ({ page }) => {
  await hirakuA(page);
  await korobaseru(page, 'kamiTsuki');
  await bE(page);
  await expect(page.locator('#kamiMsg')).toHaveText(P, { timeout: 15000 });
  await kirikaeB(page);
  expect(await ima(page)).toEqual({
    err: '',
    msg: '',
    kami: P,
    mado: 0,
    takasa: '',
    nen: '2025年',
    ...DERU,
  });
});

test('④ 20日締めの 会社で 読みが 断られる ⇒ 前の 年の 期間の 字を 残さない', async ({ page }) => {
  await hiraku(page, {
    te: (T) => (T.dk_sales_settings = [{ company_id: CO.company_id, kaisha_shime_hi: 20 }]),
  });
  await expect(page.locator('#kikanNote')).toContainText('2026年＝', { timeout: 15000 });
  await KOROBU['読みが 断られる（reject）'](page);
  await bE(page);
  await expect(page.locator('#kamiMsg')).toHaveText(BUHIN);
  await expect(page.locator('#yearLabel')).toHaveText('2025年');
  await expect(page.locator('#kikanNote')).toBeHidden();
});

// ── ⑤ PDF の 釦と 作って いる 間（J9a） ──
const PDF = '#kamiPdf';
const GM = '#kamiMado .gm';
const TSUKURI = '紙を 作っています…';
const KAWATTA = '紙を 選び直したので 送るのを 止めました（もう一度 押してください）';
const kamiJi = (page) => page.locator('#kamiMsg').textContent();
const kazu = (page) => page.evaluate(() => window.__d.length);
// PDF を 作る 口を 手で 返せる 物に 替える
const nigiru = (page) =>
  page.evaluate(() => {
    window.__d = [];
    window.KamiPdf.dasu = (mai, na, opt) =>
      new Promise((ok, ng) => window.__d.push({ na, mai: [].concat(mai).length, opt, ok, ng }));
  });
const kaesu = (page, i, how) =>
  page.evaluate(
    ([i, how]) => window.__d[i].ok({ mai: 1, missing: [], how }),
    [i, how || 'hiraita']
  );
const dekita = (page, i) => page.evaluate((i) => window.__d[i].opt.dekita(), i);

test('⑤ HTML の 初めは 押せない・紙が 出たら 押せる・4つの 札で 数字の 1つの 箱・釦だけが PDF を 出す', async ({
  page,
}) => {
  const html = await (await page.request.get('/shukei.html')).text();
  expect(html).toMatch(/<button id="kamiPdf" type="button" disabled>PDF<\/button>/);
  await hirakuA(page);
  await nigiru(page);
  const na = [];
  const watashita = (i) =>
    page.evaluate((i) => ({ na: window.__d[i].na, mai: window.__d[i].mai }), i);
  for (const shu of KAMI) {
    await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
    await expect(page.locator(PDF)).toBeEnabled();
    let i = await kazu(page);
    await page.locator(PDF).click();
    expect(await kazu(page), shu).toBe(i + 1);
    const a = await watashita(i);
    await dekita(page, i);
    expect(a.mai, shu).toBeGreaterThan(0);
    na.push(a.na);
    // 画面は 数字の 箱 1つ（J9b・J9c）＝押しても PDF は 出ない。釦を もう一度 押せば 同じ 物
    await expect(page.locator(GM), shu).toHaveCount(1);
    i += 1;
    await page.locator(GM).click();
    expect(await kazu(page), shu).toBe(i);
    await page.locator(PDF).click();
    expect(await watashita(i), shu).toEqual(a);
    await dekita(page, i);
  }
  expect(new Set(na).size, na.join('／')).toBe(4);
});

for (const fuda of KAMI)
  test('⑤ 2度押し＝1枚だけ・作り終えたら 戻る・転んでも 戻る（' + fuda + '）', async ({ page }) => {
    await hirakuA(page);
    await osu(page, '#kamiSeg [data-shu="' + fuda + '"]');
    await nigiru(page);
    await page.evaluate(() => {
      const b = document.getElementById('kamiPdf');
      b.click();
      b.click();
      document.querySelector('#kamiMado .gm').click();
    });
    expect(await kazu(page)).toBe(1);
    await expect(page.locator(PDF)).toBeDisabled();
    expect(await kamiJi(page)).toBe(TSUKURI);
    // 古い 部品（dekita を 呼ばない）＝返事で 戻る
    await kaesu(page, 0);
    await expect(page.locator(PDF)).toBeEnabled();
    expect(await kamiJi(page)).toBe('出しました（1枚）');
    await page.locator(PDF).click();
    await page.evaluate(() => window.__d[1].ng(new Error('boom x')));
    await expect(page.locator(PDF)).toBeEnabled();
    expect(await kamiJi(page)).toBe('出せませんでした：もう一度押してください');
    // 'nai'＝取り直しも 届かない（J9e4d・取り直せる 時は ⑨）
    await page.route('**/js/kami-pdf.js*', (r) => r.abort());
    for (const kowasu of ['sonoba', 'nai']) {
      await page.evaluate((k) => {
        if (k === 'nai') window.KamiPdf = undefined;
        else
          window.KamiPdf.dasu = () => {
            throw new Error('boom x');
          };
        document.getElementById('kamiMsg').textContent = '';
      }, kowasu);
      await page.locator(PDF).click();
      await expect(page.locator(PDF), kowasu).toBeEnabled();
      expect(await kamiJi(page), kowasu).toBe('出せませんでした：もう一度押してください');
    }
    expect(page.__err).toEqual([]);
  });

test('⑤ 作って いる 間に 月・紙を 替える ⇒ 送らない 訳を 言い すぐ 押せる', async ({ page }) => {
  await hirakuA(page);
  await nigiru(page);
  let i = 0;
  for (const [kaeru, ji] of [
    [() => page.locator('#kamiTsuki').selectOption({ index: 1 }), SUUJI],
    [() => osu(page, '#kamiSeg [data-shu="uriM"]'), SUUJI],
  ]) {
    await page.locator(PDF).click();
    const mae = await page.evaluate(() => window.PdfOkuru.kai());
    await kaeru();
    expect(await page.evaluate(() => window.PdfOkuru.kai())).toBeGreaterThan(mae);
    await expect(page.locator(PDF)).toBeEnabled();
    expect(await kamiJi(page)).toBe(ji);
    await kaesu(page, i++, 'kawatta');
    await expect(page.locator('#kamiMsg')).toHaveText(KAWATTA);
    await expect(page.locator(PDF)).toBeEnabled();
  }
});

test('⑤ 替えた 後に 次を 押した ⇒ 前の 返事で 釦も 字も 動かない', async ({ page }) => {
  await hirakuA(page);
  await nigiru(page);
  await page.locator(PDF).click();
  await osu(page, '#kamiSeg [data-shu="uriM"]');
  await page.locator(PDF).click();
  await dekita(page, 0);
  await kaesu(page, 0, 'kawatta');
  await page.waitForTimeout(100);
  await expect(page.locator(PDF)).toBeDisabled();
  expect(await kamiJi(page)).toBe(TSUKURI);
  await kaesu(page, 1);
  await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
  await expect(page.locator(PDF)).toBeEnabled();
  // 共有の 画面を 開いた まま（作り終えた・返事は まだ）もう一度 押す ⇒ 前の 返事で 戻らない
  await page.locator(PDF).click();
  await dekita(page, 2);
  await expect(page.locator(PDF)).toBeEnabled();
  await page.locator(PDF).click();
  await kaesu(page, 2);
  await page.waitForTimeout(100);
  await expect(page.locator(PDF)).toBeDisabled();
  expect(await kamiJi(page)).toBe(TSUKURI);
});

test('⑤ 作って いる 間に 年を 替える ⇒ 読み込み中の まま・釦は 押せない', async ({ page }) => {
  await hirakuA(page);
  await nigiru(page);
  await page.locator(PDF).click();
  await page.evaluate(() => window.__shimeru());
  await bE(page);
  await kaesu(page, 0, 'kawatta');
  await page.waitForTimeout(100);
  expect((await ima(page)).kami).toBe(YOMI);
  await page.evaluate(() => document.getElementById('kamiPdf').click());
  expect(await kazu(page)).toBe(1);
  await page.evaluate(() => window.__monTachi.forEach((m) => m.ake()));
  await expect(page.locator('#kamiMsg')).toHaveText(SUUJI);
  await expect(page.locator(PDF)).toBeEnabled();
});

test('⑤ 月次集計：作って いる 間に 幅が 変わる ⇒ 作り直さない・作っています… の まま', async ({
  page,
}) => {
  await hirakuA(page);
  await nigiru(page);
  await page.locator(PDF).click();
  await page.evaluate(() => (window.__w = document.querySelector('#kamiMado .gm')));
  for (const width of [700, 1280, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.waitForTimeout(400);
    expect(await kamiJi(page)).toBe(TSUKURI);
    expect(await page.evaluate(() => document.querySelector('#kamiMado .gm') === window.__w)).toBe(
      true
    );
    await expect(page.locator(PDF)).toBeDisabled();
  }
  await kaesu(page, 0);
  await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
});

// ★前の 字を 新しい 数字の 上に 残さない★（J9b・tome_9b v3 の 止め）
test('⑤ 月次集計の 字：出しました・出せませんでした・他の 札・止まった 後 ⇒ 描き終えたら 空', async ({
  page,
}) => {
  await hirakuA(page);
  await nigiru(page);
  const tsukiKae = (v) => page.locator('#kamiTsuki').selectOption(v);
  await page.locator(PDF).click();
  await kaesu(page, 0);
  await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
  await tsukiKae('11');
  expect(await kamiJi(page)).toBe(SUUJI);
  await page.locator(PDF).click();
  await page.evaluate(() => window.__d[1].ng(new Error('boom x')));
  await expect(page.locator('#kamiMsg')).toContainText('出せませんでした');
  await tsukiKae('12');
  expect(await kamiJi(page)).toBe(SUUJI);
  // ★札の 数字は その 札の 物だけ★（手で 計算）会社に残る分＝29,000 − 給料 (29,000−1,450)×3割＝8,265 − 積立 1,450 ＝ 19,285
  const GETSUJI = '19,285';
  await expect(page.locator(GM)).toContainText(GETSUJI);
  for (const [shu, ji] of [
    ['uriM', '12/5（土）29,00026,77802,2221,000'],
    ['soukouN', '12月510.521.7'],
    ['uriY', '12月29,00026,77802,2221,000'],
  ]) {
    await page.evaluate(() => (document.getElementById('kamiMsg').textContent = '（前の 字）'));
    await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
    expect(await kamiJi(page), shu).toBe(SUUJI);
    await expect(page.locator(GM), shu).toHaveCount(1);
    await expect(page.locator(GM), shu).toContainText(ji);
    await expect(page.locator(GM), shu).not.toContainText(GETSUJI); // 月次の 数字を 残さない
    await osu(page, '#kamiSeg [data-shu="getsuji"]');
    expect(await kamiJi(page), shu).toBe(SUUJI);
    await expect(page.locator(GM), shu).toHaveCount(1);
    await expect(page.locator(GM), shu).toContainText(GETSUJI);
    await expect(page.locator(GM), shu).not.toContainText(ji);
  }
  await page.evaluate(() => (window.__bad = ['dk_shift_edits']));
  await bE(page);
  await expect(page.locator('#kamiMsg')).toContainText('紙は 出せません');
  await page.evaluate(() => (window.__bad = []));
  await osu(page, '#nextY');
  await expect(page.locator('#kamiMado .gm')).toContainText('29,000 円');
  expect(await kamiJi(page)).toBe(SUUJI);
});

for (const fuda of ['uriM', 'soukouN', 'uriY'])
  test(
    '⑤ 作って いる 間に 画面の 幅が 変わる ⇒ 作っています… の まま・数字も 同じ（' + fuda + '）',
    async ({ page }) => {
      await hirakuA(page);
      await osu(page, '#kamiSeg [data-shu="' + fuda + '"]');
      await nigiru(page);
      await page.locator(PDF).click();
      const mae = await page.evaluate(
        () => (window.__w = document.querySelector('#kamiMado .gm')).textContent
      );
      expect(mae).toMatch(/29,000|21\.7/);
      await page.setViewportSize({ width: 700, height: 390 });
      await page.waitForTimeout(400);
      expect(await kamiJi(page)).toBe(TSUKURI);
      expect(
        await page.evaluate(() => {
          const g = document.querySelector('#kamiMado .gm');
          return [g === window.__w, g.textContent];
        })
      ).toEqual([true, mae]);
      await expect(page.locator(PDF)).toBeDisabled();
      await kaesu(page, 0);
      await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
    }
  );

// ---- 2026-12-31 J9e4a 読めない 時の 訳は 1回だけ・帯の 字は 本当の 事だけ ----
for (const [na, bad, obi] of [
  ['実費', ['dk_shift_edits'], /^いま読めなかった物があります（1件）。$/],
  ['締め日', ['dk_sales_settings'], /^いま読めなかった物があります（\d+件）。$/],
  [
    '会社の 後 ぜんぶ',
    ['dk_shift_edits', 'dk_sales_settings', 'dk_payroll_settings', 'dk_shifts', 'dk_employees'],
    /^いま読めなかった物があります（[2-9]件）。$/,
  ],
])
  for (const width of [280, 390, 1280])
    test('⑥ 訳は 1回だけ・読めたら 戻る：' + na + ' ' + width, async ({ page }) => {
      await hiraku(page);
      await page.setViewportSize({ width, height: 900 });
      const pdf = page.locator('#kamiPdf');
      await expect(pdf).toBeEnabled({ timeout: 15000 });
      const migi = () =>
        page.evaluate(() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect().right;
          return Math.round(r('.kami-ue') - r('#kamiPdf'));
        });
      const mae = await migi();
      await page.evaluate((b) => (window.__bad = b), bad);
      await bE(page);
      await expect(page.locator('#kamiMsg')).toContainText('紙は 出せません');
      await ikkai(page, 'err');
      await expect(page.locator('#dkUnknownBarMsg')).toHaveText(obi);
      await expect(pdf).toBeDisabled();
      expect(await migi(), 'PDF の 釦が 動いた').toBe(mae);
      await page.evaluate(() => (window.__bad = []));
      await page.locator('#dkUnknownBarBtn').click();
      await expect(pdf).toBeEnabled();
      await expect(page.locator('#err')).toBeEmpty();
      await expect(page.locator('#motoHyou')).toBeVisible();
      expect(await page.evaluate(() => document.getElementById('kamiMsg').hidden)).toBe(false);
    });

test('⑥ 年は 読めたのに 紙だけ 転んだ ⇒ 紙の 訳は 隠さない（ただ 1つの 訳）', async ({ page }) => {
  await hiraku(page);
  await expect(page.locator('#kamiPdf')).toBeEnabled({ timeout: 15000 });
  await page.evaluate(() => {
    const k = window.KamiHyou;
    window.__moto = Object.assign({}, k);
    for (const na of Object.keys(k))
      if (typeof k[na] === 'function')
        k[na] = () => {
          throw new Error('boom kami');
        };
  });
  await osu(page, '#kamiSeg [data-shu="uriM"]');
  await expect(page.locator('#kamiMsg')).toHaveText(/./);
  await ikkai(page, 'kamiMsg');
  await page.evaluate(() => Object.assign(window.KamiHyou, window.__moto));
  await osu(page, '#kamiSeg [data-shu="getsuji"]');
  await expect(page.locator('#kamiPdf')).toBeEnabled();
});

// ─── ⑨ 紙を 出す 部品（js/kami-pdf.js）が 届いて いない ⇒ 押した 時に 取り直す（J9e4d・2027-01-01）
//   押す 前の 札の 読みは 必ず 落とす。2回目からの 返しは kaeshi が 決める
const DAME_PDF = '出せませんでした：もう一度押してください';
const NISE = `window.KamiPdf = { dasu: function (mai, na, o) {
  (window.__yobi = window.__yobi || []).push({ mai: mai.length, na: na, kai: o.kai });
  o.dekita(); return Promise.resolve({ how: 'x', mai: mai.length, missing: [] }); } };`;
const js = (r, body) =>
  r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body });
async function hirakuNai(page, kaeshi) {
  const y = []; // 届いた 要求（[0]＝札の 分）
  await page.route('**/js/kami-pdf.js*', (r) => {
    y.push(r.request().url());
    return y.length === 1 ? r.abort() : kaeshi(r, y.length - 1);
  });
  await hirakuA(page);
  expect(await page.evaluate(() => typeof window.KamiPdf)).toBe('undefined');
  expect(y.length).toBe(1);
  await expect(page.locator(PDF)).toBeEnabled();
  return y;
}
const yobi = (page) => page.evaluate(() => window.__yobi || []);

test('⑨ 部品が 届いて いない ⇒ 1回 押せば 取り直して 紙が 出る', async ({ page }) => {
  const y = await hirakuNai(page, async (r) => {
    const h = await r.fetch();
    // 本物の 部品＝呼ばれた 回数だけ 数える
    await js(
      r,
      (await h.text()) +
        ';(function(){var m=KamiPdf.dasu;window.__yobi=[];KamiPdf.dasu=function(a,n){window.__yobi.push(a.length);return m.apply(this,arguments);};})();'
    );
  });
  await page.locator(PDF).click();
  await expect.poll(() => yobi(page)).toEqual([1]);
  await expect(page.locator(PDF)).toBeEnabled({ timeout: 30000 });
  expect(await kamiJi(page)).not.toContain('出せませんでした');
  expect(y.length).toBe(2);
  // 届いた 後は もう 取りに 行かない
  await page.locator(PDF).click();
  await expect.poll(async () => (await yobi(page)).length).toBe(2);
  expect(y.length).toBe(2);
  expect(page.__err).toEqual([]);
});

for (const [na, kaeshi] of [
  ['届かない', (r) => r.abort()],
  ['中身が 空', (r) => js(r, '')],
])
  test('⑨ 取り直しても ' + na + ' ⇒ 訳を 言い 釦が 戻る・押すたび 取り直す', async ({ page }) => {
    const y = await hirakuNai(page, (r, n) => (n < 3 ? kaeshi(r) : js(r, NISE)));
    for (const n of [2, 3]) {
      await page.locator(PDF).click();
      await expect.poll(() => y.length).toBe(n);
      await expect(page.locator('#kamiMsg')).toHaveText(DAME_PDF);
      await expect(page.locator(PDF)).toBeEnabled();
    }
    expect(await yobi(page)).toEqual([]);
    await page.locator(PDF).click();
    await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
    expect((await yobi(page)).length).toBe(1);
    expect(new Set(y).size).toBe(4); // 押すたび 違う 道＝固まった 読みに 相乗り しない
    expect(page.__err).toEqual([]);
  });

test('⑨ 返事が 来ないまま 30秒 ⇒ 訳を 言い 釦が 戻る・押し直すと 新しく 取りに 行く', async ({
  page,
}) => {
  const y = await hirakuNai(page, (r, n) => (n === 1 ? undefined : js(r, NISE)));
  await page.locator(PDF).click();
  await expect.poll(() => y.length).toBe(2);
  expect(await kamiJi(page)).toBe(TSUKURI);
  await expect(page.locator(PDF)).toBeDisabled();
  await page.clock.fastForward(29000);
  await expect(page.locator(PDF)).toBeDisabled();
  await page.clock.fastForward(1500);
  await expect(page.locator('#kamiMsg')).toHaveText(DAME_PDF);
  await expect(page.locator(PDF)).toBeEnabled();
  await page.locator(PDF).click();
  await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
  expect(y.length).toBe(3);
  expect((await yobi(page)).length).toBe(1);
});

test('⑨ 取り直す 間に 紙を 替える ⇒ 前の 紙は 出ない・次に 押した 紙だけ 出る', async ({
  page,
}) => {
  const nigi = [];
  const y = await hirakuNai(page, (r) => void nigi.push(r));
  // 替えて 待つ ⇒ 送らない 訳
  await page.locator(PDF).click();
  await expect.poll(() => nigi.length).toBe(1);
  await osu(page, '#kamiSeg [data-shu="uriM"]');
  await expect(page.locator(PDF)).toBeEnabled();
  await nigi[0].abort();
  await expect(page.locator('#kamiMsg')).toHaveText(KAWATTA);
  // 替えて すぐ 押す ⇒ 1つ目が 後から 届いても 出るのは 2つ目だけ
  await page.locator(PDF).click();
  await expect.poll(() => nigi.length).toBe(2);
  await osu(page, '#kamiSeg [data-shu="getsuji"]');
  await page.locator(PDF).click();
  await expect.poll(() => nigi.length).toBe(3);
  await js(nigi[1], NISE);
  await page.waitForTimeout(200);
  expect(await yobi(page)).toEqual([]);
  await expect(page.locator(PDF)).toBeDisabled();
  expect(await kamiJi(page)).toBe(TSUKURI);
  await js(nigi[2], NISE);
  await expect(page.locator('#kamiMsg')).toHaveText('出しました（1枚）');
  const d = await yobi(page);
  expect(d.length).toBe(1);
  expect(d[0].kai).toBe(await page.evaluate(() => window.PdfOkuru.kai()));
  expect(y.length).toBe(4);
});
