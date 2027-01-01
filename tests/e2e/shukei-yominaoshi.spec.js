// ============================================================
// ★★見張り：月次集計＝「もう一度読む」で その場で 読み直す★★ 2026-12-31 J9e4b
//   前：会社が 読めないと 開き直すしか 無かった。鍵が 切れて いると 帯の 釦を 何回 押しても 直らなかった。
//   今：帯の 釦と #yomiNaoshi が 同じ 読み直し（鍵 → 会社 → 年）を する。年・月・札は そのまま。
//   ★出る 字は この 試験に 手で 書く★（shukei.html から 読まない）
//   ★わざと壊して 赤に なった 記録★（2027-01-01・chromium・24本の うち）
//     2度押しを 止めない＝1本 赤／別の 人でも 開き直さない＝3本 赤／取り直した 鍵を 使わない＝1本 赤
//     会社の 古い 返事を 捨てない＝2本 赤／会社で 止まって いても 年が 動く＝2本 赤
//     （kagiri の 時計を 消さない＝緑の まま。約束は 1回しか 決まらない＝動きは 同じ）
//   js/dk-session.js は 本物。倉庫は 偽物だけ（通信を 全部 ここで 返す・本物の 倉庫へは 1本も 行かない）
// ============================================================
const { test, expect } = require('@playwright/test');

const CO = '11111111-2222-3333-4444-555555555555';
const CO2 = '66666666-7777-8888-9999-000000000000';
const TSUNAGARAN = 'つながりません。通信を確認してもう一度押してください';
const KAISHA_E = '会社の読み込みに失敗しました。通信を確認してください。';
const BUHIN_E = '読み込みに失敗しました。通信を確認してください。';
const YOMI = '読み込み中…';
test.use({ timezoneId: 'Asia/Tokyo' });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const NAGAI = 1900000000; // 切れて いない 鍵
function kagi(sub, exp, ban) {
  return {
    access_token: b64({ alg: 'none' }) + '.' + b64({ sub, ban: ban || 1 }) + '.x',
    refresh_token: 'r-' + sub,
    expires_at: exp,
  };
}
function shift(id, hi, yen) {
  return {
    shift_id: id,
    device_id: 'd1',
    started_at: hi + 'T20:00:00+09:00',
    ended_at: hi + 'T23:00:00+09:00',
    elapsed_sec: 10800,
    fare_total_yen: yen,
    trip_count: 1,
    actual_total_m: 1000,
    total_distance_m: 2000,
  };
}
const HYOU = {
  dk_shifts: [shift('s1', '2025-10-10', 7000), shift('s2', '2026-10-05', 5000)],
  dk_device_labels: [{ device_id: 'd1', label: '1号車', sort_order: 1 }],
};
const HITOTSU = { status: 200, json: [{ company_id: CO, name: 'A代行' }] };
const DAME = { status: 500, json: { message: 'わざと' } };

// 返事を 止めて おく 箱（hanasu(返事) で 返す）
function tameru() {
  let hanasu;
  const p = new Promise((r) => (hanasu = r));
  return { p, hanasu };
}

