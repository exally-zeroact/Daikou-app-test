/* global showScreen */
// ============================================================
// ★見張り：業務中の 釦（空車・走行・精算）は 塗りの 地に 白い 字・字は 大きく・★箱の 大きさは 前と 同じ★ 2026-12-15
//
//   司さん（コンサル経由 12-15）「業務中の ボタンが 全部 見にくい・代行開始 みたいに 背景色＋白文字・文字を 大きく」
//   同日 直し「ボタン 背景 自体の 大きさは 変えるな」。
//   縦 280〜440・横 568〜932 × 3画面 で 釦ごとに 数える：
//     ①箱（幅x高さ）が 直す前（88f742cbb）を この 試験の 端末（WebKit・iPhone 13）で 測った 値と 1px 以内（下の MAE）
//     ②字の 大きさが 決めた 値（縦 18／小 16・横 18／キャンセル 17／戻る 14・縦の 戻る 13 は そのまま）
//     ③字は 白・地は 塗り（白でも 透明でも ない）
//     ④字が 箱から はみ出さない
//     ⑤1つの 字の 塊（文字の 節）の 途中で 行が 折れない（縦の 戻る が 280 で「戻／る」と 割れていた・同日 コンサル）
//   ★わざと壊して赤を見た（2026-12-15）★ 見出しの nowrap を 外す→ fare 280・300 で「戻／る」の 折れ＝赤 2／
//     横の 戻るを 前の 選び方（.show の 13px が 勝つ）に 戻す→ 字 13px＝赤 4／履歴の 地を #fff に→ 地＝赤 11。戻すと 3本 全部 緑。
// ============================================================
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// 表を 取り直す 時だけ：GYO_KIROKU=<道> GYO_PAGE=<前の index を 写した 名> で 走らせると 測った 値を 書き出す（試験は しない）
const KIROKU = process.env.GYO_KIROKU;
const PAGE = '/' + (process.env.GYO_PAGE || 'index.html');

