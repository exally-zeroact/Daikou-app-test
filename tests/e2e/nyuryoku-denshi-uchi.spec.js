/* eslint-disable no-undef */
// ============================================================
// ★★DENSHI1 入力の 電子決済（列が 在る 線）★★ 2026-12-19 紙 reports/daikome_denshi1b_v6.md・1d_v6.md
//   司さん 12-18「請求書と同じにしろ」＝メーターの 車は「電子決済」1つ。空＝メーター・打てば 置き換え・0＝なし
//   作り物の 倉庫＝nyuryoku-souko.js（OPT.denshiSen:"aru"・口 rpc/dk_denshi_uchi_mita も 倉庫と 同じ 動き）
//   期待値は 手で 書いた（式から 作らない）
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');

const HI = '2026-08-01';
const S2 = '00000000-0000-4000-a000-000000000002'; // 2号車 8/1 1回（売上 7,400）
const S8 = '00000000-0000-4000-a000-000000000008'; // 1号車 8/1 0円・0回（外せる 回）
const ARU = { denshiSen: 'aru' };

// 在る 線の 倉庫：全部の 回に 編集の 行（列は 必ず 返る＝本物と 同じ）・メーターの 電子決済
function zai(tweak) {
  return K.zairyou((F) => {
    F.shifts.push({
      shift_id: S8,
      device_id: K.CAR1,
      started_at: '2026-08-01 11:00:00+00',
      ended_at: '2026-08-01 11:05:00+00',
      elapsed_sec: 300,
      fare_total_yen: 0,
      trip_count: 0,
      actual_total_m: 0,
    });
    F.shifts.forEach((s) => {
      s.denshi_meter_yen = s.shift_id === S2 ? 2000 : s.shift_id === K.S1 ? 1500 : 0;
      s.denshi_uchi_ochi_at = null;
    });
    F.edits = F.shifts.map((s) => ({
      shift_id: s.shift_id,
      company_id: K.CO,
      toll_yen: 0,
      bridge_yen: 0,
      other_yen: 0,
      denshi_yen: 0,
      expenses: {},
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
    }));
    if (tweak) tweak(F);
  });
}
const ed = (F, sid) => F.edits.filter((e) => e.shift_id === sid)[0];
const car2 = (page) => K.kuruma(page, K.CAR2).locator('.ran-ue input[data-f="denshi_uchi_yen"]');
const hint = (loc) =>
  loc.evaluate((i) => {
    const h = i.closest('.frow').querySelector('[data-denshi-hint]');
    return h ? h.textContent.replace(/\s+/g, ' ').trim() : null;
  });
const okuri = (page) =>
  page.evaluate(() =>
    window.__calls.filter((c) => /^dk_shift_edits/.test(c.p) && c.m === 'POST').map((c) => c.b)
  );
const kuchi = (page) =>
  page.evaluate(() =>
    window.__calls.filter((c) => /^rpc\/dk_denshi_uchi_mita/.test(c.p)).map((c) => c.b)
  );
const kiri = (s) => s.replace(/\s+/g, ' ').trim();

async function hiraku(page, F, o) {
  await K.nyuryokuWoHiraku(page, F, HI, Object.assign({}, ARU, o || {}));
  await page.setViewportSize({ width: 375, height: 900 });
  await K.akeru(page, K.CAR2);
}

test('⑥ 空＝メーターの 額が 見本・欄は 1つ・案内の 字', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page, zai());
  const c = K.kuruma(page, K.CAR2);
  await expect(c.locator('input[data-f="denshi_uchi_yen"]')).toHaveCount(1);
  await expect(c.locator('input[data-f="denshi_yen"]'), '★それ以外の 欄が 残った★').toHaveCount(0);
  const i = car2(page);
  await expect(i).toHaveValue('');
  await expect(i).toHaveAttribute('placeholder', '2000');
  expect(await hint(i)).toBe(
    kiri(
      '空＝メーターで［PayPayで精算］を 押した 額（2,000円）。違う 時は 打ち直せます（0＝なし）。打つ 時は メーターの 分も 含めた 合計を。'
    )
  );
  expect(kiri(await page.locator('#denshiNote').textContent())).toBe(
    kiri('電子決済は メーターの 分も 含めた その 車の その 日の 合計を 打つ（空＝メーターの 額）。')
  );
  expect(err).toEqual([]);
});

