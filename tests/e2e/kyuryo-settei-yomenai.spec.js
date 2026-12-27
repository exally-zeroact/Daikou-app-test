// ============================================================
// ★給料の 設定が 読めない 時は、書く・消す 口から 1つも 送らない★ 2026-12-27（K1）
//   起きていた 事：設定だけ 読めないと「この 役割は 決まりに ありません…記録を 消してください」と 出て 正しい 記録を 消せた。
//     返りが 空・{ok:false} や 計算の 部品が 無い 時は、保存で 本物の 設定が 既定の 値に なった。
//   読めない 14場合 × 口 15＝210升。1場合を 1つの 画面で 続けて 押す（描き直しで 欄が 消える 口だけ 別の 画面）。
//   期待値は 全部 手で 書いた（釦が 在る／無いの 表も）＝押せて いない 0 を 緑に しない。
// ============================================================
const { test, expect } = require('@playwright/test');
const { hirakuSouko, CO } = require('./kyuryo-nise-souko.js');
const HONNIN = require('./honnin-harness.js');

test.use({ viewport: { width: 390, height: 900 } });

const T = 'dk_payroll_settings';
const Y = 'dk_yaku_rireki';
const SH = 'dk_shime_rireki';
const EMP = 'ec8d275b-38c0-4d9f-b471-eeb10226a6a9';
const JI = '給料の 設定を 読めませんでした（開き直してください）。';
const USO = /設定に 無い 役割|消してください/;
const ROLES = { 乙: { rate: 0.25, floor: 900 }, 甲: { rate: 0.3, floor: 1000 } };

const KIROKU = () => ({
  shime: [
    {
      rireki_id: 's1',
      company_id: CO,
      from_date: '2026-03-01',
      value: { kind: 'tsuki', hi: [20], nazuke: 'shime' },
    },
  ],
  hito: [
    {
      rireki_id: 'h1',
      company_id: CO,
      employee_id: EMP,
      key: 'pay_rate',
      from_date: '2026-02-01',
      value: 0.4,
    },
  ],
});

// ── 読めない 14場合（ari＝口の 順に o＝釦・欄が 在る／-＝無い）──
//                         口の 順：保存3・車1／役割4／締め2／人4／人を 足す1
const CASE = {
  500: { ari: 'ooo- ---- oo oooo o', dame: { [T]: 500 } },
  401: { ari: 'ooo- ---- oo oooo o', dame: { [T]: 401 } },
  通信断: { ari: 'ooo- ---- oo oooo o', dame: { [T]: 'net' } },
  '200 HTML': { ari: 'ooo- ---- oo oooo o', dame: { [T]: 'html' } },
  '200 ok:false': { ari: 'oooo ---- oo oooo o', dame: { [T]: 'okfalse' } },
  '200 ok:false・記録 0件': {
    ari: 'oooo ---- -- oooo o',
    dame: { [T]: 'okfalse' },
    yaku: [],
    shime: [],
  },
  '空＋役割の 記録だけ 在る': { ari: 'oooo ---- -- oooo o', dame: { [T]: 'kara' }, shime: [] },
  '空＋締めの 記録だけ 在る': { ari: 'oooo ---- oo oooo o', dame: { [T]: 'kara' }, yaku: [] },
  '空＋役割の 記録が 読めない': {
    ari: 'oooo ---- -- oooo o',
    dame: { [T]: 'kara', [Y]: 500 },
    shime: [],
  },
  '空＋締めの 記録が 読めない': {
    ari: 'ooo- ---- -- oooo o',
    dame: { [T]: 'kara', [SH]: 500 },
    yaku: [],
  },
  '部品 無し': { ari: 'oooo ---- oo oooo o', block: ['js/daiko-payroll.js'] },
  '部品 無し・記録 0件': {
    ari: 'oooo ---- -- oooo o',
    block: ['js/daiko-payroll.js'],
    yaku: [],
    shime: [],
  },
  '500・記録 0件': { ari: 'ooo- ---- -- oooo o', dame: { [T]: 500 }, yaku: [], shime: [] },
  // 読めて 描いた 後の 読み直しだけ 500（帯の「読み直す」を 押す 為に 車の 名簿も 読めなく する）
  '描いた 後の 読み直しが 500': {
    ari: 'oooo oooo oo oooo o',
    dame: { dk_device_labels: 500 },
    ato: { [T]: 500 },
  },
};

