// ============================================================
// ★★入力の 画面：打っている 途中に 描き直さない★★ 2027-01-02 Y2
//   紙 reports/daikome_kotoba_2027-01-01/sadame_y2_ura_v8.md の「出来事」を 1行ずつ（本物の 焦点・選び・カーソル・click の 順）
//   材料・倉庫の 繋ぎ＝nyuryoku-ura-zairyou.js（単体 tests/integration/nyuryoku-ura.test.js と 同じ）
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');
const U = require('./nyuryoku-ura-zairyou.js');
const { A, B, C } = U;

// uriB＝開いた 時の 車B の 売上の 字
async function hiraku(page, tweak, uriB) {
  page.on('dialog', (d) => d.accept());
  await K.nyuryokuWoHiraku(page, U.zairyou(tweak), U.TSUGI);
  await page.evaluate('(' + U.tsunagu + ')(window)');
  await page.fill('#hiSel', U.HI);
  await page.dispatchEvent('#hiSel', 'change');
  await expect(uri(page)).toHaveValue(uriB === undefined ? '3000' : uriB);
  await page.evaluate(() => {
    window.__yomi.length = 0;
  });
  for (const d of [A, B, C]) await K.akeru(page, d);
  await page.evaluate(() => {
    document.querySelectorAll('#shaList details.jouha-rireki').forEach((d) => {
      d.open = true;
    });
  });
}
const te = (page, dev, f) =>
  page.locator('#shaList input[data-dev="' + dev + '"][data-f="' + f + '"]');
const uri = (page) => te(page, B, 'sales_yen');
const mei = (page) => page.locator('input[data-meisai-id="m1"]');
const jou = (page) => page.locator('input[data-jouha-sid]');
const fuda = (page, v) => page.evaluate((x) => Object.assign(window, x), v);
const tomeru = (page) => fuda(page, { __tomeru: true });
async function kaesu(page, n, dou) {
  await page.waitForFunction((i) => window.__q.length > i, n);
  await page.evaluate(([i, d]) => window.__q[i].kaesu(d), [n, dou]);
  await page.waitForTimeout(150);
}
async function yomiKaesu(page, n) {
  await page.waitForFunction((i) => window.__yomiQ.length > i, n);
  await page.evaluate((i) => window.__yomiQ[i](), n);
  await page.waitForTimeout(150);
}
// 打つ（消して 1字ずつ）→ 鍵
async function utsu(loc, ji, kii) {
  await loc.click();
  await loc.press('Control+A');
  await loc.press('Delete');
  await loc.pressSequentially(ji);
  if (kii) await loc.press(kii);
}
const okutta = (page) =>
  page.evaluate(() => window.__q.map((x) => ({ p: x.p.split('?')[0], m: x.m, b: x.body })));
const uriOkuri = async (page) =>
  (await okutta(page)).filter((x) => x.p === 'dk_manual_days' && x.b).map((x) => x.b.sales_yen);
const yomi = (page) => page.evaluate(() => window.__yomi.length);
const souko = (page, dev) =>
  page.evaluate(
    ([d, h]) => window.__F.manualDays.find((x) => x.device_id === d && x.work_date === h),
    [dev, U.HI]
  );
const aiteru = (page, dev) =>
  page.evaluate(
    (d) =>
      Array.from(
        document.querySelectorAll(
          '#shaList .sha[data-car="' +
            d +
            '"] .sha-naka :is(input, button:not([data-tojiru])):not(:disabled)'
        )
      ).length,
    dev
  );
const sha = (page, dev) => page.locator('#shaList .sha[data-car="' + dev + '"]');

for (const [na, tweak, suru, ji] of [
  ['明細を 直す', null, (p) => utsu(mei(p), '2500', 'Enter'), '直しました'],
  ['乗車を 直す', null, (p) => utsu(jou(p), '2500', 'Enter'), '直しました'],
  ['回を 外す', (F) => U.zeroKai(F), (p) => p.locator('[data-hazusu-sid]').click(), ''],
  ['回を 戻す', (F) => U.zeroKai(F, true), (p) => p.locator('[data-modosu-sid]').click(), ''],
])
  test(
    '1 車A の ' + na + '→車B へ 4100 を 打ちかけ→返事→Tab＝4,100 を 1回・読み1本',
    async ({ page }) => {
      await hiraku(page, tweak);
      await tomeru(page);
      await suru(page);
      await expect.poll(() => aiteru(page, A)).toBe(0);
      await utsu(uri(page), '4100');
      await kaesu(page, 0);
      await expect(page.locator('#tomeJi')).toHaveCount(0);
      await expect(uri(page)).toHaveValue('4100');
      await expect(uri(page)).toBeFocused();
      expect(await yomi(page)).toBe(0);
      expect(await aiteru(page, A)).toBe(0);
      await expect(sha(page, A)).toContainText(ji + U.MATSU);
      await uri(page).press('Tab');
      await kaesu(page, 1);
      await expect(sha(page, A)).not.toContainText(U.MATSU);
      expect(await uriOkuri(page)).toEqual([4100]);
      expect(await yomi(page)).toBe(1);
      expect(await aiteru(page, A)).toBeGreaterThan(0);
      await expect(uri(page)).toHaveValue('4100');
    }
  );