test('③ 打つ→送る→口→開き直しても 残る・空で null・0 で 0', async ({ page, browser }) => {
  await hiraku(page, zai());
  await K.utsu(car2(page), '2500');
  await expect.poll(() => kuchi(page)).toEqual([{ p_shift_id: S2 }]);
  const b = await okuri(page);
  expect(b.length).toBe(1);
  expect(b[0].shift_id).toBe(S2);
  expect(b[0].denshi_uchi_yen).toBe(2500);
  expect(b[0].denshi_yen, '★それ以外が 消えた★').toBe(0);
  expect(await hint(car2(page))).toBe(
    kiri('打った 額です（メーター 2,000円）。空に すると 2,000円に 戻ります。')
  );
  const F2 = await page.evaluate(() => window.__F);
  expect(ed(F2, S2).denshi_uchi_yen).toBe(2500);
  const p2 = await browser.newPage();
  await hiraku(p2, F2);
  await expect(car2(p2)).toHaveValue('2500');
  await p2.close();
  // 空＝null（メーターに 戻す）
  await K.utsu(car2(page), '');
  await expect.poll(async () => (await okuri(page)).length).toBe(2);
  expect((await okuri(page))[1].denshi_uchi_yen).toBe(null);
  await expect(car2(page)).toHaveAttribute('placeholder', '2000');
  // 0＝なし
  await K.utsu(car2(page), '0');
  await expect.poll(async () => (await okuri(page)).length).toBe(3);
  expect((await okuri(page))[2].denshi_uchi_yen).toBe(0);
  await expect.poll(async () => (await kuchi(page)).length, '★口を 毎回 呼んでいない★').toBe(3);
});

test('変な 字は 送らず 赤', async ({ page }) => {
  await hiraku(page, zai());
  for (const v of ['-5', '1.5']) {
    await K.utsu(car2(page), v);
    await K.machi(page);
  }
  expect(await okuri(page)).toEqual([]);
  expect(await kuchi(page)).toEqual([]);
  await expect(page.locator('body')).toContainText(
    '電子決済は 0以上の 整数（円）で（空＝メーター・0＝なし）。保存していません。'
  );
});

test('越え：送りは 止めず 知らせ・越えの 日も 空／0／下げるは 通る', async ({ page }) => {
  await hiraku(page, zai());
  await K.utsu(car2(page), '8000');
  await expect.poll(async () => (await okuri(page)).length).toBe(1);
  expect((await okuri(page))[0].denshi_uchi_yen).toBe(8000);
  await expect
    .poll(() => hint(car2(page)))
    .toBe(
      kiri(
        '打った 額です（メーター 2,000円）。空に すると 2,000円に 戻ります。売上（7,400円）を 越えています。'
      )
    );
  for (const [v, x] of [
    ['7500', 7500],
    ['', null],
    ['9000', 9000],
    ['0', 0],
  ]) {
    await K.utsu(car2(page), v);
    await K.machi(page);
    const b = await okuri(page);
    expect(b[b.length - 1].denshi_uchi_yen, '★' + v + ' が 送られていない★').toBe(x);
  }
  expect((await okuri(page)).length).toBe(5);
});

test('売上を 読めない 日も 送れる（知らせだけ）', async ({ page }) => {
  const F = zai((F) => {
    F.shifts.forEach((s) => {
      if (s.shift_id === S2) {
        s.fare_total_yen = null;
        s.denshi_meter_yen = null;
      }
    });
  });
  await hiraku(page, F);
  await K.utsu(car2(page), '1000');
  await expect.poll(async () => (await okuri(page)).length).toBe(1);
  expect((await okuri(page))[0].denshi_uchi_yen).toBe(1000);
  await expect.poll(() => hint(car2(page))).toContain('売上を 読めないので 比べられません。');
});