async function hiraku(page, o) {
  const S = Object.assign(
    {
      kaisha: [HITOTSU], // 前から 1つずつ 使い、最後の 1つは 残る
      hyou: HYOU,
      ng: new Set(), // 500 を 返す 表
      refresh: [{ status: 500, json: {} }],
      kai: { kaisha: 0, refresh: 0 },
      token: [], // 倉庫の 読みに 付いて きた 鍵
      err: [],
    },
    o || {}
  );
  const tsugi = (a) => Promise.resolve(a.length > 1 ? a.shift() : a[0]);
  const kaesu = (r, x) =>
    r
      .fulfill({
        status: x.status,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        contentType: 'application/json',
        body: JSON.stringify(x.json),
      })
      .catch(() => {}); // 画面が もう 替わって いる
  page.on('pageerror', (e) => S.err.push(e.message));
  await page.clock.install({ time: new Date('2026-10-20T12:00:00+09:00') });
  await page.addInitScript(
    (k) => {
      if (!localStorage.getItem('dk_dash_sess')) localStorage.setItem('dk_dash_sess', k);
    },
    JSON.stringify(kagi('hito-a', NAGAI))
  );
  await page.route(
    (u) => u.hostname.endsWith('.supabase.co'),
    async (r) => {
      const u = new URL(r.request().url());
      if (r.request().method() === 'OPTIONS') return kaesu(r, { status: 200, json: {} });
      if (u.pathname.startsWith('/auth/')) {
        S.kai.refresh++;
        return kaesu(r, await tsugi(S.refresh));
      }
      const t = u.pathname.split('/').pop();
      if (t === 'dk_companies') {
        S.kai.kaisha++;
        return kaesu(r, await tsugi(S.kaisha));
      }
      S.token.push(r.request().headers().authorization);
      if (S.ng.has(t)) return kaesu(r, DAME);
      return kaesu(r, { status: 200, json: S.hyou[t] || [] });
    }
  );
  if (S.kaneHiAbort) await page.route('**/js/kane-hi.js*', (r) => r.abort());
  await page.setViewportSize(S.haba || { width: 1280, height: 900 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  return S;
}

const kagiOku = (page, k) =>
  page.evaluate((x) => localStorage.setItem('dk_dash_sess', x), JSON.stringify(k));
const NAOSHI = (page) => page.locator('#yomiNaoshi');
const KOTO = (page) => page.locator('#yomiKoto');
const OBI = (page) => page.locator('#dkUnknownBar');
const OBI_JI = (page) => page.locator('#dkUnknownBarMsg');
const OBI_BTN = (page) => page.locator('#dkUnknownBarBtn');

// 数字が 出て いて、読み直しの 字も 釦も 残って いない
async function suuji(page, nen, yen) {
  await expect(page.locator('#yearLabel')).toHaveText(nen + '年');
  await expect(page.locator('#uriBody tr').last()).toHaveText('合計' + yen);
  await expect(page.locator('#err')).toBeHidden();
  await expect(page.locator('#msg')).toBeHidden();
  await expect(OBI(page)).toBeHidden();
  await expect(NAOSHI(page)).toBeHidden();
  await expect(KOTO(page)).toBeHidden();
}
async function kaishaDame(page) {
  await expect(page.locator('#err')).toHaveText(KAISHA_E);
  await expect(page.locator('#err')).toBeVisible();
  await expect(NAOSHI(page)).toBeVisible();
  await expect(NAOSHI(page)).toHaveText('もう一度読む');
}
async function obiDeru(page) {
  await expect(OBI(page)).toBeVisible();
  await expect(OBI_JI(page)).toContainText('いま読めなかった物があります');
}

// ---- a 会社が 読めない --------------------------------------------------
test('a 会社が 読めない→釦が 1つ・年は 動かない・押すと 今年の 数字', async ({ page }) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  await expect(page.getByRole('button', { name: 'もう一度読む' })).toHaveCount(1);
  await page.click('#prevY');
  await page.click('#prevY');
  S.kaisha = [HITOTSU];
  await NAOSHI(page).click();
  await suuji(page, 2026, '5,000');
  await expect(page.locator('#sub')).toHaveText('A代行');
  // 会社が 読めた 後は 年が 動く
  await page.click('#prevY');
  await suuji(page, 2025, '7,000');
  expect(S.err).toEqual([]);
});

test('a 返事を 待つ 間に ‹ を 押しても 今年の まま（返事が 来る／1回 失敗して 次で 来る）', async ({
  page,
}) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  const m1 = tameru();
  S.kaisha = [m1.p, HITOTSU];
  await NAOSHI(page).click();
  await expect(KOTO(page)).toHaveText(YOMI);
  await page.click('#prevY');
  m1.hanasu(DAME);
  await expect(KOTO(page)).toBeHidden();
  await kaishaDame(page);
  const m2 = tameru();
  S.kaisha = [m2.p];
  await NAOSHI(page).click();
  await expect(KOTO(page)).toHaveText(YOMI);
  await page.click('#prevY');
  m2.hanasu(HITOTSU);
  await suuji(page, 2026, '5,000');
});

