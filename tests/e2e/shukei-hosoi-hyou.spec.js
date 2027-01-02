// ★★月次集計の 細かい 表＝数字が 隣の 升目に 重ならない★★ 2027-01-01 J9d
//   前＝列を 同じ 幅に 割って いた：340px 以下で 7桁・8桁の 額が 隣へ はみ出した（280px で 最大 20px）
//   額は この 紙に 手で 書いた：1台 1ヶ月 400,000 × 6台 × 12ヶ月 ＝ 28,800,000
//   ★わざと壊して 赤に なった 記録★（2027-01-01・chromium・9本の うち）
//     直す 前の 画面＝9本 赤／表を 同じ 幅に 割る（table-layout: fixed）＝6本 赤／内訳の 名前と 額の 隙間を 外す＝8本 赤／
//     月の 列の 幅を 描いた 時に 1回しか 測らない＝車ごとの 3本 赤
//     （電子決済・駐車場代の 先頭の 列＝2027-01-01 に 足した 10本目）直す 前＝1本 赤（280px で 3px）／駐車場代だけ 外す＝1本 赤
const { test, expect } = require('@playwright/test');
const { hiraku } = require('./_kane-kura.js');

const CID = '00000000-0000-4000-8000-000000000001';
const CO = { company_id: CID, name: 'テスト代行' };
const HABA = [
  [280, 800],
  [320, 700],
  [340, 700],
  [360, 780],
  [390, 844],
  [440, 900],
  [844, 390],
];
test.use({ timezoneId: 'Asia/Tokyo' });

function kura(shime, keihi) {
  const T = {
    dk_companies: [{ ...CO, status: 'active' }],
    dk_shifts: [],
    dk_shift_edits: [],
    dk_work_hours: [],
    dk_device_labels: [],
    dk_employees: [],
    dk_payroll_settings: [
      {
        company_id: CID,
        pool_mode: 'others_total',
        deduct_reserve_before_rate: true,
        reserve_pool_rate: 0.05,
        reserve_owner_rate: 0.05,
        period_end_mode: 'thirds',
        roles: { '2種': { rate: 0.3, floor: 1000 } },
        ...(shime ? { period_shime: shime } : {}),
      },
    ],
    dk_expense_kinds: (keihi || []).map((label, i) => ({
      company_id: CID,
      kind_id: 'k' + i,
      label,
      sort_order: i,
      active: true,
      pay_how: 'genkin',
    })),
    dk_meisai_hi_goukei: [],
  };
  for (let c = 1; c <= 6; c++) {
    T.dk_device_labels.push({
      company_id: CID,
      device_id: 'd' + c,
      label: c + '号車',
      sort_order: c,
    });
    T.dk_employees.push({
      company_id: CID,
      employee_id: 'e' + c,
      name: 'テスト' + c,
      role: '2種',
      active: true,
      sort_order: c,
      pay_rate: null,
    });
    for (let m = 1; m <= 12; m++) {
      const hi = '2026-' + String(m).padStart(2, '0') + '-' + String(c * 4).padStart(2, '0');
      const shift_id = 's' + m + '_' + c;
      T.dk_shifts.push({
        company_id: CID,
        shift_id,
        device_id: 'd' + c,
        started_at: hi + 'T19:00:00+09:00',
        ended_at: hi + 'T23:00:00+09:00',
        elapsed_sec: 14400,
        excluded: false,
        fare_total_yen: 400000,
        trip_count: 100,
        actual_total_m: 1234500,
        total_distance_m: 2345600,
      });
      T.dk_work_hours.push({
        company_id: CID,
        work_date: hi,
        employee_id: 'e' + c,
        device_id: 'd' + c,
        hours: 4,
      });
    }
  }
  return T;
}

async function hiraite(page, shime, keihi) {
  await hiraku(page, '/shukei.html', {
    T: kura(shime, keihi),
    co: CO,
    ima: '2026-12-31T12:00:00+09:00',
  });
  await expect(page.locator('#tbody')).toContainText('28,800,000');
  await expect(page.locator('#uriBody')).toContainText('28,800,000');
  await page.evaluate(() => (document.getElementById('motoHyou').open = true));
}

// 見えて いる 升目の うち 字が 升目より 広い 物／画面が 横に すべる 幅
const hakaru = (page) =>
  page.evaluate(() => {
    const dame = [];
    const haba = (e) => {
      const q = document.createRange();
      q.selectNodeContents(e);
      return q.getBoundingClientRect();
    };
    let kazu = 0;
    document.querySelectorAll('#motoHyou :is(th, td)').forEach((d) => {
      if (!d.offsetWidth) return;
      kazu++;
      if (d.scrollWidth > d.clientWidth)
        dame.push(d.textContent.trim() + ' +' + (d.scrollWidth - d.clientWidth));
      // 重ならなくても くっつくと「28,996,700404,800」と 読める＝字と 字の 間は 3px 以上
      const t = d.nextElementSibling;
      if (!t || !d.textContent.trim() || !t.textContent.trim()) return;
      const aida = haba(t).left - haba(d).right;
      if (aida < 3)
        dame.push(d.textContent.trim() + '｜' + t.textContent.trim() + ' 間 ' + aida.toFixed(1));
    });
    return { dame, kazu, yoko: document.documentElement.scrollWidth - innerWidth };
  });

