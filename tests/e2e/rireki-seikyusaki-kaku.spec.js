// ============================================================
// ★実車中に 請求書の 会社を 選んで 確定したら、履歴の 行に「請求書: 会社名」が 出る★ 2026-12-12（N1）
//
//   司さん 12-06（テスト版のメーター）「請求先を 選んで 確定したのに 履歴に 請求書の 名前が 出ない
//   （請求書アプリには 届いている）」
//   ＝送る側（state.trips）と 画面の 履歴（daikou_history_<日付>）の 両方に 同じ 請求先が 入るかを
//     本物の 画面の 道（代行開始 → 請求書の 会社を 押す → 確定 → 精算終了 → 履歴）で 見る。
//   わざと壊す：index-src/3460.js の customer_name を null に ⇒ 赤（行に 字が 出ない）
// ============================================================
/* eslint-disable no-undef -- page.evaluate() 内はブラウザ(page)コンテキストの app グローバルを参照する */
import { test, expect } from '@playwright/test';

const KAISHA = { customer_id: '901', name: '験模工業株式会社', active: true };

test('実車中に 選んだ 請求先が 履歴の 行に 出る（送る側と 同じ）', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.addInitScript((k) => {
    sessionStorage.setItem('sensor_permission_active', '1');
    sessionStorage.setItem('sensorGranted', '1');
    sessionStorage.setItem('dl_just_completed', '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    localStorage.setItem('pwa_banner_dismissed', '1');
    localStorage.setItem('apk_banner_dismissed', '1');
    localStorage.setItem('tutorial_done', '1');
    localStorage.setItem('dk_customers_cache', JSON.stringify([k]));
  }, KAISHA);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner', 'sensorRestoreBanner'].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      }
    );
    if (typeof showScreen === 'function') showScreen('businessStart');
    if (typeof updateStartButtonsGate === 'function') updateStartButtonsGate();
  });
  // 業務開始 → 代行開始
  //   headless では onBusinessStart/onMainBtn が OBD・較正の門で driving に入らない（CI 48932434044 で
  //   businessStart のまま）＝kakutei-go-kill.spec.js と同じく 本番の 関数を 直に 呼んで 実車に する。
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  await page.evaluate(() => {
    Business.start();
    Business.onTripStart(35, 135, 10);
    appState = 'driving';
    extras = [];
    surchargeOn = false;
    Meter.start();
    Meter.setDistance(3000);
    if (typeof startUiTimer === 'function') startUiTimer();
  });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => appState)).toBe('driving');

  // 実車中に［請求書］→ 会社を押す（画面の 釦と 同じ 関数）
  await page.evaluate(() => openInvoiceModal());
  await page.evaluate((id) => pickInvoiceCustomer(id), KAISHA.customer_id);
  // 誰が乗ったかを 聞く 窓が 出たら 閉じる（この 会社は 聞かない）
  await page.evaluate(() => {
    if (typeof closeNoteGroupModal === 'function') closeNoteGroupModal();
  });

  // 確定 → 料金の 画面（ここで 履歴の 行が 書かれる）
  await page.evaluate(() => onSend());
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => appState)).toBe('fare');

  const gyou = await page.evaluate(() => {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('daikou_history_') === 0) out.push(...JSON.parse(localStorage.getItem(k)));
    }
    return out;
  });
  expect(gyou.length, '履歴の 行が 1本 書かれる').toBe(1);
  expect(gyou[0].customer_id).toBe(KAISHA.customer_id);
  expect(gyou[0].customer_name).toBe(KAISHA.name);

  // 精算終了 → 空車（送る側へ 焼き付く）
  await page.evaluate(() => onMainBtn());
  await page.waitForTimeout(300);

  // 履歴を 開いて 字を 見る
  await page.evaluate(() => {
    if (typeof window.showOverlay === 'function') window.showOverlay('history');
    if (typeof window._hist_render === 'function') window._hist_render();
  });
  const ji = await page.locator('#overlayHistory .ride-extras .r-i').first().textContent();
  expect(ji).toContain('請求書: ' + KAISHA.name);
});
