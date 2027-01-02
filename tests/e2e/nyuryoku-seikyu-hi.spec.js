// ============================================================
// ★★入力の 画面：請求書の 欄＝車×日に 1つ★★ 2027-01-02 B9
//   紙 reports/daikome_kotoba_2027-01-01/sadame_b9_v10.md の「出来上がり」12行と 決め5 の 答えを 本物の 打ち方・離れ方で
//   材料＝nyuryoku-seikyu-hi-zairyou.js（単体 tests/integration/nyuryoku-seikyu-hi.test.js と 同じ）。額は 紙の 表（手計算）
//   倉庫に 残った 行は 月次（shukei.html）と 売上表（uriage.html）の 本物の 計算に 通す
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');
const U = require('./nyuryoku-ura-zairyou.js');
const M = require('./nyuryoku-seikyu-hi-zairyou.js');
const { getsuji, uriage, te: teGyou } = require('../helpers/kane-futatsu.js');
const { A, B } = M;
const RPC = 'rpc/dk_seikyu_hi';
const M8 = 'メーター 8,000円';
const MADA = { ji: '', ph: '8000', hint: '', tsuki: 8000 }; // 打って いない（r1=5,000 r2=3,000）

async function hiKaeru(page, hi) {
  await page.fill('#hiSel', hi);
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(200);
}
async function hiraku(page, x, o) {
  page.on('dialog', (d) => d.accept());
  await K.nyuryokuWoHiraku(page, M.zairyou(x), U.TSUGI, { denshiSen: 'aru', ...o });
  await page.evaluate('(' + U.tsunagu + ')(window)');
  await hiKaeru(page, M.HI);
  await expect(ran(page)).toHaveCount(1);
  await K.akeru(page, A);
  await K.akeru(page, B);
  await page.evaluate(() => {
    window.__hajime = Date.now();
  });
}
const sha = (page, dev) => page.locator('#shaList .sha[data-car="' + (dev || A) + '"]');
const ran = (page, dev) => sha(page, dev).locator('input[data-f="seikyu_hi_yen"]');
const kesu = (page) => page.locator('[data-seikyu-kesu]');
const tomeru = (page, v) => page.evaluate((x) => (window.__tomeru = x), v !== false);
// 開いてから n分（端末と 倉庫の 時計が 一緒に 進む）
const tokei = async (page, n) =>
  page.clock.setFixedTime((await page.evaluate(() => window.__hajime)) + n * 60000);
async function utsu(page, ji, kii, dev) {
  const i = ran(page, dev);
  await i.click();
  await i.press('Control+A');
  await i.press('Delete');
  if (ji) await i.pressSequentially(ji);
  if (kii) await i.press(kii);
  if (kii) await page.waitForTimeout(150);
}
async function kaesu(page, n, dou) {
  await page.waitForFunction((i) => window.__q.length > i, n);
  await page.evaluate(([i, d]) => window.__q[i].kaesu(d), [n, dou]);
  await page.waitForTimeout(200);
}
const betsu = (page, yen, mita) => page.evaluate(M.betsu, [A, M.HI, yen, mita]);
const okutta = (page) =>
  page.evaluate(() => window.__q.map((x) => ({ p: x.p.split('?')[0], b: x.body })));
const ban = (page) =>
  page.evaluate(
    ([dev, hi]) =>
      window.__F.manualDays.find((m) => m.device_id === dev && m.work_date === hi).seikyu_ban,
    [A, M.HI]
  );
const err = (page) =>
  page.evaluate(() => {
    const e = document.getElementById('err');
    return e.style.display === 'none' ? '' : e.textContent;
  });
// 月次・売上表の 請求書の 額（本物の 計算）。止まる 時は 字
async function tsuki(page, dev) {
  const F = await page.evaluate(() => JSON.parse(JSON.stringify(window.__F)));
  const shifts = F.shifts.filter((s) => s.device_id === dev);
  const mado = F.goukei.filter((g) => shifts.some((s) => s.shift_id === g.shift_id));
  const x = {
    ...{ hi: M.HI, shifts, edits: F.edits, mado, labels: F.labels },
    meisai: { [M.HI]: mado.reduce((a, g) => a + g.goukei, 0) },
    te: F.manualDays.filter((t) => t.device_id === dev && t.work_date === M.HI).map(teGyou),
  };
  const a = getsuji(x);
  expect(uriage(x).seikyu, '売上表＝月次').toBe(a.seikyu);
  return a.dame ? 'tomaru' : a.seikyu;
}
// k＝{ ji（欄の 字）, ph（薄い 字）, hint（下の 字）, tsuki（月次・売上表）, err }（単体の au と 同じ）
async function au(page, k, dev) {
  await expect(ran(page, dev), '欄は 1つ').toHaveCount(1);
  await expect(ran(page, dev)).toHaveValue(k.ji);
  await expect
    .poll(() =>
      ran(page, dev).evaluate((i) => {
        const h = i.closest('.frow').querySelector('[data-seikyu-hint]');
        return [i.getAttribute('placeholder') || '', h ? h.textContent : ''];
      })
    )
    .toEqual([k.ph || '', k.hint]);
  expect(await tsuki(page, dev || A), '月次').toBe(k.tsuki);
  if (k.err) expect(await err(page)).toContain(k.err);
  else expect(await err(page)).toBe('');
  for (const x of await okutta(page))
    expect(Object.keys(x.b || {}), '★古い 道で 送った★ ' + x.p).not.toContain('seikyu_yen');
}