async function zenHaba(page, na) {
  for (const [width, height] of HABA) {
    await page.setViewportSize({ width, height });
    // 貼り付けの 位置は 幅が 変わった 次の 絵で 測り直す＝落ち着いた 後の 形を 見る（WebKit は 一瞬 前の 位置）
    await expect(async () => {
      const r = await hakaru(page);
      expect(r.kazu, na + ' ' + width + 'px 升目が 出て いる').toBeGreaterThan(60);
      expect(r.dame, na + ' ' + width + 'px 重なる 升目').toEqual([]);
      expect(r.yoko, na + ' ' + width + 'px 画面の 横すべり').toBeLessThanOrEqual(0);
    }).toPass({ timeout: 2000 });
  }
}

for (const [na, id] of [
  ['売上', '#segUri'],
  ['給料', '#segKyu'],
  ['会社に残る分', '#segNokori'],
])
  test('月ごと「' + na + '」＝280〜440px と 横向きで 数字が 重ならない', async ({ page }) => {
    await hiraite(page);
    await page.locator(id).click();
    await zenHaba(page, na);
  });

for (const kata of ['year', 'month', 'day'])
  test('売上・距離の「' + kata + '」＝全体も 車ごと（6台）も 重ならない', async ({ page }) => {
    await hiraite(page);
    await page.locator('[data-uri="' + kata + '"]').click();
    await page.locator('[data-kyori="' + kata + '"]').click();
    await zenHaba(page, kata + ' 全体');
    await page.locator('[data-uriwake]:not([data-uriwake="zentai"])').first().click();
    await expect(page.locator('#uriTbl')).toContainText('6号車');
    await zenHaba(page, kata + ' 車ごと');
  });

test('週払いの 会社＝給料は 月と 合計の 2列・重ならない', async ({ page }) => {
  await hiraite(page, { kind: 'shuu', youbi: 0, nazuke: 'shime' });
  await page.locator('#segKyu').click();
  await expect(page.locator('#thead3 th')).toHaveText(['月', '合計']);
  await zenHaba(page, '週払い');
});

test('経費の 名前が 長い 会社＝内訳の 名前は 折れて 額に 重ならない', async ({ page }) => {
  await hiraite(page, null, ['高速代', '橋の 通行料', '駐車場の 立替', 'ガソリン代']);
  await expect(page.locator('#kpis')).toContainText('ガソリン代');
  // 額の 単位＝画面は「円」・［印刷する］の 紙は「¥」
  const tani = () =>
    page.evaluate(() => {
      const e = document.querySelector('#kpis td.en');
      return [getComputedStyle(e, '::before').content, getComputedStyle(e, '::after').content];
    });
  expect(await tani()).toEqual(['none', '" 円"']);
  await page.emulateMedia({ media: 'print' });
  expect(await tani()).toEqual(['"¥"', 'none']);
  await page.emulateMedia({ media: null });
  await zenHaba(page, '長い 経費の 名前');
});

test('説明の 注は 1つも 無い（2027-01-01 司さん「毎回説明うざい」）', async ({ page }) => {
  await hiraite(page);
  const ji = (await page.locator('#motoHyou').innerText()).replace(/\s+/g, '');
  expect(ji).toContain('会社に残る分'); // 表は 読めている
  expect(ji).not.toContain('オーナーの車も入ります');
  expect(ji).not.toContain('＝メーターの合計');
  expect(ji).not.toContain('お客さんを乗せた回数');
  expect(ji).not.toContain('しか分けていません');
});

test('先頭の 列＝見出しと 中身の 字の 左が 揃う（電子決済・駐車場代も）', async ({ page }) => {
  await hiraite(page);
  for (const [width, height] of HABA) {
    await page.setViewportSize({ width, height });
    for (const id of ['dk', 'chusha']) {
      await expect(page.locator('#' + id + 'Body td').first()).toBeVisible();
      await expect(async () => {
        const zure = await page.evaluate((na) => {
          const hidari = (e) => {
            const r = document.createRange();
            r.selectNodeContents(e);
            return r.getBoundingClientRect().left;
          };
          const h = hidari(document.querySelector('#' + na + 'Head th:first-child'));
          const c = [...document.querySelectorAll('#' + na + 'Body tr > td:first-child')];
          return Math.max(...c.map((e) => Math.abs(hidari(e) - h)));
        }, id);
        expect(zure, id + ' ' + width + 'px').toBeLessThan(1);
      }).toPass({ timeout: 2000 });
    }
  }
});
