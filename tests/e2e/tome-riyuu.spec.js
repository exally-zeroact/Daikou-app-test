// ============================================================
// ★月次集計が 止まる 時は 本当の 訳を 言う★ 2026-12-27（9aw）
//   起きていた 事：給料の 設定だけ 読めない（通信）と、会社が 足した 役割の 正しい 記録を「消してください」と 出た。
//   紙の 所の 字は、開いた 時と 紙の 札・月を 押した 後で 食い違った。
//   場面と 期待値＝tests/helpers/tome-riyuu-bamen.js（手で 書いた・単体 tests/unit/tome-riyuu.test.js と 同じ 物）。作り物の 倉庫だけ。
//   ★わざと壊して 赤に なるのは 単体の 方で 見た。この 画面の 試験では 未測定★（手元で e2e を 回さない 決まり＝CI で 走る）
// ============================================================
const { test, expect } = require('@playwright/test');
const { hiraku } = require('./_kane-kura.js');
const { CO } = require('../helpers/buhin-bamen.js');
const { BAMEN, SETTEI, YOMENAI, jibunYaku, tsukuru } = require('../helpers/tome-riyuu-bamen.js');

test.use({ timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });

const T = '読み込みに失敗しました。通信を確認してください。';
const akeru = (page, b, ima) =>
  hiraku(page, '/shukei.html', {
    T: tsukuru(b),
    co: { company_id: CO, name: '見張り用' },
    bad: b.bad,
    ima: ima || '2026-12-10T12:00:00+09:00',
    size: { width: 390, height: 900 },
  });
const osu = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const hyouJi = (page) =>
  page.evaluate(() =>
    ['tbody', 'tbody2', 'tbody3', 'kpis', 'uriBody', 'kyoriBody', 'dkBody', 'kamiMado']
      .map((id) => document.getElementById(id).innerHTML)
      .join('')
      .trim()
  );

// 開いた 時・紙の 種類・月を 押した 後＝いつも 同じ 字
async function tomari(page, err, kami) {
  await expect(page.locator('#err')).toHaveText(err, { timeout: 15000 });
  await expect(page.locator('#kamiMsg')).toHaveText(kami);
  expect(await hyouJi(page)).toBe(''); // 止めた 時に 表と 紙は 無い（今まで通り）
  for (const shu of ['uriM', 'soukouN', 'uriY', 'getsuji']) {
    await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
    await expect(page.locator('#kamiMsg'), shu).toHaveText(kami);
  }
  await page.evaluate(() =>
    document.getElementById('kamiTsuki').dispatchEvent(new Event('change'))
  );
  await expect(page.locator('#kamiMsg'), '月').toHaveText(kami);
  await expect(page.locator('#err')).toHaveText(err);
  expect(await hyouJi(page)).toBe('');
}

for (const na of Object.keys(BAMEN)) {
  test('止まる 訳：' + na, async ({ page }) => {
    const b = BAMEN[na];
    await akeru(page, b);
    await tomari(page, b.err, b.kami);
    if (b.err === SETTEI.err)
      expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/消して|打ち直して/);
  });
}

test('止まる 訳：役割の 決まりを 確かめられない（yomenai）', async ({ page }) => {
  await page.addInitScript((riyuu) => {
    let v;
    Object.defineProperty(window, 'PayrollDaily', {
      configurable: true,
      get: () => v,
      set(x) {
        const moto = x.buildCtx;
        v = Object.assign({}, x, {
          buildCtx() {
            const c = moto.apply(this, arguments);
            c.yakuDame = [{ employee_id: '', name: '', date: '', role: '', wake: 'yomenai' }];
            c.yakuDameRiyuu = riyuu;
            return c;
          },
        });
      },
    });
  }, YOMENAI.riyuu);
  await akeru(page, {});
  await tomari(page, YOMENAI.err, YOMENAI.kami);
});

test('止まる 訳：設定 500 で 計算の 部品も 届かない＝部品の 訳が 先', async ({ page }) => {
  await page.route('**/js/daiko-payroll.js*', (r) => r.abort());
  await akeru(page, { ...SETTEI, te: jibunYaku });
  await tomari(page, T, T);
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/消して|(?<!開き)直して/);
});

test('設定を 読めない 年の 後、読めた 年は 今まで通り 出る', async ({ page }) => {
  // 1回目の 読み（2027年）だけ 設定が 読めない
  await page.addInitScript(() => {
    let v;
    window.__settei500 = true;
    Object.defineProperty(window, 'PayrollDaily', {
      configurable: true,
      get: () => v,
      set(x) {
        v = x;
        const S = window.DKSession;
        const moto = S.softList;
        S.softList = function (s, p, st) {
          if (!window.__settei500 || !String(p).startsWith('dk_payroll_settings'))
            return moto.apply(this, arguments);
          st.tried++;
          st.failed++;
          return Promise.resolve([]);
        };
      },
    });
  });
  await akeru(page, { te: jibunYaku }, '2027-01-10T12:00:00+09:00');
  await tomari(page, SETTEI.err, SETTEI.kami);
  await page.evaluate(() => (window.__settei500 = false));
  await osu(page, '#prevY');
  await expect(page.locator('#kpis')).toContainText('19,095', { timeout: 15000 });
  await expect(page.locator('#err')).toHaveText('');
  await expect(page.locator('#kamiMsg')).toHaveText(''); // 月次集計は 数字（J9b）
  await expect(page.locator('#kamiMado .gm')).toBeVisible();
  await expect(page.locator('#kamiPdf')).toBeEnabled();
});
