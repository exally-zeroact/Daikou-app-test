// ============================================================
// ★設定を 読んだ 後に 別の 画面が 足した 役割の 記録を、残り物と 取り違えて 消さない★ 2026-12-27（K1-S）
//   起きていた 事：この 画面は 記録だけ 読み直すので、別の 画面が 足した 役割「丙」の 正しい 記録が 残り物に 見え、
//     「消してください」と 出て、「消す」を 押すと DELETE が 出た。
//   今：残り物の「消す」は 押した 時に 設定を 読み、その 役割が 本当に 無い 時だけ、その 名前の 記録だけを 消す。
//   期待値は 全部 手で 書いた。
// ============================================================
const { test, expect } = require('@playwright/test');
const { hirakuSouko, CO } = require('./kyuryo-nise-souko.js');

test.use({ viewport: { width: 390, height: 900 } });

const T = 'dk_payroll_settings';
const Y = 'dk_yaku_rireki';
const YOMENAI = '給料の 設定を 読めませんでした（開き直してください）。';
const KAWATTA = '給料の 設定が 他の 画面で 変わりました（開き直してください）。';
const GYOU = '設定に 無い 役割の 記録です。開き直しても 出る 時だけ 消してください。';
const OBI = (na) =>
  '設定に 無い 役割 ' +
  na +
  ' の 変えた 記録が 在ります。給料の 明細・紙は 止めています。開き直しても 出る 時だけ、' +
  '「給料の 設定」の 役割ごとの 決まりで その 記録を 消してください（名前を 直した 後なら「保存する」で 直ります）。';

const KIROKU = (id, yaku) => ({
  rireki_id: id,
  company_id: CO,
  yaku,
  key: 'rate',
  from_date: '2026-03-01',
  value: 0.22,
});
const HEI = () => KIROKU('k-hei', '丙');
const KOU = () => ({
  rireki_id: 'k-kou-1',
  company_id: CO,
  yaku: '甲',
  key: 'floor',
  from_date: '2026-01-15',
  value: 1300,
});
const DEL = '[data-yk-del="k-hei"]';

const matsu = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(200);
};
const tab = (page, t) => page.click('.tab[data-tab="' + t + '"]');
const osu = async (page, sel) => {
  await page.click(sel);
  await matsu(page);
};
const err = (page) =>
  page.evaluate(() => {
    const e = document.getElementById('err');
    return e.style.display === 'none' ? '' : e.textContent;
  });
const kesu = (S) => S.kaki.filter((x) => x.startsWith('DELETE'));
const nokoru = (S) => S.DB[Y].map((x) => x.rireki_id);
// 別の 画面が 役割「丙」を 足して 保存した
const hokaNoGamen = (S) => {
  S.DB[T][0].roles['丙'] = { rate: 0.2, floor: 800 };
  S.DB[T][0].updated_at = '2026-12-27T03:00:00+00:00';
};
// この 画面で 甲の 記録を 直す＝記録だけが 読み直される
const naosu = async (page) => {
  await page.click('[data-yrk="甲"]');
  await page.fill('[data-yk-v="k-kou-1"]', '1350');
  await page.press('[data-yk-v="k-kou-1"]', 'Tab');
};
// 残り物「丙」の 行が 出ている 所から 始める
const nokoriDe = async (page, hoka) => {
  const S = await hirakuSouko(page, { yaku: [KOU(), HEI()].concat(hoka || []) });
  await tab(page, 'set');
  await expect(page.locator(DEL)).toHaveCount(1);
  return S;
};

test('① 別の 画面が 役割と 記録を 足した 後の 読み直し：押しても 正しい 記録は 消えない', async ({
  page,
}) => {
  const S = await hirakuSouko(page, {});
  await tab(page, 'set');
  hokaNoGamen(S);
  S.DB[Y].push(HEI());
  await naosu(page);
  await matsu(page);
  await osu(page, DEL);
  expect(kesu(S)).toEqual([]);
  expect(nokoru(S)).toEqual(['k-kou-1', 'k-otsu-1', 'k-hei']);
  expect(await err(page)).toBe(KAWATTA);
  // 開き直せば 普通の 役割として 出て、給料も 止まらない
  await page.reload();
  await matsu(page);
  expect(await err(page)).toBe('');
  await expect(page.locator('#haraiCard')).toBeVisible();
  await tab(page, 'set');
  expect(await page.locator('[data-yrk="丙"]').innerText()).toBe('記録 1');
  await expect(page.locator('[data-yk-nokori]')).toHaveCount(0);
});

test('② 押した 時に 役割が 在る：何も 送らず、釦は また 押せる・打ちかけの 値も 残る', async ({
  page,
}) => {
  const S = await nokoriDe(page);
  await page.fill('#resPool', '6');
  hokaNoGamen(S);
  await osu(page, DEL);
  await expect(page.locator(DEL)).toBeEnabled();
  await osu(page, DEL);
  await expect(page.locator(DEL)).toBeEnabled();
  expect(S.kaki).toEqual([]);
  expect(nokoru(S)).toEqual(['k-kou-1', 'k-hei']);
  expect(await err(page)).toBe(KAWATTA);
  expect(await page.inputValue('#resPool')).toBe('6');
});

