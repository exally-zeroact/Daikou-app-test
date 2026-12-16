/* global showScreen */
// ============================================================
// ★見張り：業務中の 釦（空車・走行・精算）は 塗りの 地に 白い 字・字は 大きく・★箱の 大きさは 前と 同じ★ 2026-12-15
//
//   司さん（コンサル経由 12-15）「業務中の ボタンが 全部 見にくい・代行開始 みたいに 背景色＋白文字・文字を 大きく」
//   同日 直し「ボタン 背景 自体の 大きさは 変えるな」。
//   縦 280〜440・横 568〜932 × 3画面 で 釦ごとに 数える：
//     ①箱（幅x高さ）が、同じ 画面で <style id=gyoumuchu-btn> を 外した 時（＝前）と 1px 以内（CI の 字体でも 同じ 物差し・12-15 表の 値は CI で 2px ずれた）
//     ②字が 前より 大きい（司さん「文字大きくしてないやん」）
//     ③字は 白・地は 塗り（白でも 透明でも ない）
//     ④字が 箱から はみ出さない
//     ⑤1つの 字の 塊（文字の 節）の 途中で 行が 折れない（縦の 戻る が 280 で「戻／る」と 割れていた・同日 コンサル）
//     ⑥字の 正方形(1em)が 枠の 内側から 2px 以上 離れる（12-15 司さん「文字同士の 間隔も とって まだ 大きく できるやろ」＝字を 箱に 入る 一番 大きい 所まで 上げた）
//     ⑦字の 間は 0.1em（縦の 走行に戻る は 幅が 字で 決まる＝字も 間も 前の まま）
//     ⑧横（幅＞高さ）は 右の 列で 上下に 並ぶ 釦の 間が 16px 以上・どの 釦も 画面の 中（12-15 夜 司さん 写真5「横の 釦 同士の 隙間が なさ過ぎ」）
//   ★字体は 試験の 写しを 渡す★（12-15 夜 WebKit CI 赤 af95d57・03a26d3 の 直し）：前の 箱は 行の 高さ normal＝字体で 変わる。
//     WebKit の 組は 外の 通信を 届かない 代理へ 向ける＝Google の Noto Sans JP が 決して 届かず 別の 字体で 前を 測って 45（本物は 47）。
//     ⇒ Google の 字体の 通信を tests/e2e/fonts/ の 写し（Google の text= で 切った 本物と 同じ 字体・README）で 返し、
//       Noto Sans JP が 読めた と 確かめてから 測る。読めなければ 赤（黙って 別の 字体で 測らない）。
//   12-15 夜 v3：縦の 字は 箱の 6割弱に 落とした（司さん 写真4・6「縦の 文字が 大きすぎる」）＝②は 前（15/13px）より 大きい ままを 数える。
//   ★わざと壊して赤を見た（2026-12-15・Chromium）★ 字の 間を 0 に→赤 63／履歴・業務終了を 40px に→枠に 付く 赤 14／
//     見出しの nowrap を 外す→ fare 280 で「戻／る」の 折れ＝赤 1。戻すと 3本 全部 緑。
// ============================================================
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// 表を 取り直す 時だけ：GYO_KIROKU=<道> GYO_PAGE=<前の index を 写した 名> で 走らせると 測った 値を 書き出す（試験は しない）
const KIROKU = process.env.GYO_KIROKU;
const PAGE = '/' + (process.env.GYO_PAGE || 'index.html');

const SIZES = [
  '280x600',
  '300x640',
  '320x568',
  '360x740',
  '390x844',
  '414x896',
  '440x900',
  '568x320',
  '667x375',
  '844x390',
  '932x430',
];

const SCR = ['idle', 'driving', 'fare'];