test('B9-1〜4 7,500→後の 仕事 1,000＝8,500→0→空＝メーター', async ({ page }) => {
  await hiraku(page);
  await au(page, MADA);
  await utsu(page, '7500', 'Tab');
  await au(page, { ji: '7500', hint: M8, tsuki: 7500 });
  const o = await okutta(page);
  expect(o.map((x) => x.p)).toEqual([RPC]);
  expect(o[0].b).toMatchObject({ p_date: M.HI, p_device: A, p_yen: 7500, p_mita: null });
  await expect(sha(page).locator('[data-seikyu-kai]')).toHaveText([
    'メーター 5,000円',
    'メーター 3,000円',
  ]);
  await page.evaluate(M.atoShigoto, [M.kai(M.R3, '08', { fare_total_yen: 0 }), M.HI, 1000]);
  await hiKaeru(page, U.TSUGI);
  await hiKaeru(page, M.HI);
  await au(page, { ji: '8500', hint: 'メーター 9,000円', tsuki: 8500 });
  await utsu(page, '0', 'Enter');
  await au(page, { ji: '0', hint: 'メーター 9,000円', tsuki: 0 });
  await utsu(page, '', 'Tab');
  await au(page, { ji: '', ph: '9000', hint: '', tsuki: 9000 });
});

test('B9-5 開いた まま B が 6,000→後で A が 7,500＝7,500', async ({ page }) => {
  await hiraku(page);
  expect((await betsu(page, 6000)).ok).toBe(true);
  await tokei(page, 5);
  await utsu(page, '7500', 'Tab');
  expect((await okutta(page))[0].b.p_mita, '見えて いた 番号').toBe(null);
  await au(page, { ji: '7500', hint: M8, tsuki: 7500 });
});

test('B9-6・7 A の 送りが 遅れ B の 6,000 が 先＝字が 残り 下に 6,000→もう1度 7,500＝7,500', async ({
  page,
}) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(page, '7500', 'Tab');
  await tokei(page, 5);
  await betsu(page, 6000);
  await kaesu(page, 0);
  await au(page, { ji: '7500', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
  const b = await ban(page);
  await tokei(page, 10);
  await tomeru(page, false);
  await utsu(page, '7500', 'Tab');
  const o = await okutta(page);
  expect(o[1].b.p_mita, '返りの 番号').toBe(b);
  expect(Date.parse(o[1].b.p_uchi) - Date.parse(o[0].b.p_uchi)).toBe(10 * 60000);
  await au(page, { ji: '7500', hint: M8, tsuki: 7500 });
});

test('B9-8 電波切れで 7,500→もう一度 打つ＝7,500', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(page, '7500', 'Tab');
  await kaesu(page, 0, 'todokazu');
  await au(page, { ...MADA, ji: '7500', err: M.KOROBI });
  await tomeru(page, false);
  await utsu(page, '7500', 'Tab');
  await au(page, { ji: '7500', hint: M8, tsuki: 7500 });
});

test('B9-9 返事の 前に 7,500 Enter→5,700 Enter＝5,700（送りは 1つずつ）', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(page, '7500', 'Enter');
  await utsu(page, '5700', 'Enter');
  expect((await okutta(page)).length, '2本目は 返事の 後').toBe(1);
  await kaesu(page, 0);
  expect((await okutta(page))[1].b).toMatchObject({ p_yen: 5700, p_mita: await ban(page) });
  await kaesu(page, 1);
  await au(page, { ji: '5700', hint: M8, tsuki: 5700 });
});

test('B9-10 欄を 触らず 出る・打って 消す＝何も 送らない', async ({ page }) => {
  await hiraku(page);
  await ran(page).click();
  await ran(page).press('Tab');
  await ran(page).click();
  await page.keyboard.type('5');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);
  expect(await okutta(page)).toEqual([]);
  await au(page, MADA);
});

test('B9-11 勤務の 無い 車に 3,500＝3,500', async ({ page }) => {
  await hiraku(page);
  await utsu(page, '3500', 'Tab', B);
  expect((await okutta(page))[0]).toMatchObject({ p: RPC, b: { p_device: B, p_yen: 3500 } });
  await au(page, { ji: '3500', hint: '', tsuki: 3500 }, B);
});