test('2 読みの 途中に 打つ＝読みを 捨て 字は 残る→Tab で 保存→読み1本', async ({ page }) => {
  await hiraku(page);
  await fuda(page, { __yomiTome: true });
  await utsu(mei(page), '2500', 'Enter');
  await expect.poll(() => yomi(page)).toBe(1);
  await utsu(uri(page), '4100');
  await yomiKaesu(page, 0);
  await expect(uri(page)).toHaveValue('4100');
  await expect(uri(page)).toBeFocused();
  expect(await uriOkuri(page)).toEqual([]);
  await uri(page).press('Tab');
  await yomiKaesu(page, 1);
  expect(await uriOkuri(page)).toEqual([4100]);
  expect(await yomi(page)).toBe(2);
  await expect(uri(page)).toHaveValue('4100');
});
test('2 頼みが 3本（明細・乗車・回を 外す）＝読みは 1本', async ({ page }) => {
  const SB2 = '00000000-0000-4000-a000-0000000000d2';
  await hiraku(page, (F) => {
    // 車B＝乗車の 在る 回（明細 m2）・車C＝乗車の 在る 回
    F.shifts.push(U.kai(U.SB, C, U.HI), U.kai(SB2, 'dev-d', U.HI));
    F.labels.push({ company_id: K.CO, device_id: 'dev-d', label: '4号車', sort_order: 4 });
    F.meisai.push(
      { id: 'm2', shift_id: U.SB, date: U.HI, name: 'お客', amount: 2000, seq: 1 },
      { id: 'm3', shift_id: SB2, date: U.HI, name: 'お客', amount: 2000, seq: 1 }
    );
  });
  await K.akeru(page, 'dev-d');
  await tomeru(page);
  for (const m of ['m1', 'm2', 'm3'])
    await utsu(page.locator('input[data-meisai-id="' + m + '"]'), '2500', 'Enter');
  await utsu(uri(page), '4100');
  for (const n of [0, 1, 2]) await kaesu(page, n);
  expect(await yomi(page)).toBe(0);
  await uri(page).press('Tab');
  await kaesu(page, 3);
  await page.waitForTimeout(200);
  expect(await yomi(page)).toBe(1);
});

for (const saki of [true, false])
  test(
    '3 8/2 の 裏の 読みの 間に ›→8/3 を 塗る ' + (saki ? '前' : '後') + ' に 返る＝捨てる',
    async ({ page }) => {
      await hiraku(page);
      await fuda(page, { __yomiTome: true });
      await utsu(mei(page), '2500', 'Enter');
      await expect.poll(() => yomi(page)).toBe(1);
      await page.click('#nextD');
      await expect.poll(() => yomi(page)).toBe(2);
      for (const n of saki ? [0, 1] : [1, 0]) await yomiKaesu(page, n);
      await expect(page.locator('#tomeJi')).toHaveCount(0);
      await expect(uri(page)).toHaveValue('5000');
      await page.locator('[data-chip-emp="' + K.TARO + '"][data-chip-dev="' + B + '"]').click();
      await utsu(te(page, B, 'hours'), '4', 'Tab');
      await page.waitForTimeout(150);
      const o = (await okutta(page)).slice(1).map((x) => x.b);
      expect(o.map((b) => b.work_date)).toEqual([U.TSUGI, U.TSUGI]);
      // 2027-01-02 T1：送るのは 打った 時間だけ。売上・高速代は 倉庫の 行に 残る
      expect(Object.keys(o[1]).sort()).toEqual([
        'company_id',
        'device_id',
        'hours',
        'updated_at',
        'work_date',
      ]);
      const r = await page.evaluate(
        (a) =>
          window.__F.manualDays.filter((x) => x.work_date === a.hi && x.device_id === a.dev)[0],
        { hi: U.TSUGI, dev: B }
      );
      expect([r.sales_yen, r.toll_yen, r.hours]).toEqual([5000, 700, 4]);
    }
  );