test('Y＞0＝前の それ以外は 別に 足す（打った 日も）', async ({ page }) => {
  await hiraku(
    page,
    zai((F) => (ed(F, S2).denshi_yen = 700))
  );
  expect(await hint(car2(page))).toBe(
    kiri(
      '空＝メーターで［PayPayで精算］を 押した 額（2,000円）。違う 時は 打ち直せます（0＝なし）。打つ 時は メーターの 分も 含めた 合計を（それ以外の 700円は 含めない）。前に それ以外 で 入れた 700円は 別に 足します。'
    )
  );
  await K.utsu(car2(page), '2500');
  await expect
    .poll(() => hint(car2(page)))
    .toBe(
      kiri(
        '打った 額です（メーター 2,000円）。空に すると 2,000円に 戻ります。前に それ以外 で 入れた 700円は 別に 足します。'
      )
    );
  expect((await okuri(page))[0].denshi_yen, '★それ以外が 消えた★').toBe(700);
});

test('続けて 2回 打つ＝2回目は 1回目の 後の 中身（遅い 返事でも）', async ({ page }) => {
  await hiraku(
    page,
    zai((F) => (ed(F, S2).toll_yen = 1200)),
    { osoi: { dk_shift_edits: 400 } }
  );
  await K.utsu(car2(page), '3000');
  await K.utsu(car2(page), '3100');
  await expect.poll(async () => (await okuri(page)).length, { timeout: 5000 }).toBe(2);
  await expect.poll(async () => (await kuchi(page)).length, { timeout: 5000 }).toBe(2);
  const b = await okuri(page);
  expect(b.map((x) => x.denshi_uchi_yen)).toEqual([3000, 3100]);
  expect(b[1].toll_yen, '★高速代が 0 に 戻った★').toBe(1200);
  const F2 = await page.evaluate(() => window.__F);
  expect(ed(F2, S2).denshi_uchi_yen).toBe(3100);
});

test('④ 別の 回に 打った＝空の 回は ph 0／0 を 打った 回は 外せない', async ({ page }) => {
  const F = zai((F) => (ed(F, K.S1).denshi_uchi_yen = 1800));
  await K.nyuryokuWoHiraku(page, F, HI, ARU);
  await page.setViewportSize({ width: 375, height: 900 });
  const c1 = await K.akeru(page, K.CAR1);
  const kai = (sid) =>
    c1.locator('.kai[data-kai-sid="' + sid + '"] input[data-f="denshi_uchi_yen"]');
  await expect(kai(K.S1)).toHaveValue('1800');
  await expect(kai(K.S9)).toHaveAttribute('placeholder', '0');
  expect(await hint(kai(K.S9))).toBe(
    kiri('この 車は この日 別の 回に 打った 額だけを 使います（空の 回は 0円）。')
  );
  // 0円・0回の 回は 外す 釦が 在る ⇒ 0 を 打った 回は 無い（倉庫の K2 と 同じ）
  await expect(c1.locator('[data-hazusu-sid="' + S8 + '"]')).toHaveCount(1);
});

test('0 を 打った 回は 外す 釦が 出ない', async ({ page }) => {
  await K.nyuryokuWoHiraku(
    page,
    zai((F) => (ed(F, S8).denshi_uchi_yen = 0)),
    HI,
    ARU
  );
  const c1 = await K.akeru(page, K.CAR1);
  await expect(c1.locator('[data-hazusu-sid="' + S8 + '"]')).toHaveCount(0);
});

test('① 空に 戻せなかった 印＝赤／その 日に 1回 打つと 口で 消え 他の 回は 空', async ({
  page,
}) => {
  const F = zai((F) => {
    F.shifts.forEach((s) => {
      if (s.shift_id === K.S1) s.denshi_uchi_ochi_at = '2026-08-02 00:00:00+00';
    });
    ed(F, K.S1).denshi_uchi_yen = 1800;
  });
  await K.nyuryokuWoHiraku(page, F, HI, ARU);
  const c1 = await K.akeru(page, K.CAR1);
  const kai = (sid) =>
    c1.locator('.kai[data-kai-sid="' + sid + '"] input[data-f="denshi_uchi_yen"]');
  const AKA = kiri(
    'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした。空に するか 打ち直して ください。'
  );
  expect(await hint(kai(K.S9))).toBe(AKA);
  await K.utsu(kai(K.S9), '500');
  await expect.poll(() => kuchi(page)).toEqual([{ p_shift_id: K.S9 }]);
  const F2 = await page.evaluate(() => window.__F);
  expect(ed(F2, K.S1).denshi_uchi_yen, '★印の 時に 他の 回の 打った 額が 残った★').toBe(null);
  expect(ed(F2, K.S9).denshi_uchi_yen).toBe(500);
  expect(F2.shifts.filter((s) => s.shift_id === K.S1)[0].denshi_uchi_ochi_at).toBe(null);
  await expect.poll(() => hint(kai(K.S9))).not.toBe(AKA);
  await expect(kai(K.S1)).toHaveValue('');
  await expect(kai(K.S1)).toHaveAttribute('placeholder', '0');
});