const YOMENAI_KATA = {
  500: 500,
  net: 'net',
  okfalse: 'okfalse',
  kara: 'kara',
  'no-company': [{ roles: { 甲: { rate: 0.3, floor: 1000 } } }],
  'roles-ji': [{ company_id: CO, roles: 'x' }],
};
for (const k of Object.keys(YOMENAI_KATA))
  test(
    '③ 押した 時に 設定が 読めない（' + k + '）：何も 送らない・読めたら 消せる',
    async ({ page }) => {
      const S = await nokoriDe(page);
      S.dame = { [T]: YOMENAI_KATA[k] };
      await osu(page, DEL);
      expect(S.kaki).toEqual([]);
      expect(nokoru(S)).toEqual(['k-kou-1', 'k-hei']);
      expect(await err(page)).toBe(YOMENAI);
      await expect(page.locator(DEL)).toBeEnabled();
      S.dame = {};
      await osu(page, DEL);
      expect(nokoru(S)).toEqual(['k-kou-1']);
    }
  );

test('④ 設定の 返事が 来なくても、記録の 読み直しで 明細は すぐ 止まる', async ({ page }) => {
  const S = await hirakuSouko(page, {});
  await expect(page.locator('#haraiCard')).toBeVisible();
  await tab(page, 'set');
  let hanasu;
  S.matte[T] = new Promise((ok) => (hanasu = ok));
  S.DB[Y].push(HEI());
  await naosu(page);
  await expect(page.locator(DEL)).toHaveCount(1, { timeout: 3000 });
  await tab(page, 'slip');
  expect(await err(page)).toBe(OBI('「丙」'));
  await expect(page.locator('#haraiCard')).toBeHidden();
  // 押した 時の 門は 設定の 返事を 待つ＝返る 前には 送らない
  await tab(page, 'set');
  await page.click(DEL);
  await page.waitForTimeout(400);
  expect(kesu(S)).toEqual([]);
  await expect(page.locator(DEL)).toBeDisabled();
  hanasu();
  await matsu(page);
  expect(kesu(S)).toEqual(['DELETE dk_yaku_rireki?rireki_id=eq.k-hei&yaku=eq.丙']);
});

test('⑤ 本当の 残り物 2つ：1つずつ 消せて、給料が 出る', async ({ page }) => {
  const S = await nokoriDe(page, [KIROKU('k-kigou', 'A&B=%+"戊')]);
  await osu(page, DEL);
  expect(await err(page)).toBe(OBI('「A&B=%+"戊」'));
  await osu(page, '[data-yk-del="k-kigou"]');
  expect(S.kaki).toEqual([
    'DELETE dk_yaku_rireki?rireki_id=eq.k-hei&yaku=eq.丙',
    'DELETE dk_yaku_rireki?rireki_id=eq.k-kigou&yaku=eq.A&B=%+"戊',
  ]);
  expect(nokoru(S)).toEqual(['k-kou-1']);
  expect(await err(page)).toBe('');
  await tab(page, 'slip');
  await expect(page.locator('#haraiCard')).toBeVisible();
});

test('⑥ 知っている 役割の 記録：送る 物は 今まで通り・設定は 余分に 読まない', async ({ page }) => {
  const S = await hirakuSouko(page, {});
  await tab(page, 'set');
  await page.click('[data-yrk="甲"]');
  S.yomi.length = 0;
  await osu(page, '[data-yk-del="k-kou-1"]');
  expect(S.kaki).toEqual(['DELETE dk_yaku_rireki?rireki_id=eq.k-kou-1']);
  expect(S.yomi).toEqual([Y]);
});

test('⑦ 見た 後に 記録の 役割の 名前が 替わった：0行＝消えない', async ({ page }) => {
  const S = await nokoriDe(page);
  S.DB[T][0].roles['丁'] = { rate: 0.2, floor: 800 };
  S.DB[Y].find((x) => x.rireki_id === 'k-hei').yaku = '丁';
  await osu(page, DEL);
  expect(nokoru(S)).toEqual(['k-kou-1', 'k-hei']);
  expect(kesu(S)).toEqual(['DELETE dk_yaku_rireki?rireki_id=eq.k-hei&yaku=eq.丙']);
  expect(await page.locator('#setSaved').textContent()).not.toContain('記録を 消しました');
});

test('⑧ この 画面で 消した（未保存の）役割に 別の 画面が 記録を 足した：保存する までは 消せない', async ({
  page,
}) => {
  const S = await hirakuSouko(page, {});
  hokaNoGamen(S);
  await page.reload();
  await matsu(page);
  await tab(page, 'set');
  await page.click('[data-role-del="丙"]');
  S.DB[Y].push(HEI());
  await naosu(page);
  await matsu(page);
  await osu(page, DEL);
  expect(kesu(S)).toEqual([]);
  expect(await err(page)).toBe(KAWATTA);
  await osu(page, '#btnSaveSet');
  expect(Object.keys(S.DB[T][0].roles).sort()).toEqual(['乙', '甲']);
  await osu(page, DEL);
  expect(kesu(S).length).toBe(1);
  expect(nokoru(S)).toEqual(['k-kou-1', 'k-otsu-1']);
});

test('⑨ 字：残り物の 行・赤い 帯・名前を 直す 時の 断りは「開き直しても」と 言い、名前も 出す', async ({
  page,
}) => {
  await nokoriDe(page);
  const waku = page.locator('.rireki-waku', { has: page.locator(DEL) });
  expect(await waku.locator('b').textContent()).toBe('丙 の 変えた 記録');
  expect(await waku.locator('.rolewarn').textContent()).toBe(GYOU);
  expect(await err(page)).toBe(OBI('「丙」'));
  await page.fill('[data-role="乙"][data-f="name"]', '丙');
  await page.press('[data-role="乙"][data-f="name"]', 'Tab');
  expect(await err(page)).toBe(
    '「丙」には 変えた 記録が 在ります。開き直しても 同じ 時だけ、先に その 記録を 消してください。'
  );
  expect(await page.inputValue('[data-role="乙"][data-f="name"]')).toBe('乙');
});