const matsu = async (p) => {
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(150);
};
const tab = (p, t) => p.click('.tab[data-tab="' + t + '"]');
const uchi = async (p, sel, v) => {
  await p.fill(sel, v);
  await p.press(sel, 'Tab');
};
const mieru = async (p, sel) => {
  const a = p.locator(sel).first();
  return (await a.count()) > 0 && (await a.isVisible());
};
const errJi = (p) =>
  p.evaluate(() => {
    const e = document.getElementById('err');
    return e.style.display === 'none' ? '' : e.textContent;
  });
const zentai = (p) =>
  p.evaluate(
    () =>
      document.getElementById('roleBody').textContent + document.getElementById('err').textContent
  );
const yakuNa = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('#roleBody [data-f="name"]')].map((x) => x.value).join(',')
  );

// 記録の 欄を 開く 釦（1画面に 1回だけ 押す＝もう 1回 押すと 閉じる）
const AKE = { yaku: '[data-yrk="甲"]', shime: '#pRirekiBtn', hito: '[data-rireki="' + EMP + '"]' };
const NAMAE = '[data-role][data-f="name"] >> nth=0';
const RATE = '[data-role="甲"][data-f="rate"]';
const HITO = '[data-emp="' + EMP + '"][data-f="pay_rate"]';
const hozon = (p) => p.click('#btnSaveSet');
const kasu = (sel) => (p) => p.click(sel);
const utsu = (sel, v) => (p) => uchi(p, sel, v);
// 口＝{ tab, ake, sel（押す 物）, osu, okuru（読めた 時に 送る 物＝手で 書いた）}
const KUCHI = {
  保存: { tab: 'set', sel: '#btnSaveSet', osu: hozon, okuru: ['POST ' + T] },
  '払い方を 変えて 保存': {
    tab: 'set',
    sel: '#btnSaveSet',
    osu: async (p, S) => {
      const n = S.kaki.length;
      await p.selectOption('#pMode', 'matsu');
      await hozon(p);
      await matsu(p);
      if (S.kaki.length === n) await hozon(p); // 1回目は 確かめの 字だけの 時が 在る
    },
    okuru: ['POST ' + T, 'POST ' + SH],
  },
  '役割の 名前を 直して 保存': {
    tab: 'set',
    sel: '#btnSaveSet',
    osu: async (p) => {
      if (await p.locator(NAMAE).count()) await uchi(p, NAMAE, '新名');
      await hozon(p);
    },
    okuru: ['POST rpc/dk_yaku_namae_naoshi', 'POST ' + T],
  },
  // この 画面だけ、載せるを 押した 時に すぐ 送る
  '車の 売上を 載せる': {
    ura: '?henshu=1#kuruma',
    sel: '#showCarSales',
    osu: kasu('#showCarSales'),
    okuru: ['PATCH ' + T],
  },
  '役割の 値': { tab: 'set', sel: RATE, osu: utsu(RATE, '0.35'), okuru: ['POST ' + Y] },
  '役割の 記録の 日付': {
    tab: 'set',
    ake: 'yaku',
    sel: '[data-yk-hi="k-kou-1"]',
    osu: utsu('[data-yk-hi="k-kou-1"]', '2026-01-20'),
    okuru: ['PATCH ' + Y],
  },
  '役割の 記録の 値': {
    tab: 'set',
    ake: 'yaku',
    sel: '[data-yk-v="k-kou-1"]',
    osu: utsu('[data-yk-v="k-kou-1"]', '1400'),
    okuru: ['PATCH ' + Y],
  },
  '役割の 記録を 消す': {
    tab: 'set',
    ake: 'yaku',
    sel: '[data-yk-del="k-kou-1"]',
    osu: kasu('[data-yk-del="k-kou-1"]'),
    okuru: ['DELETE ' + Y],
  },
  '締めの 記録の 日付': {
    tab: 'set',
    ake: 'shime',
    sel: '[data-sk-hi="s1"]',
    osu: utsu('[data-sk-hi="s1"]', '2026-04-01'),
    okuru: ['PATCH ' + SH],
  },
  '締めの 記録を 消す': {
    tab: 'set',
    ake: 'shime',
    sel: '[data-sk-del="s1"]',
    osu: kasu('[data-sk-del="s1"]'),
    okuru: ['DELETE ' + SH],
  },
  '人の 歩合': { tab: 'emp', sel: HITO, osu: utsu(HITO, '0.45'), okuru: ['POST dk_hito_rireki'] },
  '人の 記録の 日付': {
    tab: 'emp',
    ake: 'hito',
    sel: '[data-rk-hi="h1"]',
    osu: utsu('[data-rk-hi="h1"]', '2026-02-05'),
    okuru: ['PATCH dk_hito_rireki'],
  },
  '人の 記録の 値': {
    tab: 'emp',
    ake: 'hito',
    sel: '[data-rk-v="h1"]',
    osu: utsu('[data-rk-v="h1"]', '0.42'),
    okuru: ['PATCH dk_hito_rireki'],
  },
  '人の 記録を 消す': {
    tab: 'emp',
    ake: 'hito',
    sel: '[data-rk-del="h1"]',
    osu: kasu('[data-rk-del="h1"]'),
    okuru: ['DELETE dk_hito_rireki'],
  },
  '人を 足す': {
    tab: 'emp',
    sel: '#btnAddEmp',
    osu: kasu('#btnAddEmp'),
    okuru: ['POST dk_employees'],
  },
};
const NA = Object.keys(KUCHI);
const [HOZON, HARAI, NAMAE_K, KURUMA, NE] = NA;
// 押す 順：描き直しが 起きる 口は 後（タブを 替えても 描き直す）
const SET_JUN = [HOZON, ...NA.slice(5, 10), NE, HARAI];
const EMP_JUN = NA.slice(10);
// 読み直しだけ 失敗した 画面は 描き直すと 欄が 消える ⇒ 画面を 分けて、消える 前に 押す
const KUMI = [[...SET_JUN, NAMAE_K, ...EMP_JUN], [KURUMA]];
const KUMI_ATO = [SET_JUN, EMP_JUN, [NAMAE_K], [KURUMA]];

