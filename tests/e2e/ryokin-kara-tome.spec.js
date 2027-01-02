// tests/e2e/ryokin-kara-tome.spec.js
// ★★料金の 欄が 空・読めない 字なら 保存しない★★（KARA・2027-01-02）
//   前は 基本料金を 空→0円、段の「ごと」を 空→1m ごと（35km 7,900円が 3,301,300円）で 保存できた。
//   ★入切に 関係なく 止まる★（切で 1 を 残すと、後で 入にした 時に 同じ 事が 起きる）
//   ★わざと壊して 赤（2027-01-02 実測）★ 空を 0 に・判じを 外す・「消す」で 全部 作り直す・「足す」が 420 を 入れる・
//     移る 門が 読めない 字を 見ない（e2e）／違う 行を 足さない・最大の 行を 残さない（unit） ⇒ 7通り 全部 赤
//   額は 手で 計算（基本 2000m 1,300円・500m ごと 100円）
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

// ★倉庫に 入っている 事に する 料金表★
//   ★基本の5つ 以外★（割増・段階・待ち）を わざと 入れてある
//   ★車種は 前の 版が 残した 形★＝料金に 効かず、次の 保存で 倉庫から 消える（2027-01-02）
const SOUKO = {
  version: 2,
  base_fare: 1300,
  base_distance_m: 1000,
  add_fare: 100,
  add_distance_m: 420,
  rounding: 10,
  // ★形は 本物に 合わせる★（js/meter.js calcFare が 読む キー）
  //   ★2026-08-31 実測★… 作り物の 形（upto_m/fare）だと tier が 全部 飛ばされ、
  //   ★10kmでも 1,300円★に なりました（黙って 基本料金だけ 返る）。
  //   ⇒ 見本の 絵を 開いて 気づきました（数字は 全部 緑のままだった）。
  tiersEnabled: true,
  tiers: [{ from_m: 1000, to_m: null, add_distance_m: 420, add_fare: 100 }],
  vehiclesEnabled: true,
  vehicles: [{ id: 'wagon', name: 'ワゴン', multiplier: 1.2, addon: 0 }],
  zonesEnabled: false,
  autoSurcharges: {
    night: { enabled: true, from: 22, to: 5, rate: 1.25 },
    weekend: { enabled: true, rate: 1.1 },
    winter: { enabled: false, from: '12-15', to: '03-15', rate: 1.1 },
  },
  wait: { enabled: true, freeMins: 3, ratePerMin: 120 },
};

const COMPANY_ID = '11111111-2222-3333-4444-555555555555';

// ★ログインだけ 差し替える★（読む・書く・描く・数える は 本物のまま）
async function login(page) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const tsugi =
    moto +
    ';(function(){var co={company_id:' +
    JSON.stringify(COMPANY_ID) +
    ',name:"見張り用"};' +
    'var S=window.DKSession;' +
    'S.ensure=function(){return Promise.resolve({access_token:"dummy"});};' +
    'S.goLogin=function(){};S.logout=function(){};' +
    'S.uidOf=function(){return "uid-mihari";};' +
    'S.rememberedCompanyId=function(){return co.company_id;};' +
    'S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){' +
    'return Promise.resolve([co]);}});};' +
    '})();';
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: tsugi })
  );
}

// ★倉庫（PostgREST）を 差し替える★／出て行った 中身は okutta に 溜める
async function souko(page, opts) {
  opts = opts || {};
  const okutta = [];
  await page.route('**/dk_fare_config*', async (r) => {
    const req = r.request();
    if (req.method() === 'GET') {
      if (opts.yomenai) return r.fulfill({ status: 500, body: '{}' });
      const rows = opts.kara
        ? []
        : [
            {
              config: opts.config || SOUKO,
              updated_at: '2026-08-20T02:03:04.000Z',
              // ★倉庫に 入っている 形★（事務所から 変えた時は 'jimusho:' が 付く）
              updated_by: 'jimusho:uid-mihari',
            },
          ];
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
    }
    okutta.push({ url: req.url(), body: req.postData() });
    return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
  });
  return okutta;
}

async function hiraku(page) {
  // ★★2026-09-05 料金表は「見るだけ」に なりました★★（司さん
  //   「会社の設定で 料金 触るようにしろや」）
  //   ★決めるのは ?henshu=1★（会社設定 →「料金」チップから 来る 道）
  await page.goto('/ryokinhyou.html?henshu=1');
  await page.waitForSelector('#honbun:not([style*="display: none"])', { timeout: 15000 });
}

