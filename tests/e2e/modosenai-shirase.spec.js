// @ts-check
/* eslint-disable no-undef -- page.evaluate() 内はブラウザ(page)コンテキストの app グローバルを参照する */
// ★SHIRASE（2026-12-18）★ 紙＝reports/daikome_modosenai_shirase_v1.md
//   開き直して 追加・値引き・割増を 戻せなかった 時の 知らせは、#toast（5秒で 消える）でなく
//   押すまで 消えない 箱 #modosenaiShirase に 出る。［閉じる］で 消える。
//   どの 幅（280・375・440・横向き）でも 箱と［閉じる］が 画面の 中に 在る。
const { test, expect } = require('@playwright/test');

const HABA = [
  { width: 280, height: 640 },
  { width: 375, height: 812 },
  { width: 440, height: 956 },
  { width: 812, height: 375 },
];

for (const vp of HABA) {
  test(`戻せない 控えで 開き直す → 知らせの 箱が 残る・閉じるで 消える（${vp.width}x${vp.height}）`, async ({
    page,
  }) => {
    await page.setViewportSize(vp);
    await page.addInitScript(() => {
      sessionStorage.setItem('sensor_permission_active', '1');
      sessionStorage.setItem('sensorGranted', '1');
      sessionStorage.setItem('dl_just_completed', '1');
      localStorage.setItem('daikome_training_consent', 'dismissed');
      localStorage.setItem('pwa_banner_dismissed', '1');
      localStorage.setItem('apk_banner_dismissed', '1');
      localStorage.setItem('tutorial_done', '1');
      // 開き直しの 時だけ 控えの 入力を 壊す（ok:false＝4a が 書けなかった 控え）
      if (sessionStorage.getItem('e2e_kowasu') === '1') {
        sessionStorage.removeItem('e2e_kowasu');
        const raw = localStorage.getItem('daikou_driving_state');
        if (raw) {
          const st = JSON.parse(raw);
          st.nyuuryoku = { v: 1, ok: false };
          localStorage.setItem('daikou_driving_state', JSON.stringify(st));
        }
      }
    });
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(
      () => typeof Business !== 'undefined' && typeof Meter !== 'undefined'
    );
    await page.evaluate(() => {
      Business.start();
      Business.onTripStart(35, 135, 10);
      appState = 'driving';
      extras = [];
      discounts = [];
      surchargeOn = false;
      Meter.start();
      Meter.setDistance(3000);
      if (typeof startUiTimer === 'function') startUiTimer();
      onSend(); // 確定（精算画面）
      _saveMeterSnapshot();
      Business.save();
    });
    await page.waitForTimeout(300); // 刻みが daikou_driving_state を 書く
    // 前は 出ていない
    await expect(page.locator('#modosenaiShirase')).toBeHidden();

    await page.evaluate(() => sessionStorage.setItem('e2e_kowasu', '1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof Meter !== 'undefined' && appState === 'fare', null, {
      timeout: 5000,
    });

    const hako = page.locator('#modosenaiShirase');
    await expect(hako).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#modosenaiShiraseJi')).toContainText(
      '追加料金・値引き・割増の一部を戻せませんでした'
    );
    // 6秒 待っても 消えない（#toast は 5秒で 消える）
    await page.waitForTimeout(6000);
    await expect(hako).toBeVisible();

    // 箱と［閉じる］が 画面の 中（見切れ 0）
    const tojiru = page.locator('#modosenaiShiraseTojiru');
    for (const loc of [hako, tojiru]) {
      const b = await loc.boundingBox();
      expect(b).not.toBeNull();
      if (!b) return;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 0.5);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 0.5);
    }
    const tb = await tojiru.boundingBox();
    expect(tb && tb.height).toBeGreaterThanOrEqual(36);

    await tojiru.click();
    await expect(hako).toBeHidden();
  });
}