async function open(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.route(/fonts\.googleapis\.com\/css2/, (r) =>
    r.fulfill({
      contentType: 'text/css',
      body: [400, 700, 900]
        .map(
          (w) =>
            `@font-face{font-family:'Noto Sans JP';font-style:normal;font-weight:${w};font-display:swap;` +
            `src:url(https://fonts.gstatic.com/shiken/noto-sans-jp-${w}.woff2) format('woff2')}`
        )
        .join('\n'),
    })
  );
  await page.route(/fonts\.gstatic\.com\/shiken\//, (r) =>
    r.fulfill({
      contentType: 'font/woff2',
      body: fs.readFileSync('tests/e2e/fonts/' + r.request().url().split('/').pop()), // 試験は repo の 根で 走る
    })
  );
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
  const noto = await page.evaluate(async () => {
    const t =
      '履歴業務終了代行開始精算確定キャンセル追加料金値引き請求書←走行に戻る';
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('400 15px "Noto Sans JP"', t),
          document.fonts.load('700 15px "Noto Sans JP"', t),
        ]),
        new Promise((r) => setTimeout(r, 20000)),
      ]);
      await document.fonts.ready;
    } catch (e) {
      /* 下で 数える */
    }
    return [...document.fonts].filter(
      (f) => f.family.replace(/["']/g, '') === 'Noto Sans JP' && f.status === 'loaded'
    ).length;
  });
  expect(noto, 'Noto Sans JP が 読めていない＝前の 箱が 別の 字体で 測られる').toBeGreaterThan(0);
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
      // 字の 正方形（1em）が 枠の 内側から 2px 以上 離れて いるか（字を 箱いっぱいに 上げた・行の 高さより 大きい 字は 上下の 余白に 入る）
      const hami = [];
      const bl = parseFloat(c.borderLeftWidth);
      const bt = parseFloat(c.borderTopWidth);
      const tw = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const s = n.textContent;
        const nc = getComputedStyle(n.parentElement);
        const nfs = parseFloat(nc.fontSize);
        const nls = parseFloat(nc.letterSpacing) || 0;
        let prev = null;
        for (let i = 0; i < s.length; i++) {
          if (!s[i].trim()) continue;
          const g = document.createRange();
          g.setStart(n, i);
          g.setEnd(n, i + 1);
          const q = g.getClientRects()[0];
          if (!q) continue;
          const cy = (q.top + q.bottom) / 2;
          if (
            cy - nfs / 2 < r.top + bt + 2 ||
            cy + nfs / 2 > r.bottom - bt - 2 ||
            q.left < r.left + bl + 2 ||
            q.right - nls > r.right - bl - 2
          )
            hami.push(s[i]);
          const top = Math.round(q.top);
          if (prev !== null && Math.abs(top - prev) > 3)
            wari.push(s.slice(Math.max(0, i - 2), i) + '／' + s.slice(i, i + 2));
          prev = top;
        }
      }
      out[x.textContent.trim().replace(/\s+/g, ' ').slice(0, 12)] = {
        id: x.id,
        w: r.width,
        h: r.height,
        fs: (() => {
          const t = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
          for (let n = t.nextNode(); n; n = t.nextNode())
            if (n.textContent.trim()) return parseFloat(getComputedStyle(n.parentElement).fontSize);
          return parseFloat(c.fontSize);
        })(),
        col: c.color,
        bg: c.backgroundColor,
        ov: x.scrollWidth > x.clientWidth + 1,
        ls: parseFloat(c.letterSpacing) || 0,
        wari,
        hami,
      };
    }
    return out;
  });
}

