// ============================================================
// ★★入力の 画面：請求書の 欄が 関数で 書き、使って いない 額を 知らせる★★ 2027-01-02 M2b2c
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m2b2c_gamen_v2.md の「出来事」を 1行ずつ（本物の 打ち方・離れ方・click の 順）
//   材料＝nyuryoku-seikyu-uchi-zairyou.js（単体 tests/integration/nyuryoku-seikyu-uchi.test.js と 同じ）。額は 手で 書いた
//   倉庫に 残った 行は 月次（shukei.html）と 売上表（uriage.html）の 本物の 計算に 通す
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');
const U = require('./nyuryoku-ura-zairyou.js');
const M = require('./nyuryoku-seikyu-uchi-zairyou.js');
const { getsuji, uriage } = require('../helpers/kane-futatsu.js');
const { R1, R2, A } = M;

async function hiraku(page, x, o) {
  page.on('dialog', (d) => d.accept());
  await K.nyuryokuWoHiraku(page, M.zairyou(x), U.TSUGI, { denshiSen: 'aru', ...o });
  await page.evaluate('(' + U.tsunagu + ')(window)');
  await hiKaeru(page, M.HI);
  await expect(ran(page, R1)).toHaveCount(1);
  await K.akeru(page, A);
  await page.evaluate(() => {
    window.__yomi.length = 0;
  });
}
async function hiKaeru(page, hi) {
  await page.fill('#hiSel', hi);
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(200);
}
const ran = (page, r, f) =>
  page.locator(
    '#shaList .kai[data-kai-sid="' + r + '"] input[data-f="' + (f || 'seikyu_yen') + '"]'
  );
const kesu = (page) => page.locator('[data-seikyu-kesu]');
const fuda = (page, v) => page.evaluate((x) => Object.assign(window, x), v);
const tomeru = (page) => fuda(page, { __tomeru: true });
async function kaesu(page, n, dou) {
  await page.waitForFunction((i) => window.__q.length > i, n);
  await page.evaluate(([i, d]) => window.__q[i].kaesu(d), [n, dou]);
  await page.waitForTimeout(200);
}
async function utsu(loc, ji, kii) {
  await loc.click();
  await loc.press('Control+A');
  await loc.press('Delete');
  if (ji) await loc.pressSequentially(ji);
  if (kii) await loc.press(kii);
  if (kii) await loc.page().waitForTimeout(150);
}
const meter = (page, n) => page.evaluate((x) => (window.__F.goukei[0].goukei = x), n);
const okutta = (page) =>
  page.evaluate(() => window.__q.map((x) => ({ p: x.p.split('?')[0], b: x.body })));
const yomi = (page) => page.evaluate(() => window.__yomi.length);
const souko = (page) =>
  page.evaluate(
    (rs) =>
      rs.map((r) => {
        const e = window.__F.edits.find((x) => x.shift_id === r);
        return e ? e.seikyu_yen : null;
      }),
    [R1, R2]
  );
async function tsuki(page) {
  const F = await page.evaluate(() => JSON.parse(JSON.stringify(window.__F)));
  const x = {
    hi: M.HI,
    shifts: F.shifts.filter((s) => s.device_id === A),
    edits: F.edits,
    mado: F.goukei,
    meisai: { [M.HI]: F.goukei.reduce((a, g) => a + g.goukei, 0) },
    te: F.manualDays.filter((t) => t.device_id === A),
    labels: F.labels,
  };
  const a = getsuji(x).seikyu;
  expect(uriage(x).seikyu, '売上表＝月次').toBe(a);
  return a;
}
const ERR = (page) =>
  page.evaluate(() => {
    const e = document.getElementById('err');
    return e.style.display === 'none' ? '' : e.textContent;
  });
// k＝{ r1, r2, souko, tsuki, shirase, err }（単体の au と 同じ）
async function au(page, k) {
  await expect(ran(page, R1)).toHaveValue(k.r1);
  await expect(ran(page, R2)).toHaveValue(k.r2);
  expect(await souko(page), '倉庫').toEqual(k.souko);
  expect(await tsuki(page), '月次').toBe(k.tsuki);
  const ue = page.locator('.sha[data-car="' + A + '"] .ran-ue input[data-f="seikyu_yen"]');
  expect((await ue.inputValue()) || (await ue.getAttribute('placeholder')), '画面の 合計').toBe(
    String(k.tsuki)
  );
  await expect(page.locator('[data-seikyu-shirase="' + A + '"]')).toHaveText(
    k.shirase ? M.shirase(k.shirase) + '消す' : ''
  );
  if (k.err) expect(await ERR(page)).toContain(k.err);
  else expect(await ERR(page)).toBe('');
  for (const x of (await okutta(page)).filter((y) => y.p === 'dk_shift_edits'))
    expect('seikyu_yen' in x.b, '★upsert で 請求書を 送った★').toBe(false);
}
const KAWARU = { r1: '', r2: '3000', souko: [4000, null], tsuki: 6000, shirase: '4,000' };

