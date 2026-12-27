// ============================================================
// ★計算の 部品が 1つ 届かない 時は、違う 給料を 出さずに 止める★ 2026-12-27（BUHIN）
//   起きていた 事：daiko-payroll.js だけ 届かないと 給料 0円、uriage-agg.js だけ 届かないと 実費を 引かない 給料が 何の 知らせも 無く 出た。
//   月次集計・給料（事務所）・本人の 明細 × 部品 2つ。開いた 時だけで なく、押した 後（紙の 種類・月・細かい 表・設定・従業員）も 見る。
//   場面と 手計算＝tests/helpers/buhin-bamen.js（単体 tests/unit/buhin-tomeru.test.js と 同じ 物）。期待値は 手で 書いた。
//   ★わざと壊して 赤に なるかは 画面の 側（shukei.html・kyuryo.js）は CI の chromium で しか 測れない（手元で e2e を 回さない 決まり）
// ============================================================
const { test, expect } = require('@playwright/test');
const { hiraku } = require('./_kane-kura.js');
const HONNIN = require('./honnin-harness.js');
const { CO, BAMEN, hyou } = require('../helpers/buhin-bamen.js');

test.use({ timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });

const IMA = '2026-12-10T12:00:00+09:00'; // 12/1〜12/10 の 期の 中
const T = '読み込みに失敗しました。通信を確認してください。';
const S = '給料の 設定を 読めませんでした（開き直してください）。';
const DAIKO = 'daiko-payroll';
const URIAGE = 'uriage-agg';
// 部品・場面・給料の 画面の 字（月次集計は いつも T）
const KAKE = [
  [DAIKO, '業務と手入力', S],
  [URIAGE, '業務と手入力', T],
  [URIAGE, '手入力だけ', T],
];
const GAKU = /[¥￥]|\d,\d{3}/;
const USO = /打ってください|消して|(?<!開き)直して/; // 「開き直してください」は 本当の 案内

const kesu = (page, na) => page.route('**/js/' + na + '.js*', (r) => r.abort());
const ji = (page, id) => page.evaluate((i) => document.getElementById(i).textContent.trim(), id);
// 本番の 給料の 画面に いつも 在る 説明文（2つ）は 引く＝止めの 訳では ない（テスト線は 案1で 無い）。他は 画面 全体を 見る
const SETSUMEI = ['歩合・最低保証を打ってください。', '「従業員」で打ってください。'];
const mieruJi = async (page) =>
  SETSUMEI.reduce((t, x) => t.replace(x, ''), await page.evaluate(() => document.body.innerText));
// 明細の 枠：本番は 入れ漏れの 1行が 前に 付く（テスト線は 案1で 無い）。その 1行 だけ 許し、他の 字が 混ざれば 赤
const slipsJi = (bun) =>
  new RegExp(
    '^\\s*(この 期間に 乗った人の 入れ漏れは ありません。)?\\s*' +
      bun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '\\s*$'
  );
// PDF の 道具（KamiEgaku.dasu／tsukuru・KamiPdf.dasu）が 呼ばれた 回数
const kazoeru = (page) =>
  page.addInitScript(() => {
    window.__pdf = 0;
    for (const na of ['KamiEgaku', 'KamiPdf']) {
      let v;
      Object.defineProperty(window, na, {
        configurable: true,
        get: () => v,
        set(x) {
          for (const k of ['dasu', 'tsukuru']) {
            const moto = x && x[k];
            if (typeof moto !== 'function') continue;
            x[k] = function () {
              window.__pdf++;
              return moto.apply(this, arguments);
            };
          }
          v = x;
        },
      });
    }
  });
const pdfKazu = (page) => page.evaluate(() => window.__pdf);

async function jimusho(page, url, kake, o) {
  await kazoeru(page);
  if (kake) await kesu(page, kake);
  await hiraku(page, url, {
    T: hyou(o),
    co: { company_id: CO, name: '見張り用' },
    ima: IMA,
    size: { width: 390, height: 900 },
  });
}

// ── 月次集計 ──
const KANE_NO_MASU = [
  'tbody',
  'tbody2',
  'tbody3',
  'kpis',
  'uriBody',
  'kyoriBody',
  'dkBody',
  'kamiMado',
];
const shukeiKane = (page) =>
  page.evaluate(
    (l) =>
      l
        .map((id) => (document.getElementById(id) || {}).textContent || '')
        .join('')
        .trim(),
    KANE_NO_MASU
  );
const osu = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

for (const [kake, na] of KAKE) {
  test('月次集計：' + kake + ' 欠け・' + na, async ({ page }) => {
    await jimusho(page, '/shukei.html', kake, BAMEN[na]);
    await expect(page.locator('#err')).toHaveText(T, { timeout: 15000 });
    const tomari = async (doko) => {
      await page.waitForTimeout(200);
      expect(await ji(page, 'kamiMsg'), doko).toBe(T);
      expect(await ji(page, 'err'), doko).toBe(T);
      expect(await shukeiKane(page), doko).toBe('');
      expect(await page.locator('#kamiMado *').count(), doko).toBe(0); // 紙は 1枚も 無い
      expect(await mieruJi(page), doko).not.toMatch(USO);
    };
    await tomari('開いた 時');
    for (const shu of ['uriM', 'soukouN', 'uriY', 'getsuji']) {
      await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
      await tomari('紙 ' + shu);
    }
    await page.evaluate(() =>
      document.getElementById('kamiTsuki').dispatchEvent(new Event('change'))
    );
    await tomari('月を 替える');
    await osu(page, '#motoHyou summary');
    for (const k of ['data-uri', 'data-kyori'])
      for (const v of ['year', 'month', 'day']) {
        await osu(page, '[' + k + '="' + v + '"]');
        await tomari(k + ' ' + v);
      }
    await osu(page, '#kamiMado');
    await expect(page.locator('#kamiPdf')).toBeDisabled();
    await osu(page, '#kamiPdf');
    expect(await pdfKazu(page)).toBe(0);
  });
}