test('4 明細の 返事の 前に ›＝8/3 の 読みだけ', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(mei(page), '2500', 'Enter');
  await page.click('#nextD');
  await kaesu(page, 0);
  await expect(uri(page)).toHaveValue('5000');
  const y = await page.evaluate(() => window.__yomi);
  expect(y.length).toBe(1);
  expect(y[0]).toContain(encodeURIComponent('2026-08-02T15:00:00'));
});

test('5 車A の 明細の 返事待ち→車C を ［消す］→A の 返事が 先→C に 時間 4＝売上は 戻らない', async ({
  page,
}) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(mei(page), '2500', 'Enter');
  await page.locator('[data-man-del="' + C + '"]').click();
  await kaesu(page, 0);
  expect(await yomi(page)).toBe(0);
  await kaesu(page, 1);
  await expect(te(page, C, 'sales_yen')).toHaveValue('');
  await utsu(te(page, C, 'hours'), '4', 'Tab');
  await kaesu(page, 2);
  const r = await souko(page, C);
  expect([r.sales_yen, r.hours]).toEqual([0, 4]);
});

for (const [na, ran] of [
  ['明細', mei],
  ['乗車', jou],
])
  test('6 ' + na + ' に 5000 Enter→すぐ 6000＝閉じて 打てない・5,000', async ({ page }) => {
    await hiraku(page);
    await tomeru(page);
    await utsu(ran(page), '5000', 'Enter');
    await page.keyboard.type('6000');
    await expect(ran(page)).toBeDisabled();
    await kaesu(page, 0);
    await expect(ran(page)).toBeEnabled();
    await expect(ran(page)).toHaveValue('5000');
    expect((await okutta(page)).length).toBe(1);
  });

// 車A の 明細を 直して 読み直しを 待たせ、車B に 居る 間に 塗る
async function iruAidaNiNuru(page, hairu) {
  await hiraku(page);
  await tomeru(page);
  await utsu(mei(page), '2500', 'Enter');
  await hairu();
  await uri(page).evaluate((i) => {
    window.__mae = i;
  });
  await kaesu(page, 0);
  await page.waitForFunction(() => !window.__mae.isConnected); // 塗った
  await expect(uri(page)).toBeFocused();
}
test('7 車B へ Tab で 入る→塗り→4100＝4,100', async ({ page }) => {
  await iruAidaNiNuru(page, async () => {
    await sha(page, B).locator('.sha-atama').focus();
    await page.keyboard.press('Tab');
    await expect(uri(page)).toBeFocused();
    // Tab で 入った 時の 選び（全部）を 両方の ブラウザで 揃える
    await uri(page).evaluate((i) => i.select());
  });
  await page.keyboard.type('4100');
  await page.keyboard.press('Tab');
  expect(await uriOkuri(page)).toEqual([4100]);
});
test('7 末尾に 居る→塗り→0 Tab＝30,000', async ({ page }) => {
  await iruAidaNiNuru(page, () =>
    uri(page).evaluate((i) => {
      i.focus();
      i.setSelectionRange(4, 4);
    })
  );
  await page.keyboard.type('0');
  await page.keyboard.press('Tab');
  expect(await uriOkuri(page)).toEqual([30000]);
});
test('7 途中に 居る→塗り＝同じ 位置', async ({ page }) => {
  await iruAidaNiNuru(page, () =>
    uri(page).evaluate((i) => {
      i.focus();
      i.setSelectionRange(1, 1);
    })
  );
  await page.keyboard.type('5');
  await page.keyboard.press('Tab');
  expect(await uriOkuri(page)).toEqual([35000]);
});

test('8 車B で 打ちかけ→Tab→次の 欄へ すぐ 77＝77 が 入る・車B も 保存', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(mei(page), '2500', 'Enter');
  await utsu(uri(page), '4100', 'Tab');
  await page.keyboard.type('77');
  await expect(te(page, B, 'trip_count')).toHaveValue('77');
  await kaesu(page, 0);
  await kaesu(page, 1);
  await expect(te(page, B, 'trip_count')).toBeFocused();
  await expect(te(page, B, 'trip_count')).toHaveValue('77');
  expect(await yomi(page)).toBe(0);
  await page.keyboard.press('Tab');
  await kaesu(page, 2);
  const r = await souko(page, B);
  expect([r.sales_yen, r.trip_count]).toEqual([4100, 77]);
});

