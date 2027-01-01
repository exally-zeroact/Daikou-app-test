// ★Android で2回目に開いた時も、業務を始める為の釦が必ず1つ見える★ 2027-01-01
//   直す前：2回目から「業務開始」も「許可」の釦も出ず、空いた所を触るまで始められなかった（実測20秒）。
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const HAN = readFileSync('js/data-registry.js', 'utf8').match(/const VERSION = '([^']+)'/)[1];

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

test.use({
  userAgent: ANDROID,
  viewport: { width: 390, height: 844 },
  serviceWorkers: 'block',
  permissions: ['geolocation'],
  geolocation: { latitude: 34.07, longitude: 134.55 },
});

test('Android：地図の用意が済んだ端末を開き直しても 許可の釦が出て、押すと業務開始が出る', async ({
  page,
}) => {
  await page.addInitScript((han) => {
    const moto = window.matchMedia.bind(window);
    window.matchMedia = (q) =>
      /display-mode:\s*standalone/.test(q)
        ? {
            matches: true,
            media: q,
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
          }
        : moto(q);
    // 2回目の起動＝地図の用意の印が今の版で在る
    localStorage.setItem('daikome_warmup_v1', JSON.stringify({ version: han, ts: Date.now() }));
  }, HAN);
  await page.goto('/');
  const kyoka = page.locator('#btnSensorPermission');
  const kaishi = page.locator('#screenBusinessStart .btn-business-start');
  await expect(page.locator('#dlOverlay')).toBeHidden();
  // 起動の後から隠す処理（showSensorBannerIfNeeded）が走り終わるのを待ってから見る
  await page.waitForTimeout(4000);
  await expect(kyoka).toBeVisible();
  await expect(kaishi).toBeHidden();
  await kyoka.click();
  await expect(kaishi).toBeVisible();
  await expect(kyoka).toBeHidden();
  // 押した後にもう1度あの処理が走っても、業務開始は消えない
  await page.evaluate(() => window.showSensorBannerIfNeeded());
  await expect(kaishi).toBeVisible();
  await expect(kyoka).toBeHidden();
});