test('1 3,000 Enter→すぐ 3,500 Enter＝3,500', async ({ page }) => {
  await hiraku(page, M.UTTA);
  await tomeru(page);
  await utsu(ran(page, R1), '3000', 'Enter');
  await utsu(ran(page, R1), '3500', 'Enter');
  await kaesu(page, 0);
  await kaesu(page, 1);
  await au(page, { r1: '3500', r2: '', souko: [3500, null], tsuki: 3500 });
});

test('2・3 合計が 6,000 に 変わる→開き直す＝回1は 空＋知らせ→回2へ 3,000＝知らせなし', async ({
  page,
}) => {
  await hiraku(page, M.UTTA);
  await meter(page, 6000);
  await hiKaeru(page, U.TSUGI);
  await hiKaeru(page, M.HI);
  await au(page, { ...KAWARU, r2: '' });
  await utsu(ran(page, R2), '3000', 'Tab');
  await au(page, { r1: '', r2: '3000', souko: [null, 3000], tsuki: 3000 });
});

test('4 開いた まま 6,000 に 変わる→回2に 3,000＝保存しない→裏の 読みの 後→打ち直すと 3,000', async ({
  page,
}) => {
  await hiraku(page, M.UTTA);
  await meter(page, 6000);
  await tomeru(page);
  await utsu(ran(page, R2), '3000', 'Tab');
  expect(await yomi(page), '返事の 前に 読まない').toBe(0);
  await kaesu(page, 0);
  await expect.poll(() => yomi(page)).toBe(1);
  await au(page, { ...KAWARU, err: M.CHIGAU });
  await utsu(ran(page, R2), '3000', 'Tab');
  await kaesu(page, 1);
  await au(page, { r1: '', r2: '3000', souko: [null, 3000], tsuki: 3000 });
});

test('5 同上で 回2に 3,000→すぐ 回1に 3,500＝2つとも 字・倉庫は 前の まま', async ({ page }) => {
  await hiraku(page, M.UTTA);
  await meter(page, 6000);
  await tomeru(page);
  await utsu(ran(page, R2), '3000', 'Enter');
  await utsu(ran(page, R1), '3500', 'Tab');
  await kaesu(page, 0);
  await kaesu(page, 1);
  await au(page, { ...KAWARU, r1: '3500', err: M.CHIGAU });
});

test('6 開いた 後に 回2（3,000）が 届く→回1に 4,500＝字', async ({ page }) => {
  await hiraku(page, { ...M.UTTA, tweak: (F) => F.edits.push(M.gyou(U.SB)) });
  // 回2 を 外から 消して 開き直し、後から 届いた 形に する
  await page.evaluate((r) => {
    window.__ato = window.__F.shifts.filter((s) => s.shift_id === r);
    window.__F.shifts = window.__F.shifts.filter((s) => s.shift_id !== r);
  }, R2);
  await hiKaeru(page, U.TSUGI);
  await hiKaeru(page, M.HI);
  await page.evaluate(
    ([r, hi]) => {
      window.__F.shifts.push(window.__ato[0]);
      window.__F.goukei.push({ shift_id: r, date: hi, goukei: 3000, saigo: null });
    },
    [R2, M.HI]
  );
  const i = page.locator('.sha[data-car="' + A + '"] input[data-f="seikyu_yen"]:not(:disabled)');
  await utsu(i, '4500', 'Tab');
  await au(page, { ...KAWARU, r1: '4500', r2: '', tsuki: 8000, err: M.CHIGAU });
});

test('6 外した 回が 戻る→回1に 4,500＝字', async ({ page }) => {
  await hiraku(page, M.UTTA);
  await page.evaluate((r) => {
    window.__F.shifts.find((s) => s.shift_id === r).excluded = true;
  }, R2);
  await hiKaeru(page, U.TSUGI);
  await hiKaeru(page, M.HI);
  await page.evaluate((r) => {
    window.__F.shifts.find((s) => s.shift_id === r).excluded = false;
  }, R2);
  const i = page.locator('.sha[data-car="' + A + '"] input[data-f="seikyu_yen"]:not(:disabled)');
  await utsu(i, '4500', 'Tab');
  await au(page, { r1: '4500', r2: '', souko: [4000, null], tsuki: 4000, err: M.CHIGAU });
});

