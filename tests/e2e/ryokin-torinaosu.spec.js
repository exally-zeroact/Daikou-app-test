// ============================================================
// ★開きっぱなしの 端末の 料金表を 新しくし続ける（料金表 A3b）★ 2027-01-01
//   本物の 画面を 開いた まま、事務所の 料金を 1,300円 → 1,500円 に 変える。
//   見る 物＝裏から 戻る・圏外から 戻る・5分・業務の 途中・料金を 端末に 残せて いない 業務。
//   料金を 取りに行く 口（dk-fare-config）だけ 横取りする。本番の 倉庫へは 行かない。
//   細かい 場面は tests/unit/ryokin-torinaosu.test.js。
// ============================================================
/* global Business, FareConfigStore, onMainBtn, onBusinessEnd -- page.evaluate() 内は 画面の app グローバルを 読む */
const { test, expect } = require('@playwright/test');

test.use({ timezoneId: 'Asia/Tokyo' });

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const ryoukin = (base) => ({
  version: 2,
  base_fare: base,
  base_distance_m: 1000,
  add_fare: 100,
  add_distance_m: 420,
  rounding: 10,
});

// kai.base＝今 事務所に 在る 料金（null＝圏外）・kai.n＝取りに来た 数。時計は 手で 進める
async function junbi(page, base) {
  const kai = { base, n: 0 };
  await page.clock.install({ time: new Date('2027-01-01T21:00:00+09:00') });
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.route('**/functions/v1/dk-fare-config**', (r) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() !== 'POST') return r.fulfill({ status: 200, headers });
    kai.n++;
    if (kai.base == null) return r.abort();
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      headers,
      body: JSON.stringify({
        ok: true,
        config: ryoukin(kai.base),
        updated_at: '2027-01-01T00:00:00Z',
        updated_by: null,
      }),
    });
  });
  await page.addInitScript(() => {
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
  await hiraku(page, () => page.goto('/index.html', { waitUntil: 'load' }), kai);
  return kai;
}
// 開く・開き直す → 起動の 取り直しが 終わるまで 待つ
async function hiraku(page, suru, kai) {
  const mae = kai.n;
  await suru();
  await expect.poll(() => kai.n).toBeGreaterThan(mae);
  if (kai.base != null) await totta(page, kai.base);
}
const hikae = (page) =>
  page.evaluate(() => {
    const v = FareConfigStore.yomuOffline();
    return v.moto === 'utsushi' ? v.config.base_fare : null;
  });
const totta = (page, base) => expect.poll(() => hikae(page)).toBe(base);
// 裏へ 回って 戻る
const modoru = (page) =>
  page.evaluate(() => {
    for (const v of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
const tsunagaru = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));
const noru = (page) =>
  page.evaluate(() => {
    window.blockIfSensorNotGranted = () => false;
    onMainBtn();
    return Meter.calcFare(0);
  });
const oriru = (page) =>
  page.evaluate(() => {
    const c = Business.getCurrentTrip();
    const f = Meter.calcFare(0);
    Meter.stop();
    Business.onTripEnd(1000, f, c && c.start_time);
    Meter.reset();
    localStorage.removeItem('daikou_driving_state');
    // eslint-disable-next-line no-undef
    appState = 'idle';
  });
const bin = async (page) => {
  const f = await noru(page);
  await oriru(page);
  return f;
};
const owaru = (page) =>
  page.evaluate(() => {
    window.confirm = () => true;
    onBusinessEnd();
  });

for (const [na, suru] of [
  ['裏から 戻る', modoru],
  ['圏外から 戻る', tsunagaru],
  ['見えて いる まま 5分', (page) => page.clock.runFor(4 * 60 * 1000)],
])
  test(`開いた まま 1300 → 1500：${na} → 次の 代行 1,500円`, async ({ page }) => {
    const kai = await junbi(page, 1300);
    kai.base = 1500;
    await page.clock.runFor(61 * 1000);
    expect(await hikae(page)).toBe(1300);
    await suru(page);
    await totta(page, 1500);
    await page.evaluate(() => Business.start());
    expect(await bin(page)).toBe(1500);
  });

test('1件目の 後に 変える → 2件目 1,300円・業務終了 → 次の 業務 1,500円', async ({ page }) => {
  const kai = await junbi(page, 1300);
  await page.evaluate(() => Business.start());
  expect(await bin(page)).toBe(1300);
  kai.base = 1500;
  await page.clock.runFor(61 * 1000);
  await modoru(page);
  expect(await bin(page)).toBe(1300);
  await totta(page, 1300); // 代行 1本以上の 業務の 間は 控えも 動かない（A3b v11）
  await owaru(page);
  await totta(page, 1500);
  await page.evaluate(() => Business.start());
  expect(await bin(page)).toBe(1500);
});

// 料金を 端末に 残せて いない 業務：代行中に 5分・圏外から 戻る → 落ちる → 前と 同じ 1,300円 → 業務終了で 1回 取る
for (const na of ['空き無し', '未取得'])
  test(`★${na}★ 代行中は 控えを 動かさない・落ちても 1,300円・業務終了で 取る`, async ({
    page,
  }) => {
    const akiNashi = na === '空き無し';
    const kai = await junbi(page, akiNashi ? 1300 : null);
    await page.evaluate((aki) => {
      if (aki) {
        // 空きを 確かめる 鍵だけ 書けない＝端末の 空きが 32KB 無い
        const moto = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === 'dk_yohaku') throw new DOMException('full', 'QuotaExceededError');
          return moto.call(this, k, v);
        };
      }
      Business.start();
    }, akiNashi);
    expect(await noru(page)).toBe(1300);
    expect(await page.evaluate(() => Business.ryokinNokoru())).toBe(false);
    kai.base = 1500;
    const mae = kai.n;
    await page.clock.runFor(6 * 60 * 1000);
    await tsunagaru(page);
    await modoru(page); // 裏に 回った 時に 走行の 控えが 書かれる
    await page.clock.runFor(1000);
    expect(kai.n).toBe(mae);
    expect(await hikae(page)).toBe(akiNashi ? 1300 : null);

    kai.base = null; // 落ちて、圏外で 開き直す
    await hiraku(page, () => page.reload({ waitUntil: 'load' }), kai);
    expect(await page.evaluate(() => Meter.getState().running)).toBe(true);
    expect(await page.evaluate(() => Meter.calcFare(0))).toBe(1300);
    await oriru(page);
    kai.base = 1500;
    await page.clock.runFor(61 * 1000);
    await owaru(page);
    await totta(page, 1500);
    await page.evaluate(() => Business.start());
    expect(await bin(page)).toBe(1500);
  });