test('月次集計：全部 届いた 時は 今まで通り（上が 空振りで ない 証）', async ({ page }) => {
  await jimusho(page, '/shukei.html', null, {});
  await expect(page.locator('#kpis')).toContainText('19,095', { timeout: 15000 });
  await expect(page.locator('#kpis')).toContainText('44,555');
  await osu(page, '[data-uri="year"]');
  await expect(page.locator('#uriBody')).toContainText('67,000');
  await osu(page, '[data-kyori="year"]');
  await expect(page.locator('#kyoriBody')).toContainText('50.0 km'); // 業務 20＋手入力 30
  await expect(page.locator('#kamiMsg')).toHaveText(''); // 月次集計は 数字（J9b）
  await expect(page.locator('#kamiMado .gm')).toContainText('67,000');
  await expect(page.locator('#kamiPdf')).toBeEnabled();
  for (const [shu, kazu] of [
    ['uriM', '67,000'],
    ['soukouN', '50.0'],
    ['uriY', '67,000'],
  ]) {
    await osu(page, '#kamiSeg [data-shu="' + shu + '"]');
    await expect(page.locator('#kamiMsg'), shu).toHaveText('');
    await expect(page.locator('#kamiMado .gm'), shu).toContainText(kazu);
    await expect(page.locator('#kamiPdf'), shu).toBeEnabled();
  }
});

// ── 給料（事務所）──
for (const [kake, na, bun] of KAKE) {
  test('給料：' + kake + ' 欠け・' + na, async ({ page }) => {
    await jimusho(page, '/kyuryo.html', kake, BAMEN[na]);
    await expect(page.locator('#slips')).toHaveText(slipsJi(bun), { timeout: 15000 });
    expect(await ji(page, 'err')).toBe(bun);
    await expect(page.locator('#haraiCard')).toBeHidden();
    await page.evaluate(() => window.printAll(null));
    await page.waitForTimeout(1500);
    expect(await ji(page, 'err')).toBe(bun);
    expect(await pdfKazu(page)).toBe(0);
    const t = await mieruJi(page);
    expect(t).not.toMatch(GAKU);
    expect(t).not.toMatch(USO);
  });
}

test('給料：全部 届いた 時は 今まで通り（上が 空振りで ない 証）', async ({ page }) => {
  await jimusho(page, '/kyuryo.html', null, {});
  await expect(page.locator('#haraiGaku')).toContainText('19,095', { timeout: 15000 });
});

// 記録（0.45・1,300）が 在る 会社：欄に 古い 値（0.3・1,000）を 出すと、保存で 正しい 記録を 上書き できる
for (const kake of [URIAGE, null]) {
  test(
    '給料の 設定：役割の 記録の 値の まま（' + (kake || '欠け 無し') + '）',
    async ({ page }) => {
      await jimusho(page, '/kyuryo.html', kake, BAMEN['役割の記録']);
      if (kake) await expect(page.locator('#slips')).toHaveText(slipsJi(T), { timeout: 15000 });
      else await expect(page.locator('#haraiGaku')).toContainText('28,643', { timeout: 15000 });
      await page.click('.tab[data-tab="set"]');
      await expect(page.locator('[data-role="2種"][data-f="rate"]')).toHaveValue('0.45');
      await expect(page.locator('[data-role="2種"][data-f="floor"]')).toHaveValue('1300');
      expect(await mieruJi(page)).not.toMatch(USO);
    }
  );
}

for (const kake of [DAIKO, URIAGE]) {
  test('従業員：「打ってください」と 言わない（' + kake + ' 欠け）', async ({ page }) => {
    await jimusho(page, '/kyuryo.html', kake, { yaku: true });
    await expect(page.locator('#slips')).toHaveText(slipsJi(kake === DAIKO ? S : T), {
      timeout: 15000,
    });
    await page.click('.tab[data-tab="emp"]');
    await expect(page.locator('#empBody [data-f="role"]')).toHaveValue('2種');
    expect(await mieruJi(page)).not.toMatch(USO);
  });
}

// ── 本人の 明細 ──
async function honnin(page, kake, o, matanai) {
  const t = hyou(o);
  await kazoeru(page);
  await page.clock.setFixedTime(new Date(IMA));
  if (kake) await kesu(page, kake);
  await HONNIN.hiraku(page, null, null, matanai, t.dk_employees[0], {
    settings: t.dk_payroll_settings,
    labels: t.dk_device_labels,
    shifts: t.dk_shifts,
    edits: t.dk_shift_edits,
    workHours: t.dk_work_hours,
    manualDays: t.dk_manual_days,
  });
}

for (const [kake, na, bun] of KAKE) {
  test('本人の 明細：' + kake + ' 欠け・' + na, async ({ page }) => {
    await honnin(page, kake, BAMEN[na], true);
    await expect(page.locator('#slips')).toHaveText(slipsJi(bun), { timeout: 15000 });
    await page.click('#hnPdf');
    await expect(page.locator('#hnPdfErr')).toHaveText(bun);
    await page.waitForTimeout(1000);
    expect(await page.locator('#slips canvas').count()).toBe(0);
    expect(await pdfKazu(page)).toBe(0);
    const t = await mieruJi(page);
    expect(t).not.toMatch(GAKU);
    expect(t).not.toMatch(USO);
  });
}

test('本人の 明細：全部 届いた 時は 今まで通り（上が 空振りで ない 証）', async ({ page }) => {
  await honnin(page, null, {}, false);
  expect(await HONNIN.kamiNoJi(page)).toContain('19,095');
});