test('7 手の 行を 足して 消した 後、古い 画面の まま 回2に 1,000＝4,000 と 1,000', async ({
  page,
}) => {
  await hiraku(page, M.UTTA);
  await meter(page, 6000);
  await meter(page, 5000);
  await utsu(ran(page, R2), '1000', 'Tab');
  await au(page, { r1: '4000', r2: '1000', souko: [4000, 1000], tsuki: 5000 });
});

test('8 A が 古い まま・B が 回2に 3,000→A が 回1に 4,500＝A は 字・B の 3,000 は 消えない', async ({
  page,
}) => {
  await hiraku(page, M.UTTA);
  expect((await page.evaluate(M.betsu, [A, M.HI, R2, 3000])).ok).toBe(true);
  await utsu(ran(page, R1), '4500', 'Tab');
  await au(page, {
    ...{ r1: '4500', r2: '3000', souko: [4000, 3000], tsuki: 7000 },
    err: M.CHIGAU,
  });
});

test('9 控えなし 3,000＋回2 古い 1,000、合計 8,000→［消す］＝8,000・返事まで 押せない', async ({
  page,
}) => {
  await hiraku(page, M.KONZAI);
  await au(page, { r1: '', r2: '', souko: [3000, 1000], tsuki: 8000, shirase: '4,000' });
  await tomeru(page);
  await kesu(page).click();
  await expect(kesu(page)).toBeDisabled();
  await kaesu(page, 0);
  await au(page, { r1: '', r2: '', souko: [null, null], tsuki: 8000 });
});

for (const gyaku of [false, true])
  test(
    '10 請求書と すぐ 高速代' + (gyaku ? '（逆の 順）' : '') + '＝両方 残る',
    async ({ page }) => {
      await hiraku(page, M.UTTA);
      await tomeru(page);
      const jun = [
        [ran(page, R1), '4500'],
        [ran(page, R1, 'toll'), '900'],
      ];
      if (gyaku) jun.reverse();
      for (const [i, ji] of jun) await utsu(i, ji, 'Enter');
      await kaesu(page, 0);
      await kaesu(page, 1);
      await au(page, { r1: '4500', r2: '', souko: [4500, null], tsuki: 4500 });
      await expect(ran(page, R1, 'toll')).toHaveValue('900');
      expect(await page.evaluate(() => window.__F.edits[0].toll_yen)).toBe(900);
    }
  );

test('11 書けたが 返事が 切れる＝読みの 後 字の 知らせが 消えて 4,000', async ({ page }) => {
  await hiraku(page);
  await fuda(page, { __tomeru: true, __yomiTome: true });
  await utsu(ran(page, R1), '4000', 'Tab');
  await kaesu(page, 0, 'kireta');
  expect(await ERR(page)).toContain(M.KOROBI);
  await page.waitForFunction(() => window.__yomiQ.length === 1);
  await page.evaluate(() => window.__yomiQ[0]());
  await page.waitForTimeout(200);
  await au(page, { r1: '4000', r2: '', souko: [4000, null], tsuki: 4000 });
});

for (const dou of ['todokazu', 'korobi'])
  test(
    '12 書けず 返事が 切れる（元が 古い 4,000・同じ 字・' + dou + '）＝4,000 と 字',
    async ({ page }) => {
      await hiraku(page, { ...M.UTTA, goukei: 6000 });
      await tomeru(page);
      await utsu(ran(page, R1), '4000', 'Tab');
      await kaesu(page, 0, dou);
      await expect.poll(() => yomi(page)).toBe(1);
      await au(page, { ...KAWARU, r1: '4000', r2: '', err: M.KOROBI });
    }
  );

test('12-2 控えなし 3,000 を 空に して 書けた・返事が 切れる＝字の 知らせは 消える', async ({
  page,
}) => {
  await hiraku(page, { e1: { seikyu_yen: 3000 } });
  await tomeru(page);
  await utsu(ran(page, R1), '', 'Tab');
  await kaesu(page, 0, 'kireta');
  await au(page, { r1: '', r2: '', souko: [null, null], tsuki: 5000 });
});

