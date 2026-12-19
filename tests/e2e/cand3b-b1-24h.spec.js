// ============================================================
// ★CAND3b-B1（12-19 司さん「何日たっても続きから」）★
//   本物の 起動順（loadSettings→checkDrivingRestore→Business.load→_restoreMeterSnapshot）で、
//   25時間前に 落ちた 走行の 控えが 今の 業務の 今の 便の 物なら 走行画面に 戻る。
//   便が 合わない（current_trip が 無い）時は 今まで 通り 消えて 走行画面に ならない。
// ============================================================
/* global Business -- page.evaluate() 内は 画面の app グローバルを 読む */
const { test, expect } = require('@playwright/test');

const H = 60 * 60 * 1000;

async function ochiteHiraku(page, { binAri }) {
  await page.addInitScript(
    ({ H, binAri }) => {
      if (!sessionStorage.getItem('b1_plan')) return;
      sessionStorage.removeItem('b1_plan');
      const now = Date.now();
      const bs = JSON.parse(localStorage.getItem('daikou_business_state'));
      bs.start_time = now - 30 * H;
      if (binAri) bs.current_trip.start_time = now - 26 * H;
      else bs.current_trip = null;
      localStorage.setItem('daikou_business_state', JSON.stringify(bs));
      localStorage.setItem(
        'daikou_driving_state',
        JSON.stringify({
          distance_m: 3000,
          fare_yen: 1850,
          saved_at: now - 25 * H,
          elapsed_sec: 900,
        })
      );
    },
    { H, binAri }
  );
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  await page.evaluate(() => {
    Business.start();
    Business.onTripStart(35, 135, 10);
    Business.save();
    sessionStorage.setItem('b1_plan', '1');
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
}

test('25時間前に 落ちた 便（業務中・便が 合う）は 走行画面に 戻る', async ({ page }) => {
  await ochiteHiraku(page, { binAri: true });
  await expect(page.locator('#screenDriving')).toBeVisible({ timeout: 4000 });
  const d = await page.evaluate(() => Meter.getState().distance_m);
  expect(d).toBe(3000);
  expect(await page.evaluate(() => localStorage.getItem('daikou_driving_state'))).not.toBeNull();
});

test('25時間前で 便が 無い（current_trip null）は 今まで 通り 消える', async ({ page }) => {
  await ochiteHiraku(page, { binAri: false });
  await expect(page.locator('#screenDriving')).toBeHidden({ timeout: 4000 });
  expect(await page.evaluate(() => localStorage.getItem('daikou_driving_state'))).toBeNull();
});
