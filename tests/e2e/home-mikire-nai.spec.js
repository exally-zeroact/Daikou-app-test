/* global showScreen, updateStartButtonsGate, updateResumeFromStartVisibility */
// ============================================================
// ★見張り：ホーム（業務開始の画面）で 赤い 但し書き「前回の業務を引き継ぐ場合は」が 切れない★ 2026-12-14
//
//   司さん（12-14 Android の 絵）「画面みきれとるやないか」＝赤い 但し書きの 上半分が 消えていた。
//   訳＝業務開始の 白い 縁（box-shadow・下へ 24px）が、12px 下の 但し書きの 上 12px を 塗っていた。
//   見え方（塗り）は 要素の 位置では 分からない＝★絵を 撮って 但し書きの 上半分に 赤い 点が 在るかを 数える★。
//   縦 280〜440・横 568〜932 で 2つ 数える：
//     ①下まで 巻いた 所（業務開始が 元の 位置）で 但し書きの 上半分に 赤い 字が 在る。
//     ②中身が 溢れて 業務開始が 下に 貼り付く 時（280〜375 縦・横 全部＝10）、その 下の 白い 帯に 但し書きが はみ出さない
//       （直しで 但し書きを 縁より 上に 重ねた＝その 横の 崩れを 縛る）。
//   ★わざと壊して赤を見た（2026-12-14）★ index-src/0930.css の 但し書きの z-index を 外すと 赤＝3（390x844・412x915・440x900＝溢れない 時・司さんの 絵の 形）。
//     溢れる 時は 別の 白い 帯（bs-afure・下 14px）で 字に 掛かるのは 2px だけ＝前から 読めていた。直した後は 13 全部 緑。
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
    // 前回の 業務が 終わっていない（limbo）＝但し書きと［業務再開］が 出る 形
    localStorage.setItem(
      'daikou_business_state',
      JSON.stringify({
        active: false,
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

// 絵の 一部を 撮って 赤い 点（#ff3b30 の 字）を 数える
async function akai(page, clip) {
  const png = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let k = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 150 && d[i + 2] < 150) k++;
    return k;
  }, png.toString('base64'));
}

// 巻く 位置を 決めて 業務開始・但し書き・業務再開 の 位置を 測る
function hakaru(page, made) {
  return page.evaluate(
    (made) =>
      new Promise((res) => {
        const sc = document.getElementById('screenBusinessStart');
        sc.scrollTop = made ? sc.scrollHeight : 0;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const out = [];
            const btn = sc.querySelector('.btn-business-start');
            const note = document.getElementById('resumeNote');
            const res2 = document.getElementById('btnResumeFromStart');
            for (const [nm, el] of [
              ['業務開始', btn],
              ['但し書き', note],
              ['業務再開', res2],
            ]) {
              if (!el || !el.offsetParent) out.push(nm + ' 見えない');
            }
            if (out.length) return res({ out });
            const sr = sc.getBoundingClientRect();
            const floor = Math.min(sr.bottom, innerHeight);
            const b = btn.getBoundingClientRect();
            const n = note.getBoundingClientRect();
            if (made) {
              for (const [nm, el] of [
                ['但し書き', note],
                ['業務再開', res2],
              ]) {
                const q = el.getBoundingClientRect();
                if (q.bottom > floor + 0.5) out.push(`${nm} 下 +${Math.round(q.bottom - floor)}`);
              }
              if (document.documentElement.scrollWidth > innerWidth) out.push('横スクロール');
            }
            res({
              out,
              afure: sc.classList.contains('bs-afure'),
              // 業務開始が 下に 貼り付いている（元の 位置より 上に 居る）
              hari: n.top - b.bottom > 13,
              note: { x: Math.max(0, n.left), y: Math.max(0, n.top), width: n.width, height: 9 },
              obi: {
                x: 0,
                y: b.bottom,
                width: innerWidth,
                height: Math.max(1, Math.min(14, floor - b.bottom)),
              },
            });
          })
        );
      }),
    made
  );
}

for (const [w, h] of SIZES) {
  test(`ホームの但し書きが切れない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await page.evaluate(() => {
      // 開いた 時（navigate）に 許可の 印は 消える＝許可した 後の 形に してから 出す
      sessionStorage.setItem('sensorGranted', '1');
      showScreen('businessStart');
      if (typeof updateStartButtonsGate === 'function') updateStartButtonsGate();
      if (typeof updateResumeFromStartVisibility === 'function') updateResumeFromStartVisibility();
    });
    await page.waitForTimeout(300);
    const bad = [];
    // ① 巻く 前：業務開始が 下に 貼り付く 時、その 下の 白い 帯に 但し書きの 字が はみ出さない
    const a = await hakaru(page, false);
    bad.push(...a.out);
    if (!a.out.length && a.hari) {
      const k = await akai(page, a.obi);
      if (k > 0) bad.push(`貼り付いた 業務開始の 下の 帯に 但し書きが 出ている（赤い点 ${k}）`);
    }
    // ② 下まで 巻いた 後：但し書きの 上 9px（1行目の 上半分）に 赤い 字が 在る＝白い 縁に 塗られていない
    const z = await hakaru(page, true);
    bad.push(...z.out);
    if (!z.out.length) {
      const k = await akai(page, z.note);
      if (k < 20) bad.push(`但し書きの 上半分が 塗られている（赤い点 ${k}）`);
    }
    expect(bad, `${w}x${h}`).toEqual([]);
  });
}
