// ============================================================
// ★履歴で 直す 時の 請求書の 会社も「最後に 押した 順」・押したら 次から 先頭★ 2026-12-12（N2）
//
//   司さん 12-06（テスト版のメーター）：履歴の 請求先の 選びも 実車中の 窓と 同じ 並びに
//   ① 控えの 並びが 古くても、最後に 使った 会社が 上（CustomerMaster.order と 同じ）
//   ② 押した 会社は 次に 開いた 時に 先頭（押した 窓の 中では 並びを 変えない）
//   わざと壊す：index-src/3720.js の touch を 外す ⇒ ② が 赤
// ============================================================
import { test, expect } from '@playwright/test';

test.use({ timezoneId: 'Asia/Tokyo' });

const KAISHI = Date.parse('2026-10-21T20:00:00+09:00');
const T1 = Date.parse('2026-10-21T21:00:00+09:00');
const IMA = Date.parse('2026-10-21T23:00:00+09:00');

// 控えの 並び＝わざと 古い 順（使った 時が 古い 方が 前）
const KAISHA = [
  { customer_id: '1', name: '甲 株式会社', active: true },
  { customer_id: '2', name: '乙 工業', active: true, last_used: IMA - 3 * 86400000 },
  { customer_id: '3', name: '丙 商店', active: true, last_used: IMA - 86400000 },
];

async function hiraku(page) {
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.clock.setFixedTime(new Date(IMA));
  await page.addInitScript(
    (x) => {
      localStorage.setItem('tutorial_done', '1');
      localStorage.setItem('daikome_training_consent', 'declined');
      localStorage.setItem(
        'daikou_history_' + new Date(x.t1).toDateString(),
        JSON.stringify([
          {
            trip_key: x.t1,
            start_time: x.t1,
            end_time: x.t1 + 1200000,
            time: '',
            distance_m: 4000,
            fare: 2500,
            meter_fare: 2500,
            extras: [],
            discounts: [],
          },
        ])
      );
      localStorage.setItem(
        'daikou_business_state',
        JSON.stringify({
          active: true,
          ended: false,
          start_time: x.kaishi,
          trips: [
            {
              start_time: x.t1,
              end_time: x.t1 + 1200000,
              distance_m: 4000,
              fare_yen: 2500,
              payment_type: 'cash',
              customer_id: null,
            },
          ],
          fare_total_yen: 2500,
          trip_count: 1,
        })
      );
      localStorage.setItem('daikou_business_history', '[]');
      // 控えは 最初の 1回だけ 置く（読み直しで 押した 結果を 消さない）
      if (!sessionStorage.getItem('n2_seeded')) {
        sessionStorage.setItem('n2_seeded', '1');
        localStorage.setItem('dk_customers_cache', JSON.stringify(x.kaisha));
      }
    },
    { t1: T1, kaishi: KAISHI, kaisha: KAISHA }
  );
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  await page.evaluate(
    (t) => window._te_open('daikou_history_' + new Date(t).toDateString(), t),
    T1
  );
  await expect(page.locator('#tripEditOverlay')).toHaveClass(/show/);
  await page.evaluate(() => window._te_pick('customer'));
  await expect(page.locator('#tePickOverlay')).toHaveClass(/show/);
}

const narabi = (page) => page.locator('#tePickItems .modal-item-name').allTextContents();

test('履歴の 請求先の 選びは 最後に 使った 順・押したら 次から 先頭', async ({ page }) => {
  await hiraku(page);
  // ① 使った 時が 新しい 順・未使用は 後ろ
  expect(await narabi(page)).toEqual(['丙 商店', '乙 工業', '甲 株式会社']);

  // ② 一番 下の「甲」を 押す → 押した 窓は 閉じる・選ばれる
  await page.locator('#tePickItems .modal-item', { hasText: '甲 株式会社' }).click();
  await expect(page.locator('#teCustomer')).toContainText('甲 株式会社');

  // もう一度 開くと 先頭
  await page.evaluate(() => window._te_pick('customer'));
  expect(await narabi(page)).toEqual(['甲 株式会社', '丙 商店', '乙 工業']);
});
