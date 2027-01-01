// ★★見張り：明細の PDF を 作っている 間に 別の 人・別の 期に 替えたら、前の 人の PDF を 開かない★★ 2026-12-27（J10p）
//   前は PC・Android で A さんの 紙を 押す → 作っている 間に B さんへ 替える ⇒ B さんの 画面で A さんの 明細が 開いた
//   （ファイルの 名前に 人の 名前が 無い＝気付かずに B さんへ 送れる）
//   本物の js/kami-egaku.js で 作り、★開いた 数・保存の 数・印刷の 数★と 渡した 紙の 字で 見る（知らせの 字だけで 見ない）
//   ★わざと壊して 赤に なった 記録★（2026-12-27・chromium・この 13本の うち）
//     名前を 見ない ⇒ ① ①／渡す 直前を 外す ⇒ ① ②／失敗の 所を 外す ⇒ ① ③／2度押しの 番号を 外す ⇒ ⑤b
//     時間切れを 外す ⇒ ⑦／赤い 字を 消さない ⇒ ⑤c／他の 訳を 潰す ⇒ ⑤c（2つ 赤で 止めて 数えた）
//   2027-01-01 J10a：1人を 選んだ 道（①②③⑤c）は 紙では なく［PDF］を 押す。名前を 見ない ⇒ ① 2本・③・⑤c・⑥ 赤（chromium）
const { test, expect } = require('@playwright/test');
const { openKyuryo } = require('./kyuryo-harness');

// 時計を 止める 試験（⑦）が 在るので 時間帯も 名指しする（CI は UTC）
test.use({ timezoneId: 'Asia/Tokyo' });

const KAWATTA = '画面が 変わったので 明細の PDF は 作りません。もう一度 押してください。';

// 字体を 待たせる（道具を 読む 間）／dasu を 待たせる（道具を 読んだ 後・作り終える 前）
async function hiraku(page, { jitai = false, tsukuru = false } = {}) {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  let hanasu;
  const mon = new Promise((r) => (hanasu = r));
  await page.route(/\.ttf/, async (r) => {
    if (jitai) await mon;
    await r.continue();
  });
  await page.addInitScript(() => {
    window.__hiraita = 0;
    window.__hozon = 0;
    window.__insatsu = 0;
    window.open = () => {
      window.__hiraita++;
      return { closed: false, focus() {}, close() {} };
    };
    window.print = () => window.__insatsu++;
    const c = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) window.__hozon++;
      else c.call(this);
    };
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await openKyuryo(page);
  await expect(page.locator('#slips .kami-oseru').nth(1)).toBeVisible();
  // 道具の 入口だけ 先に 読む（中の 字体は 押した 時に 読む＝2回目からの 押しと 同じ 道）
  await page.addScriptTag({ url: 'js/kami-egaku.js' });
  await page.evaluate((matsu) => {
    window.__kami = [];
    window.__mon2 = matsu ? new Promise((r) => (window.__hanasu2 = r)) : Promise.resolve();
    const d = window.KamiEgaku.dasu;
    window.KamiEgaku.dasu = function (itas) {
      window.__kami.push(itas.map((x) => (x.el || x).textContent).join(' '));
      const a = arguments;
      return window.__mon2.then(() => d.apply(this, a));
    };
  }, tsukuru);
  const namae = await page.locator('#hitoSel option').allTextContents();
  expect(new Set(namae).size, '同じ 名前だけ＝何も 見ていない').toBeGreaterThan(2);
  return { err, namae, hanasu };
}
const kazu = (page) =>
  page.evaluate(() => ({ h: window.__hiraita, s: window.__hozon, p: window.__insatsu }));
// 全員の 一覧＝紙を 押す／1人を 選んだ 画面＝［PDF］を 押す（2027-01-01 J10a）
const osu = (page, n = 0) => page.locator('#slips .kami-oseru').nth(n).click();
const osuHitori = async (page) => {
  await expect(page.locator('#slips .ms'), '★1人の 画面が 無い★').toHaveCount(1);
  await page.locator('#slips [data-ms-pdf]').click();
};
const erabu = (page, i) => page.locator('#hitoSel').selectOption({ index: i });
const NASHI = { h: 0, s: 0, p: 0 };

