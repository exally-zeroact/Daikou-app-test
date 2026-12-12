/* global showScreen */
// ============================================================
// ★見張り：走行画面（代行中）が どの大きさの スマホでも 切れない★ 2026-12-12 N3/N4 残り（コンサル赤）
//
//   コンサル（12-12 絵 640x320）「横向きの走行画面で 左の札と［キャンセル］が 下で切れる」
//   測った（直す前）：568x320 / 640x320 で 走行距離・［キャンセル］が 画面の下を越える・
//     長い数字（¥1,234,567・1234.56km）で 料金の札が広がり 経由地の札が 1字ずつの縦に潰れる・
//     縦 280x600 / 320x568 / 375x667 は［キャンセル］が 下の釦（追加料金・確定）に 隠れる。
//   ⇒ 縦 280〜440・横 568〜932 で、料金・距離・経由地・［キャンセル］の 下端が 走行画面の 下端を 越えない・
//     数字が 札の 左右から はみ出さない・横スクロールが 出ない、を 数える（短い数字と 長い数字の 両方）。
//   ★わざと壊して赤を見た（2026-12-12）★ index.html の 直し（N3/N4 残りの CSS）を 外すと 赤＝6つ（280x600・320x568・360x640・375x667・568x320・640x320）・直した後は 13 全部 緑。
//   走行画面は アプリとして入れた後しか 開けない（業務開始が 押せない）＝ 入れ方の帯は 出ない形で 数える。
// ============================================================
import { test, expect } from '@playwright/test';

const SIZES = [
  [280, 600],
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 915],
  [440, 900],
  [568, 320],
  [640, 320],
  [667, 375],
  [740, 360],
  [844, 390],
  [932, 430],
];

async function open(page) {
  await page.route(/supabase\.co/, (r) => r.abort());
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
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#pwaBanner,#apkBanner{display:none!important}';
      document.head.appendChild(st);
    });
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(800);
}

for (const [w, h] of SIZES) {
  test(`走行画面が切れない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    const bad = [];
    for (const longd of [false, true]) {
      const r = await page.evaluate((longd) => {
        showScreen('driving');
        document.getElementById('driveFare').textContent = longd ? '1,234,567' : '0';
        document.getElementById('driveDist').textContent = longd ? '1234.56' : '0.00';
        return new Promise((res) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const sc = document.getElementById('screenDriving');
              sc.scrollTop = 0;
              const sr = sc.getBoundingClientRect();
              const floor = Math.min(sr.bottom, innerHeight) + 0.5;
              const out = [];
              const cards = document.querySelectorAll('.driving-grid > .meter-card');
              const items = [
                ['料金', cards[0]],
                ['距離', cards[1]],
                ['経由地', document.getElementById('waypointCard')],
                ['キャンセル', document.getElementById('btnCancelTrip')],
              ];
              for (const [nm, el] of items) {
                if (!el || !el.offsetParent) {
                  out.push(nm + ' 見えない');
                  continue;
                }
                const q = el.getBoundingClientRect();
                if (q.bottom > floor) out.push(`${nm} 下 +${Math.round(q.bottom - floor)}`);
                if (q.top < sr.top - 0.5) out.push(nm + ' 上');
              }
              document.querySelectorAll('.driving-grid .meter-value').forEach((v, i) => {
                const c = v.closest('.meter-card').getBoundingClientRect();
                const q = v.getBoundingClientRect();
                if (q.left < c.left - 0.5 || q.right > c.right + 0.5) out.push('数字' + i + ' 横');
              });
              if (document.documentElement.scrollWidth > innerWidth) out.push('横スクロール');
              res(out);
            })
          )
        );
      }, longd);
      for (const x of r) bad.push(`${longd ? '長い数字' : '短い数字'}: ${x}`);
    }
    expect(bad, `${w}x${h}`).toEqual([]);
  });
}
