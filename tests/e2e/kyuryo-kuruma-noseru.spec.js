// ============================================================
// ★車の「載せる」を 切り替えた 後の「保存する」が、別の 画面の 決まりを 古い 物で 上書き しない★ 2026-12-27（KURUMA）
//   起きていた 事：切り替えの 返りの 新しい 時刻を 手元に 写すのに、役割などは 古い まま だった。
//     次の「保存する」の「他の 画面で 変わったか」の 比べを 通り、別の 画面が 保存した 決まりが 消えた。
//   今：読んだ 時の 時刻の 行だけを 先に 書く。当たらない 時は 印だけ 書き、時刻は 写さない。
//   ★車だけの 画面の 保存の 帯は どの 幅でも 隠れる★＝人は 押せない。ここは 釦を 台本で 押して
//     「次の 保存が 断られるか」を 見る（帯が また 出る 様に なっても 穴が 開かない 様に）。
//   期待値は 全部 手で 書いた。
// ============================================================
const { test, expect } = require('@playwright/test');
const { hirakuSouko, CO } = require('./kyuryo-nise-souko.js');

test.use({ viewport: { width: 390, height: 900 } });

const T = 'dk_payroll_settings';
const TOMETA =
  '給料の 設定が 他の 画面で 変わりました。上書き しない 様に 止めました。画面を 開き直してから もう一度 直してください。';
const DAME =
  '「給料明細に 車ごとの売上を 載せる」を 保存できませんでした。通信を 確かめて もう一度 押してください。';
const MADA =
  'まだ 給料の 設定が 保存されていません。給料の 画面の「給料の 設定」で 一度 保存してから 選んでください。';
const HAJIME = () => ({ 甲: { rate: 0.3, floor: 1000 }, 乙: { rate: 0.25, floor: 900 } });
const HOKA = () => ({
  甲: { rate: 0.3, floor: 1200 },
  乙: { rate: 0.25, floor: 900 },
  丙: { rate: 0.2, floor: 800 },
});

const hiraku = (page, o) =>
  hirakuSouko(page, Object.assign({ ura: '?henshu=1#kuruma', yaku: [] }, o));
const matsu = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(200);
};
const kiru = async (page) => {
  await page.locator('#showCarSales').click();
  await expect(page.locator('#showCarSales')).toBeEnabled();
  await matsu(page);
};
const hozon = async (page) => {
  await page.evaluate(() => document.getElementById('btnSaveSet2').click());
  await matsu(page);
};
const err = (page) =>
  page.evaluate(() => {
    const e = document.getElementById('err');
    return e.style.display === 'none' ? '' : e.textContent;
  });
const kazu = (S, how) => S.kaki.filter((x) => x.startsWith(how + ' ' + T)).length;
const gyou = (S) => S.DB[T][0];
// 別の 画面が 役割を 直して 保存した
const hokaNoGamen = (S) =>
  Object.assign(gyou(S), { roles: HOKA(), updated_at: '2026-12-27T03:00:00.123456+00:00' });
// 切り替えの 書きを 遅くする・dame 本目だけ 500 を 返す。返り＝送った 本数
const kakiIjiru = async (page, { osoi, dame }) => {
  const k = { n: 0 };
  await page.route('**/rest/v1/' + T + '*', async (r) => {
    if (r.request().method() !== 'PATCH') return r.fallback();
    k.n += 1;
    const ima = k.n;
    if (osoi) await new Promise((yoi) => setTimeout(yoi, osoi));
    if (ima !== dame) return r.fallback();
    return r.fulfill({
      status: 500,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: '{"message":"nise 500"}',
    });
  });
  return k;
};

test('① 別の 画面が 決まりを 変えた 後に 切り替えて 保存＝断られ、別の 画面の 決まりが 残る', async ({
  page,
}) => {
  const S = await hiraku(page);
  hokaNoGamen(S);
  await kiru(page);
  expect(gyou(S).show_car_sales).toBe(false); // 切り替え そのものは 入る
  await hozon(page);
  expect(gyou(S).roles).toEqual(HOKA());
  expect(kazu(S, 'POST')).toBe(0);
  expect(await err(page)).toBe(TOMETA);
});

test('② 間に 何も 無い＝切り替えは 1本で 済み、保存も 通る', async ({ page }) => {
  const S = await hiraku(page);
  await kiru(page);
  expect(kazu(S, 'PATCH')).toBe(1);
  await expect(page.locator('#carSaved')).toHaveText('保存しました');
  await hozon(page);
  expect(await err(page)).toBe('');
  expect(kazu(S, 'POST')).toBe(1);
  expect(gyou(S).roles).toEqual(HAJIME());
  expect(gyou(S).show_car_sales).toBe(false);
});

test('③ 打って まだ 保存して いない 最低保証 1100 は、切り替えの 後の 保存で 入る', async ({
  page,
}) => {
  const S = await hiraku(page);
  await page.evaluate(() => {
    const utsu = (sel, v) => {
      const e = document.querySelector(sel);
      e.value = v;
      e.dispatchEvent(new Event('change', { bubbles: true }));
    };
    utsu('[data-yh="甲"]', ''); // 日付が 空＝決まりの 列を 直す（保存する まで 書かない）
    utsu('[data-role="甲"][data-f="floor"]', '1100');
  });
  await kiru(page);
  await hozon(page);
  expect(await err(page)).toBe('');
  expect(gyou(S).roles).toEqual({ 甲: { rate: 0.3, floor: 1100 }, 乙: { rate: 0.25, floor: 900 } });
});

