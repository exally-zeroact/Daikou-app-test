// ============================================================
// ★「前回の続きから ◯円 / ◯km」が 走行画面に 本当に 出る★（2026-10-11）
//
//   メーターの 控え（dk_meter_snapshot）から 同じ 代行の 料金を 戻した 時、
//   js/meter-persist.js は「黙って 金額を 戻さない・運転手が 目で 見て 違えば 止められる」ために
//   知らせの 字を 返す。前は index.html が window._showToast（設定画面の 塊で 後から 置かれる・
//   箱も 設定画面の 中）を 呼んでいて、一度も 出ていなかった。
//   門（meter-persist-wiring）は 字の 有る無しだけを 見ていたので 緑の まま 割れていた。
//   ここでは 本物の 画面を 開き直し、#toast の 字と 見えているかで 縛る。
//   ★12-19 CAND3b-B2★ 走行中の 便は 窓（#ochiMado）が 出て 額の トーストは 出さない＝窓の 距離で 縛る。
// ============================================================
/* global Business -- page.evaluate() 内は 画面の app グローバルを 読む */
const { test, expect } = require('@playwright/test');

test('タスクキルの 後に 開き直すと 黙らず「何時に終わっていましたか」の 窓に 距離が 出る（CAND3b-B2）', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const plan = sessionStorage.getItem('zenkai_plan');
    if (!plan) return;
    sessionStorage.removeItem('zenkai_plan');
    const { biz, trip } = JSON.parse(plan);
    const now = Date.now();
    localStorage.setItem(
      'daikou_driving_state',
      JSON.stringify({ distance_m: 3000, fare_yen: 1850, saved_at: now - 5000, elapsed_sec: 900 })
    );
    localStorage.setItem(
      'dk_meter_snapshot',
      JSON.stringify({
        v: 1,
        saved_at: now - 5000,
        business_start_time: biz,
        trip_start_time: trip,
        distance_m: 3000,
        business_distance_m: 5000,
        elapsed_accumulated_sec: 900000,
        fare_yen: 1850,
        wait_sec: 0,
        running: true,
        business_active: true,
        billing_frozen: false,
      })
    );
  });
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  await page.evaluate(() => {
    Business.start();
    Business.onTripStart(35, 135, 10);
    Business.save();
    sessionStorage.setItem(
      'zenkai_plan',
      JSON.stringify({
        biz: Business.getState().start_time,
        trip: Business.getCurrentTrip().start_time,
      })
    );
  });
  await page.reload({ waitUntil: 'load' });

  // ★CAND3b-B2（12-19）★ 走行中の 便を 戻した 時は 窓が 額を 決める＝#toast に「前回の続きから ◯円」は 出さない
  //   （紙 v17 定め11）。黙って 戻さない 守りは 窓の 距離の 字で 縛る。
  await expect(page.locator('#ochiMado')).toBeVisible({ timeout: 4000 });
  await expect(page.locator('#ochiMadoKazu')).toContainText('3.00 km');
  expect((await page.locator('#toast').textContent()) || '').not.toContain('前回の続きから');
});
