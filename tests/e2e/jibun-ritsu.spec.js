// ============================================================
// 自分の車の率 J1：給料の画面が率を読み、読めない時は「乗った車ごと」の会社だけ止まる 2027-01-02
//   額の確かめは tests/unit/jibun-ritsu.test.js（手計算）。ここは 本物の画面で 読み→止めの字 が繋がっているかだけ見る
// ============================================================
const { test, expect } = require('@playwright/test');
const { hirakuSouko, CO } = require('./kyuryo-nise-souko.js');

test.use({ timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });

const T = 'dk_jibun_ritsu_rireki';
const KURUMA1 = '00000000-0000-4000-9000-000000000001'; // 見本の 1日目に 甲 が乗った車
const settei = (pool_mode) => [
  {
    company_id: CO,
    pool_mode,
    owner_device_id: KURUMA1,
    deduct_reserve_before_rate: true,
    reserve_pool_rate: 0.05,
    reserve_owner_rate: 0.05,
    period_end_mode: 'thirds',
    roles: { 甲: { rate: 0.3, floor: 1000 }, 乙: { rate: 0.25, floor: 900 } },
    show_car_sales: true,
  },
];
const ritsu = [{ rireki_id: 'j1', company_id: CO, from_date: '2000-01-01', value: 0.5 }];

for (const [na, kaeshi, ji] of [
  ['500', 500, '自分の車の率を読めませんでした。開き直してください'],
  ['0件', [], '自分の車で走った日の率が入っていません。給料の設定で入れてください'],
])
  test('乗った車ごと×率の読み ' + na + ' ⇒ 明細を止めて訳を出す', async ({ page }) => {
    await hirakuSouko(page, { yaku: [], settings: settei('per_car'), dame: { [T]: kaeshi } });
    await expect(page.locator('#err')).toHaveText(ji);
    await expect(page.locator('#slips')).not.toContainText('¥');
  });

test('乗った車ごと×率 50% ⇒ 止まらない', async ({ page }) => {
  await hirakuSouko(page, { yaku: [], settings: settei('per_car'), dame: { [T]: ritsu } });
  await expect(page.locator('#slips')).toContainText('テスト太郎');
  await expect(page.locator('#err')).toBeHidden();
});

test('みんなの売上の会社は 率の読みが 500 でも 止まらない・読み直しの帯も出ない', async ({
  page,
}) => {
  await hirakuSouko(page, { yaku: [], settings: settei('others_total'), dame: { [T]: 500 } });
  await expect(page.locator('#slips')).toContainText('テスト太郎');
  await expect(page.locator('#err')).toBeHidden();
  await expect(page.locator('#dkUnknownBar')).toBeHidden();
});