// 倉庫の 返事は 全部 来たが 中身が 足りない＝帯は 出ない・年は 止まる
test('a 帯が 出ない 止まり方→釦が 出る・押すと 数字', async ({ page }) => {
  const kowareta = { ...HYOU, dk_shift_edits: [{ shift_id: 's2', denshi_yen: 0 }] };
  const S = await hiraku(page, { hyou: kowareta });
  await expect(page.locator('#err')).toBeVisible();
  await expect(NAOSHI(page)).toBeVisible();
  await expect(OBI(page)).toBeHidden();
  await NAOSHI(page).click(); // 直って いない＝同じ 訳
  await expect(page.locator('#err')).toBeVisible();
  await expect(NAOSHI(page)).toBeVisible();
  await expect(KOTO(page)).toBeHidden();
  S.hyou = HYOU;
  await NAOSHI(page).click();
  await suuji(page, 2026, '5,000');
});

// ---- b 時間切れの 後の 遅い 返事 ----------------------------------------
test('b 1回目は 時間切れ・2回目で 数字→1回目の 失敗が 後から 来ても 数字の まま', async ({
  page,
}) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  const m = tameru();
  S.kaisha = [m.p, HITOTSU];
  await NAOSHI(page).click();
  await expect.poll(() => S.kai.kaisha).toBe(2);
  await page.clock.fastForward(15100);
  await expect(KOTO(page)).toHaveText(TSUNAGARAN);
  await NAOSHI(page).click();
  await suuji(page, 2026, '5,000');
  const osoi = page.waitForResponse((r) => r.url().includes('dk_companies'));
  m.hanasu(DAME);
  await osoi;
  await page.waitForTimeout(300);
  await suuji(page, 2026, '5,000');
});

// ---- c 鍵が 切れて いる ------------------------------------------------
test('c 鍵が 切れて いる→帯の 釦で 鍵を 1回 取り直して 数字', async ({ page }) => {
  const S = await hiraku(page, { ng: new Set(['dk_meisai_hi_goukei']) });
  await obiDeru(page);
  await expect(NAOSHI(page)).toBeHidden(); // 帯が 在る 時は 帯の 釦だけ
  await expect(page.getByRole('button', { name: 'もう一度読む' })).toHaveCount(1);
  await kagiOku(page, kagi('hito-a', 1000));
  const atarashii = kagi('hito-a', NAGAI, 2);
  S.refresh = [{ status: 200, json: { ...atarashii, expires_in: 3600, token_type: 'bearer' } }];
  S.ng.clear();
  S.token.length = 0;
  await OBI_BTN(page).click();
  await suuji(page, 2026, '5,000');
  expect(S.kai.refresh).toBe(1);
  expect([...new Set(S.token)]).toEqual(['Bearer ' + atarashii.access_token]);
});

test('c 鍵が もう 使えない→ログインへ', async ({ page }) => {
  const S = await hiraku(page, { ng: new Set(['dk_meisai_hi_goukei']) });
  await obiDeru(page);
  await kagiOku(page, kagi('hito-a', 1000));
  S.refresh = [{ status: 400, json: { error: 'invalid_grant' } }];
  await OBI_BTN(page).click();
  await expect(page).toHaveURL(/\/login(\.html)?$/);
});

// ---- d 年・月・札は そのまま --------------------------------------------
test('d 去年・月・札を 選んで から 読めない→押しても 同じ 年・月・札', async ({ page }) => {
  const S = await hiraku(page);
  await suuji(page, 2026, '5,000');
  await page.click('#prevY');
  await suuji(page, 2025, '7,000');
  await page.click('#kamiSeg [data-shu="uriM"]');
  await page.selectOption('#kamiTsuki', '9');
  S.ng.add('dk_meisai_hi_goukei');
  // 同じ 年を 読み直して 止める（‹ › で 行って 戻る）
  await page.click('#prevY');
  await page.click('#nextY');
  await obiDeru(page);
  await expect(page.locator('#yearLabel')).toHaveText('2025年');
  await kagiOku(page, kagi('hito-a', 1000));
  S.refresh = [{ status: 200, json: { ...kagi('hito-a', NAGAI, 2), expires_in: 3600 } }];
  S.ng.clear();
  await OBI_BTN(page).click();
  await suuji(page, 2025, '7,000');
  expect(S.kai.refresh).toBe(1);
  await expect(page.locator('#kamiTsuki')).toHaveValue('9');
  await expect(page.locator('#kamiSeg [data-shu="uriM"]')).toHaveClass(/\bon\b/);
});

