// ★★月次集計＝始めの 部品（js）が 届いて いない 時★★ 2027-01-01 J9e4e
//   数字を 1つも 出さず、訳と「もう一度 読む」を 出す。押すと 画面を 開き直す（js は 開き直さないと 取り直せない）。
//   js/dk-session.js は 本物・偽は *.supabase.co の 返事だけ。額は この 紙に 手で 書いた 額
//   ★わざと壊して 赤に なった 記録★（2027-01-01・chromium・25本の うち）
//     直す 前の 画面＝24本 赤／一覧から CarName を 抜く＝2本 赤／紙の 部品で 釦を 出さない＝2本 赤／
//     確かめずに 開き直す＝4本 赤／鍵の 部品が 無い 時の 止めを 外す＝3本 赤／つなぎ先が 無い 時も ensure() を 呼ぶ＝4本 赤
const { test, expect } = require('@playwright/test');

const CO = '11111111-2222-3333-4444-555555555555';
const A = '読み込みに失敗しました。通信を確認してください。';
const T = 'つながりません。通信を確認して もう一度 押してください';
const YOMI = '読み込み中';
const NAGAI = 1900000000; // 切れて いない 鍵
const GAKU = 'tbody tbody2 tbody3 kpis uriBody kyoriBody dkBody chushaBody kamiMado'.split(' ');
test.use({ timezoneId: 'Asia/Tokyo' });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const kagi = (exp) => ({
  access_token: b64({ alg: 'none' }) + '.' + b64({ sub: 'hito-a' }) + '.x',
  refresh_token: 'r-hito-a',
  expires_at: exp,
});
const shift = (id, hi, yen) => ({
  shift_id: id,
  device_id: 'd1',
  started_at: hi + 'T20:00:00+09:00',
  ended_at: hi + 'T23:00:00+09:00',
  elapsed_sec: 10800,
  fare_total_yen: yen,
  trip_count: 1,
  actual_total_m: 1000,
  total_distance_m: 2000,
});
const HYOU = {
  dk_shifts: [shift('s1', '2025-10-10', 7000), shift('s2', '2026-10-05', 5000)],
  dk_device_labels: [{ device_id: 'd1', label: '1号車', sort_order: 1 }],
};
const R = (page) => page.locator('#yomiNaoshi');
const KOTO = (page) => page.locator('#yomiKoto');

