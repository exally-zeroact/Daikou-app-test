/* global Business, showScreen, showOverlay, hideAllOverlays, updateBusinessDashboard */
// ============================================================
// ★見張り：空車の 画面の 本日売上は 基本 隠れ、押したら 出る★ 2026-12-24 URIAGE-KAKUSU
//   司さん「本日の売上は押したら売上の数字を出すようにして基本は隠して欲しい」
//   12-25「「タップで表示」にして見れるようにしてそのあとどこでも触ったらまた隠れるように」「見れるのは本日の売上のボタンだけ」
//   ①開いた 時は 数も ¥ も 見えない（字は「タップで表示」）②押す→出る・もう1回→隠れる・2度押し→隠れる
//   ③隠れて いる 間も 数は 書かれ、押したら 今の 数 ④代行・精算・業務終了から 戻る／履歴を 開く／アプリを 離れる → 隠れる
//   ⑤1秒ごとの 書き直しでは 閉じない ⑥全サイズで 札から はみ出さず、押しても 札の 高さが 変わらない
//   ⑦出ている 間は どこに 触れても 隠れ、触った 釦は 1回で 動く ⑧隠れて いる 時に 他を 押しても 出ない
//   ★わざと壊して 赤を 見た（2026-12-25・Chromium）★ 隠す CSS を 外す → 3本 赤／画面が 変わった 時の 隠し直しを 消す → 「driving から 戻る」赤／
//     アプリを 離れた 時の 隠し直しを 消す → 「アプリを 離れて 戻る」赤。戻すと 4本 緑。
//   ★「タップで表示」に した 時の 壊し（2026-12-25・Chromium）★ 触れた 所（pointerdown）で 隠さない → 2本 赤（もう1回・続けて 押す）／
//     隠した その 1回の click で また 出す → 同じ 2本 赤／狭い 幅の 14px を 16px に → 280 と 568x320 の はみ出しで 赤／
//     札の 外を 押しても 出す → ⑧と 読み上げの 2本 赤。戻すと 6本 緑。
// ============================================================
import { test, expect } from '@playwright/test';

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
        fare_total_yen: 12300,
        trip_count: 3,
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
  await page.waitForTimeout(500);
  await page.evaluate(() => showScreen('idle'));
}

const fuda = (page) => page.locator('#uriageFuda');
const su = (page) => page.locator('#uriageSu');
async function kakureteru(page, itsu) {
  await expect(su(page), itsu + '：数が 隠れる').toBeHidden();
  const ji = await fuda(page).evaluate((e) => e.innerText);
  expect(ji, itsu + '：見える 字に 数も ¥ も 無い').not.toMatch(/[¥0-9]/);
  expect(ji, itsu + '：「タップで表示」が 在る').toContain('タップで表示');
}

test('基本は 隠れ・押すと 出る・もう1回で 隠れる・2度押し', async ({ page }) => {
  await open(page);
  await kakureteru(page, '開いた 時');
  await fuda(page).click();
  await expect(su(page)).toBeVisible();
  await expect(su(page)).toHaveText(/^¥[\d,]+$/);
  expect(await fuda(page).evaluate((e) => e.innerText)).not.toContain('タップ');
  await page.waitForTimeout(2300); // 1秒ごとの 書き直しで 閉じない
  await expect(su(page)).toBeVisible();
  await fuda(page).click();
  await kakureteru(page, 'もう1回');
  await fuda(page).dblclick();
  await kakureteru(page, '2度押し');
  await fuda(page).focus();
  await page.keyboard.press('Enter');
  await expect(su(page)).toBeVisible();
});

test('隠れている 間も 数は 書かれ、押すと 今の 数', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const moto = Business.getReport.bind(Business);
    Business.getReport = () => Object.assign({}, moto(), { fare_total_yen: 45600 });
    updateBusinessDashboard();
  });
  await kakureteru(page, '書き直した 後');
  await fuda(page).click();
  await expect(su(page)).toHaveText('¥45,600');
});

test('画面を 離れて 戻ると 隠れている', async ({ page }) => {
  await open(page);
  for (const na of ['driving', 'fare', 'businessReport', 'businessStart']) {
    await page.evaluate(() => showScreen('idle'));
    await fuda(page).click();
    await expect(su(page)).toBeVisible();
    await page.evaluate((n) => showScreen(n), na);
    await page.evaluate(() => showScreen('idle'));
    await kakureteru(page, na + ' から 戻る');
  }
  await fuda(page).click();
  await expect(su(page)).toBeVisible();
  await page.evaluate(() => showOverlay('history'));
  await page.waitForTimeout(200);
  await page.evaluate(() => hideAllOverlays());
  await page.waitForTimeout(400);
  await kakureteru(page, '履歴から 戻る');
  await fuda(page).click();
  await expect(su(page)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await kakureteru(page, 'アプリを 離れて 戻る');
  await fuda(page).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function');
  await page.evaluate(() => showScreen('idle'));
  await kakureteru(page, '読み直し');
});

test('全サイズ：はみ出さない・押しても 札の 高さが 同じ', async ({ page }) => {
  await open(page);
  const bad = [];
  for (const [w, h] of [
    [280, 600],
    [300, 600],
    [320, 568],
    [360, 740],
    [390, 844],
    [440, 900],
    [568, 320],
    [640, 360],
    [667, 375],
    [844, 390],
    [932, 430],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => {
      window.updateBusinessDashboard = () => {};
      showScreen('businessStart');
      showScreen('idle');
      document.getElementById('totalDist').textContent = '234.56';
      document.getElementById('fareTotalYen').textContent = '1,234,567';
    });
    const taka = [];
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(150);
      const r = await fuda(page).evaluate((c) => {
        const v = c.querySelector('.stat-value');
        const ten = c.querySelector('#uriageTen');
        const wa = ten.getBoundingClientRect();
        const cs = getComputedStyle(c);
        const k = c.getBoundingClientRect();
        // 「タップで表示」は 1行で、札の 余白の 内側に 収まる
        const ji = !ten.textContent
          ? 0
          : ten.getClientRects().length !== 1
            ? 999
            : Math.max(
                k.left + parseFloat(cs.paddingLeft) - wa.left,
                wa.right - (k.right - parseFloat(cs.paddingRight))
              );
        return { t: k.height, d: v.scrollWidth - v.clientWidth, ji };
      });
      taka.push(r.t);
      if (r.ji > 0.5) bad.push(`${w}x${h} タップで表示 が 出る ${r.ji}`);
      if (r.d > 1) bad.push(`${w}x${h} はみ出し ${r.d}`);
      if (i === 0) await fuda(page).click();
    }
    if (taka[0] < 44) bad.push(`${w}x${h} 押す 所が ${taka[0]}px`);
    if (Math.abs(taka[0] - taka[1]) > 1) bad.push(`${w}x${h} 高さ ${taka.join('→')}`);
  }
  expect(bad).toEqual([]);
});