test('B9-12 送りが 1日 遅れて 着く＝書かない・日が 変わった 字・打った 字は 残る', async ({
  page,
}) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(page, '7500', 'Tab');
  await tokei(page, 24 * 60 + 1);
  await kaesu(page, 0);
  await au(page, { ...MADA, ji: '7500', err: M.HI_KAWATTA });
});

test('決め5 dame＝数で ない・上限越えは 送る 前に 止まる', async ({ page }) => {
  await hiraku(page);
  for (const ji of ['-1', '1.5', 'abc', '100000000']) {
    await utsu(page, ji, 'Tab');
    await au(page, { ...MADA, ji, err: M.KATACHI });
  }
  expect(await okutta(page)).toEqual([]);
});

for (const kuchi of ['nai', 'toji'])
  test(
    '決め5 口が ' + (kuchi === 'nai' ? '無い' : '閉じて いる') + '＝字は 残り 倉庫は 前の まま',
    async ({ page }) => {
      await hiraku(page, { te: M.gaku(7000) }, { kuchi });
      await utsu(page, '7500', 'Tab');
      await au(page, { ji: '7500', hint: M8, tsuki: 7000, err: M.KOROBI });
    }
  );

test('決め2 止める 日＝空・「読めません」・打てる→打つと 直る', async ({ page }) => {
  await hiraku(page, { te: { seikyu_hi_yen: 7500, seikyu_jun: 'ochi' } });
  await au(page, { ji: '', hint: M.DAME, tsuki: 'tomaru' });
  await utsu(page, '7000', 'Tab');
  await au(page, { ji: '7000', hint: M8, tsuki: 7000 });
});

test('決め7 ［消す］が 転ぶ＝字が 出て 釦は 残る・280〜440幅で はみ出さない→通ると 消える', async ({
  page,
}) => {
  await hiraku(page, { te: { seikyu_hi_yen: 99000000, seikyu_jun: 'make' } });
  await au(page, MADA);
  await tomeru(page);
  await kesu(page).click();
  await expect(kesu(page), '返事まで 押せない').toBeDisabled();
  await kaesu(page, 0, 'korobi');
  const hako = page.locator('[data-seikyu-shirase="' + A + '"]');
  await expect(hako).toHaveText(M.shirase('99,000,000') + '消す' + M.KESENAI);
  await expect(kesu(page)).toBeEnabled();
  for (const w of [280, 320, 360, 390, 440]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await sha(page).evaluate((s) => {
      const sh = s.getBoundingClientRect();
      const mono = '[data-seikyu-shirase] *, [data-seikyu-hint], [data-seikyu-kai]';
      // 字の 無い 下の 字は display:none＝位置が 全部 0 に なる ので 数えない
      const e = Array.from(s.querySelectorAll(mono + ', input[data-f="seikyu_hi_yen"]')).filter(
        (x) => x.getClientRects().length
      );
      return {
        yoko: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        kazu: e.length,
        soto: e.filter((x) => {
          const b = x.getBoundingClientRect();
          return b.right > sh.right + 0.5 || b.left < sh.left - 0.5;
        }).length,
      };
    });
    expect([w, r.yoko, r.soto]).toEqual([w, 0, 0]);
    expect(r.kazu).toBeGreaterThan(4);
  }
  await kesu(page).click();
  await kaesu(page, 1);
  await expect(hako).toHaveText('');
  await au(page, MADA);
});

test('ato の 長い 字（99,999,999円）も 280〜440幅で はみ出さない', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(page, '7500', 'Tab');
  await tokei(page, 5);
  await betsu(page, 99999999);
  await kaesu(page, 0);
  const hint = sha(page).locator('.ran-ue [data-seikyu-hint]');
  await expect(hint).toHaveText('99,999,999円。' + M8);
  for (const w of [280, 320, 360, 390, 440]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await hint.evaluate((h) => [
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      h.getBoundingClientRect().right <= h.closest('.sha').getBoundingClientRect().right + 0.5,
    ]);
    expect([w, ...r]).toEqual([w, 0, true]);
  }
});

test('日を 変えた 後の 返事＝次の 日に「保存していません」・戻ると 字と 訳', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(page, '7500');
  await page.click('#nextD');
  await tokei(page, 5);
  await betsu(page, 6000);
  await kaesu(page, 0);
  await expect.poll(() => err(page)).toContain('8月2日 1号車 請求書「7500」は保存していません');
  await page.click('#prevD');
  await au(page, { ji: '7500', hint: '6,000円。' + M8, tsuki: 6000, err: M.ATO });
});

test('メーターの 合計を 読めない＝請求書の 欄だけ 打てない', async ({ page }) => {
  await hiraku(page, {}, { yomenai: ['dk_meisai_gyoumu_goukei'] });
  await expect(ran(page)).toBeDisabled();
  await expect(sha(page).locator('.ran-ue [data-seikyu-hint]')).toHaveText(M.YOMENAI);
  await expect(sha(page).locator('.kai input[data-f="toll"]').first()).toBeEnabled();
});
