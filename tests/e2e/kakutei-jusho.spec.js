// ============================================================
// ★履歴の 到着の 住所＝［確定］を 押した 場所★（2026-12-29 司さん・KAKUTEI-JUSHO）
//   確定の 後に 車が 動き、アプリが 落ちて 開き直しても、［精算終了］を 別の 場所で 押しても 変わらない。
//   前は 開き直しの 復元が onSend() を もう一度 走らせ、落ちる 直前の 場所で 上書きしていた。
//   町は 作り物（海の 上の 3つの 升）＝本物の 住所は 使わない。
// ============================================================
/* eslint-disable no-undef -- page.evaluate() 内はブラウザ(page)コンテキストの app グローバルを参照する */
import { test, expect } from '@playwright/test';

const KAKUTEI = { lat: 30.01, lng: 135.01 }; // 架空市確定町
const SEISAN = { lat: 30.03, lng: 135.03 }; // 架空市精算町

async function junbi(page, { machi = true } = {}) {
  await page.addInitScript((machiAri) => {
    for (const k of ['sensor_permission_active', 'sensorGranted', 'dl_just_completed'])
      sessionStorage.setItem(k, '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    for (const k of ['pwa_banner_dismissed', 'apk_banner_dismissed', 'tutorial_done'])
      localStorage.setItem(k, '1');
    window.__machi = () => {
      const masu = (n, lat, lng) => {
        const a = Math.round(lat * 1e5);
        const b = Math.round(lng * 1e5);
        const d = 400;
        const kaku = [
          [a - d, b - d],
          [a - d, b + d],
          [a + d, b + d],
          [a + d, b - d],
          [a - d, b - d],
        ];
        return { n, c: '架空市', rings: [kaku], bbox: [a - d, b - d, a + d, b + d] };
      };
      window.TOWN_POLYGONS_KAKUU = {
        v: 1,
        precision: 100000,
        bbox: [2999000, 13499000, 3005000, 13505000],
        items: [masu('確定町', 30.01, 135.01), masu('精算町', 30.03, 135.03)],
      };
    };
    if (machiAri || sessionStorage.getItem('__machi') === '1') window.__machi();
  }, machi);
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
}

// 乗せて 走って その 場所で 確定
async function kakutei(page, basho) {
  await page.evaluate((p) => {
    Business.start();
    Business.onTripStart(p.lat, p.lng, 10);
    appState = 'driving';
    extras = [];
    surchargeOn = false;
    Meter.start();
    Meter.setDistance(3000);
    Meter.setLastGps(p.lat, p.lng);
    localStorage.setItem('daikou_last_start', Date.now().toString()); // 無いと 便が 記録に 積まれない
    if (typeof startUiTimer === 'function') startUiTimer();
    onSend();
    _saveMeterSnapshot();
    Business.save();
  }, basho);
}

// 確定の 後に 車が 動く（最後の 測位が 変わり、刻みが 控えに 書く）
async function ugoku(page, basho) {
  await page.evaluate((p) => Meter.setLastGps(p.lat, p.lng), basho);
  await page.waitForFunction(
    (p) => {
      const t = localStorage.getItem('daikou_driving_state');
      return !!t && Math.abs(JSON.parse(t).last_lat - p.lat) < 1e-9;
    },
    basho,
    { timeout: 5000 }
  );
}

async function hirakiNaosu(page) {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => typeof Meter !== 'undefined' && appState === 'fare', null, {
    timeout: 8000,
  });
}

// 精算終了の 後の 履歴と、事務所へ 送る 元の 記録
async function owari(page) {
  await page.evaluate(() => onMainBtn());
  await page.waitForFunction(() => Business.getState().trips.length === 1, null, { timeout: 5000 });
  return yomu(page);
}
function yomu(page) {
  return page.evaluate(() => {
    const rireki = Object.keys(localStorage)
      .filter((k) => /^daikou_history_/.test(k))
      .flatMap((k) => JSON.parse(localStorage.getItem(k)) || []);
    return {
      rireki: rireki.map((r) => r.end_address),
      kiroku: Business.getState().trips.map((t) => t.end_address),
    };
  });
}
const KOTAE = { rireki: ['架空市確定町'], kiroku: ['架空市確定町'] };

test('開いたまま：確定 → 動く → 精算終了 で 到着は 確定の 場所', async ({ page }) => {
  await junbi(page);
  await kakutei(page, KAKUTEI);
  await ugoku(page, SEISAN);
  expect(await owari(page)).toEqual(KOTAE);
});

test('読み直し：確定 → 動く → 落ちる → 開き直す → 精算終了 でも 到着は 確定の 場所', async ({
  page,
}) => {
  await junbi(page);
  await kakutei(page, KAKUTEI);
  await ugoku(page, SEISAN);
  await hirakiNaosu(page);
  await ugoku(page, SEISAN);
  await hirakiNaosu(page); // 2度 落ちても 同じ
  await page.waitForTimeout(2500); // 後埋め（2秒ごと）が 1回 回るまで
  expect(await owari(page)).toEqual(KOTAE);
});

test('返事が遅い：確定の 時は 空 → 動く → 届く → 精算終了 で 確定の 場所', async ({ page }) => {
  await junbi(page, { machi: false });
  await kakutei(page, KAKUTEI);
  expect(await page.evaluate(() => Business.getCurrentTrip().end_address)).toBeNull();
  await ugoku(page, SEISAN);
  await page.evaluate(() => window.__machi());
  await page.waitForFunction(() => Business.getCurrentTrip().end_address != null, null, {
    timeout: 8000,
  });
  expect(await owari(page)).toEqual(KOTAE);
});

test('取れない：空の まま 別の 場所で 精算終了 → 後から 届く で 確定の 場所', async ({ page }) => {
  await junbi(page, { machi: false });
  await kakutei(page, KAKUTEI);
  await ugoku(page, SEISAN);
  expect(await owari(page)).toEqual({ rireki: [null], kiroku: [null] });
  await page.evaluate(() => window.__machi());
  await page.waitForFunction(() => Business.getState().trips[0].end_address != null, null, {
    timeout: 8000,
  });
  expect(await yomu(page)).toEqual(KOTAE);
});

test('遅い＋読み直し：空の まま 動く → 落ちる → 後から 届く でも 確定の 場所', async ({ page }) => {
  await junbi(page, { machi: false });
  await kakutei(page, KAKUTEI);
  expect(await page.evaluate(() => Business.getCurrentTrip().end_address)).toBeNull();
  await ugoku(page, SEISAN);
  await hirakiNaosu(page);
  await page.evaluate(() => window.__machi());
  await page.waitForFunction(() => Business.getCurrentTrip().end_address != null, null, {
    timeout: 8000,
  });
  expect(await owari(page)).toEqual(KOTAE);
});

test('走行に戻る → 別の 場所で もう一度 確定 → 落ちる で 後の 確定の 場所', async ({ page }) => {
  await junbi(page);
  await kakutei(page, SEISAN);
  await page.evaluate((p) => {
    cancelFare();
    Meter.setLastGps(p.lat, p.lng);
    onSend();
  }, KAKUTEI);
  await ugoku(page, SEISAN);
  await hirakiNaosu(page);
  expect(await owari(page)).toEqual(KOTAE);
});