// 1画面 1本：開くのは 1回・幅は 開き直さずに 変える（33本 開き直しは 10分 越え・12-15 測った）
for (const scr of SCR) {
  test(`業務中の釦 ${scr}`, async ({ page }) => {
    test.setTimeout(120000);
    const [w0, h0] = SIZES[0].split('x').map(Number);
    await open(page, w0, h0);
    await page.evaluate((s) => {
      sessionStorage.setItem('sensorGranted', '1');
      showScreen(s);
    }, scr);
    const bad = [];
    for (const size of SIZES) {
      const key = scr + ' ' + size;
      const [w, h] = size.split('x').map(Number);
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const got = await hakaru(page);
      await page.evaluate(() => (document.getElementById('gyoumuchu-btn').disabled = true));
      await page.waitForTimeout(150);
      const mae = await hakaru(page);
      await page.evaluate(() => (document.getElementById('gyoumuchu-btn').disabled = false));
      await page.waitForTimeout(150);
      // ⑧横の 右の 列の 間・画面の 中
      if (w > h) {
        const ma = await page.evaluate(() => {
          const bs = [...document.querySelectorAll('button')]
            .filter((x) => !x.closest('header,nav,.app-bar,#appBar,.bottom-nav,#bottomNav'))
            .filter((x) => !/gear|haguruma|settings-fab|nav|obd|close/i.test(x.id + x.className))
            .filter((x) => x.offsetParent)
            .map((x) => ({ n: x.textContent.trim().slice(0, 6), r: x.getBoundingClientRect() }));
          const out = [];
          for (const b of bs)
            if (
              b.r.top < -0.5 ||
              b.r.bottom > innerHeight + 0.5 ||
              b.r.left < -0.5 ||
              b.r.right > innerWidth + 0.5
            )
              out.push(`${b.n} 画面の 外 ${Math.round(b.r.top)}-${Math.round(b.r.bottom)}`);
          const col = bs
            .filter((b) => b.r.left > innerWidth * 0.6)
            .sort((a, b) => a.r.top - b.r.top);
          for (let i = 1; i < col.length; i++) {
            const g = col[i].r.top - col[i - 1].r.bottom;
            if (g < 15.5) out.push(`${col[i - 1].n}→${col[i].n} 間 ${Math.round(g)}px`);
          }
          return out;
        });
        for (const m of ma) bad.push(`${key} ${m}`);
      }
      if (KIROKU) {
        fs.appendFileSync(KIROKU, JSON.stringify([key, got, mae]) + '\n');
        continue;
      }
      if (Object.keys(got).length < 2) bad.push(`${key} 釦が 出ていない`);
      for (const nm of Object.keys(got)) {
        const g = got[nm];
        const y = mae[nm];
        if (!y) {
          bad.push(`${key} ${nm} 前に 無い`);
          continue;
        }
        // 端末の 倍率で 1px の 丸めが 出る（直していない 代行開始も 117↔118）＝1px までは 同じと 数える
        if (Math.abs(g.w - y.w) > 1.5 || Math.abs(g.h - y.h) > 1.5)
          bad.push(
            `${key} ${nm} 箱 ${Math.round(g.w)}x${Math.round(g.h)}（前 ${Math.round(y.w)}x${Math.round(y.h)}）`
          );
        // 縦の 走行に戻るは 幅が 字で 決まる＝字を 上げると 箱が 伸びる＝字の 大きさは 前の まま（12-15 測った）
        //   12-17 但し書きを 消した＝名前では 見分けられない（横の 釦と 同じ 字）＝id で 見る
        const habaWaJi = g.id === 'btnBackPortrait';
        if (!habaWaJi && !(g.fs > y.fs))
          bad.push(`${key} ${nm} 字 ${g.fs}px（前 ${y.fs}px）＝大きく なっていない`);
        if (g.col !== 'rgb(255, 255, 255)') bad.push(`${key} ${nm} 字の色 ${g.col}`);
        if (/rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(g.bg))
          bad.push(`${key} ${nm} 地 ${g.bg}`);
        if (g.ov) bad.push(`${key} ${nm} はみ出し`);
        if (g.hami.length) bad.push(`${key} ${nm} 字が 枠に 付く・出る ${g.hami.join('')}`);
        // 字の 間（12-15 司さん「文字同士の 間隔も とって」）＝縦の 走行に戻る（幅が 字で 決まる）の 外は 0.1em
        if (!habaWaJi && !(g.ls >= g.fs * 0.09))
          bad.push(`${key} ${nm} 字の間 ${g.ls}px（字 ${g.fs}px）`);
        if (g.wari.length) bad.push(`${key} ${nm} 字の途中で折れ ${g.wari.join(' ')}`);
      }
    }
    expect(bad).toEqual([]);
  });
}
