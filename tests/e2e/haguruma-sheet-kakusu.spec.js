// ============================================================
// ★シートが 開いている 間は 左下の 歯車（テスト版の 調べ釦）を 隠す★ 2026-12-12
//
//   コンサル 12-12：丸い 歯車が「請求書の 会社を 選ぶ」等の 最後の 行に 重なる
//   ① どの 窓（.show の 付く 窓・bizCarModal）を 開いても 歯車は 見えない・押せない
//   ② 閉じたら 元の 場所に 戻る
//   ③ 280〜440 の 縦と 横向き で 同じ（WebKit の 組でも 回す）
//   わざと壊す：js/debug-config.js の _syncSheet の 呼び（observe）を 外す ⇒ ① が 赤
// ============================================================
import { test, expect } from '@playwright/test';

const HABA = [280, 320, 360, 400, 440];
const SIZES = [
  ...HABA.map((w) => ({ width: w, height: 640, mei: w + '縦' })),
  ...HABA.map((w) => ({ width: 640, height: w, mei: w + '横' })),
];

async function hiraku(page, size) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com|cdn\.jsdelivr\.net)\//,
    (r) => r.abort()
  );
  await page.addInitScript(() => {
    localStorage.setItem('tutorial_done', '1');
    localStorage.setItem('daikome_training_consent', 'declined');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
}

// 開いている 窓を 全部 閉じる（起動時に 出る 窓も 含む）
async function zenbuTojiru(page) {
  await page.evaluate(() => {
    document.querySelectorAll('.show').forEach((e) => {
      if (e.id !== 'erudaToggleBtn') e.classList.remove('show');
    });
    const b = document.getElementById('bizCarModal');
    if (b) b.style.display = 'none';
  });
}

for (const size of SIZES) {
  test(`歯車はシートの間だけ隠れる ${size.mei}`, async ({ page }) => {
    await hiraku(page, size);
    const btn = page.locator('#erudaToggleBtn');
    await expect(btn).toHaveCount(1);
    await zenbuTojiru(page);
    await expect(btn).toBeVisible();

    const ids = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          '.modal-overlay,.spa-overlay,.dl-overlay,[id$="Overlay"],[id$="Modal"],[id^="overlay"]'
        )
      )
        .map((e) => e.id)
        .filter(Boolean)
    );
    // 窓が 少なすぎたら 数え方が 壊れている
    expect(ids.length).toBeGreaterThanOrEqual(12);
    expect(ids).toContain('invoiceModalOverlay');
    expect(ids).toContain('bizCarModal');

    const nokotta = [];
    for (const id of ids) {
      await page.evaluate((i) => {
        const e = document.getElementById(i);
        if (i === 'bizCarModal') e.style.display = 'flex';
        else e.classList.add('show');
      }, id);
      if (await btn.isVisible()) nokotta.push(id + ' 開いても見える');
      await zenbuTojiru(page);
      if (!(await btn.isVisible())) nokotta.push(id + ' 閉じても戻らない');
    }
    expect(nokotta).toEqual([]);
  });
}

test('本物の釦の道：請求書の会社を選ぶを開くと歯車が隠れ、閉じると戻る', async ({ page }) => {
  await hiraku(page, { width: 320, height: 640 });
  const btn = page.locator('#erudaToggleBtn');
  await zenbuTojiru(page);
  await expect(btn).toBeVisible();
  await page.evaluate(() => {
    window.blockIfSensorNotGranted = () => false;
    window.openInvoiceModal();
  });
  await expect(page.locator('#invoiceModalOverlay')).toHaveClass(/show/);
  await expect(btn).toBeHidden();
  await page.evaluate(() => window.closeInvoiceModal());
  await expect(btn).toBeVisible();
});
