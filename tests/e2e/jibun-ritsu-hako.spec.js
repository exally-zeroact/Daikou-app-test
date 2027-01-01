// ============================================================
// 自分の車の率 J2：給料の設定の箱を本物の画面で押す 2027-01-02
//   額・番号・見本の控えの細かい所は tests/unit/jibun-ritsu-hako.test.js。
//   ここは 出る／出ない・打ちかけが残る・明細と紙が止まる・見切れない を見る。期待値は手で書いた
// ============================================================
const { test, expect } = require('@playwright/test');
const { hirakuSouko, CO } = require('./kyuryo-nise-souko.js');

test.use({
  timezoneId: 'Asia/Tokyo',
  serviceWorkers: 'block',
  viewport: { width: 390, height: 900 },
});

const T = 'dk_jibun_ritsu_rireki';
const KURUMA1 = '00000000-0000-4000-9000-000000000001'; // 見本の 1日目に 甲 が乗った車
const settei = (o) => [
  {
    company_id: CO,
    pool_mode: 'others_total',
    owner_device_id: '',
    deduct_reserve_before_rate: true,
    reserve_pool_rate: 0.05,
    reserve_owner_rate: 0.05,
    period_end_mode: 'thirds',
    roles: { 甲: { rate: 0.3, floor: 1000 }, 乙: { rate: 0.25, floor: 900 } },
    show_car_sales: true,
    ...o,
  },
];
const PER = { pool_mode: 'per_car', owner_device_id: KURUMA1 };
const gyou = (rireki_id, from_date, value) => ({ rireki_id, company_id: CO, from_date, value });
const tab = (page, t) => page.click('.tab[data-tab="' + t + '"]');
const hako = (page) => page.locator('#jibunHako');
const gyouJi = (page) =>
  page.locator('#jibunHako .rireki-r > span:first-child:not(.tani)').allInnerTexts();
const tasu = async (page, ritsu, hi) => {
  await page.fill('[data-jr-ritsu]', ritsu);
  if (hi) await page.fill('[data-jr-hi]', hi);
  await page.click('[data-jr-tasu]');
};

test('「乗った車ごと」と自分の車を選ぶ（未保存）→ 率を入れる ⇒ 打ちかけが全部残り、保存の中身は打った値', async ({
  page,
}) => {
  const S = await hirakuSouko(page, { yaku: [], settings: settei() });
  await tab(page, 'set');
  await expect(hako(page)).toBeHidden();
  await page.selectOption('#poolMode', 'per_car');
  await expect(hako(page)).toBeHidden();
  await page.selectOption('#ownerDev', KURUMA1);
  await expect(hako(page)).toBeVisible();
  await page.fill('#resPool', '7.5');
  await page.fill('#resOwner', '2.5');
  await expect(page.locator('[data-jr-hi]')).toHaveCount(0);
  // 率が無いまま保存 ⇒ 断る
  await page.click('#btnSaveSet');
  await expect(page.locator('#err')).toHaveText('先に自分の車の率を入れてください');
  expect(S.kaki).toEqual([]);
  await tasu(page, '33.33');
  await expect.poll(() => gyouJi(page)).toEqual(['最初から 33.33％']);
  await expect(page.locator('#err')).toBeHidden();
  expect(S.okuri).toEqual([{ company_id: CO, from_date: '2000-01-01', value: 0.3333 }]);
  await expect(page.locator('#poolMode')).toHaveValue('per_car');
  await expect(page.locator('#ownerDev')).toHaveValue(KURUMA1);
  await expect(page.locator('#resPool')).toHaveValue('7.5');
  await expect(page.locator('#resOwner')).toHaveValue('2.5');
  await page.click('#btnSaveSet');
  await expect.poll(() => S.okuri.length).toBe(2);
  expect(S.okuri[1]).toMatchObject({
    pool_mode: 'per_car',
    owner_device_id: KURUMA1,
    reserve_pool_rate: 0.075,
    reserve_owner_rate: 0.025,
  });
  await page.selectOption('#poolMode', 'all_total');
  await expect(hako(page)).toBeHidden();
});

test('止めの赤い字が出ている時に最初の率を入れる ⇒ 字が消えて明細の額が出る', async ({ page }) => {
  await hirakuSouko(page, { yaku: [], settings: settei(PER) });
  await expect(page.locator('#err')).toHaveText(
    '自分の車で走った日の率が入っていません。給料の設定で入れてください'
  );
  await tab(page, 'set');
  await tasu(page, '50');
  await expect.poll(() => gyouJi(page)).toEqual(['最初から 50％']);
  await expect(page.locator('#err')).toBeHidden();
  await tab(page, 'slip');
  await expect(page.locator('#slips')).toContainText('テスト太郎');
  await expect(page.locator('#slips')).toContainText('¥');
});