// o.nai＝届かない 部品／o.ikkai＝1回目だけ 届かない／o.exp＝鍵の 期限／o.kaisha＝会社の 返事
async function hiraku(page, o) {
  const S = { gamen: 0, head: 0, kotae: null, err: [] };
  page.on('pageerror', (e) => S.err.push(e.message));
  await page.clock.install({ time: new Date('2026-10-20T12:00:00+09:00') });
  // 鍵は 1回だけ 置く（ログアウトの 後の 画面で 置き直さない）
  await page.addInitScript(
    (k) => {
      if (sessionStorage.getItem('oita')) return;
      sessionStorage.setItem('oita', '1');
      localStorage.setItem('dk_dash_sess', k);
    },
    JSON.stringify(kagi(o.exp || NAGAI))
  );
  await page.route(
    (u) => u.hostname.endsWith('.supabase.co'),
    (r) => {
      const t = new URL(r.request().url()).pathname.split('/').pop();
      const kaisha = o.kaisha || [{ company_id: CO, name: 'A代行' }];
      return r
        .fulfill({
          status: 200,
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
          contentType: 'application/json',
          body: JSON.stringify(t === 'dk_companies' ? kaisha : HYOU[t] || []),
        })
        .catch(() => {});
    }
  );
  await page.route('**/shukei.html*', (r) => {
    if (r.request().method() !== 'HEAD') {
      S.gamen++;
      return r.fallback();
    }
    S.head++;
    return S.kotae ? S.kotae(r) : r.fallback();
  });
  for (const na of o.nai) {
    let n = 0;
    await page.route('**/js/' + na + '.js*', (r) =>
      o.ikkai && ++n > 1 ? r.fallback() : r.abort()
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  return S;
}
async function gakuNashi(page) {
  for (const id of GAKU) await expect(page.locator('#' + id), id).not.toHaveText(/\d/);
}
async function tomaru(page) {
  await expect(page.locator('#err')).toHaveText(A);
  await expect(page.locator('#err')).toBeVisible();
  await expect(R(page)).toBeVisible();
  await expect(R(page)).toBeEnabled();
  await gakuNashi(page);
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(YOMI);
  expect(new URL(page.url()).pathname).toMatch(/\/shukei(\.html)?$/);
}
async function suuji(page, nen, gaku) {
  await expect(page.locator('#yearLabel')).toHaveText(nen + '年');
  await expect(page.locator('#uriBody tr').last()).toHaveText('合計' + gaku);
}

for (const na of [
  'car-name',
  'uriage-agg',
  'daiko-payroll',
  'payroll-period',
  'payroll-daily',
  'kyori-nen',
  'jippi-hozon',
  'getsuji-agg',
  'kane-hi',
  'kami-shukei',
]) {
  test('s1 ' + na + ' が 届かない→訳と 釦・数字 0', async ({ page }) => {
    await hiraku(page, { nai: [na] });
    await tomaru(page);
    if (na === 'car-name')
      for (const id of GAKU) await expect(page.locator('#' + id)).not.toHaveText(/(^|\s)車(\s|$)/);
    await page.locator('#prevY').click();
    await expect(page.locator('#yearLabel')).toHaveText('2025年');
    await tomaru(page);
  });
}

for (const na of ['kami-kumu', 'kami-hyou']) {
  test('s1b ' + na + ' が 届かない→明細の 数字は 残る・釦で 紙が 出る', async ({ page }) => {
    await hiraku(page, { nai: [na], ikkai: true });
    await suuji(page, 2026, '5,000');
    await expect(R(page)).toBeVisible();
    await page.locator('#prevY').click();
    await suuji(page, 2025, '7,000');
    await expect(R(page)).toBeVisible();
    await R(page).click();
    await suuji(page, 2026, '5,000');
    await expect(page.locator('#kamiMado')).toHaveText(/5,000/);
    await expect(R(page)).toBeHidden();
  });
}

for (const [mei, nai, exp] of [
  ['dk-session', 'dk-session', NAGAI],
  ['dk-config・生きた 鍵', 'dk-config', NAGAI],
  ['dk-config・切れた 鍵', 'dk-config', 1000],
]) {
  test('s2 ' + mei + '→訳と 釦・ログインへ 飛ばない', async ({ page }) => {
    const S = await hiraku(page, { nai: [nai], exp });
    await tomaru(page);
    await expect(page.locator('#sub')).toHaveText('');
    await page.clock.runFor(3000);
    await tomaru(page);
    expect(S.err.filter((e) => /DKSession/.test(e))).toHaveLength(0);
  });
}

test('s2 dk-config が 無い→‹ › でも 止まった まま・ログアウトは 効く', async ({ page }) => {
  await hiraku(page, { nai: ['dk-config'] });
  await tomaru(page);
  await page.locator('#prevY').click();
  await expect(page.locator('#yearLabel')).toHaveText('2025年');
  await tomaru(page);
  await page.locator('#nextY').click();
  await expect(page.locator('#yearLabel')).toHaveText('2026年');
  await tomaru(page);
  await page.locator('#btnLogout').click();
  await expect(page).toHaveURL(/\/login(\.html)?$/);
  expect(await page.evaluate(() => localStorage.getItem('dk_dash_sess'))).toBeNull();
});

for (const na of ['kane-hi', 'car-name', 'dk-session', 'dk-config']) {
  test('s3 ' + na + ' が 1回だけ 届かない→押すと 開き直して 数字が 出る', async ({ page }) => {
    const S = await hiraku(page, { nai: [na], ikkai: true });
    await tomaru(page);
    await R(page).click();
    await suuji(page, 2026, '5,000');
    await expect(page.locator('#err')).toBeHidden();
    await expect(R(page)).toBeHidden();
    expect(S.gamen).toBe(2);
  });
}

for (const [mei, kotae] of [
  ['切れて いる', (r) => r.abort()],
  ['500', (r) => r.fulfill({ status: 500, body: '' })],
]) {
  test('s4 つながらない（' + mei + '）→字を 出す・開き直さない・2回目で 開く', async ({ page }) => {
    const S = await hiraku(page, { nai: ['kane-hi'], ikkai: true });
    await tomaru(page);
    S.kotae = kotae;
    await R(page).click();
    await expect(KOTO(page)).toHaveText(T);
    await expect(page.locator('#err')).toHaveText(A);
    expect(S.gamen).toBe(1);
    S.kotae = null;
    await R(page).click();
    await suuji(page, 2026, '5,000');
    expect(S.gamen).toBe(2);
  });
}

test('s4 返事が 10秒 来ない→字を 出す・遅れた 返事では 開き直さない', async ({ page }) => {
  const S = await hiraku(page, { nai: ['kane-hi'], ikkai: true });
  await tomaru(page);
  const mati = [];
  S.kotae = (r) => void mati.push(r);
  const mae = S.head;
  await R(page).click();
  await expect(KOTO(page)).toHaveText('読み込み中…');
  await expect.poll(() => S.head - mae).toBe(1);
  await page.clock.runFor(9000);
  await expect(KOTO(page)).toHaveText('読み込み中…');
  await page.clock.runFor(1500);
  await expect(KOTO(page)).toHaveText(T);
  for (const r of mati) await r.fulfill({ status: 200, body: '' }).catch(() => {});
  await page.waitForTimeout(500); // 遅れた 返事が 着く 間
  expect(S.gamen).toBe(1);
  S.kotae = null;
  await R(page).click();
  await suuji(page, 2026, '5,000');
});

test('s5 2度押し→確かめは 1回', async ({ page }) => {
  const S = await hiraku(page, { nai: ['dk-session'] });
  await tomaru(page);
  S.kotae = () => {};
  const mae = S.head;
  await R(page).evaluate((b) => {
    b.click();
    b.click();
  });
  await expect.poll(() => S.head - mae).toBe(1);
  await page.waitForTimeout(300); // 2本目が 出るなら 出る 間
  expect(S.head - mae).toBe(1);
});

test('s7 会社が 0件＋部品が 無い→会社の 訳の まま・釦は 出ない', async ({ page }) => {
  await hiraku(page, { nai: ['kane-hi'], kaisha: [] });
  await expect(page.locator('#sub')).toHaveText('会社が登録されていません');
  await expect(R(page)).toBeHidden();
  await gakuNashi(page);
});