async function tabE(page, S, k) {
  if (!k.tab || S.tab === k.tab) return;
  await tab(page, k.tab);
  S.tab = k.tab;
}
async function ake(page, S, k) {
  if (!k.ake || S.aketa[k.ake] || (await mieru(page, k.sel))) return;
  if (await mieru(page, AKE[k.ake])) await page.click(AKE[k.ake]);
  S.aketa[k.ake] = true;
}
// 1つの 画面で 口を 続けて 押す → { 口: '在る／無い・送った 数・赤い 字' }
async function osuZenbu(page, o, na) {
  const S = await hirakuSouko(page, Object.assign(KIROKU(), o, { ura: KUCHI[na[0]].ura }));
  S.aketa = {};
  if (o.mae) await o.mae(S);
  if (o.ato) {
    for (const n of na) {
      await tabE(page, S, KUCHI[n]);
      await ake(page, S, KUCHI[n]);
    }
    S.dame = o.ato;
    await page.click('#dkUnknownBarBtn');
    await matsu(page);
  }
  const kekka = {};
  for (const n of na) {
    const k = KUCHI[n];
    await tabE(page, S, k);
    await ake(page, S, k);
    const mae = S.kaki.length;
    let ji = '釦が 無い';
    if (await mieru(page, k.sel)) {
      await page.evaluate(() => (document.getElementById('err').textContent = '')); // 前の 口の 字を 数えない
      await k.osu(page, S);
      await matsu(page);
      await expect
        .poll(() => errJi(page), { timeout: 2000 })
        .not.toBe('')
        .catch(() => {});
      ji = await errJi(page);
    }
    kekka[n] = S.kaki.length - mae + '件 ' + ji;
    expect
      .soft(
        S.DB[T].map((x) => x.roles),
        n + '：設定の 行が 残る'
      )
      .toEqual([ROLES]);
  }
  return { S, kekka };
}

test('表の 升＝読めない 14場合 × 口 15＝210', () => {
  const masu = Object.values(CASE).map((c) => c.ari.replace(/ /g, ''));
  expect(masu.length).toBe(14);
  expect(NA.length).toBe(15);
  expect(masu.join('')).toMatch(/^[o-]{210}$/);
  expect(masu.map((x) => x.length)).toEqual(Array(14).fill(15));
  for (const k of [KUMI, KUMI_ATO]) expect(k.flat().sort()).toEqual([...NA].sort());
});

