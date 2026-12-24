/* global Business, showScreen, showOverlay, hideAllOverlays, updateBusinessDashboard */
// ============================================================
// ★見張り：空車の 画面の 本日売上は 基本 隠れ、押したら 出る★ 2026-12-24 URIAGE-KAKUSU
//   司さん「本日の売上は押したら売上の数字を出すようにして基本は隠して欲しい」
//   ①開いた 時は 数も ¥ も 見えない（¥0 と 見間違えない 点）②押す→出る・もう1回→隠れる・2度押し→隠れる
//   ③隠れて いる 間も 数は 書かれ、押したら 今の 数 ④代行・精算・業務終了から 戻る／履歴を 開く／アプリを 離れる → 隠れる
//   ⑤1秒ごとの 書き直しでは 閉じない ⑥全サイズで 札から はみ出さず、押しても 札の 高さが 変わらない
//   ★わざと壊して 赤を 見た（2026-12-25・Chromium）★ 隠す CSS を 外す → 3本 赤／画面が 変わった 時の 隠し直しを 消す → 「driving から 戻る」赤／
//     アプリを 離れた 時の 隠し直しを 消す → 「アプリを 離れて 戻る」赤。戻すと 4本 緑。
// ============================================================
import { test, expect } from '@playwright/test';

async function open(page) {
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('tutorial_done', '1');
    localStorage.setItem('daikome_training_consent', 'declined');
    localStorage.setItem('pwa_banner_dismissed', '1');
    localStorage.setItem('apk_banner_dismissed', '1');
    localStorage.setItem(
      'daikou_business_state',
      JSON.stringify({
        active: true,
        ended: false,
        start_time: Date.now() - 3600000,
        trips: [],
        fare_total_yen: 12300,
        trip_count: 3,
      })
    );
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#pwaBanner,#apkBanner{display:none!important}';
      document.head.appendChild(st);
    });
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => showScreen('idle'));
}

const fuda = (page) => page.locator('#uriageFuda');
const su = (page) => page.locator('#uriageSu');
async function kakureteru(page, itsu) {
  await expect(su(page), itsu + '：数が 隠れる').toBeHidden();
  const ji = await fuda(page).evaluate((e) => e.innerText);
  expect(ji, itsu + '：見える 字に 数も ¥ も 無い').not.toMatch(/[¥0-9]/);
  expect(ji, itsu + '：隠した 印が 在る').toContain('•');
}

test('基本は 隠れ・押すと 出る・もう1回で 隠れる・2度押し', async ({ page }) => {
  await open(page);
  await kakureteru(page, '開いた 時');
  await fuda(page).click();
  await expect(su(page)).toBeVisible();
  await expect(su(page)).toHaveText(/^¥[\d,]+$/);
  expect(await fuda(page).evaluate((e) => e.innerText)).not.toContain('•');
  await page.waitForTimeout(2300); // 1秒ごとの 書き直しで 閉じない
  await expect(su(page)).toBeVisible();
  await fuda(page).click();
  await kakureteru(page, 'もう1回');
  await fuda(page).dblclick();
  await kakureteru(page, '2度押し');
  await fuda(page).focus();
  await page.keyboard.press('Enter');
  await expect(su(page)).toBeVisible();
});

test('隠れている 間も 数は 書かれ、押すと 今の 数', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const moto = Business.getReport.bind(Business);
    Business.getReport = () => Object.assign({}, moto(), { fare_total_yen: 45600 });
    updateBusinessDashboard();
  });
  await kakureteru(page, '書き直した 後');
  await fuda(page).click();
  await expect(su(page)).toHaveText('¥45,600');
});

test('画面を 離れて 戻ると 隠れている', async ({ page }) => {
  await open(page);
  for (const na of ['driving', 'fare', 'businessReport', 'businessStart']) {
    await page.evaluate(() => showScreen('idle'));
    await fuda(page).click();
    await expect(su(page)).toBeVisible();
    await page.evaluate((n) => showScreen(n), na);
    await page.evaluate(() => showScreen('idle'));
    await kakureteru(page, na + ' から 戻る');
  }
  await fuda(page).click();
  await expect(su(page)).toBeVisible();
  await page.evaluate(() => showOverlay('history'));
  await page.waitForTimeout(200);
  await page.evaluate(() => hideAllOverlays());
  await page.waitForTimeout(400);
  await kakureteru(page, '履歴から 戻る');
  await fuda(page).click();
  await expect(su(page)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await kakureteru(page, 'アプリを 離れて 戻る');
  await fuda(page).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function');
  await page.evaluate(() => showScreen('idle'));
  await kakureteru(page, '読み直し');
});

test('全サイズ：はみ出さない・押しても 札の 高さが 同じ', async ({ page }) => {
  await open(page);
  const bad = [];
  for (const [w, h] of [
    [280, 600],
    [320, 568],
    [360, 740],
    [390, 844],
    [440, 900],
    [568, 320],
    [667, 375],
    [844, 390],
    [932, 430],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => {
      window.updateBusinessDashboard = () => {};
      showScreen('businessStart');
      showScreen('idle');
      document.getElementById('totalDist').textContent = '234.56';
      document.getElementById('fareTotalYen').textContent = '1,234,567';
    });
    const taka = [];
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(150);
      const r = await fuda(page).evaluate((c) => {
        const v = c.querySelector('.stat-value');
        return { t: c.getBoundingClientRect().height, d: v.scrollWidth - v.clientWidth };
      });
      taka.push(r.t);
      if (r.d > 1) bad.push(`${w}x${h} はみ出し ${r.d}`);
      if (i === 0) await fuda(page).click();
    }
    if (taka[0] < 44) bad.push(`${w}x${h} 押す 所が ${taka[0]}px`);
    if (Math.abs(taka[0] - taka[1]) > 1) bad.push(`${w}x${h} 高さ ${taka.join('→')}`);
  }
  expect(bad).toEqual([]);
});