for (const mae of [false, true]) {
  const na = mae ? '（前の 保存を 待つ 間）' : '';
  test(
    '13 控えなし 3,000＋回2 古い 1,000→回2に 2,000 を 打ちかけ→ ›' + na + '＝2,000だけ',
    async ({ page }) => {
      await hiraku(page, M.KONZAI);
      await tomeru(page);
      if (mae) await utsu(ran(page, R1, 'toll'), '900', 'Enter');
      await utsu(ran(page, R2), '2000');
      await page.click('#nextD');
      await page.waitForTimeout(150);
      expect(await yomi(page), '返事の 前に 次の 日を 読まない').toBe(0);
      if (mae) await kaesu(page, 0);
      await kaesu(page, mae ? 1 : 0);
      expect(await souko(page)).toEqual([null, 2000]);
      await page.click('#prevD');
      await au(page, { r1: '', r2: '2000', souko: [null, 2000], tsuki: 2000 });
    }
  );
  test('13 同じ 所で ［消す］→ ›' + na + '＝8,000', async ({ page }) => {
    await hiraku(page, M.KONZAI);
    await tomeru(page);
    if (mae) await utsu(ran(page, R1, 'toll'), '900', 'Enter');
    await kesu(page).click();
    await page.click('#nextD');
    await page.waitForTimeout(150);
    if (mae) await kaesu(page, 0);
    await kaesu(page, mae ? 1 : 0);
    expect(await souko(page)).toEqual([null, null]);
    await page.click('#prevD');
    await au(page, { r1: '', r2: '', souko: [null, null], tsuki: 8000 });
  });
}

test('日を 変えた 後の 返事＝次の 日に「保存していません」・戻ると 字と 訳', async ({ page }) => {
  await hiraku(page, M.UTTA);
  await tomeru(page);
  await utsu(ran(page, R2), '2000');
  await page.click('#nextD');
  await meter(page, 6000);
  await kaesu(page, 0);
  await expect.poll(() => ERR(page)).toContain('8月2日 1号車 請求書「2000」は保存していません');
  await page.click('#prevD');
  await au(page, { ...KAWARU, r2: '2000', err: M.CHIGAU });
});

test('6（決め）メーターの 合計を 読めない＝請求書の 欄だけ 打てない', async ({ page }) => {
  await hiraku(page, M.UTTA, { yomenai: ['dk_meisai_gyoumu_goukei'] });
  await expect(ran(page, R1)).toBeDisabled();
  await expect(ran(page, R1, 'toll')).toBeEnabled();
  await expect(page.locator('.kai[data-kai-sid="' + R1 + '"] [data-seikyu-hint]')).toHaveText(
    M.YOMENAI
  );
});

test('7（決め）［消す］が 転ぶ＝「消せませんでした」・釦は 残る。280〜440幅で はみ出さない', async ({
  page,
}) => {
  await hiraku(page, {
    e1: { seikyu_yen: 90000000 },
    e2: { seikyu_yen: 9000000, seikyu_mita: '5000@@9000000@1700000000000' },
    goukei: 8000,
  });
  await tomeru(page);
  await kesu(page).click();
  await kaesu(page, 0, 'korobi');
  const hako = page.locator('[data-seikyu-shirase="' + A + '"]');
  await expect(hako).toHaveText(M.shirase('99,000,000') + '消す' + M.KESENAI);
  await expect(kesu(page)).toBeEnabled();
  for (const w of [280, 320, 360, 390, 440]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await hako.evaluate((h) => {
      const sha = h.closest('.sha').getBoundingClientRect();
      return {
        yoko: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        soto: Array.from(h.querySelectorAll('*')).filter((e) => {
          const b = e.getBoundingClientRect();
          return (
            b.right > sha.right + 0.5 ||
            b.left < sha.left - 0.5 ||
            e.scrollWidth > e.clientWidth + 1
          );
        }).length,
        oshi: h.querySelector('button').getBoundingClientRect().height,
      };
    });
    expect([w, r.yoko, r.soto]).toEqual([w, 0, 0]);
    expect(r.oshi).toBeGreaterThan(30);
  }
});

test('倉庫に 関数が 無い（404）＝何も 保存されず 打った 字と 訳が 残る', async ({ page }) => {
  await hiraku(page, M.UTTA, { uchiNai: true });
  await utsu(ran(page, R1), '4500', 'Tab');
  await au(page, { r1: '4500', r2: '', souko: [4000, null], tsuki: 4000, err: M.KOROBI });
});