// 空車の 画面で 触れる 所（釦の 動きは 数えるだけに 差し替える）
const KANSU = ['onHistory', 'onBusinessEnd', 'onMainBtn'];
async function kazoeru(page) {
  await page.evaluate((ks) => {
    window.__osu = {};
    ks.forEach((k) => {
      window.__osu[k] = 0;
      window[k] = () => {
        window.__osu[k]++;
      };
    });
  }, KANSU);
}
async function mannaka(page, sel) {
  return page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, sel);
}

test.describe('指で 触る', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('出ている 間は どこに 触れても 隠れ、釦は 1回で 動く。隠れて いる 時は 札の 外では 出ない', async ({
    page,
  }) => {
    await open(page);
    await kazoeru(page);
    const tokoro = await page.evaluate(() => {
      // 他の 3つの 札・余白・上の 帯
      const naka = (e) => {
        const r = e.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      };
      const fudas = [...document.querySelectorAll('.stats-dashboard .stat-card-large')].filter(
        (e) => e.id !== 'uriageFuda'
      );
      const d = document.querySelector('.stats-dashboard').getBoundingClientRect();
      return [
        ...fudas.map((e, i) => ['札' + (i + 1), ...naka(e)]),
        ['余白', 3, d.top + d.height / 2],
        ['帯の 題', ...naka(document.getElementById('appbarTitle'))],
      ];
    });
    expect(tokoro.length).toBe(5);
    for (const [na, x, y] of tokoro) {
      await page.touchscreen.tap(x, y);
      await kakureteru(page, '隠れて いる 時に ' + na);
      await fuda(page).tap();
      await expect(su(page), na + ' の 前に 出る').toBeVisible();
      await page.touchscreen.tap(x, y);
      await kakureteru(page, '出ている 時に ' + na);
    }
    const kutsu = [
      ['.btn-history', 'onHistory'],
      ['.btn-business-end', 'onBusinessEnd'],
      ['#btnMain', 'onMainBtn'],
    ];
    for (const [sel, k] of kutsu) {
      const [x, y] = await mannaka(page, sel);
      await page.touchscreen.tap(x, y);
      await kakureteru(page, '隠れて いる 時に ' + k);
      expect(await page.evaluate((n) => window.__osu[n], k)).toBe(1);
      await fuda(page).tap();
      await expect(su(page)).toBeVisible();
      await page.touchscreen.tap(x, y);
      await kakureteru(page, '出ている 時に ' + k);
      expect(await page.evaluate((n) => window.__osu[n], k), k + ' が 1回で 動く').toBe(2);
    }
  });

  test('続けて 押すと 出る・隠れるを 1回ずつ。画面を 送っても 隠れ、次の 1回で 出る', async ({
    page,
  }) => {
    await open(page);
    for (let i = 1; i <= 6; i++) {
      await fuda(page).tap();
      if (i % 2) await expect(su(page), i + '回目').toBeVisible();
      else await kakureteru(page, i + '回目');
    }
    await fuda(page).tap();
    await expect(su(page)).toBeVisible();
    // 札の 上から 画面を 送る＝指が 着いて 取り消される（click は 来ない）
    await fuda(page).evaluate((e) => {
      const o = { bubbles: true, pointerId: 9, pointerType: 'touch' };
      e.dispatchEvent(new PointerEvent('pointerdown', o));
      e.dispatchEvent(new PointerEvent('pointercancel', o));
    });
    await kakureteru(page, '画面を 送った 時');
    await fuda(page).tap();
    await expect(su(page), '送った 後の 1回で 出る').toBeVisible();
    // 指で 触れない 押し（読み上げの 操作）
    await page.evaluate(() => document.querySelector('.stats-dashboard').click());
    await kakureteru(page, '読み上げの 操作で 他を 押す');
    await fuda(page).evaluate((e) => e.click());
    await expect(su(page)).toBeVisible();
    await fuda(page).evaluate((e) => e.click());
    await kakureteru(page, '読み上げの 操作で もう1回');
  });
});