// [画面 幅x高さ, {釦の 字の 頭12字: [箱 幅x高さ, 字の 大きさ px]}]
const MAE = [
  ['idle 280x600', { 履歴: ['224x47', 18], 業務終了: ['224x47', 18], 代行開始: ['248x62', 18] }],
  ['idle 300x640', { 履歴: ['244x47', 18], 業務終了: ['244x47', 18], 代行開始: ['268x62', 18] }],
  ['idle 320x568', { 履歴: ['264x47', 18], 業務終了: ['264x47', 18], 代行開始: ['288x62', 18] }],
  ['idle 360x740', { 履歴: ['304x47', 18], 業務終了: ['304x47', 18], 代行開始: ['328x62', 18] }],
  ['idle 390x844', { 履歴: ['334x47', 18], 業務終了: ['334x47', 18], 代行開始: ['358x62', 18] }],
  ['idle 414x896', { 履歴: ['358x47', 18], 業務終了: ['358x47', 18], 代行開始: ['382x62', 18] }],
  ['idle 440x900', { 履歴: ['384x47', 18], 業務終了: ['384x47', 18], 代行開始: ['408x62', 18] }],
  ['idle 568x320', { 履歴: ['118x53', 18], 業務終了: ['118x53', 18], 代行開始: ['118x49', 18] }],
  ['idle 667x375', { 履歴: ['118x53', 18], 業務終了: ['118x53', 18], 代行開始: ['118x49', 18] }],
  ['idle 844x390', { 履歴: ['118x53', 18], 業務終了: ['118x53', 18], 代行開始: ['118x49', 18] }],
  ['idle 932x430', { 履歴: ['118x53', 18], 業務終了: ['118x53', 18], 代行開始: ['118x49', 18] }],
  [
    'driving 280x600',
    {
      キャンセル: ['248x41', 18],
      追加料金: ['76x43', 16],
      値引き: ['76x43', 16],
      請求書: ['76x43', 16],
      確定: ['248x49', 18],
    },
  ],
  [
    'driving 300x640',
    {
      キャンセル: ['268x47', 18],
      追加料金: ['83x43', 16],
      値引き: ['83x43', 16],
      請求書: ['83x43', 16],
      確定: ['268x49', 18],
    },
  ],
  [
    'driving 320x568',
    {
      キャンセル: ['288x41', 18],
      追加料金: ['89x43', 16],
      値引き: ['89x43', 16],
      請求書: ['89x43', 16],
      確定: ['288x49', 18],
    },
  ],
  [
    'driving 360x740',
    {
      キャンセル: ['328x47', 18],
      追加料金: ['103x43', 16],
      値引き: ['103x43', 16],
      請求書: ['103x43', 16],
      確定: ['328x49', 18],
    },
  ],
  [
    'driving 390x844',
    {
      キャンセル: ['358x47', 18],
      追加料金: ['113x43', 16],
      値引き: ['113x43', 16],
      請求書: ['113x43', 16],
      確定: ['358x49', 18],
    },
  ],
  [
    'driving 414x896',
    {
      キャンセル: ['382x47', 18],
      追加料金: ['121x43', 16],
      値引き: ['121x43', 16],
      請求書: ['121x43', 16],
      確定: ['382x49', 18],
    },
  ],
  [
    'driving 440x900',
    {
      キャンセル: ['408x47', 18],
      追加料金: ['129x43', 16],
      値引き: ['129x43', 16],
      請求書: ['129x43', 16],
      確定: ['408x49', 18],
    },
  ],
  [
    'driving 568x320',
    {
      キャンセル: ['146x36', 17],
      追加料金: ['118x49', 18],
      値引き: ['118x49', 18],
      請求書: ['118x49', 18],
      確定: ['118x49', 18],
    },
  ],
  [
    'driving 667x375',
    {
      キャンセル: ['189x44', 17],
      追加料金: ['118x49', 18],
      値引き: ['118x49', 18],
      請求書: ['118x49', 18],
      確定: ['118x49', 18],
    },
  ],
  [
    'driving 844x390',
    {
      キャンセル: ['270x44', 17],
      追加料金: ['118x49', 18],
      値引き: ['118x49', 18],
      請求書: ['118x49', 18],
      確定: ['118x49', 18],
    },
  ],
  [
    'driving 932x430',
    {
      キャンセル: ['310x44', 17],
      追加料金: ['118x49', 18],
      値引き: ['118x49', 18],
      請求書: ['118x49', 18],
      確定: ['118x49', 18],
    },
  ],
  ['fare 280x600', { '← 走行に戻る（まだ到着': ['248x57', 13], 精算終了: ['248x62', 18] }],
  ['fare 300x640', { '← 走行に戻る（まだ到着': ['268x57', 13], 精算終了: ['268x62', 18] }],
  ['fare 320x568', { '← 走行に戻る（まだ到着': ['269x38', 13], 精算終了: ['288x62', 18] }],
  ['fare 360x740', { '← 走行に戻る（まだ到着': ['269x38', 13], 精算終了: ['328x62', 18] }],
  ['fare 390x844', { '← 走行に戻る（まだ到着': ['269x38', 13], 精算終了: ['358x62', 18] }],
  ['fare 414x896', { '← 走行に戻る（まだ到着': ['269x38', 13], 精算終了: ['382x62', 18] }],
  ['fare 440x900', { '← 走行に戻る（まだ到着': ['269x38', 13], 精算終了: ['408x62', 18] }],
  ['fare 568x320', { '← 走行に戻る': ['118x51', 14], 精算終了: ['118x49', 18] }],
  ['fare 667x375', { '← 走行に戻る': ['118x51', 14], 精算終了: ['118x49', 18] }],
  ['fare 844x390', { '← 走行に戻る': ['118x51', 14], 精算終了: ['118x49', 18] }],
  ['fare 932x430', { '← 走行に戻る': ['118x51', 14], 精算終了: ['118x49', 18] }],
];