// ---- e 別の 人に 替わって いた ------------------------------------------
const FURUI = {
  ...HYOU,
  dk_shift_edits: [
    {
      shift_id: 's2',
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      denshi_yen: 0,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
      seikyu_yen: 1000,
    },
  ],
  dk_meisai_hi_goukei: [{ date: '2026-10-05', goukei: 3000 }],
  dk_meisai_gyoumu_goukei: [{ shift_id: 's2', date: '2026-10-05', goukei: 3000 }],
  dk_sales_settings: [{ company_id: CO, kaisha_shime_hi: 20 }],
};
for (const [na, kaisha] of [
  ['会社 1つ', { status: 200, json: [{ company_id: CO2, name: 'B代行' }] }],
  ['会社 0', { status: 200, json: [] }],
  ['会社が 読めない', DAME],
]) {
  test('e 別の 人（' + na + '）→前の 会社の 物が 1つも 残らない', async ({ page }) => {
    const S = await hiraku(page, { hyou: FURUI });
    await expect(page.locator('#sub')).toHaveText('A代行');
    await expect(page.locator('#seikyuShirase')).toBeVisible(); // 前の 会社の 請求の 知らせ
    await expect(page.locator('#kamiTsuki option').nth(9)).toHaveText('10月（9/21 〜 10/20）'); // 前の 会社の 締め日
    S.ng.add('dk_day_extras');
    await page.click('#prevY');
    await obiDeru(page);
    await kagiOku(page, kagi('hito-b', NAGAI));
    S.ng.clear();
    S.kaisha = [kaisha];
    S.hyou = { dk_shifts: [], dk_device_labels: [] };
    S.token.length = 0;
    await OBI_BTN(page).click();
    if (na === '会社 1つ') await expect(page.locator('#sub')).toHaveText('B代行');
    else if (na === '会社 0')
      await expect(page.locator('#sub')).toHaveText('会社が登録されていません');
    else await kaishaDame(page);
    if (na === '会社 0') await expect(NAOSHI(page)).toBeHidden();
    await page.waitForTimeout(500);
    const ji = await page.evaluate(() => document.querySelector('.wrap').innerText);
    expect(ji).not.toContain('A代行');
    expect(ji).not.toContain('5,000');
    expect(ji).not.toContain('7,000');
    await expect(page.locator('#seikyuShirase')).toBeHidden();
    if (na === '会社 1つ')
      await expect(page.locator('#kamiTsuki option').nth(9)).toHaveText('10月'); // 前の 会社の 締め日を 残さない
    await expect(OBI(page)).toBeHidden();
    // 倉庫へは 新しい 人の 鍵だけで 読む
    for (const t of S.token) expect(t).toBe('Bearer ' + kagi('hito-b', NAGAI).access_token);
  });
}

// ---- f 2度押し・返事が 無い --------------------------------------------
test('f 2度 押しても 鍵の 取り直しは 1回', async ({ page }) => {
  const S = await hiraku(page, { ng: new Set(['dk_meisai_hi_goukei']) });
  await obiDeru(page);
  await kagiOku(page, kagi('hito-a', 1000));
  const m = tameru();
  S.refresh = [m.p];
  S.ng.clear();
  S.token.length = 0;
  await OBI_BTN(page).click();
  await OBI_BTN(page).click();
  await expect(OBI_JI(page)).toHaveText(YOMI);
  m.hanasu({ status: 200, json: { ...kagi('hito-a', NAGAI, 2), expires_in: 3600 } });
  await suuji(page, 2026, '5,000');
  expect(S.kai.refresh).toBe(1);
  // 年の 読みも 1回分だけ（2回分なら 同じ 表の 読みが 2倍に なる）
  const ikkai = S.token.length;
  S.token.length = 0;
  await page.click('#prevY');
  await suuji(page, 2025, '7,000');
  expect(ikkai).toBe(S.token.length);
});

