// ============================================================
// ★見張り：入力の 画面の 1週間の 帯★ 2026-12-26（JIMUSHO-AN1 J3・司さんが 選んだ 案1＋日付だけ 案3）
//   ①週は 日曜 始まり・年またぎ・月またぎ・日曜・土曜・うるう日で 正しい・月の 字は 選んだ 日の 月
//   ②日を 押すと その 日を 読む（倉庫へ 頼んだ 日付で 見る）・欄と 印も 同じ 日
//   ③‹ › は 1日ずつ・土→日と 年末を またぐと 週が 変わる
//   ④打って すぐ 別の 日を 押しても 元の 日に 入る
// ★わざと壊して 赤に なった 記録★ 2026-12-26（nyuryoku.html を 1か所ずつ 壊して chromium で 回した・戻すと 3本とも 緑）
//   週の 始まりを 1日 ずらす（i - w + 1）→ ①②④ が 赤
//   日を 押しても 読みに 行かない（onchange を 呼ばない）→ ②④ が 赤
//   › を 7日 送りに する → ②（③）が 赤
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');

test.use({ timezoneId: 'Asia/Tokyo' });

// 帯に 出ている 物
const obi = (page) =>
  page.evaluate(() => {
    const now = document.querySelectorAll('.hib[aria-current="date"]');
    return {
      ran: document.getElementById('hiSel').value,
      tsuki: document.getElementById('hiTsuki').textContent,
      hibi: [...document.querySelectorAll('.hib span')].map((x) => x.textContent).join(' '),
      ima: [...now].map((x) => x.getAttribute('aria-label')).join('|'),
    };
  });

// 倉庫へ 頼んだ 日（dk_day_extras の pay_date）を 覚える
const oboeru = (page) =>
  page.evaluate(() => {
    window.__hi = [];
    const moto = window.DKSession.softList;
    window.DKSession.softList = function (s, p, st) {
      const m = /^dk_day_extras\?.*pay_date=eq\.([\d-]+)/.exec(p);
      if (m) window.__hi.push(m[1]);
      return moto.call(this, s, p, st);
    };
  });
const saigo = (page) => page.evaluate(() => window.__hi[window.__hi.length - 1]);

test('① 週の 数え（年・月またぎ・日曜・土曜・うるう日）', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, K.zairyou(), '2026-08-01');
  const HYOU = [
    ['2026-12-31', '2026年12月 ▼', '27 28 29 30 31 1 2', '12月31日（木）'],
    ['2027-01-01', '2027年1月 ▼', '27 28 29 30 31 1 2', '1月1日（金）'],
    ['2026-09-30', '2026年9月 ▼', '27 28 29 30 1 2 3', '9月30日（水）'],
    ['2026-12-20', '2026年12月 ▼', '20 21 22 23 24 25 26', '12月20日（日）'],
    ['2026-12-26', '2026年12月 ▼', '20 21 22 23 24 25 26', '12月26日（土）'],
    ['2028-02-29', '2028年2月 ▼', '27 28 29 1 2 3 4', '2月29日（火）'],
  ];
  for (const [hi, tsuki, hibi, ima] of HYOU) {
    await page.fill('#hiSel', hi);
    await page.dispatchEvent('#hiSel', 'change'); // WebKit の fill は change を 出さない
    expect(await obi(page), hi).toEqual({ ran: hi, tsuki, hibi, ima });
  }
});

test('② 日を 押すと その 日を 読む・③ ‹ › は 1日ずつ', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, K.zairyou(), '2026-12-31');
  await oboeru(page);
  const WEEK = ['12-27', '12-28', '12-29', '12-30', '12-31', '01-01', '01-02'];
  for (const i of [0, 1, 2, 3, 4, 5, 6]) {
    const hi = (i > 4 ? '2027-' : '2026-') + WEEK[i];
    await page.locator('.hib').nth(i).click();
    await expect(page.locator('#hiSel')).toHaveValue(hi);
    expect(await saigo(page), '★押した 日と 読んだ 日が 違う★').toBe(hi);
    await expect(page.locator('.hib').nth(i)).toHaveAttribute('aria-current', 'date');
    await expect(page.locator('.hib[aria-current]')).toHaveCount(1);
  }
  await page.click('#nextD'); // 土 → 次の 週の 日曜
  expect(await saigo(page)).toBe('2027-01-03');
  expect((await obi(page)).hibi).toBe('3 4 5 6 7 8 9');
  await page.click('#prevD');
  expect(await saigo(page)).toBe('2027-01-02');
  expect((await obi(page)).hibi).toBe('27 28 29 30 31 1 2');
});

test('④ 打って すぐ 別の 日を 押しても 元の 日に 入る', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, K.zairyou(), '2026-08-01', { osoi: { dk_shift_edits: 300 } });
  await oboeru(page);
  const c = await K.akeru(page, K.CAR1);
  await c.locator('input[data-uri-sid="' + K.S1 + '"]').fill('9000');
  await page.locator('.hib').nth(5).click(); // 7/31（金）
  await page.waitForFunction(() => window.__hi.length > 0);
  expect(await saigo(page)).toBe('2026-07-31');
  const F = await page.evaluate(() => window.__F);
  expect(F.edits.filter((x) => x.uriage_yen === 9000).map((x) => x.shift_id)).toEqual([K.S1]);
  expect((await obi(page)).ima).toBe('7月31日（金）');
});
