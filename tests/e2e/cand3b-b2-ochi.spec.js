// ============================================================
// ★CAND3b-B2（12-19 司さん「落ちて 戻した 便は 終わった 時刻を 訊く」）★
//   本物の 起動順（checkDrivingRestore→Business.load→_restoreMeterSnapshot→_ochitaBinWoKiku）。
//   メーターの 控えの 距離が 走行の 控えより 短い（restore が none）時も 窓が 出る（v14 止め1）。
//   窓の 時は #toast に 額を 出さない。確定→［走行に戻る］→窓→［まだ乗せている］→走行画面。
//   額の 正解は 結合の 試験（tests/integration/cand3b-b2-ochi-jikan.test.js）。
// ============================================================
/* global Business */
const { test, expect } = require('@playwright/test');

const M = 60 * 1000;

async function ochiteHiraku(page) {
  await page.addInitScript(
    ({ M }) => {
      if (!sessionStorage.getItem('b2_plan')) return;
      sessionStorage.removeItem('b2_plan');
      const now = Date.now();
      const bs = JSON.parse(localStorage.getItem('daikou_business_state'));
      bs.current_trip.start_time = now - 90 * M;
      localStorage.setItem('daikou_business_state', JSON.stringify(bs));
      localStorage.setItem(
        'daikou_driving_state',
        JSON.stringify({
          distance_m: 3000,
          fare_yen: 1800,
          saved_at: now - 60 * M,
          elapsed_sec: 900,
        })
      );
      // 控えは 距離が 短い＝restore は none
      localStorage.setItem(
        'dk_meter_snapshot',
        JSON.stringify({
          v: 1,
          saved_at: now - 70 * M,
          business_start_time: bs.start_time,
          trip_start_time: bs.current_trip.start_time,
          distance_m: 2000,
          business_distance_m: 2000,
          elapsed_accumulated_sec: 0,
          fare_yen: 1600,
          wait_sec: 0,
          billing_frozen: false,
        })
      );
    },
    { M }
  );
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  await page.evaluate(() => {
    Business.start();
    Business.onTripStart(35, 135, 10);
    Business.save();
    sessionStorage.setItem('b2_plan', '1');
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
}

test('控えが 短くても 窓が 出る・額の 知らせは 出ない・初めは 落ちた 時刻', async ({ page }) => {
  await ochiteHiraku(page);
  await expect(page.locator('#ochiMado')).toBeVisible({ timeout: 4000 });
  const want = await page.evaluate(() => {
    const k = JSON.parse(localStorage.getItem('daikou_ochi'));
    const d = new Date(k.ochita_at + 9 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return { hhmm: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()), d0: k.d0 };
  });
  await expect(page.locator('#ochiMadoJikan')).toHaveValue(want.hhmm);
  expect(want.d0).toBe(3000);
  await expect(page.locator('#ochiMadoKazu')).toContainText('3.00 km');
  expect(await page.locator('#toast').textContent()).not.toContain('¥');
  expect(await page.evaluate(() => window._fukugenNotice || '')).toBe('');
});

test('確定 →［走行に戻る］→ 窓 →［まだ乗せている］→ 走行画面・凍結が 外れる', async ({ page }) => {
  await ochiteHiraku(page);
  await expect(page.locator('#ochiMado')).toBeVisible({ timeout: 4000 });
  await page.locator('#ochiMadoKakutei').click();
  await expect(page.locator('#screenFare')).toBeVisible();
  await expect(page.locator('#ochiMado')).toBeHidden();
  expect(await page.evaluate(() => Meter.getState().billing_frozen)).toBe(true);

  await page.locator('#btnBackPortrait:visible, #btnBackLandscape:visible').first().click();
  await expect(page.locator('#ochiMado')).toBeVisible();
  await expect(page.locator('#screenFare')).toBeVisible();

  await page.locator('#ochiMadoMada').click();
  await expect(page.locator('#ochiMado')).toBeHidden();
  await expect(page.locator('#screenDriving')).toBeVisible();
  const s = await page.evaluate(() => Meter.getState());
  expect(s.billing_frozen).toBe(false);
  expect(s.distance_m).toBeGreaterThanOrEqual(3000);
  expect(await page.evaluate(() => localStorage.getItem('daikou_ochi'))).toBeNull();
});