test('f 鍵の 返事が 無い→10秒で 帯に 字（下へ 送って いても 見える）→次は 数字', async ({
  page,
}) => {
  const S = await hiraku(page, {
    ng: new Set(['dk_meisai_hi_goukei']),
    haba: { width: 390, height: 700 },
  });
  await obiDeru(page);
  await kagiOku(page, kagi('hito-a', 1000));
  const m = tameru();
  S.refresh = [m.p];
  await page.evaluate(() => window.scrollTo(0, 400));
  await OBI_BTN(page).click();
  await expect(OBI_JI(page)).toHaveText(YOMI);
  await expect.poll(() => S.kai.refresh).toBe(1);
  await page.clock.fastForward(9000);
  await expect(OBI_JI(page)).toHaveText(YOMI);
  await page.clock.fastForward(1100);
  await expect(OBI_JI(page)).toHaveText(TSUNAGARAN);
  const b = await OBI_JI(page).evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { ue: r.top, hidari: r.left, migi: innerWidth - r.right, shita: innerHeight - r.bottom };
  });
  for (const k of Object.keys(b)) expect(b[k], k).toBeGreaterThanOrEqual(0);
  S.ng.clear();
  m.hanasu({ status: 200, json: { ...kagi('hito-a', NAGAI, 2), expires_in: 3600 } });
  await OBI_BTN(page).click();
  await suuji(page, 2026, '5,000');
});

test('f 鍵の 返事が 無い→10秒で 釦の 下に 字→次は 数字', async ({ page }) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  await kagiOku(page, kagi('hito-a', 1000));
  const m = tameru();
  S.refresh = [m.p];
  await NAOSHI(page).click();
  await expect(KOTO(page)).toHaveText(YOMI);
  await expect.poll(() => S.kai.refresh).toBe(1);
  await page.clock.fastForward(10100);
  await expect(KOTO(page)).toHaveText(TSUNAGARAN);
  await kaishaDame(page); // 他は 押す 前の まま
  S.kaisha = [HITOTSU];
  m.hanasu({ status: 200, json: { ...kagi('hito-a', NAGAI, 2), expires_in: 3600 } });
  await NAOSHI(page).click();
  await suuji(page, 2026, '5,000');
});

test('f 会社の 返事が 1秒で 来た→15秒 過ぎても 数字の 上に 字が 出ない', async ({ page }) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  const m = tameru();
  S.kaisha = [m.p];
  await NAOSHI(page).click();
  await expect.poll(() => S.kai.kaisha).toBe(2);
  await page.clock.fastForward(1000);
  m.hanasu(HITOTSU);
  await suuji(page, 2026, '5,000');
  await page.clock.fastForward(16000);
  await page.waitForTimeout(200);
  await suuji(page, 2026, '5,000');
});

test('f 前の 押しの 時計は 次の 押しに 効かない・遅い 返事は 捨てる・次で 数字', async ({
  page,
}) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  await NAOSHI(page).click(); // 1回目＝すぐ 失敗
  await expect.poll(() => S.kai.kaisha).toBe(2);
  await expect(KOTO(page)).toBeHidden();
  await kaishaDame(page);
  await page.clock.fastForward(8000);
  const m = tameru();
  S.kaisha = [m.p];
  await NAOSHI(page).click(); // 2回目＝待つ
  await expect.poll(() => S.kai.kaisha).toBe(3);
  await page.clock.fastForward(8000); // 1回目から 16秒・2回目から 8秒
  await page.waitForTimeout(200);
  await expect(KOTO(page)).toHaveText(YOMI);
  await page.clock.fastForward(7100); // 2回目から 15秒
  await expect(KOTO(page)).toHaveText(TSUNAGARAN);
  await page.clock.fastForward(5000);
  const osoi = page.waitForResponse((r) => r.url().includes('dk_companies'));
  m.hanasu(HITOTSU); // 20秒で 来た 返事
  await osoi;
  await page.waitForTimeout(300);
  await expect(KOTO(page)).toHaveText(TSUNAGARAN);
  await kaishaDame(page);
  S.kaisha = [HITOTSU];
  await NAOSHI(page).click();
  await suuji(page, 2026, '5,000');
});