test('④ 切り替えの 後に 別の 画面が 変えた＝保存は 断られる', async ({ page }) => {
  const S = await hiraku(page);
  await kiru(page);
  hokaNoGamen(S);
  await hozon(page);
  expect(gyou(S).roles).toEqual(HOKA());
  expect(await err(page)).toBe(TOMETA);
});

test('⑤ 変わった 後に 2回 切り替えても、保存は 断られる', async ({ page }) => {
  const S = await hiraku(page);
  hokaNoGamen(S);
  await kiru(page);
  await kiru(page);
  await hozon(page);
  expect(gyou(S).roles).toEqual(HOKA());
  expect(gyou(S).show_car_sales).toBe(true);
  expect(await err(page)).toBe(TOMETA);
});

test('⑥ 保存→切り替え→保存→切り替え→保存＝自分を 止めない', async ({ page }) => {
  const S = await hiraku(page);
  await hozon(page);
  await kiru(page);
  await hozon(page);
  await kiru(page);
  await hozon(page);
  expect(await err(page)).toBe('');
  expect([kazu(S, 'POST'), kazu(S, 'PATCH')]).toEqual([3, 2]);
  expect(gyou(S).show_car_sales).toBe(true);
});

test('⑦ 逆向き：先に 開いて いた 給料の 設定の 画面の 保存が、切り替えを 黙って 戻さない', async ({
  page,
  context,
}) => {
  const S = await hiraku(page);
  const page2 = await context.newPage();
  await hiraku(page2, { ura: '?henshu=1#set', settings: S.DB[T] }); // 同じ 行を 見る
  await kiru(page);
  await hozon(page2);
  expect(gyou(S).show_car_sales).toBe(false);
  expect(await err(page2)).toBe(TOMETA);
});

test('⑧ 設定の 行が 無い 会社＝印を 戻し、行は 作らない', async ({ page }) => {
  const S = await hiraku(page, { settings: [] });
  await kiru(page);
  expect(await err(page)).toBe(MADA);
  await expect(page.locator('#showCarSales')).toBeChecked();
  expect(S.DB[T]).toEqual([]);
});

test('⑨ 時刻が 空の 行でも、切り替えは 1本で 済み、保存も 通る', async ({ page }) => {
  const S = await hiraku(page, {
    settings: [
      {
        company_id: CO,
        pool_mode: 'others_total',
        roles: HAJIME(),
        period_start_day: 21,
        period_end_mode: 'thirds',
        period_days: 11,
        show_car_sales: true,
        updated_at: null,
      },
    ],
  });
  await kiru(page);
  expect(kazu(S, 'PATCH')).toBe(1);
  await hozon(page);
  expect(await err(page)).toBe('');
  expect(kazu(S, 'POST')).toBe(1);
});

for (const dame of [1, 2])
  test(
    '⑩ 変わった 後の 切り替えの ' + dame + '本目が 500＝印を 戻して 知らせる',
    async ({ page }) => {
      const S = await hiraku(page);
      hokaNoGamen(S);
      const k = await kakiIjiru(page, { dame });
      await kiru(page);
      expect(k.n).toBe(dame);
      expect(await err(page)).toBe(DAME);
      await expect(page.locator('#showCarSales')).toBeChecked();
      expect(gyou(S).show_car_sales).toBe(true);
      await hozon(page);
      expect(gyou(S).roles).toEqual(HOKA());
      expect(await err(page)).toBe(TOMETA);
    }
  );

test('⑪ 変わった 後に 切り替えて すぐ チップを 押す＝2本目が 書けてから 移る', async ({ page }) => {
  const S = await hiraku(page);
  hokaNoGamen(S);
  await kakiIjiru(page, { osoi: 400 });
  let utsutta = null; // 移った 時に 倉庫に 入って いた 印
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame() && utsutta === null) utsutta = gyou(S).show_car_sales;
  });
  await page.locator('#showCarSales').click();
  await page.locator('[data-dkchip="kaisha"]').click({ noWaitAfter: true });
  await page.waitForURL(/dashboard\.html/, { waitUntil: 'commit' });
  expect(utsutta).toBe(false);
});

test('⑫ 変わった 後に 切り替えて すぐ チップを 押し、2本目が 500＝移らずに 知らせる', async ({
  page,
}) => {
  const S = await hiraku(page);
  hokaNoGamen(S);
  await kakiIjiru(page, { osoi: 400, dame: 2 });
  await page.locator('#showCarSales').click();
  await page.locator('[data-dkchip="kaisha"]').click({ noWaitAfter: true });
  await page.waitForTimeout(2500);
  expect(page.url()).toContain('kyuryo.html');
  expect(await err(page)).toBe(DAME);
  expect(gyou(S).show_car_sales).toBe(true);
});