const RYOKIN = (o) => ({
  ...SOUKO,
  base_fare: 1300,
  base_distance_m: 2000,
  add_fare: 100,
  add_distance_m: 500,
  rounding: 10,
  tiersEnabled: false,
  tiers: [],
  wait: { enabled: false, freeMins: 5, ratePerMin: 100 },
  autoSurcharges: {
    night: { enabled: false, from: 22, to: 5, rate: 1.2 },
    weekend: { enabled: false, rate: 1.1 },
    winter: { enabled: false, from: '12-15', to: '03-15', rate: 1.1 },
  },
  ...o,
});
const DAN = [
  { from_m: 2000, to_m: 10000, add_distance_m: 500, add_fare: 100 },
  { from_m: 10000, to_m: 20000, add_distance_m: 450, add_fare: 100 },
  { from_m: 20000, to_m: null, add_distance_m: 400, add_fare: 100 },
];
const hakatta = (o) => o.filter((x) => x.body && x.body.indexOf('"config"') >= 0);
const config = (o) => {
  const b = JSON.parse(hakatta(o)[0].body);
  return (Array.isArray(b) ? b[0] : b).config;
};
async function dasu(page, c) {
  await login(page);
  const okutta = await souko(page, { config: c });
  await hiraku(page);
  return okutta;
}
// 止まる＝釦が 押せない・欄が 赤・字が 出る・「直した後」が 全部「—」・何も 送っていない
async function tomaru(page, okutta, ran, ji) {
  await expect(page.locator('#err')).toHaveText(ji);
  await expect(ran).toHaveAttribute('aria-invalid', 'true');
  await expect(ran).toHaveCSS('border-top-color', 'rgb(179, 38, 30)');
  await expect(page.locator('#btnSave')).toBeDisabled();
  const ato = await page.locator('#mihon tr td:nth-child(3)').allTextContents();
  expect(ato.length).toBeGreaterThan(0);
  expect(ato.filter((t) => t !== '—')).toEqual([]);
  expect(hakatta(okutta)).toEqual([]);
}
const gyou = (page, n, ran) => page.locator('#tiersList .kumi').nth(n).locator('input').nth(ran);
// 読めない 字＝「-」だけ（数に ならない。欄の 値は 空に 見える）
async function yomenai(page, ran) {
  await ran.click();
  await ran.press('ControlOrMeta+a');
  await ran.press('Delete');
  await page.keyboard.type('-');
  expect(await ran.evaluate((e) => [e.value, e.validity.badInput])).toEqual(['', true]);
}

const RAN = [
  ['fBase', '「基本料金」'],
  ['fBaseM', '「基本料金で走る距離」'],
  ['fAdd', '「上がる料金」'],
  ['fAddM', '「上がるごとの距離」'],
  ['fRound', '「料金の単位」'],
  ['fNightFrom', '深夜の「時から」'],
  ['fNightTo', '深夜の「時まで」'],
  ['fNightRate', '深夜の「倍」'],
  ['fWinFrom', '冬の「から」'],
  ['fWinTo', '冬の「まで」'],
  ['fWinRate', '冬の「倍」'],
  ['fWeekRate', '土日の「倍」'],
  ['fWaitFree', '待ち時間の「無料の時間」'],
  ['fWaitRate', '待ち時間の「その先1分あたり」'],
];
for (const iri of [true, false]) {
  test(`★★要る 欄を 1つずつ 空にすると 止まる（入切が ${iri ? '入' : '切'}）★★`, async ({
    page,
  }) => {
    const c = RYOKIN({ tiersEnabled: iri, tiers: DAN });
    c.wait.enabled = iri;
    for (const k of ['night', 'weekend', 'winter']) c.autoSurcharges[k].enabled = iri;
    const okutta = await dasu(page, c);
    await expect(page.locator('#err')).toBeHidden(); // 正しい 料金は 開いただけで 止まらない
    for (const [id, na] of RAN) {
      const e = page.locator('#' + id);
      const mae = await e.inputValue();
      await e.fill('');
      // 入の 倍率・日付は 前から ある 字（数や 日付の 形を 言う）の まま
      const mae1 = iri && /^f(NightRate|WeekRate|WinRate)$/.test(id);
      const mae2 = iri && /^fWin(From|To)$/.test(id);
      await tomaru(
        page,
        okutta,
        e,
        mae1 ? /0より大きい数で入れてください/ : mae2 ? /12\/15 のように/ : na + 'を入れてください'
      );
      await e.fill(mae);
      await expect(page.locator('#err')).toBeHidden();
      await expect(e).not.toHaveAttribute('aria-invalid', 'true');
    }
    for (const [ran, na] of [
      [0, 'から'],
      [2, 'ごと'],
      [3, '円'],
    ]) {
      const e = gyou(page, 1, ran);
      const mae = await e.inputValue();
      await e.fill('');
      await tomaru(page, okutta, e, `「距離で変わる料金」2行目の「${na}」を入れてください`);
      await e.fill(mae);
      await expect(page.locator('#err')).toBeHidden();
    }
    // 1つ 直して 保存＝直した 所の ほかは 1つも 変わらない
    await page.fill('#fBase', '1400');
    await page.click('#btnSave');
    await expect.poll(() => hakatta(okutta).length).toBeGreaterThan(0);
    const okuri = config(okutta);
    for (const k of Object.keys(c)) {
      if (k === 'vehicles' || k === 'vehiclesEnabled') continue;
      expect(okuri[k], k).toEqual(k === 'base_fare' ? 1400 : c[k]);
    }
  });
}