const SCR = ['idle', 'driving', 'fare'];

async function open(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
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
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function', null, { timeout: 20000 });
  await page.waitForTimeout(800);
}

function hakaru(page) {
  return page.evaluate(() => {
    const out = {};
    const bs = [...document.querySelectorAll('button')]
      .filter((x) => !x.closest('header,nav,.app-bar,#appBar,.bottom-nav,#bottomNav'))
      .filter((x) => !/gear|haguruma|settings-fab|nav|obd|close/i.test(x.id + x.className))
      .filter((x) => x.offsetParent);
    for (const x of bs) {
      const r = x.getBoundingClientRect();
      const c = getComputedStyle(x);
      // 字の 節（text node）ごとに 1字ずつ 上端を 見て、節の 途中で 行が 変わったら 割れ
      const wari = [];
      const tw = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const s = n.textContent;
        let prev = null;
        for (let i = 0; i < s.length; i++) {
          if (!s[i].trim()) continue;
          const g = document.createRange();
          g.setStart(n, i);
          g.setEnd(n, i + 1);
          const q = g.getClientRects()[0];
          if (!q) continue;
          const top = Math.round(q.top);
          if (prev !== null && Math.abs(top - prev) > 3)
            wari.push(s.slice(Math.max(0, i - 2), i) + '／' + s.slice(i, i + 2));
          prev = top;
        }
      }
      out[x.textContent.trim().replace(/\s+/g, ' ').slice(0, 12)] = {
        w: r.width,
        h: r.height,
        fs: parseFloat(c.fontSize),
        col: c.color,
        bg: c.backgroundColor,
        ov: x.scrollWidth > x.clientWidth + 1,
        wari,
      };
    }
    return out;
  });
}

// 1画面 1本：開くのは 1回・幅は 開き直さずに 変える（33本 開き直しは 10分 越え・12-15 測った）
for (const scr of SCR) {
  test(`業務中の釦 ${scr}`, async ({ page }) => {
    test.setTimeout(120000);
    const rows = MAE.filter(([k]) => k.startsWith(scr + ' '));
    const [w0, h0] = rows[0][0].split(' ')[1].split('x').map(Number);
    await open(page, w0, h0);
    await page.evaluate((s) => {
      sessionStorage.setItem('sensorGranted', '1');
      showScreen(s);
    }, scr);
    const bad = [];
    for (const [key, want] of rows) {
      const [w, h] = key.split(' ')[1].split('x').map(Number);
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const got = await hakaru(page);
      if (KIROKU) {
        fs.appendFileSync(KIROKU, JSON.stringify([key, got]) + '\n');
        continue;
      }
      for (const [nm, [box, fs2]] of Object.entries(want)) {
        const g = got[nm];
        if (!g) {
          bad.push(`${key} ${nm} 見えない`);
          continue;
        }
        const [bw, bh] = box.split('x').map(Number);
        // 端末の 倍率で 1px の 丸めが 出る（直していない 代行開始も 117↔118）＝1px までは 同じと 数える
        if (Math.abs(g.w - bw) > 1.5 || Math.abs(g.h - bh) > 1.5)
          bad.push(`${key} ${nm} 箱 ${Math.round(g.w)}x${Math.round(g.h)}（前 ${box}）`);
        if (g.fs !== fs2) bad.push(`${key} ${nm} 字 ${g.fs}px（決め ${fs2}）`);
        if (g.col !== 'rgb(255, 255, 255)') bad.push(`${key} ${nm} 字の色 ${g.col}`);
        if (/rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(g.bg))
          bad.push(`${key} ${nm} 地 ${g.bg}`);
        if (g.ov) bad.push(`${key} ${nm} はみ出し`);
        if (g.wari.length) bad.push(`${key} ${nm} 字の途中で折れ ${g.wari.join(' ')}`);
      }
    }
    expect(bad).toEqual([]);
  });
}
