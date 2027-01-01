/* global onBusinessStart, onSend, onIdle, appState */
// ============================================================
// ★業務の 間は 同じ 料金・メーターの 料金表も 同じ 額（料金表 A3a・A3c）★ 2027-01-01
//   本物の 画面で、開き直し・［続ける］・前の 晩を 締めて すぐ 開始・料金設定の 画面を 見る。
//   料金を 取りに行く 口（dk-fare-config）だけ 横取りして 1,300円 → 1,500円 に 変える。本番の 倉庫へは 行かない。
//   細かい 場面は tests/unit/ryokin-gyoumu.test.js・ryokin-tsugi-hyou.test.js。
// ============================================================
/* global Business, FareConfigStore, onMainBtn -- page.evaluate() 内は 画面の app グローバルを 読む */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const ryoukin = (base) => ({
  version: 2,
  base_fare: base,
  base_distance_m: 1000,
  add_fare: 100,
  add_distance_m: 420,
  rounding: 10,
});

// 答えを 変えられる 横取り（kai.base＝今 事務所に 在る 料金）
async function junbi(page, base) {
  const kai = { base };
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.route('**/functions/v1/dk-fare-config**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify({
        ok: true,
        config: ryoukin(kai.base),
        updated_at: '2027-01-01T00:00:00Z',
        updated_by: null,
      }),
    })
  );
  await page.addInitScript(() => {
    // アプリとして 入れた 端末（でないと 業務開始の 釦が 止まる）
    Object.defineProperty(window.navigator, 'standalone', { get: () => true });
    sessionStorage.setItem('sensor_permission_active', '1');
    sessionStorage.setItem('sensorGranted', '1');
    sessionStorage.setItem('dl_just_completed', '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    localStorage.setItem('pwa_banner_dismissed', '1');
    localStorage.setItem('apk_banner_dismissed', '1');
    localStorage.setItem('tutorial_done', '1');
    localStorage.setItem('dk_license_company', 'e2e-kaisha');
    localStorage.setItem('dk_sync_company', 'e2e-kaisha');
    localStorage.setItem('DAIKOME_DEVICE_ID', 'e2e-tanmatsu');
  });
  await page.goto('/index.html', { waitUntil: 'load' });
  await totta(page, base);
  return kai;
}
// 控えが その 料金に なるまで 待つ（起動の 取り直しが 届いた）
async function totta(page, base) {
  await page.waitForFunction(
    (b) =>
      typeof FareConfigStore !== 'undefined' &&
      FareConfigStore.yomuOffline().moto === 'utsushi' &&
      FareConfigStore.yomuOffline().config.base_fare === b,
    base
  );
}
async function hirakinaosu(page, base) {
  await page.reload({ waitUntil: 'load' });
  await totta(page, base);
}
// 業務開始の 釦（Business.start だけでは 画面が businessStart の まま＝代行の 釦が 何も しない）
async function hajimeru(page) {
  await page.evaluate(() => {
    window.blockIfSensorNotGranted = () => false;
    onBusinessStart();
  });
  await expect
    .poll(() => page.evaluate(() => `${Business.getState().active} ${appState}`))
    .toBe('true idle');
}
// 1件 乗る → 初めの 料金。降りるのも 本物の 釦（手作りの 降車は 走行の 控えが 残り 開き直しで「走行中」に 戻る）
async function bin(page) {
  const r = await page.evaluate(() => {
    window.blockIfSensorNotGranted = () => false;
    window.confirm = () => true;
    const mae = Business.getState().trip_count;
    const ima = () => `${appState} ${Meter.getState().running}`;
    const michi = [ima()];
    onMainBtn(); // 代行開始
    const f = Meter.calcFare(0);
    michi.push(ima());
    onSend(); // 確定（支払いの 画面へ）
    michi.push(ima());
    onIdle(); // 次の お客さんへ
    michi.push(ima());
    return {
      f,
      michi,
      fueta: Business.getState().trip_count - mae,
      hikae: localStorage.getItem('daikou_driving_state'),
    };
  });
  expect(r).toEqual({
    f: expect.any(Number),
    michi: ['idle false', 'driving true', 'fare true', 'idle false'],
    fueta: 1,
    hikae: null,
  });
  return r.f;
}
// 料金設定の 画面：［最初の 料金・距離の 表の 1行目］
async function hyou(page, base) {
  await page.evaluate(() => window.showOverlay('fare'));
  const yen = base.toLocaleString('ja-JP') + '円';
  await expect(page.locator('#_fare_yomu .yomu-gyou').first()).toContainText(yen);
  await expect(page.locator('#_fare_kmhyou tr').first()).toContainText(yen);
}

test('1件目 1300 → 開き直し（1500 が 届く）→ 2件目も 1300 → ［続ける］の 後も 1300', async ({
  page,
}) => {
  const kai = await junbi(page, 1300);
  await hajimeru(page);
  expect(await bin(page)).toBe(1300);
  kai.base = 1500;
  await hirakinaosu(page, 1500);
  expect(await bin(page)).toBe(1300);
  await page.evaluate(() => Business.end());
  await hirakinaosu(page, 1500);
  await page.evaluate(() => window.onResumeFromStart());
  expect(await page.evaluate(() => Business.getState().active)).toBe(true);
  expect(await bin(page)).toBe(1300);
});

test('前の 晩を 締めて すぐ 始めた 業務は 1500', async ({ page }) => {
  const kai = await junbi(page, 1300);
  await hajimeru(page);
  expect(await bin(page)).toBe(1300);
  kai.base = 1500;
  await page.evaluate(() => FareConfigStore.torikomu());
  await page.evaluate(() => {
    Business.end();
    Business.start();
  });
  expect(await bin(page)).toBe(1500);
});

test('料金設定の 画面：業務の 外で 1500 が 届く → 1,500円', async ({ page }) => {
  const kai = await junbi(page, 1300);
  kai.base = 1500;
  await hyou(page, 1500);
});

test('料金設定の 画面：1件目 1300 の 後に 1500 が 届いても 1,300円', async ({ page }) => {
  const kai = await junbi(page, 1300);
  await hajimeru(page);
  expect(await bin(page)).toBe(1300);
  kai.base = 1500;
  await page.evaluate(() => window.showOverlay('fare'));
  await totta(page, 1500);
  await hyou(page, 1300);
});

test('料金設定の 画面：代行中に 1500 が 届いても 1,300円・メーターも 1300', async ({ page }) => {
  const kai = await junbi(page, 1300);
  await hajimeru(page);
  expect(
    await page.evaluate(() => {
      onMainBtn();
      return Meter.getState().running;
    })
  ).toBe(true);
  kai.base = 1500;
  await page.evaluate(() => window.showOverlay('fare'));
  await totta(page, 1500);
  await hyou(page, 1300);
  expect(await page.evaluate(() => Meter.calcFare(0))).toBe(1300);
});
