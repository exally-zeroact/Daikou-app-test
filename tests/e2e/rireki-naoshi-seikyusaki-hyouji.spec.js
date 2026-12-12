// ============================================================
// ★履歴から 直して 請求書の 会社を 選んだら、履歴の 行に「請求書: 会社名」が 出る★ 2026-12-12（N1）
//
//   司さん 12-06「メーター機の 履歴の ところやけど 請求を 押して 宛先も 選んで 確定しても
//   宛先が 表示されてない（請求書アプリには 反映されてる）」
//   ＝履歴 → 代行の 行を 押す → 請求書［選ぶ］→ 会社 →［この内容で直す］→ 履歴の 行の 字、を
//     画面の 釦を 押して 見る（K6 の 単体 tests/unit/trip-edit-seikyusaki-k6.test.js は 画面を 通らない）。
//   わざと壊す：index-src/3700.js の「請求書: 」の 字を 出す 所を 外す ⇒ 赤
// ============================================================
const { test, expect } = require('@playwright/test');

test.use({ timezoneId: 'Asia/Tokyo' });

const KAISHI = Date.parse('2026-12-06T20:00:00+09:00');
const T1 = Date.parse('2026-12-06T22:00:00+09:00');
const IMA = Date.parse('2026-12-06T22:10:00+09:00');
const KAISHA = { customer_id: '901', name: '験模工業株式会社', active: true };

test('履歴から 直して 選んだ 請求書の 会社が 履歴の 行に 出る', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.clock.setFixedTime(new Date(IMA));
  await page.addInitScript(
    (x) => {
      localStorage.setItem('tutorial_done', '1');
      localStorage.setItem('daikome_training_consent', 'declined');
      localStorage.setItem('dk_customers_cache', JSON.stringify([x.kaisha]));
      const ride = {
        trip_key: x.t1,
        start_time: x.t1,
        end_time: x.t1 + 60000,
        time: '22:01',
        distance_m: 10,
        fare: 1300,
        meter_fare: 1300,
        extras: [],
        discounts: [],
        customer_id: null,
        customer_name: null,
      };
      localStorage.setItem(
        'daikou_history_' + new Date(x.kaishi).toDateString(),
        JSON.stringify([ride])
      );
      const trip = {
        start_time: x.t1,
        end_time: x.t1 + 60000,
        distance_m: 10,
        fare_yen: 1300,
        payment_type: 'cash',
        customer_id: null,
      };
      localStorage.setItem(
        'daikou_business_state',
        JSON.stringify({
          active: true,
          ended: false,
          start_time: x.kaishi,
          trips: [trip],
          fare_total_yen: 1300,
          trip_count: 1,
        })
      );
      localStorage.setItem('daikou_business_history', JSON.stringify([]));
    },
    { kaisha: KAISHA, t1: T1, kaishi: KAISHI }
  );
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    if (typeof window.showOverlay === 'function') window.showOverlay('history');
    if (typeof window._hist_render === 'function') window._hist_render();
  });

  const ov = page.locator('#overlayHistory');
  await expect(ov.locator('.ride-item.tappable')).toHaveCount(1);
  await ov.locator('.ride-item.tappable').first().click();
  await expect(page.locator('#tripEditOverlay')).toHaveClass(/show/);

  // 請求書［選ぶ］→ 会社を 押す
  await page.locator('#tripEditOverlay [onclick="_te_pick(\'customer\')"]').click();
  await page.locator('#tePickItems .modal-item', { hasText: KAISHA.name }).click();
  await expect(page.locator('#teCustomer')).toContainText(KAISHA.name);

  //［この内容で直す］
  await page.locator('#tripEditOverlay [onclick="_te_save()"]').click();
  await expect(page.locator('#tripEditOverlay')).not.toHaveClass(/show/);

  // 手元の 履歴の 行と 画面の 字
  const gyou = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) || '[]'),
    'daikou_history_' + new Date(KAISHI).toDateString()
  );
  expect(gyou.length).toBe(1);
  expect(gyou[0].customer_id).toBe(KAISHA.customer_id);
  expect(gyou[0].customer_name).toBe(KAISHA.name);
  await expect(ov.locator('.ride-item').first()).toContainText('請求書: ' + KAISHA.name);

  // 送る側（業務の 代行）にも 同じ 会社
  const okuru = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('daikou_business_state'))
  );
  expect(okuru.trips[0].customer_id).toBe(KAISHA.customer_id);
});