for (const [na, sel, kitai] of [
  ['札', '[data-chip-emp="' + K.TARO + '"][data-chip-dev="' + C + '"]', 'dk_work_hours POST'],
  ['✕', '[data-del-emp="' + K.JIRO + '"]', 'dk_work_hours DELETE'],
  ['［消す］', '[data-man-del="' + C + '"]', 'dk_manual_days DELETE'],
])
  test(
    '9 車B で 打ちかけ→' + na + ' を 押す（押す 間に 車B の 返事）＝車B を 保存・1回 効く',
    async ({ page }) => {
      await hiraku(page, (F) =>
        F.workHours.push({
          company_id: K.CO,
          work_date: U.HI,
          employee_id: K.JIRO,
          device_id: C,
          hours: 3,
        })
      );
      await page.locator(sel).scrollIntoViewIfNeeded();
      await uri(page).evaluate((i) => i.focus({ preventScroll: true }));
      await page.keyboard.press('Control+A');
      await page.keyboard.type('4100');
      await page.locator(sel).hover();
      await page.mouse.down();
      await page.waitForTimeout(200); // この 間に 車B の 保存の 返事が 来て 描き直しの 頼みが 出る
      await page.mouse.up();
      await page.waitForTimeout(300);
      const o = (await okutta(page)).map((x) => x.p + ' ' + x.m);
      expect(o.slice().sort()).toEqual(['dk_manual_days POST', kitai].sort());
      expect(await uriOkuri(page)).toEqual([4100]);
    }
  );

test('10 ［手入力を 消す］→返事の 前に 4100→返事→Tab＝4,100 を 1回', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await page.locator('[data-man-del="' + B + '"]').click();
  await utsu(uri(page), '4100');
  await kaesu(page, 0);
  await expect(uri(page)).toHaveValue('4100');
  await expect(uri(page)).toBeFocused();
  await uri(page).press('Tab');
  await kaesu(page, 1);
  expect(await uriOkuri(page)).toEqual([4100]);
  await expect(uri(page)).toHaveValue('4100');
  expect((await souko(page, B)).sales_yen).toBe(4100);
});

for (const itsu of ['前', '途中', '後'])
  test('11 手入力の 電子決済→時間 4.5→DK001 の 返事（時間の ' + itsu + '）', async ({ page }) => {
    await hiraku(page, (F) => (F.manualDays[0].sales_yen = 0), '');
    await tomeru(page);
    await utsu(te(page, B, 'denshi_yen'), '5000', 'Tab');
    await page.evaluate((s) => window.__F.shifts.push(s), U.kai(U.SB, B, U.HI));
    const jikan = te(page, B, 'hours');
    if (itsu === '前') {
      await fuda(page, { __yomiTome: true }); // 塗る 前に 打つ
      await kaesu(page, 0, 'DK001');
      await utsu(jikan, '4.5');
      await yomiKaesu(page, 0);
      await fuda(page, { __yomiTome: false });
    } else if (itsu === '途中') {
      await utsu(jikan, '4');
      await kaesu(page, 0, 'DK001');
      await expect(jikan).toBeEnabled();
      await page.keyboard.type('.5');
    } else await utsu(jikan, '4.5');
    await jikan.press('Tab');
    if (itsu === '後') await kaesu(page, 0, 'DK001');
    await kaesu(page, 1);
    await expect(sha(page, B).locator('[data-tebiki-nokori]')).toHaveText([
      '手入力の時間 4.5は使っていません',
    ]);
    await expect(page.locator('#err')).toContainText(
      '8月2日 2号車 電子決済 5,000円は保存していません。メーターの欄に打ち直してください'
    );
    const o = await okutta(page);
    expect(o.length).toBe(2);
    expect(o[1].b.hours).toBe(4.5);
  });

test('決め6 打ちかけの まま 日を 変える＝前の 日として 1回 送る', async ({ page }) => {
  await hiraku(page);
  await utsu(uri(page), '4100');
  // 釦で 焦点が 動かない 端末と 同じ（焦点を 残したまま click だけ）
  await page.evaluate(() => document.getElementById('nextD').click());
  await expect(uri(page)).toHaveValue('5000');
  const o = await okutta(page);
  expect(o.map((x) => [x.b.work_date, x.b.sales_yen])).toEqual([[U.HI, 4100]]);
});
