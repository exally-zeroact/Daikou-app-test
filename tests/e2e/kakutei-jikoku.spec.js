/* eslint-disable no-undef -- page.evaluate() 内はブラウザ(page)コンテキストの app グローバルを参照する */
// ★履歴の 終わりの 時刻は 最初に［確定］を 押した 時の まま★（2026-12-29 司さん「そうして」・KAKUTEI-JIKOKU）
//   読み直しの 復元が 確定画面を もう一度 描き、開き直した 時刻に 書き換えて いないかを 見る。
import { test, expect } from '@playwright/test';

async function kakutei(page) {
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  return page.evaluate(() => {
    Business.start();
    Business.onTripStart(30.01, 135.01, 10);
    appState = 'driving';
    extras = [];
    surchargeOn = false;
    Meter.start();
    Meter.setDistance(3000);
    Meter.setLastGps(30.01, 135.01, 0, 0, Date.now());
    localStorage.setItem('daikou_last_start', Date.now().toString()); // 無いと 便が 記録に 積まれない
    if (typeof startUiTimer === 'function') startUiTimer();
    const mae = Date.now();
    onSend();
    const ato = Date.now();
    _saveMeterSnapshot();
    Business.save();
    return { mae, ato };
  });
}
async function hirakiNaosu(page) {
  await page.waitForTimeout(1500); // 押した 時と 開き直した 時を 離す
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => typeof Meter !== 'undefined' && appState === 'fare', null, {
    timeout: 8000,
  });
}
const gyou = (page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => /^daikou_history_/.test(k))
      .flatMap((k) => JSON.parse(localStorage.getItem(k)) || [])
      .map((r) => ({ end_time: r.end_time, time: r.time, fare: r.fare, distance_m: r.distance_m }))
  );

test('読み直しても 終わりの 時刻は 確定を 押した 時の まま・金額と 距離も 同じ', async ({
  page,
}) => {
  const oshita = await kakutei(page);
  const mae = await gyou(page);
  expect(mae).toHaveLength(1);
  expect(mae[0].end_time).toBeGreaterThanOrEqual(oshita.mae);
  expect(mae[0].end_time).toBeLessThanOrEqual(oshita.ato);
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual(mae);
});