test('★★段の「まで」が 読めない 字＝別の 行を 消しても 足しても「ずっと」に 化けない★★', async ({
  page,
}) => {
  const okutta = await dasu(page, RYOKIN({ tiersEnabled: true, tiers: DAN }));
  await yomenai(page, gyou(page, 2, 1));
  const ji = (n) => `「距離で変わる料金」${n}行目の「まで」を数字で入れ直してください`;
  await tomaru(page, okutta, gyou(page, 2, 1), ji(3));
  // 元が「ずっと」＝中身は 変わっていなくても、直しかけの まま 移れない
  expect((await page.evaluate(() => window.DKUtsuruMae())).ok).toBe(false);
  await page.locator('#tiersList .kumi').first().locator('.keshi').click();
  await tomaru(page, okutta, gyou(page, 1, 1), ji(2));
  await page.click('#btnTierAdd');
  await expect(page.locator('#tiersList .kumi')).toHaveCount(3);
  await tomaru(page, okutta, gyou(page, 1, 1), ji(2));
});

test('★一番 安い・高い：空は「なし」・読めない 字は 止まる★', async ({ page }) => {
  const okutta = await dasu(page, RYOKIN({ maxFare: 9000 }));
  await yomenai(page, page.locator('#fMax'));
  await tomaru(
    page,
    okutta,
    page.locator('#fMax'),
    '「これより高くしない」を数字で入れ直してください'
  );
  await page.fill('#fMax', '');
  await expect(page.locator('#err')).toBeHidden();
  await yomenai(page, page.locator('#fMin'));
  await tomaru(
    page,
    okutta,
    page.locator('#fMin'),
    '「これより安くしない」を数字で入れ直してください'
  );
});

test('★★基本が 空の まま「距離を足す」＝足した 行も 空（1000・420・100 を 入れない）★★', async ({
  page,
}) => {
  const okutta = await dasu(page, RYOKIN());
  for (const id of ['fBaseM', 'fAdd', 'fAddM']) await page.fill('#' + id, '');
  await page.click('#btnTierAdd');
  for (const i of [0, 1, 2, 3]) await expect(gyou(page, 0, i)).toHaveValue('');
  await page.fill('#fBaseM', '2000');
  await page.fill('#fAdd', '100');
  await page.fill('#fAddM', '500');
  await tomaru(
    page,
    okutta,
    gyou(page, 0, 0),
    '「距離で変わる料金」1行目の「から」を入れてください'
  );
});

test('★「ごと」に 0 と 打てば 0（1 に しない）★', async ({ page }) => {
  await dasu(page, RYOKIN({ tiersEnabled: true, tiers: DAN }));
  await gyou(page, 0, 2).fill('0');
  await expect(page.locator('#err')).toContainText('1以上にしてください');
  await expect(page.locator('#btnSave')).toBeDisabled();
});

test('★40km からの 円を 100→900＝遠い 所の 違いも 表に 出る・60行まで★', async ({ page }) => {
  await dasu(
    page,
    RYOKIN({
      tiersEnabled: true,
      tiers: [
        { from_m: 2000, to_m: 40000, add_distance_m: 500, add_fare: 100 },
        { from_m: 40000, to_m: null, add_distance_m: 500, add_fare: 100 },
      ],
    })
  );
  await gyou(page, 1, 3).fill('900');
  const li = await page.locator('#mihon tr').evaluateAll((g) => g.map((x) => x.innerText));
  expect(li.length).toBeLessThanOrEqual(60);
  // 100km＝40km の 先 120回×800円
  expect(li.find((t) => t.startsWith('100 km'))).toContain('+96,000円');
});
