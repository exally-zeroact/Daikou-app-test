/* global showScreen, updateWaypointCardUI, Business */
// ============================================================
// ★見張り：走行画面の 経由地の札の 決まった字が 言葉の途中で 折れない★ 2026-12-12 コンサル赤
//
//   コンサル（12-12 本物の絵 32枚）「横 568/640 で『経由地点/を記録』『経由地点を記/録』
//     『タップで現/在地の住所/を記録』・縦 280x600 で『…住所を記/録』＝1字だけの行・言葉の途中の折れ」
//   ⇒ 縦 280〜440・横 568〜932 の 16 大きさ × 短い数字／長い数字 × 記録前／記録後 で、
//     決まった字の 各行を 字の位置から 組み立て、1字だけの行・言葉（経由地点・記録・現在地・住所・タップ・追加）の
//     途中の折れ・札の 右へ はみ出し を 数える。
//   ★わざと壊して赤を見た（2026-12-12）★ index.html の .wp-kw（keep-all）を 外すと 赤5（280x600・568x320・640x320・667x375・740x360・chromium）・直した後は 16 全部 緑。
// ============================================================
import { test, expect } from '@playwright/test';

const SIZES = [
  [280, 600],
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [393, 852],
  [412, 915],
  [414, 736],
  [430, 932],
  [440, 900],
  [568, 320],
  [640, 320],
  [667, 375],
  [740, 360],
  [844, 390],
  [932, 430],
];
const WORDS = ['経由地点', '記録', '現在地', '住所', 'タップ', '追加', '登録'];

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
  test(`経由地の札の字が 言葉の途中で折れない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    const bad = [];
    for (const longd of [false, true]) {
      for (const rec of [false, true]) {
        const r = await page.evaluate(
          ([longd, rec, WORDS]) => {
            showScreen('driving');
            document.getElementById('driveFare').textContent = longd ? '1,234,567' : '0';
            document.getElementById('driveDist').textContent = longd ? '1234.56' : '0.00';
            if (rec) {
              Business.getCurrentTrip = () => ({
                start_address: '本町',
                waypoints: [{ address: '中町' }],
              });
              Business.getCurrentLiveAddress = () => null;
              updateWaypointCardUI();
            }
            return new Promise((res) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  const out = [];
                  const card = document.getElementById('waypointCard').getBoundingClientRect();
                  const kws = rec
                    ? document.querySelectorAll('#waypointSub .wp-kw')
                    : document.querySelectorAll('#waypointTitle .wp-kw, #waypointSub .wp-kw');
                  if (!kws.length) out.push('決まった字が無い');
                  kws.forEach((kw) => {
                    const lines = [];
                    const tw = document.createTreeWalker(kw, NodeFilter.SHOW_TEXT);
                    let n;
                    while ((n = tw.nextNode())) {
                      for (let i = 0; i < n.data.length; i++) {
                        const ch = n.data[i];
                        if (!ch.trim()) continue;
                        const rg = document.createRange();
                        rg.setStart(n, i);
                        rg.setEnd(n, i + 1);
                        const q = rg.getBoundingClientRect();
                        if (q.right > card.right + 0.5) out.push('右へはみ出し「' + ch + '」');
                        const last = lines[lines.length - 1];
                        if (last && Math.abs(last.top - q.top) < q.height / 2) last.s += ch;
                        else lines.push({ top: q.top, s: ch });
                      }
                    }
                    const ls = lines.map((l) => l.s);
                    ls.forEach((s) => {
                      if (s.length === 1) out.push('1字の行「' + s + '」 ' + ls.join('/'));
                    });
                    for (let i = 0; i + 1 < ls.length; i++) {
                      const j = ls[i] + '|' + ls[i + 1];
                      for (const wd of WORDS)
                        for (let k = 1; k < wd.length; k++)
                          if (j.includes(wd.slice(0, k) + '|' + wd.slice(k)))
                            out.push('「' + wd + '」の途中で折れ ' + ls.join('/'));
                    }
                  });
                  res(out);
                })
              )
            );
          },
          [longd, rec, WORDS]
        );
        for (const x of r)
          bad.push(`${longd ? '長い数字' : '短い数字'}・${rec ? '記録後' : '記録前'}: ${x}`);
      }
    }
    expect(bad, `${w}x${h}`).toEqual([]);
  });
}
