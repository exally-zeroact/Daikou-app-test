'use strict';
// ★★見張り：1月1日に 開いて 去年 12月の 売上・給料が 見える・合う★★ 2027-01-01
//   ★なぜ★ 年を またいだ 夜に 月次集計の 試験が まとめて 赤に なった（中身が 2026年 固定・画面は 今日の 年）。
//     他の 試験は 時計を 2026年に 止めた ⇒ ★年を またぐ 道は ここだけが 見る★。
//   ★一番 間違えやすい 形★ 大晦日の 22時に 出て 元日の 3時に 終えた 業務は ★12月31日の 分★（出た 日で 数える）。
//   期待値は 手計算：12月＝9,800＋7,400＋11,200＝28,400／元日の 夜の 5,000 は 1月。
//   ★わざと壊して 赤に なるのを 見た（2027-01-01 実測）★ 倉庫から 読む 終わりを 12/31 の 0時で 切る
//     ⇒ 給料 ★赤★・月次集計 ★赤★（17,200）・売上表 ★赤★（12/31 が 空）
const { test, expect } = require('@playwright/test');
const { FIX, openKyuryo } = require('./kyuryo-harness');

test.use({ timezoneId: 'Asia/Tokyo' });
const GANTAN = new Date('2027-01-01T23:30:00+09:00');

// 08-01 の 2本 → 12/30・08-02 の 1本 → 12/31 22時〜1/1 3時（日本の 時刻）
function toshikoshi() {
  const f = JSON.parse(JSON.stringify(FIX));
  const hi = (d) => (d === '2026-08-01' ? '2026-12-30' : '2026-12-31');
  f.shifts[0].started_at = '2026-12-30T18:00:00+09:00';
  f.shifts[0].ended_at = '2026-12-31T03:00:00+09:00';
  f.shifts[1].started_at = '2026-12-30T19:00:00+09:00';
  f.shifts[1].ended_at = '2026-12-31T02:00:00+09:00';
  f.shifts[2].started_at = '2026-12-31T22:00:00+09:00';
  f.shifts[2].ended_at = '2027-01-01T03:00:00+09:00';
  f.workHours.forEach((w) => (w.work_date = hi(w.work_date)));
  f.manualDays.forEach((w) => (w.work_date = hi(w.work_date)));
  // 元日の 夜の 1本（1月の 分）
  f.shifts.push(
    Object.assign({}, f.shifts[0], {
      shift_id: '00000000-0000-4000-a000-000000000009',
      started_at: '2027-01-01T20:00:00+09:00',
      ended_at: '2027-01-01T23:00:00+09:00',
      elapsed_sec: 10800,
      fare_total_yen: 5000,
      trip_count: 1,
    })
  );
  return f;
}

// ★倉庫と 同じく 頼んだ 期間で 絞って 返す★（土台の 偽の 倉庫は 全部 返す ⇒ 読む 幅の 間違いが 見えない）
//   返り＝絞った 回数を 数える 箱（0回なら 試験の 側が 効いていない）
const shiboru = (page) =>
  page.evaluate(() => {
    window.__shibotta = 0;
    const S = window.DKSession;
    const { softList, rest } = S;
    const kezuru = (p, l) => {
      const jouken = [
        ...String(p).matchAll(/[?&](started_at|work_date)=(gte|gt|lte|lt)\.([^&]+)/g),
      ];
      if (!jouken.length || !Array.isArray(l)) return l;
      window.__shibotta++;
      return l.filter((r) =>
        jouken.every(([, na, en, v]) => {
          if (!r[na]) return true;
          const a = new Date(r[na]).getTime();
          const b = new Date(decodeURIComponent(v)).getTime();
          return { gte: a >= b, gt: a > b, lte: a <= b, lt: a < b }[en];
        })
      );
    };
    // 給料・月次集計は softList／売上表は rest で 読む
    S.softList = (s, p, st) => softList.call(S, s, p, st).then((l) => kezuru(p, l));
    S.rest = (s, p, o) =>
      rest
        .call(S, s, p, o)
        .then((r) => Object.assign({}, r, { json: () => r.json().then((l) => kezuru(p, l)) }));
  });
const ji = (page, sel) =>
  page.evaluate((s) => document.querySelector(s).textContent.replace(/\s+/g, ' '), sel);

test('給料：元日に 開いて 前の月へ ⇒ 12月 21日〜末日に 大晦日の 夜まで 全部 入る', async ({
  page,
}) => {
  await openKyuryo(page, toshikoshi, { ima: GANTAN, matanai: true });
  await shiboru(page);
  await page.locator('#prevM').click();
  await page.locator('[data-pidx="2"]').click();
  await expect(page.locator('body')).toContainText('2026年 12月分');
  await page.waitForTimeout(800);
  const t = await ji(page, '#slips');
  console.log('★給料★ ' + t.slice(0, 900));
  expect(await page.evaluate(() => window.__shibotta)).toBeGreaterThan(0);
  expect(t).toContain('売上合計28,400 円');
  expect(t).toContain('積立− 1,420 円');
  expect(t).toContain('みんなの給料− 36,900 円');
  expect(t).toContain('全部の車の時間25.50 時間');
});

test('月次集計：元日に 開いて 前の年へ ⇒ 12月は 28,400（元日の 夜は 入らない）', async ({
  page,
}) => {
  await openKyuryo(page, toshikoshi, { ima: GANTAN, matanai: true });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#yearLabel')).toContainText('2027');
  await page.locator('#motoHyou > summary').click();
  const gyou = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#uriBody tr')].map((tr) =>
        [...tr.children].map((td) => td.textContent.trim())
      )
    );
  await expect.poll(async () => (await gyou()).length).toBe(13);
  const kotoshi = await gyou();
  await shiboru(page);
  await page.locator('#prevY').click();
  await expect(page.locator('#yearLabel')).toContainText('2026');
  await page.waitForTimeout(800);
  const kyonen = await gyou();
  console.log('★今年★ ' + JSON.stringify(kotoshi) + ' ★去年★ ' + JSON.stringify(kyonen));
  expect(await page.evaluate(() => window.__shibotta)).toBeGreaterThan(0);
  const kazu = (l, na) => l.find((r) => r[0] === na)[1].replace(/[^0-9]/g, '');
  expect(kazu(kotoshi, '1月')).toBe('5000');
  expect(kazu(kyonen, '12月')).toBe('28400');
  expect(kazu(kyonen, '合計')).toBe('28400');
});

test('売上表：元日に 開いて 前の月へ ⇒ 12/31 に 大晦日の 夜の 11,200', async ({ page }) => {
  await openKyuryo(page, toshikoshi, { ima: GANTAN, matanai: true });
  await page.goto('/uriage.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toContainText('5,000');
  await shiboru(page);
  await page.locator('#prevM').click();
  await expect(page.locator('#monthLabel')).toHaveText(/2026年\s*12月/);
  await page.waitForTimeout(800);
  const gyou = await page.evaluate(() =>
    [...document.querySelectorAll('table.g-hi tr')].map((tr) =>
      [...tr.children].map((c) => c.textContent.trim())
    )
  );
  console.log('★売上表★ ' + JSON.stringify(gyou.slice(-4)));
  expect(await page.evaluate(() => window.__shibotta)).toBeGreaterThan(0);
  const gaku = (na) => gyou.find((r) => r[0].startsWith(na))[1];
  expect(gaku('12/30')).toBe('17,200');
  expect(gaku('12/31')).toBe('11,200');
  expect(gaku('合計')).toBe('28,400');
});
