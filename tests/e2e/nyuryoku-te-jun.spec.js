/* eslint-disable no-undef */
// ============================================================
// ★★入力の 画面＝手入力の 額と メーターの どちらを 使うか★★ 2027-01-02 M1c-c
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m1c_c_v8.md「出来事」。材料と 期待値＝nyuryoku-te-jun-zairyou.js（手で 書いた）
//   同じ 場面は 単体 tests/integration/nyuryoku-te-jun.test.js でも 動かす。ここは 本物の ブラウザ＋見切れ
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');
const Z = require('./nyuryoku-te-jun-zairyou.js');

const sugata = (page) => page.evaluate(Z.yomu, Z.A);
// 上の 欄（同じ 欄が 回ごとにも 在る 日は 先に 並ぶ 上の 欄）
const ran = (page, f, dev) =>
  K.kuruma(page, dev || Z.A)
    .locator('input[data-f="' + f + '"]')
    .first();
const okuri = (page) =>
  page.evaluate(() =>
    window.__calls
      .filter((c) => c.m === 'POST' && /^dk_manual_days/.test(c.p))
      .map((c) => [c.b.work_date, c.b.device_id, c.b.denshi_yen, c.b.sales_yen, c.b.hours])
  );
// 倉庫の 手の 行（送るのは 打った 欄だけ＝T1 2027-01-02。打っていない 欄の 額は ここに 残る）
const souko = (page, hi, dev) =>
  page.evaluate(
    (a) =>
      window.__F.manualDays
        .filter((m) => m.work_date === a.hi && m.device_id === a.dev)
        .map((m) => [m.work_date, m.device_id, m.denshi_yen, m.sales_yen, m.hours]),
    { hi, dev }
  );
const teKazu = (page, n) =>
  expect.poll(() => page.evaluate(() => (window.__te || []).length)).toBe(n);
const kaesu = (page, i) => page.evaluate((n) => window.__te[n](), i);
async function hiraku(page, F, o) {
  await K.nyuryokuWoHiraku(page, F, Z.HI, Object.assign({ denshiSen: 'aru' }, o));
  await K.akeru(page, Z.A);
}
async function hiE(page, hi) {
  await page.evaluate((h) => {
    const i = document.getElementById('hiSel');
    i.value = h;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  }, hi);
  await page.waitForFunction(() => !document.getElementById('tomeJi'));
}
const todoita = (o) => Z.zai({ te: [Z.te({ denshi_yen: 3000, ...Z.GAKU, ...o })] });
const SAISHO = { ue: { denshi: Z.TE8, seikyu: Z.META0 }, kai: [], nokori: [Z.D3] };
const TSUKATTA = {
  ue: { denshi: ['', '空にすると 0円'], seikyu: Z.META0 },
  kai: [],
  nokori: [Z.D3X],
};

// 幅 280〜440・横向きで、車の 中の 字が 画面と 自分の 箱から 出ない
async function mikire(page, na) {
  for (const [w, h] of [
    [280, 800],
    [320, 568],
    [360, 640],
    [375, 900],
    [412, 915],
    [440, 900],
    [844, 390],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(50);
    const r = await page.evaluate(() => {
      const cw = document.documentElement.clientWidth;
      const deta = [];
      document
        .querySelectorAll('[data-denshi-hint],[data-seikyu-hint],[data-tebiki-nokori]')
        .forEach((el) => {
          const hako = el.closest('.sha').getBoundingClientRect();
          for (const b of el.getClientRects())
            if (b.width && (b.right > Math.min(cw, hako.right) + 1 || b.left < hako.left - 1))
              deta.push(el.textContent);
          if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth) deta.push(el.textContent);
        });
      return { yoko: document.documentElement.scrollWidth - cw, deta };
    });
    expect(r, na + ' ' + w + '幅').toEqual({ yoko: 0, deta: [] });
  }
}

for (const s of Z.SUGATA)
  test('開いた 姿：' + s.na, async ({ page }) => {
    await hiraku(page, Z.zai(s.x));
    expect(await sugata(page)).toEqual({ ue: s.ue, kai: s.kai || [], nokori: s.nokori });
    await mikire(page, s.na);
  });

test('打ちかけ・打って 消した・保存が 転んだ＝前の 字の まま', async ({ page }) => {
  await hiraku(page, todoita(), { dame: ['dk_shift_edits'] });
  const i = ran(page, 'denshi_uchi_yen');
  await i.fill('1000');
  expect(await sugata(page)).toEqual(SAISHO);
  await i.fill('');
  expect(await sugata(page)).toEqual(SAISHO);
  await K.utsu(i, '1000');
  await expect(page.locator('#err')).toContainText('保存できませんでした');
  expect(await sugata(page)).toEqual(SAISHO);
});