test('① 口が 転ぶと 赤の まま（保存は 通る）', async ({ page }) => {
  const F = zai((F) => {
    F.shifts.forEach((s) => {
      if (s.shift_id === S2) s.denshi_uchi_ochi_at = '2026-08-02 00:00:00+00';
    });
  });
  await hiraku(page, F, { mitaDame: true });
  await K.utsu(car2(page), '900');
  await expect.poll(async () => (await kuchi(page)).length).toBe(1);
  expect((await okuri(page))[0].denshi_uchi_yen).toBe(900);
  await K.machi(page);
  expect(await hint(car2(page))).toContain('空に 戻せませんでした');
});

test('② 空に 戻した 額を 前に 出す・同じ 額の 打ち直しでも 口で 消える', async ({ page }) => {
  await hiraku(
    page,
    zai((F) => (ed(F, S2).denshi_uchi_kieta = 1500))
  );
  expect(await hint(car2(page))).toBe(
    kiri(
      'メーターが 変わったので 打った 額（1,500円）を 空に 戻しました。空＝メーターで［PayPayで精算］を 押した 額（2,000円）。違う 時は 打ち直せます（0＝なし）。打つ 時は メーターの 分も 含めた 合計を。'
    )
  );
  await K.utsu(car2(page), '1500');
  await expect.poll(() => kuchi(page)).toEqual([{ p_shift_id: S2 }]);
  await expect
    .poll(() => hint(car2(page)))
    .toBe(kiri('打った 額です（メーター 2,000円）。空に すると 2,000円に 戻ります。'));
  const F2 = await page.evaluate(() => window.__F);
  expect(ed(F2, S2).denshi_uchi_kieta).toBe(null);
});

test('読めない 線＝欄は 閉じて 赤・無い 線＝今の 2欄', async ({ page, browser }) => {
  await hiraku(page, zai(), { denshiSen: 'yomenai' });
  await expect(car2(page)).toBeDisabled();
  expect(await hint(car2(page))).toBe(kiri('電子決済を 読めません。開き直してください。'));
  const p2 = await browser.newPage();
  await K.nyuryokuWoHiraku(p2, zai(), HI, {});
  const c = await K.akeru(p2, K.CAR2);
  await expect(c.locator('input[data-f="denshi_uchi_yen"]')).toHaveCount(0);
  await expect(c.locator('input[data-f="denshi_yen"]')).toHaveCount(1);
  await p2.close();
});

// 赤字・知らせの 字が 280〜440・横向きで はみ出さない（絵は test-results に 残す）
test('赤字と 知らせが どの 幅でも はみ出さない', async ({ page }) => {
  const F = zai((F) => (ed(F, S2).denshi_uchi_yen = 8000));
  await hiraku(page, F);
  for (const [w, h] of [
    [280, 800],
    [375, 900],
    [440, 900],
    [844, 390],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const cw = document.documentElement.clientWidth;
      const deta = [];
      document
        .querySelectorAll('[data-denshi-hint], input[data-f="denshi_uchi_yen"]')
        .forEach((el) => {
          const b = el.getBoundingClientRect();
          if (b.width && (b.right > cw + 1 || b.left < -1)) deta.push(el.outerHTML.slice(0, 60));
        });
      return { yoko: document.documentElement.scrollWidth - cw, deta };
    });
    expect(r.deta, w + '幅').toEqual([]);
    expect(r.yoko, w + '幅 横に すべる').toBeLessThanOrEqual(0);
    await K.kuruma(page, K.CAR2).screenshot({ path: 'test-results/denshi-uchi-' + w + '.png' });
  }
});