for (const [na, opt] of [
  ['道具を 読む 間', { jitai: true }],
  ['道具を 読んだ 後・作り終える 前', { tsukuru: true }],
])
  test(
    '① A の 紙を 押す → ' + na + 'に B へ ⇒ 開かない・保存しない・印刷しない',
    async ({ page }) => {
      const z = await hiraku(page, opt);
      await erabu(page, 1);
      await osuHitori(page);
      if (opt.tsukuru) await page.waitForFunction(() => window.__kami.length === 1);
      await erabu(page, 2);
      z.hanasu();
      await page.evaluate(() => window.__hanasu2 && window.__hanasu2());
      await page.waitForTimeout(2500);
      expect(await kazu(page), '★B の 画面で A の 明細が 開いた★').toEqual(NASHI);
      await expect(page.locator('#err')).toContainText(KAWATTA);
      await expect(page.locator('#msg')).not.toContainText('PDFを作っています');
      expect(z.err).toEqual([]);
    }
  );

const HANASU2 = (page) => page.evaluate(() => window.__hanasu2());
const matsuDasu = (page, n) => page.waitForFunction((k) => window.__kami.length === k, n);

for (const hitori of [false, true])
  test(
    '② 期を 替える ⇒ 開かない・新しい 期の 字を 消さない（' + (hitori ? '1人' : '全員') + '）',
    async ({ page }) => {
      const z = await hiraku(page, { tsukuru: true });
      if (hitori) await erabu(page, 1);
      await (hitori ? osuHitori : osu)(page);
      await matsuDasu(page, 1);
      await page.locator('#prevM').click();
      await HANASU2(page);
      await page.waitForTimeout(2500);
      expect(await kazu(page), '★替えた 後の 月の 画面で 前の 月の 明細が 開いた★').toEqual(NASHI);
      await expect(page.locator('#msg')).not.toContainText('PDFを作っています');
      expect(z.err).toEqual([]);
    }
  );

test('③ A を 選んで 押す → 全員に 戻す ⇒ 開かない', async ({ page }) => {
  await hiraku(page, { tsukuru: true });
  await erabu(page, 1);
  await osuHitori(page);
  await matsuDasu(page, 1);
  await erabu(page, 0);
  await HANASU2(page);
  await expect(page.locator('#err')).toContainText(KAWATTA);
  expect(await kazu(page)).toEqual(NASHI);
});

// ★正しい PDF まで 捨てない★（同じ 人・同じ 期の まま 描き直した だけ）
for (const [na, suru] of [
  ['全員の 中で A を 押す → A を 選ぶ', (page) => erabu(page, 1)],
  [
    'A を 押す → B を 選ぶ → A に 戻す',
    async (page) => {
      await erabu(page, 2);
      await erabu(page, 1);
    },
  ],
  ['幅が 変わる', (page) => page.setViewportSize({ width: 700, height: 900 })],
  [
    '従業員の タブへ 行って 戻る',
    async (page) => {
      await page.locator('.tab[data-tab="emp"]').click();
      await page.locator('.tab[data-tab="slip"]').click();
    },
  ],
])
  test('④ 同じ 人の まま（' + na + '）⇒ 1つ 開く', async ({ page }) => {
    const z = await hiraku(page, { tsukuru: true });
    await osu(page);
    await matsuDasu(page, 1);
    await suru(page);
    await page.waitForTimeout(400);
    await HANASU2(page);
    await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0 });
    await expect(page.locator('#msg')).not.toContainText('PDFを作っています');
    await expect(page.locator('#err')).not.toContainText('画面が 変わった');
    expect(z.err).toEqual([]);
  });