for (const cn of Object.keys(CASE)) {
  test(
    '読めない「' + cn + '」：口 15 とも 送らない・設定の 行が 残る',
    async ({ page, context }) => {
      test.setTimeout(90000);
      const c = CASE[cn];
      const matsuHyou = {};
      [...c.ari.replace(/ /g, '')].forEach((x, i) => {
        matsuHyou[NA[i]] = '0件 ' + (x === 'o' ? JI : '釦が 無い');
      });
      // 赤でも 止めない＝下の 210升の 表まで 見せる
      const usoNashi = async () => {
        expect.soft(await zentai(page)).not.toMatch(USO);
        expect
          .soft(await page.locator('[data-yk-del],[data-yk-v],[data-yk-hi],[data-role]').count())
          .toBe(0);
        expect.soft(await page.locator('#roleBody').innerText()).toContain(JI);
      };
      const mae = async () => {
        await tab(page, 'set');
        await usoNashi(); // 開いた 時から 嘘の 字も 消す 釦も 無い
      };
      const [hajime, ...hoka] = c.ato ? KUMI_ATO : KUMI;
      const a = await osuZenbu(page, Object.assign({}, c, c.ato ? {} : { mae }), hajime);
      const kekka = a.kekka;
      for (const na of hoka) {
        const p = await context.newPage();
        Object.assign(kekka, (await osuZenbu(p, c, na)).kekka);
        await p.close();
      }
      expect(Object.keys(kekka).length).toBe(15); // 本当に 見た 升
      expect(kekka).toEqual(matsuHyou);
      if (c.ato) return;
      // もう 1回 保存しても 嘘の 字は 出ない → 読める ように なって 開き直すと 元の 設定の まま
      await tab(page, 'set');
      await hozon(page);
      await matsu(page);
      await usoNashi();
      expect(a.S.kaki).toEqual([]);
      a.S.dame = {};
      a.S.block.length = 0;
      await page.reload();
      await matsu(page);
      await tab(page, 'set');
      await expect.poll(() => yakuNa(page)).toBe('乙,甲');
      expect(a.S.DB[T].map((x) => x.roles)).toEqual([ROLES]);
      expect(await zentai(page)).not.toMatch(USO);
      expect(await page.locator('[data-yk-del]').count()).toBe(0);
    }
  );
}

test('読めた 時：口 15 とも 今まで通り 送る（上の 0件が 空振りで ない 証）', async ({
  context,
}) => {
  test.setTimeout(120000);
  const kekka = {};
  const matsuHyou = {};
  for (const n of NA) {
    const k = KUCHI[n];
    const p = await context.newPage();
    const S = await hirakuSouko(p, Object.assign(KIROKU(), { ura: k.ura }));
    S.aketa = {};
    if (k.tab) await tab(p, k.tab);
    await ake(p, S, k);
    await k.osu(p, S);
    await expect
      .poll(() => S.kaki.length)
      .toBeGreaterThanOrEqual(k.okuru.length)
      .catch(() => {});
    await matsu(p);
    kekka[n] = S.kaki.map((x) => x.split(/[? ]/).slice(0, 2).join(' '));
    matsuHyou[n] = k.okuru;
    expect.soft(await errJi(p), n).not.toBe(JI);
    await p.close();
  }
  expect(Object.keys(kekka).length).toBe(15);
  expect(kekka).toEqual(matsuHyou);
});

test('読めない 時に 役割を 足す：訳を 出して 断る', async ({ page }) => {
  await hirakuSouko(page, CASE[500]);
  await tab(page, 'set');
  await page.click('#btnAddRole');
  expect(await errJi(page)).toBe(JI);
});

test('設定の 返りが 空で 締めの 記録は 在る：明細を 止める 訳で「足せ・消せ」と 言わない', async ({
  page,
}) => {
  await hirakuSouko(page, Object.assign(KIROKU(), CASE['空＋締めの 記録だけ 在る']));
  await tab(page, 'set');
  await page.click('#btnAddRole');
  await matsu(page);
  await tab(page, 'emp');
  await tab(page, 'slip');
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(
    /足すか|登録してください|設定に 無い 役割|消してください/
  );
  expect(await page.locator('#err').textContent()).toBe(JI);
});

