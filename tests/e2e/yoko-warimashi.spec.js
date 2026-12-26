/* eslint-disable no-unused-vars -- 画面の 大域の 値を 本物の 名前で 書き換える */
/* global Business, appState:writable, showScreen, renderSurchargeButtons */
// 横向きで 割増の釦（#surchargeGroup）が 画面の中に 出て、本物の指で 押せる事。
// 前は 横の格子に 置き場所が 無く、画面の下の外（送っても 届かない所）に 出ていた。
// 正解は 画面の座標と elementFromPoint、押した結果は Meter の 効いている割増で 見る。
const { test, expect } = require('@playwright/test');

test.use({ hasTouch: true, serviceWorkers: 'block' });

const WARIMASHI = [
  ['a', '深夜割増', 1.2],
  ['b', '冬季割増', 1.1],
  ['c', '年末年始特別割増', 1.3],
  ['d', '大雪警報割増', 1.5],
  ['e', '祝日割増', 1.1],
  ['f', '早朝割増', 1.1],
].map(([id, name, rate]) => ({ id, name, rate }));

const YOKO = [
  [568, 320],
  [667, 375],
  [844, 390],
  [932, 430],
];

async function hiraku(page, w, h, kazu) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => {
    for (const x of ['pwa_banner_dismissed', 'apk_banner_dismissed', 'tutorial_done'])
      localStorage.setItem(x, '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    sessionStorage.setItem('sensor_permission_active', '1');
    sessionStorage.setItem('sensorGranted', '1');
    sessionStorage.setItem('dl_just_completed', '1');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => typeof showScreen === 'function' && typeof Meter !== 'undefined'
  );
  await page.evaluate(
    (s) => {
      for (const id of ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner'])
        document.getElementById(id)?.remove();
      if (!(Business.getState() || {}).active) Business.start();
      Meter.setFareConfig({ ...Meter.getFareConfig(), surcharges: s });
      appState = 'driving';
      showScreen('driving');
      Meter.start();
      renderSurchargeButtons();
    },
    WARIMASHI.slice(0, kazu)
  );
}

const hako = (page) =>
  page.evaluate(() => {
    const r = (s) => {
      const b = document.querySelector(s).getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom };
    };
    return {
      g: r('#surchargeGroup'),
      c: r('#content'),
      a: r('.btn-area'),
      ab: r('#appbar'),
      H: innerHeight,
    };
  });

// n番目の釦を 横に送って 見える所へ出し、本物の指で 押す
async function osu(page, n) {
  const p = await page.evaluate((i) => {
    const g = document.getElementById('surchargeGroup');
    const e = g.querySelectorAll('.surcharge-btn')[i];
    g.scrollLeft = e.offsetLeft - g.offsetLeft - 60;
    const r = e.getBoundingClientRect();
    const x = (r.left + r.right) / 2;
    const y = (r.top + r.bottom) / 2;
    return { x, y, ue: document.elementFromPoint(x, y) === e };
  }, n);
  expect(p.ue, `${n}番目の釦の 真ん中に 釦が 出ている`).toBe(true);
  await page.touchscreen.tap(p.x, p.y);
}

const kiiteru = (page) => page.evaluate(() => Meter.getActiveSurcharges());

for (const [w, h] of YOKO) {
  for (const gamen of ['driving', 'fare']) {
    test(`横でも 割増の釦が 押せる ${w}x${h} ${gamen}`, async ({ page }) => {
      await hiraku(page, w, h, 6);
      await page.evaluate((g) => showScreen(g), gamen);
      const x = await hako(page);
      // 青バーの すぐ下・左の列の 中・中身と 釦の列に 重ならない
      expect(Math.abs(x.g.t - x.ab.b)).toBeLessThanOrEqual(1);
      expect(x.g.r).toBeLessThanOrEqual(x.a.l + 1);
      expect(x.g.b).toBeLessThanOrEqual(x.c.t + 1);
      expect(x.c.b).toBeLessThanOrEqual(x.H + 1);
      // 端から端まで 押せて、効く。もう1度押すと 外れる
      await osu(page, 0);
      expect(await kiiteru(page)).toEqual(['a']);
      await osu(page, 5);
      expect((await kiiteru(page)).sort()).toEqual(['a', 'f']);
      await osu(page, 0);
      expect(await kiiteru(page)).toEqual(['f']);
    });
  }

  test(`割増の列が 出ても 料金が 見え、釦の列は 動かない ${w}x${h}`, async ({ page }) => {
    await hiraku(page, w, h, 6);
    const ari = await hako(page);
    const ryoukin = await page.evaluate(() => {
      const e = document.getElementById('driveFare');
      const r = e.getBoundingClientRect();
      const t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { t: r.top, b: r.bottom, ue: !!t && (e.contains(t) || t.contains(e)) };
    });
    expect(ryoukin.ue).toBe(true);
    expect(ryoukin.t).toBeGreaterThanOrEqual(ari.g.b);
    expect(ryoukin.b).toBeLessThanOrEqual(ari.H);
    // 割増を 使っていない会社の 画面＝列が 無い時は 中身が 青バーの すぐ下から 始まる
    await page.evaluate(() => document.getElementById('surchargeGroup').classList.remove('show'));
    const nashi = await hako(page);
    expect(nashi.a).toEqual(ari.a);
    expect(Math.abs(nashi.c.t - nashi.ab.b)).toBeLessThanOrEqual(1);
    expect(Math.abs(nashi.c.b - ari.c.b)).toBeLessThanOrEqual(1);
  });
}
