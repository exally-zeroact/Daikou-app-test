// ============================================================
// ★売上を 直接 打つ・古い 版が 控えに 残った 時★ 2026-12-21（設計前 taiketsu の 止め S1）
//
//   SW の 控え（staleWhileRevalidate）で trip-edit.js だけ 古い（TripEdit.uriageNaoshi が 無い）と、
//   欄には 打った 額が 見えたまま 保存は 前の 合計に なっていた。
//   ここで 見る 事：
//     ① 正しい 版：1,800 → 2,000 と 打って［直す］＝保存の 合計 2,000（追加料金「売上の直し」200）
//     ② 古い 版（uriageNaoshi を 消す）：打つと 知らせが 出て 欄は 1,800 に 戻る・保存は 1,800
//     ③ 欄と 合計が 違う まま［直す］＝保存しない（記録は 1,800 の まま・知らせが 出る）
// ============================================================
const { test, expect } = require('@playwright/test');

test.use({ timezoneId: 'Asia/Tokyo' });

const KAISHI = Date.parse('2026-12-21T20:00:00+09:00');
const T1 = Date.parse('2026-12-21T21:00:00+09:00');
const KEY = 'daikou_history_' + new Date(T1).toDateString();

async function hiraku(page) {
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.clock.setFixedTime(new Date('2026-12-21T22:00:00+09:00'));
  await page.addInitScript(
    (x) => {
      localStorage.setItem('tutorial_done', '1');
      localStorage.setItem('daikome_training_consent', 'declined');
      const ride = {
        trip_key: x.t,
        start_time: x.t,
        end_time: x.t + 20 * 60000,
        time: '',
        distance_m: 4000,
        fare: 1800,
        meter_fare: 1800,
        extras: [],
        discounts: [],
      };
      const trip = {
        start_time: x.t,
        end_time: x.t + 20 * 60000,
        distance_m: 4000,
        fare_yen: 1800,
        payment_type: 'cash',
        customer_id: null,
      };
      localStorage.setItem(x.key, JSON.stringify([ride]));
      localStorage.setItem(
        'daikou_business_state',
        JSON.stringify({
          active: true,
          ended: false,
          start_time: x.k,
          trips: [trip],
          fare_total_yen: 1800,
          trip_count: 1,
        })
      );
      localStorage.setItem('daikou_business_history', JSON.stringify([]));
    },
    { t: T1, k: KAISHI, key: KEY }
  );
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  await page.evaluate(
    (t) => window._te_open('daikou_history_' + new Date(t).toDateString(), t),
    T1
  );
  await expect(page.locator('#tripEditOverlay')).toHaveClass(/show/);
}

const hozonGaku = (page) =>
  page.evaluate((k) => {
    const r = JSON.parse(localStorage.getItem(k) || '[]')[0] || {};
    return r.fare;
  }, KEY);

// わざと壊す：_te_uriage の uriageNaoshi を TripEdit.totalOf に 変える ⇒ 赤（2,000 に ならない）
test('① 正しい 版：2,000 と 打って［直す］＝保存 2,000', async ({ page }) => {
  await hiraku(page);
  const inp = page.locator('#teUriIn');
  await inp.fill('2,000');
  await inp.press('Enter');
  await expect(page.locator('#teTotal')).toHaveText(/2,000/);
  await page.evaluate(() => window._te_save());
  await expect.poll(() => hozonGaku(page)).toBe(2000);
});

// わざと壊す：_te_uriage の typeof の 守りを 外す ⇒ 赤（TypeError・欄が 2,000 の まま）
test('② 古い 版（uriageNaoshi 無し）：知らせ・欄は 1,800 に 戻る・保存 1,800', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    delete window.TripEdit.uriageNaoshi;
  });
  const inp = page.locator('#teUriIn');
  await inp.fill('2000');
  await inp.press('Enter');
  await expect(page.getByText('アプリを 開き直してから 売上を 直して下さい')).toBeVisible();
  await expect(inp).toHaveValue('1,800');
  await page.evaluate(() => window._te_save());
  await expect.poll(() => hozonGaku(page)).toBe(1800);
});

// わざと壊す：_te_save の 欄の 読み直しを 外す ⇒ 赤（知らせが 出ない）
test('③ 欄と 合計が 違う まま［直す］＝保存しない', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    document.getElementById('teUriIn').value = '2,000'; // change を 起こさない＝反映されて いない 欄
    window._te_save();
  });
  await expect(page.getByText('売上が 直せていません')).toBeVisible();
  await expect(page.locator('#tripEditOverlay')).toHaveClass(/show/);
  expect(await hozonGaku(page)).toBe(1800);
});