test('1,000 の 保存→読み直しの 後に 替える→空にして 保存＝メーター', async ({ page }) => {
  await hiraku(page, todoita(), { teTome: true });
  await K.utsu(ran(page, 'denshi_uchi_yen'), '1000');
  await teKazu(page, 1);
  expect(await sugata(page), '返事待ちの 間は 前の 字').toEqual(SAISHO);
  await kaesu(page, 0);
  await expect.poll(() => sugata(page)).toEqual(TSUKATTA);
  await K.utsu(ran(page, 'denshi_uchi_yen'), '');
  await teKazu(page, 2);
  await kaesu(page, 1);
  await expect
    .poll(() => sugata(page))
    .toEqual({ ue: { denshi: Z.META0, seikyu: Z.META0 }, kai: [], nokori: [Z.D3X] });
});

test('ochi の 日も 打てる→3,000 を 保存→順2', async ({ page }) => {
  await hiraku(page, todoita(Z.OCHI));
  await K.utsu(ran(page, 'denshi_uchi_yen'), '3000');
  await expect.poll(() => sugata(page)).toEqual(TSUKATTA);
});

test('読み直しが 転んだ＝手の 額の 在る 項目だけ 読めません', async ({ page }) => {
  await hiraku(page, todoita(), { teDame: true });
  await K.utsu(ran(page, 'denshi_uchi_yen'), '1000');
  await expect
    .poll(() => sugata(page))
    .toEqual({
      ue: { denshi: Z.DAME, seikyu: Z.META0 },
      kai: [],
      nokori: ['手入力の電子決済は読めません'],
    });
});

test('読み直しが 返る 前に 日を 変える＝次の 保存に 前の 日の 額なし', async ({ page }) => {
  const F = todoita();
  F.manualDays.push(Z.te({ work_date: '2026-08-02', denshi_yen: 700 }));
  await hiraku(page, F, { teTome: true });
  await K.utsu(ran(page, 'denshi_uchi_yen'), '1000');
  await teKazu(page, 1);
  await hiE(page, '2026-08-02');
  await kaesu(page, 0);
  await K.akeru(page, Z.A);
  await K.utsu(ran(page, 'hours'), '5');
  await expect.poll(() => okuri(page)).toEqual([['2026-08-02', Z.A, undefined, undefined, 5]]);
  await expect.poll(() => souko(page, '2026-08-02', Z.A)).toEqual([['2026-08-02', Z.A, 700, 0, 5]]);
  expect(await souko(page, '2026-08-01', Z.A)).toEqual([['2026-08-01', Z.A, 3000, 0, 0]]);
});

test('車A の 読み直し中に 車B の 売上を 保存＝次の 保存に 古い 売上なし', async ({ page }) => {
  const B = K.CAR1;
  const F = todoita();
  F.manualDays.push(Z.te({ device_id: B, sales_yen: 1111, denshi_yen: 50, ...Z.GAKU }));
  await hiraku(page, F, { teTome: true });
  await K.utsu(ran(page, 'denshi_uchi_yen'), '1000');
  await teKazu(page, 1);
  await K.akeru(page, B);
  await K.utsu(ran(page, 'sales_yen', B), '9000');
  await expect.poll(() => okuri(page)).toHaveLength(1);
  await kaesu(page, 0);
  await expect.poll(() => sugata(page)).toEqual(TSUKATTA);
  await expect(ran(page, 'sales_yen', B)).toHaveValue('9000');
  await K.utsu(ran(page, 'hours', B), '4');
  await expect
    .poll(() => okuri(page))
    .toEqual([
      ['2026-08-01', B, undefined, 9000, undefined],
      ['2026-08-01', B, undefined, undefined, 4],
    ]);
  // 売上は 打った 9,000 の まま（前の 1,111 に 戻らない）・電子決済 50 は 残る・車A は 動かない
  await expect.poll(() => souko(page, '2026-08-01', B)).toEqual([['2026-08-01', B, 50, 9000, 4]]);
  expect(await souko(page, '2026-08-01', Z.A)).toEqual([['2026-08-01', Z.A, 3000, 0, 0]]);
});

test('続けて 2回 保存し 1本目の 返事が 後に 来る＝2本目の 姿', async ({ page }) => {
  await hiraku(page, todoita({ seikyu_yen: 2000 }), { teTome: true });
  const jun = (v) => page.evaluate((x) => (window.__F.manualDays[0].seikyu_jun = x), v);
  await jun('ochi'); // 1本目が 読む 姿＝請求は 読めない
  await K.utsu(ran(page, 'denshi_uchi_yen'), '1000');
  await teKazu(page, 1);
  await jun('gaku');
  await K.utsu(ran(page, 'denshi_uchi_yen'), '1500');
  await teKazu(page, 2);
  const NIHON = {
    ue: { denshi: ['', '空にすると 0円'], seikyu: ['2000', '空＝手入力 2,000円'] },
    kai: [],
    nokori: [Z.D3X, '手入力の請求書 2,000円'],
  };
  await kaesu(page, 1);
  await expect.poll(() => sugata(page)).toEqual(NIHON);
  await kaesu(page, 0);
  await K.machi(page);
  expect(await sugata(page)).toEqual(NIHON);
});