test('足す・直す・消す：確かめてから送る・最初の行に「消す」は無い・同じ日は断る', async ({
  page,
}) => {
  const S = await hirakuSouko(page, {
    yaku: [],
    settings: settei(PER),
    ritsu: [gyou('a', '2000-01-01', 0.29)],
  });
  const ji = [];
  page.on('dialog', (d) => ji.push(d.message()));
  await tab(page, 'set');
  await expect(page.locator('[data-jr-kesu]')).toHaveCount(0);
  await page.click('[data-jr-naosu="a"]');
  await expect(page.locator('[data-jr-v]')).toHaveValue('29');
  await page.click('[data-jr-kaku="a"]');
  await expect.poll(() => S.okuri).toEqual([{ value: 0.29 }]);
  await expect.poll(() => gyouJi(page)).toEqual(['最初から 29％']);
  expect(ji).toEqual(['この日から後の給料が全部変わります']);
  S.DB[T].push(gyou('b', '2026-02-01', 0.6)); // ほかの画面が先に足した
  await tasu(page, '70', '2026-02-01');
  await expect(page.locator('#err')).toHaveText('同じ日の率が在ります');
  await expect.poll(() => gyouJi(page)).toEqual(['最初から 29％', '2026-02-01 から 60％']);
  await page.click('[data-jr-kesu="b"]');
  await expect.poll(() => gyouJi(page)).toEqual(['最初から 29％']);
  expect(ji[1]).toBe('2026-02-01 から 60％ を消します。この日から後の給料が全部変わります');
  await expect(page.locator('#err')).toBeHidden();
});

test('返事が来ない ⇒ 明細と紙が止まり、箱の釦は押せない・返れば戻る', async ({ page }) => {
  const S = await hirakuSouko(page, {
    yaku: [],
    settings: settei(PER),
    ritsu: [gyou('a', '2000-01-01', 0.5)],
  });
  await tab(page, 'set');
  let ok;
  S.kakiMatte[T] = new Promise((r) => (ok = r));
  await tasu(page, '60', '2026-02-01');
  const futsuu = page.locator('#jibunHako button:not([disabled])');
  await expect(futsuu).toHaveCount(0);
  await tab(page, 'slip');
  await expect(page.locator('#paneSlip')).toContainText(
    '保存しています。終わるまで給料の明細・紙は止めています。'
  );
  await expect(page.locator('#slips')).not.toContainText('¥');
  await tab(page, 'set');
  await expect(futsuu).toHaveCount(0);
  ok();
  await expect.poll(() => gyouJi(page)).toEqual(['最初から 50％', '2026-02-01 から 60％']);
  await expect(futsuu).not.toHaveCount(0);
  await tab(page, 'slip');
  await expect(page.locator('#slips')).toContainText('¥');
});

test('読めない ⇒ 箱に訳・押しても書かない／足すのに失敗 ⇒ 失敗の字が残る', async ({ page }) => {
  const S = await hirakuSouko(page, { yaku: [], settings: settei(PER), dame: { [T]: 500 } });
  await tab(page, 'set');
  await expect(page.locator('#jibunHako .rolewarn')).toHaveText(
    '読めませんでした。開き直してください'
  );
  await tasu(page, '60', '2026-02-01');
  await expect(page.locator('#err')).toHaveText('読めませんでした。開き直してください');
  expect(S.kaki).toEqual([]);
  S.dame = {};
  S.kakiDame[T] = 'net';
  await page.reload({ waitUntil: 'networkidle' });
  await tab(page, 'set');
  await tasu(page, '60');
  await expect(page.locator('#err')).toHaveText(
    '保存できたか分かりません。自分の車の率を確かめてください'
  );
  await expect(page.locator('[data-jr-ritsu]')).toHaveValue('60');
});

// 一番長い中身（100％・33.33％・日付）で、箱の中の字・欄・釦が 1つも切れない
for (const w of [280, 320, 360, 390, 440])
  test('見切れない・押す所は 44px・打つ欄は 16px ' + w + 'px', async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await hirakuSouko(page, {
      yaku: [],
      settings: settei(PER),
      ritsu: [gyou('a', '2000-01-01', 1), gyou('b', '2026-12-31', 0.3333)],
    });
    await tab(page, 'set');
    await page.click('[data-jr-naosu="b"]');
    await page.fill('[data-jr-v]', '100.00');
    await page.fill('[data-jr-ritsu]', '100.00');
    await page.fill('[data-jr-hi]', '2026-12-31');
    const r = await page.evaluate(() => {
      const box = document.getElementById('jibunHako');
      const card = box.closest('.card').getBoundingClientRect();
      const warui = [];
      box.querySelectorAll('*').forEach((e) => {
        const b = e.getBoundingClientRect();
        if (b.left < card.left - 0.5 || b.right > card.right + 0.5) warui.push('外 ' + e.outerHTML);
        if (e.tagName !== 'I' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0)
          warui.push('中身 ' + e.scrollWidth + '>' + e.clientWidth + ' ' + e.outerHTML);
        if (e.tagName === 'INPUT' && parseFloat(getComputedStyle(e).fontSize) < 16)
          warui.push('字 ' + e.outerHTML);
        if (e.tagName === 'BUTTON' && getComputedStyle(e, '::after').height !== '44px')
          warui.push('押す所 ' + e.outerHTML);
      });
      // 率の欄の字が ％ に重ならない
      box.querySelectorAll('.tani').forEach((t) => {
        const i = t.querySelector('input');
        const c = document.createElement('canvas').getContext('2d');
        const s = getComputedStyle(i);
        c.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily;
        const aki = i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        if (c.measureText('100.00').width > aki) warui.push('率の字が欄に入らない ' + aki);
      });
      if (document.documentElement.scrollWidth > window.innerWidth) warui.push('画面が横に動く');
      return warui;
    });
    expect(r).toEqual([]);
  });