test('読めた 時の 本当の 残りの 記録：残り物と 出て 消せる', async ({ page }) => {
  const S = await hirakuSouko(page, {});
  S.DB[Y].push({
    rireki_id: 'k-hei',
    company_id: CO,
    yaku: '丙',
    key: 'rate',
    from_date: '2026-03-01',
    value: 0.22,
  });
  await page.reload();
  await matsu(page);
  await tab(page, 'set');
  expect(await page.locator('#roleBody').innerText()).toContain(
    '設定に 無い 役割の 記録です。開き直しても 出る 時だけ 消してください。'
  );
  await page.click('[data-yk-del="k-hei"]');
  await matsu(page);
  expect(S.kaki).toEqual(['DELETE dk_yaku_rireki?rireki_id=eq.k-hei&yaku=eq.丙']);
});

test('新しい 会社（行も 記録も 無い）：既定の 役割が 出て、保存の 中身も 今まで通り', async ({
  page,
}) => {
  const S = await hirakuSouko(page, { yaku: [], settings: [] });
  await tab(page, 'set');
  expect(await yakuNa(page)).toBe('2種,1種');
  expect(await zentai(page)).not.toContain(JI);
  await hozon(page);
  await matsu(page);
  expect(S.kaki.length).toBe(1);
  expect(S.kaki[0]).toContain('POST dk_payroll_settings?on_conflict=company_id ');
  const b = Object.assign({}, S.okuri[0]);
  expect(typeof b.updated_at).toBe('string');
  delete b.updated_at;
  expect(b).toEqual({
    company_id: CO,
    pool_mode: 'others_total',
    deduct_reserve_before_rate: true,
    reserve_pool_rate: 0.05,
    reserve_owner_rate: 0.05,
    period_start_day: 21,
    period_end_mode: 'thirds',
    period_days: 11,
    period_shime: null,
    owner_device_id: '',
    show_car_sales: true,
    roles: { '2種': { rate: 0.35, floor: 1150 }, '1種': { rate: 0.3, floor: 1000 } },
    pay_extra: {
      roles: {},
      wariHi: {},
      kaisu: 0,
      kyori: 0,
      bunpai: 'ritsu',
      kyoriShu: 'jissha',
      kasanAto: false,
      wariMode: 'buai',
      kasane: 'kakeru',
      yakan: null,
    },
  });
  expect(await yakuNa(page)).toBe('2種,1種');
  await tab(page, 'emp');
  await page.click('#btnAddEmp');
  await matsu(page);
  expect(S.kaki.length).toBe(2);
  expect(S.okuri[1]).toEqual({ company_id: CO, name: '新しい人', role: '2種', sort_order: 5 });
});

test('設定を 読んでいる 途中：既定の 役割も「読めませんでした」も 出さない・保存も 送らない', async ({
  page,
}) => {
  const S = await hirakuSouko(page, {});
  let ok;
  S.matte = { [T]: new Promise((r) => (ok = r)) };
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(500);
  await tab(page, 'set');
  await page.waitForTimeout(150);
  expect(await zentai(page)).not.toContain(JI);
  expect(await yakuNa(page)).toBe('');
  await hozon(page);
  await page.waitForTimeout(200);
  expect(S.kaki).toEqual([]);
  ok();
  await matsu(page);
  await tab(page, 'set');
  await expect.poll(() => yakuNa(page)).toBe('乙,甲');
});

test('本人の 画面（設定の 行が 無い）：本人の 画面の 字の まま', async ({ page }) => {
  const ym = new Date().toLocaleDateString('sv-SE').slice(0, 8);
  const workHours = Array.from({ length: 28 }, (_, i) => ({
    company_id: 'c1',
    employee_id: 'e1',
    device_id: 'd1',
    work_date: ym + String(i + 1).padStart(2, '0'),
    hours: 5,
  }));
  await HONNIN.hiraku(page, null, null, true, { role: '丙' }, { settings: [], workHours });
  await expect(page.locator('body')).toContainText('役割の 決まりが 無くて');
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(JI);
});
