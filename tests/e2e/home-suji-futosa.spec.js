/* global showScreen */
// ============================================================
// ★見張り：業務中の 数字は 電波が 無くても 太い（Noto Sans JP 900）★ 2026-12-24 FUTOSA
//
//   司さん（12-24 Android の 絵）「2枚目の数字のフォントが変わって細すぎる」
//   訳＝太さの 指定は 900 の まま。字体を Google から 取るので、届かないと 端末の 細い 字に 落ちる。
//   ①Google の 字体を 全部 止めて 開き、数字の 幅が Noto 900 と 同じ（400 とは 違う）事を 測る。
//   ②縦 280〜440・横 で 長い 数字が 札から はみ出さない。
//   ★わざと壊して赤を見た（2026-12-24・Chromium）★ 字体の 並びから 'DK Suji' を 外す → ① 赤。戻すと 緑。
// ============================================================
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const SIZES = [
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
];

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
        fare_total_yen: 0,
        trip_count: 0,
      })
    );
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(500);
}

test('Google の 字体が 届かなくても 数字は Noto 900・日時は 700', async ({ page }) => {
  await open(page);
  const honmono = Object.fromEntries(
    [400, 700, 900].map((w) => [
      w,
      fs.readFileSync(`tests/e2e/fonts/noto-sans-jp-${w}.woff2`).toString('base64'),
    ])
  );
  const r = await page.evaluate(async (honmono) => {
    for (const w of Object.keys(honmono)) {
      const f = new FontFace('HON' + w, `url(data:font/woff2;base64,${honmono[w]})`);
      document.fonts.add(await f.load());
    }
    showScreen('idle');
    const g = document.createElement('canvas').getContext('2d');
    const haba = (font, s) => ((g.font = font), g.measureText(s).width);
    const out = [];
    for (const [sel, w] of [
      ['.stat-card-large .stat-value', 900],
      ['.meter-value', 900],
      ['.fare-total-amount', 900],
      ['.idle-datetime-line', 700],
    ]) {
      const els = [...document.querySelectorAll(sel)];
      if (!els.length) out.push({ sel, nai: true });
      for (const el of els) {
        const cs = getComputedStyle(el);
        // ★端末に Noto Sans JP が 無い 形に する★（Windows 11 は 初めから 入っていて、壊しても 緑だった）
        const fam = cs.fontFamily.replace(/["']?Noto Sans JP["']?\s*,/g, '');
        const ji = w === 700 ? '2026年12月23日（水） 21:11' : '¥1234567890,.';
        await document.fonts.load(`${cs.fontWeight} 100px ${fam}`, ji);
        out.push({
          sel,
          ima: haba(`${cs.fontWeight} 100px ${fam}`, ji),
          hon: haba(`100px HON${w}`, ji),
          hosoi: haba('100px HON400', ji),
        });
      }
    }
    return out;
  }, honmono);
  expect(r.length).toBeGreaterThanOrEqual(8);
  for (const x of r) {
    expect(x.nai, x.sel + ' が 無い').toBeUndefined();
    // Linux は 字の 幅を 整数に 丸める＝100px で 1 ずれる（CI 実測 1363/1364・細い 字は 1322）。許すのは 下の 物差しの 3 より 小さい 所まで
    expect(Math.abs(x.ima - x.hon), `太い 字と 幅が 違う ${JSON.stringify(x)}`).toBeLessThan(2);
    expect(Math.abs(x.hosoi - x.hon), '物差し：細い 字と 幅が 違う').toBeGreaterThan(3);
  }
});

test('長い 数字でも 4つの 札から はみ出さない（全サイズ）', async ({ page }) => {
  await open(page);
  const bad = [];
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => {
      window.updateBusinessDashboard = () => {};
      showScreen('idle');
      document.getElementById('totalDist').textContent = '1234.56';
      document.getElementById('todayDist').textContent = '1234.56';
      document.getElementById('todayCount').textContent = '123';
      document.getElementById('fareTotalYen').textContent = '1,234,567';
    });
    await page.waitForTimeout(150);
    bad.push(
      ...(await page.evaluate(
        (na) =>
          [...document.querySelectorAll('.stat-card-large')].flatMap((c) => {
            const v = c.querySelector('.stat-value');
            const o = [];
            const r = c.getBoundingClientRect();
            if (v.scrollWidth > v.clientWidth + 1) o.push(`${na} ${v.textContent.trim()} はみ出し`);
            if (r.left < -0.5 || r.right > innerWidth + 0.5) o.push(`${na} 札が 画面の 外`);
            return o;
          }),
        `${w}x${h}`
      ))
    );
  }
  expect(bad).toEqual([]);
});
