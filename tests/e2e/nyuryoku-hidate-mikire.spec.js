// ============================================================
// ★見張り：入力画面の 日付の 欄が どの大きさの スマホでも 切れない★ 2026-12-14（コンサル 12-14 ONE LIST 9）
//
//   コンサル（6b の 本物の 絵 280 幅）「日付の 欄が『202(』と 切れている」
//   測った（直す前・WebKit）：日付の 字「2026/12/14」は 欄に 95px 要るのに、
//     ［前の日］日付（曜日）［次の日］を 横に 3つ 並べると 280＝44px・300＝64px・320＝84px しか 無かった。
//   ⇒ 縦 280〜440・横 568〜932 で
//     ①日付の 欄に 字が 入りきる（字の 幅＋余白＋枠 ≦ 欄の 幅・scrollWidth ≦ clientWidth）
//     ②日の 帯の 中の 物（前の日・日付・曜日・次の日）が 帯の 外へ 出ない
//     ③横スクロールが 出ない
//   を 数える。字の 幅は 画面の 書体で 測る（欄の 中の 字は 読めないので canvas で 同じ 字を 測る）。
//   ★2026-12-26 J3★ 日付は 1週間の 帯に なった（欄は 上の「2026年12月 ▼」に 透かして 重ねる）。
//     ①〜③は そのまま、④ 見える 字（年月・曜日・日の 数・‹ ›）が 自分の 箱から 出ない・7日が 揃う・高さ 44〜48 を 足した。
//   ★わざと壊して赤を見た（2026-12-14 手元 WebKit・この 試験 そのもの）★ nyuryoku.html の @media (max-width: 345px) を
//     (max-width: 1px) に 変えると 赤＝3つ（280x600・300x640・320x568 の ①）・戻すと 13 全部 緑。
// ============================================================
const { test, expect } = require('@playwright/test');
const souko = require('./nyuryoku-souko');

test.use({ timezoneId: 'Asia/Tokyo' });

const SOTO_URL =
  /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//;

const SIZES = [
  [280, 600],
  [300, 640],
  [320, 568],
  [340, 700],
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 915],
  [440, 900],
  [568, 320],
  [667, 375],
  [844, 390],
  [932, 430],
];

async function hairu(page) {
  await page.route(SOTO_URL, (r) => r.abort());
  await page.route('**/rest/v1/**', (r) => {
    const u = r.request().url();
    if (u.indexOf('dk_companies') >= 0)
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ company_id: souko.CO, name: '作り物代行', url_token: 'x' }]),
      });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.route('**/functions/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
  await souko.sessWoKaeru(page, souko.zairyou());
  await page.route('**/auth/v1/**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'u1', email: 'mihari@example.com' }),
    })
  );
  await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
}

test('入力の 日付の 欄が 280〜440・横向きで 切れない', async ({ page }) => {
  test.setTimeout(120000);
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await hairu(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/nyuryoku.html?hi=2026-12-14', { waitUntil: 'domcontentloaded' });
  await page.locator('#hiSel').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => !!document.getElementById('hiSel').value, null, {
    timeout: 15000,
  });
  const kekka = [];
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const el = document.getElementById('hiSel');
      const cs = getComputedStyle(el);
      const c = document.createElement('canvas').getContext('2d');
      c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      const ji = el.value.replace(/-/g, '/');
      const iru =
        Math.ceil(c.measureText(ji).width) +
        parseFloat(cs.paddingLeft) +
        parseFloat(cs.paddingRight) +
        parseFloat(cs.borderLeftWidth) +
        parseFloat(cs.borderRightWidth);
      const aru = el.getBoundingClientRect().width;
      const bar = document.querySelector('.hibar').getBoundingClientRect();
      const deta = [];
      document.querySelectorAll('.hibar *').forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.width && (r.right > bar.right + 0.5 || r.left < bar.left - 0.5))
          deta.push(e.id || e.className);
      });
      const kireta = [];
      document.querySelectorAll('.hibar .hidate, .hibar button').forEach((b) => {
        const q = b.getBoundingClientRect();
        const g = document.createRange();
        g.selectNodeContents(b.querySelector('.hi-tsuki') || b);
        const r = g.getBoundingClientRect();
        const naka = b.querySelector('span').scrollWidth - b.querySelector('span').clientWidth;
        if (
          r.left < q.left - 0.5 ||
          r.right > q.right + 0.5 ||
          naka > 1 ||
          q.height < 44 ||
          q.height > 48
        )
          kireta.push(b.textContent.trim() + ' ' + r.width.toFixed(1) + '/' + q.width.toFixed(1));
      });
      return {
        kireta,
        hibi: [...document.querySelectorAll('.hib')].map((b) => b.textContent.trim()).join(' '),
        tsuki: document.getElementById('hiTsuki').textContent,
        ji,
        iru,
        aru: Math.round(aru * 10) / 10,
        sw: el.scrollWidth,
        cw: el.clientWidth,
        deta,
        yoko: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    const tag = w + 'x' + h;
    expect.soft(m.ji, tag + ' 日付が 入っていない（空の 緑に しない）').toMatch(/^2026\/12\/14$/);
    expect
      .soft(m.iru, tag + ' ① 字が 欄に 入りきらない ' + JSON.stringify(m))
      .toBeLessThanOrEqual(m.aru + 0.5);
    expect.soft(m.sw, tag + ' ① scrollWidth').toBeLessThanOrEqual(m.cw + 1);
    expect.soft(m.deta, tag + ' ② 帯の 外へ 出た 物').toEqual([]);
    expect.soft(m.yoko, tag + ' ③ 横の はみ出し').toBeLessThanOrEqual(0);
    expect.soft(m.kireta, tag + ' ④ 見える 字が 箱から 出た').toEqual([]);
    expect.soft(m.tsuki, tag + ' ④ 年月').toBe('2026年12月 ▼');
    expect.soft(m.hibi, tag + ' ④ 7日').toBe('日13 月14 火15 水16 木17 金18 土19');
    kekka.push(tag + ' 要' + m.iru + '/有' + m.aru);
  }
  expect(kekka.length).toBe(SIZES.length);
});