// ---- g 釦を 出さない 時 ------------------------------------------------
//   2027-01-01 J9e4e：部品が 無い 時も 釦を 出す（押すと 画面を 開き直す）＝詳しくは shukei-buhin-nashi.spec.js
test('g 会社が 読めない＋計算の 部品が 無い→会社の 訳・釦は 出る', async ({ page }) => {
  await hiraku(page, { kaisha: [DAME], kaneHiAbort: true });
  await expect(page.locator('#err')).toHaveText(KAISHA_E);
  await expect(NAOSHI(page)).toBeVisible();
});

test('g 会社は 読めたが 計算の 部品が 無い→部品の 訳・釦は 出る', async ({ page }) => {
  await hiraku(page, { kaneHiAbort: true });
  await expect(page.locator('#err')).toHaveText(BUHIN_E);
  await expect(NAOSHI(page)).toBeVisible();
});

test('g 釦が 出た 後で 部品が 消えた→押すと 開き直して 数字が 出る', async ({ page }) => {
  const S = await hiraku(page, { kaisha: [DAME] });
  await kaishaDame(page);
  await page.evaluate(() => {
    window.KaneHi = undefined;
  });
  S.kaisha = [HITOTSU];
  await NAOSHI(page).click();
  await suuji(page, 2026, '5,000');
  await expect(NAOSHI(page)).toBeHidden();
  await expect(KOTO(page)).toBeHidden();
  const ji = await page.evaluate(() => document.querySelector('.wrap').innerText);
  expect(ji).not.toContain(YOMI);
  expect(ji).not.toContain(KAISHA_E);
});

for (const [na, json] of [
  ['0', []],
  [
    '2つ',
    [
      { company_id: CO, name: 'A代行' },
      { company_id: CO2, name: 'B代行' },
    ],
  ],
]) {
  test('g 会社が ' + na + '→釦は 出ない', async ({ page }) => {
    await hiraku(page, { kaisha: [{ status: 200, json }] });
    await expect(page.locator('#sub')).toHaveText(
      na === '0' ? '会社が登録されていません' : '会社を選んでください'
    );
    await expect(NAOSHI(page)).toBeHidden();
  });
}

// ---- h 切れない --------------------------------------------------------
for (const [w, h] of [
  [280, 653],
  [390, 844],
  [440, 956],
  [844, 390],
]) {
  test('h ' + w + '×' + h + '：釦と 字が 切れない', async ({ page }) => {
    const S = await hiraku(page, { kaisha: [DAME], haba: { width: w, height: h } });
    await kaishaDame(page);
    S.kaisha = [tameru().p];
    await NAOSHI(page).click();
    await expect.poll(() => S.kai.kaisha).toBe(2);
    await page.clock.fastForward(15100);
    await expect(KOTO(page)).toHaveText(TSUNAGARAN);
    for (const el of [NAOSHI(page), KOTO(page)]) {
      const r = await el.evaluate((e) => {
        const k = e.getBoundingClientRect();
        return {
          hidari: k.left,
          migi: document.documentElement.clientWidth - k.right,
          naka: e.clientWidth - e.scrollWidth,
          takasa: k.height,
        };
      });
      expect(r.hidari).toBeGreaterThanOrEqual(0);
      expect(r.migi).toBeGreaterThanOrEqual(0);
      expect(r.naka).toBeGreaterThanOrEqual(0);
    }
    expect((await NAOSHI(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
  });
}