// ★全員の 一覧で 続けて 押すのは 正しい 使い方★＝黙って 捨てない（捨てると 足りない 事に 気付けない・設計前 対立役 止2）
test('⑤ 一覧で A → B と 続けて 押す ⇒ 両方 開く・A が 先に 終わっても B の 字は 残る', async ({
  page,
}) => {
  await hiraku(page);
  await page.evaluate(() => {
    const d = window.KamiEgaku.dasu;
    window.__mon = [];
    window.KamiEgaku.dasu = function () {
      const a = arguments;
      return new Promise((r) => window.__mon.push(r)).then(() => d.apply(this, a));
    };
  });
  await osu(page, 0);
  await osu(page, 1);
  await page.waitForFunction(() => window.__mon.length === 2);
  await page.evaluate(() => window.__mon[0]());
  await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0 });
  await page.waitForTimeout(300);
  await expect(page.locator('#msg')).toHaveText('PDFを作っています…（1人ぶん）');
  await page.evaluate(() => window.__mon[1]());
  await expect.poll(() => kazu(page)).toEqual({ h: 2, s: 0, p: 0 });
  await expect(page.locator('#msg')).not.toContainText('PDFを作っています');
  await expect(page.locator('#err')).not.toContainText('画面が 変わった');
});

test('⑤b 同じ 人を 2度 押す ⇒ 開くのは 1つ', async ({ page }) => {
  await hiraku(page, { tsukuru: true });
  await osu(page, 0);
  // 1つ目が 作り始めてから 2度目を 押す（早いと 1つ目は 作る 前に 止まる＝正しい・2つには ならない）
  await matsuDasu(page, 1);
  await osu(page, 0);
  await matsuDasu(page, 2);
  await HANASU2(page);
  await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0 });
  await page.waitForTimeout(1500);
  expect(await kazu(page), '★2度押しで 2つ 開いた★').toEqual({ h: 1, s: 0, p: 0 });
  await expect(page.locator('#msg')).not.toContainText('PDFを作っています');
});

test('⑤c 止めた 赤い 字は もう一度 押すと 消える・他の 止めの 訳は 潰さない', async ({ page }) => {
  await hiraku(page, { tsukuru: true });
  await erabu(page, 1);
  await osuHitori(page);
  await matsuDasu(page, 1);
  await erabu(page, 2);
  await HANASU2(page);
  await expect(page.locator('#err')).toContainText(KAWATTA);
  await osuHitori(page);
  await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0 });
  await expect(page.locator('#err'), '★開いたのに「作りません」が 残る★').toHaveText('');
  // 他の 訳が 出ている 所へ 後から 返る
  await page.evaluate(() => {
    window.__mon2 = new Promise((r) => (window.__hanasu2 = r));
  });
  await osuHitori(page);
  await matsuDasu(page, 3);
  await erabu(page, 1);
  await page.evaluate(() => (document.getElementById('err').textContent = '別の 止めの 訳'));
  await HANASU2(page);
  await page.waitForTimeout(1500);
  await expect(page.locator('#err')).toHaveText('別の 止めの 訳');
  expect(await kazu(page)).toEqual({ h: 1, s: 0, p: 0 });
});

test('⑥ 道具が 読めない（404）＋ B へ 替えた ⇒ B の 画面を 印刷しない', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    window.KamiEgaku.yomu = () => new Promise((_, ng) => (window.__kowasu = ng));
  });
  await osu(page);
  await erabu(page, 2);
  await page.evaluate(() => window.__kowasu(new Error('vendor/pdf-lib.min.js 404')));
  await expect(page.locator('#err')).toContainText(KAWATTA);
  expect(await kazu(page)).toEqual(NASHI);
});

test('⑦ 道具が 返らない ⇒ 30秒で 止める・印刷しない・もう一度 押せる', async ({ page }) => {
  await page.clock.install();
  await hiraku(page);
  await page.evaluate(() => {
    window.__yomu = window.KamiEgaku.yomu;
    window.KamiEgaku.yomu = () => new Promise(() => {});
  });
  await osu(page);
  await expect(page.locator('#msg')).toContainText('PDFを作っています');
  await page.clock.runFor(31000);
  await expect(page.locator('#err')).toContainText('30秒 かかっても終わりませんでした');
  await expect(page.locator('#msg')).not.toContainText('PDFを作っています');
  expect(await kazu(page)).toEqual(NASHI);
  await page.evaluate(() => (window.KamiEgaku.yomu = window.__yomu));
  await osu(page);
  await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0 });
});
