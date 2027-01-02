// tests/e2e/jimusho-ryokinhyou.spec.js
// ★★事務所の 料金表画面★★ 2026-08-31（別件③ 2026-08-30 積み分）
//
//   ★なぜ 要るか★
//     実測（2026-08-30）… 事務所側に 料金表の 画面は ★0箇所★だった。
//     料金を 変える 手が ★運転する人の 端末だけ★＝★置き場が 間違っていた★。
//
//   ★ここで 見る事（★字を 読むだけに しない★）★
//     ①倉庫の 値が ★入れる所に 出ている★
//     ②★お金の 計算を この画面に 書き写していない★
//       （見本表は ★まだ 付けていません★＝ meter.js を 事務所に 出すのは 禁止・
//         写すのも 禁止。正しい 直し方は 計算を 別ファイルに 出す事＝司さん待ち）
//     ③★★保存しても 触っていない 設定が 消えない★★
//       ＝割増・段階・待ち が 入った 料金表で「最初の料金」だけ 変えて 保存し、
//         ★実際に 出て行った 中身★を 捕まえて 中を 見る。
//       （これが 一番 危ない所。事務所で 保存したら 割増が 消えた、は 起こさない）
//     ④★読めなかった時に「既定です」と 見せない★（人が 上書きしてしまう）
//     ⑤変えていない 時は ★保存を 押せない★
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

test('★① 倉庫の 値が 入れる所に 出る★', async ({ page }) => {
  await login(page);
  await souko(page);
  await hiraku(page);
  const v = await page.evaluate(() => ({
    base: document.getElementById('fBase').value,
    baseM: document.getElementById('fBaseM').value,
    add: document.getElementById('fAdd').value,
    addM: document.getElementById('fAddM').value,
    round: document.getElementById('fRound').value,
  }));
  expect(v, '★倉庫の 値が 出ていません★').toEqual({
    base: '1300',
    baseM: '1000',
    add: '100',
    addM: '420',
    round: '10',
  });
});

test('★★② お金の 計算を 写さず、メーターと 同じ ファイルを 呼ぶ★★', async ({ page }) => {
  await login(page);
  await souko(page);
  await hiraku(page);

  const yomu = await page.evaluate(() =>
    Array.prototype.slice
      .call(document.querySelectorAll('script[src]'))
      .map((e) => e.getAttribute('src'))
  );
  // ★メーターの 中身は 事務所に 出さない★（2026-08-02 の 事故）
  expect(yomu, '★メーターの 中身を 読み込んでいます★').not.toContain('js/meter.js');
  // ★計算は 借りる（写さない）★
  expect(yomu, '★料金の 計算を 読み込んでいません★').toContain('js/fare-calc.js');
  const src = await page.evaluate(() => document.documentElement.innerHTML);
  expect(
    /add_distance_m\s*\)?\s*[*/]/.test(src),
    '★お金の 計算を 書き写しています（2か所に なると ずれます）★'
  ).toBe(false);

  // ★★見本の 金額が 部品と 1円も 違わない★★
  //   ★★行数を 決め打ちに しない★★ 2026-09-04
  //     司さん「料金表ももっと細かく見せろ」で ★7行 → 60行★ に なり、
  //     ★この見張りが 正しく 赤に なった★（直す物が 在る 赤では ない）。
  //   ⇒ 見るのは ★「何行 出たか」では なく「出た 距離の 金額が 部品と 同じか」★
  //     （行数を 書くと ★細かくする たびに 赤★＝見張りが 邪魔に なる）
  const r = await page.evaluate(() => {
    const rows = Array.prototype.slice.call(document.querySelectorAll('#mihon tr'));
    // 1列目の「◯.◯ km」から ★m★ を 取り出す（画面が 出している 距離 そのもの）。「◯ kmを超えた時」＝1m 先
    const m = rows.map((tr) => {
      const ji = tr.children[0].textContent;
      return Math.round(parseFloat(ji) * 1000) + (ji.includes('を超えた時') ? 1 : 0);
    });
    const gamen = rows.map((tr) => tr.children[1].textContent.replace(/[^0-9]/g, ''));
    return { m: m, gamen: gamen, n: rows.length };
  });
  // ★1行も 出ていない＝空で 緑に しない★
  expect(r.n, '★見本の 行が ありません★').toBeGreaterThan(5);
  const buhin = await page.evaluate(
    (arg) => {
      const now = new Date();
      // ★js/fare-calc.js は const 宣言＝window には 付かない★ので 裸の名前で 呼ぶ
      /* global FareCalc */
      return arg.m.map((mm) => String(FareCalc.keisan(mm, arg.cfg, null, new Set(), 0, now)));
    },
    { cfg: SOUKO, m: r.m }
  );
  expect(r.gamen, '★画面の 金額が 部品と 違います★').toEqual(buhin);
  // 基本（1,000m）までと その 先で 額が 違う＝区切りの 行が「超えた時」で 読める（1,001m の 行は 出さない）
  expect(r.m, '★区切りの 1m 先の 行が 無い★').toContain(SOUKO.base_distance_m + 1);
});

test('★★③ 保存しても 触っていない 設定が 1つも 消えない★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page);
  await hiraku(page);

  await page.fill('#fBase', '1500');
  await page.waitForTimeout(150);
  await page.click('#btnSave');
  await page.waitForTimeout(600);

  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  const sent = JSON.parse(hozon[0].body).config;

  expect(sent.base_fare, '★変えた値が 入っていません★').toBe(1500);
  // ★触っていない 物★
  expect(sent.tiersEnabled, '★段階の 設定が 消えました★').toBe(true);
  expect(sent.tiers, '★段階の 中身が 消えました★').toEqual(SOUKO.tiers);
  expect([sent.vehiclesEnabled, 'vehicles' in sent], '★車種の 料金が 残って います★').toEqual([
    false,
    false,
  ]);
  expect(sent.autoSurcharges, '★割増の 設定が 消えました★').toEqual(SOUKO.autoSurcharges);
  expect(sent.wait, '★待ち時間の 設定が 消えました★').toEqual(SOUKO.wait);
});

test('★④ 読めなかった時に「既定です」と 見せない★', async ({ page }) => {
  await login(page);
  await souko(page, { yomenai: true });
  // ★★2026-09-05 料金表は「見るだけ」に なりました★★（司さん
  //   「会社の設定で 料金 触るようにしろや」）
  //   ★決めるのは ?henshu=1★（会社設定 →「料金」チップから 来る 道）
  await page.goto('/ryokinhyou.html?henshu=1');
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => ({
    honbun: getComputedStyle(document.getElementById('honbun')).display,
    msg: document.getElementById('msg').textContent,
  }));
  expect(m.honbun, '★読めていないのに 入力欄を 見せています★').toBe('none');
  expect(m.msg, '★読めなかった事を 言っていません★').toContain('読めませんでした');
});

test('★⑤ 変えていない 時は 保存を 押せない★', async ({ page }) => {
  await login(page);
  await souko(page);
  await hiraku(page);
  expect(
    await page.getAttribute('#btnSave', 'disabled'),
    '★何も 変えていないのに 保存が 押せます★'
  ).not.toBeNull();
  await page.fill('#fAdd', '120');
  await page.waitForTimeout(150);
  expect(
    await page.getAttribute('#btnSave', 'disabled'),
    '★変えたのに 保存が 押せません★'
  ).toBeNull();
});

// ★★⑥⑦ は 指示役の 差し戻し（2026-08-31）で 足した★★
//   ⑥ uid（英数字の 羅列）を 画面にも 倉庫にも 出さない
//      （司さん「訳分からんやつ消せ」と 同じ形。指示役「誰か 分かりません」）
//   ⑦ 日付の 書き方が メーターと 同じ（部品の 1か所 _hiduke を 通す）
//      ★元は この画面が 自分で toLocaleString して「2026/08/20 11:03」★
//      メーター側は 「8月20日 11:03」＝★同じアプリの 中で 2通り★だった。
//      「2つの 札で 別々に 書くと すぐ 食い違う」は ★自分で 部品に 書いた事★を 破っていた。

test('★★⑥ uid を 画面にも 倉庫にも 出さない★★', async ({ page }) => {
  await login(page); // ★証(JWT)は 見張り用の 作り物（uid-mihari）★
  const okutta = await souko(page);
  await hiraku(page);

  // ★★2026-09-08 「最後に 変えた 人」は 画面から 消しました★★（司さん「いらん」）
  //   ★本命は ここ★＝★uid を どこにも 出さない★（画面にも 倉庫にも）
  //   ⇒ 画面ぜんぶを 見て uid が 1つも 出ていない事を 見る。
  // ★★textContent は script の 中まで 数える★★ 2026-09-08（実測）
  //   説明（コメント）に 書いた 字を 拾って ★偽の 赤★に なりました。
  //   ⇒ ★innerText（お客さんに 見える 字だけ）★で 見る。
  const moji = await page.innerText('body');
  expect(moji.indexOf('uid-mihari'), '★画面に uid が そのまま 出ています★').toBe(-1);
  expect(moji.indexOf('最後に変えた人'), '★消したはずの 字が 出ています★').toBe(-1);
  expect(moji.indexOf('最後に 変えた 人'), '★消したはずの 字が 出ています★').toBe(-1);

  await page.fill('#fBase', '1500');
  await page.waitForTimeout(150);
  await page.click('#btnSave');
  await page.waitForTimeout(600);
  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  const dare = JSON.parse(hozon[0].body).updated_by;
  if (dare != null) {
    // ★裸の uid を 倉庫に 残さない★（メール か 'jimusho:' 付き の どちらか）
    expect(
      String(dare).indexOf('jimusho:') === 0 || String(dare).indexOf('@') > 0,
      '★倉庫に 裸の uid を 書いています（' + dare + '）★'
    ).toBe(true);
  }
});

test('★★⑦ 日付の 書き方は 部品の 1か所★★', async ({ page }) => {
  await login(page);
  await souko(page);
  await hiraku(page);
  // ★★2026-09-08「最後に 変えた 人」を 画面から 消しました★★（司さん「いらん」）
  //   ⇒ 画面の 1行では 見られなく なった。
  //   ★でも 守りたい 決まりは 生きています★＝メーター側は まだ 出す ので
  //     ★日付の 書き方は 部品（FareConfigStore.fudaKaeta）の 1か所★。
  //   ⇒ ★部品そのもの★を 見る。
  const buhin = await page.evaluate(() =>
    window.FareConfigStore.fudaKaeta(
      { updated_at: '2026-08-20T02:03:04.000Z', updated_by: 'jimusho:uid-mihari' },
      null
    )
  );
  // eslint-disable-next-line no-console
  console.log('★部品が 作る 1行★ ' + buhin);
  expect(/[0-9]+月[0-9]+日/.test(buhin), '★日本語の 日付に なっていません★').toBe(true);
  expect(buhin.indexOf('/'), '★機械の 書き方（2026/08/20）です★').toBe(-1);
  expect(buhin.indexOf('uid-mihari'), '★uid を そのまま 出しています★').toBe(-1);
  // ★画面は もう 出しません★（司さん「いらん」）
  // ★★textContent は script の 中まで 数える★★ 2026-09-08（実測）
  //   説明（コメント）に 書いた 字を 拾って ★偽の 赤★に なりました。
  //   ⇒ ★innerText（お客さんに 見える 字だけ）★で 見る。
  const moji = await page.innerText('body');
  expect(moji.indexOf(buhin), '★消したはずの 1行が 画面に 出ています★').toBe(-1);
});

// ★★⑧⑨ は 司さんの 2026-09-01「事務所からだけにしたんやないんか」で 足した★★
//   ★料金表(倉庫)の 中身を 事務所で 全部 直せる★事を 見ます。
//   （追加料金・値引きは ★料金表では なく 端末ごとの localStorage★なので ここには 出ません）

test('★★⑧ 料金表の 中身が 全部 事務所で 直せる★★', async ({ page }) => {
  await login(page);
  await souko(page);
  await hiraku(page);
  const aru = await page.evaluate(() => {
    const m = (s) => !!document.querySelector(s);
    return {
      tiers: m('#fTiersOn') && m('#btnTierAdd'),
      sur: m('#surList') && m('#btnSurAdd'),
      auto: m('#fNightOn') && m('#fWeekOn') && m('#fWinOn'),
      wait: m('#fWaitOn') && m('#fWaitFree') && m('#fWaitRate'),
      minmax: m('#fMin') && m('#fMax'),
    };
  });
  Object.keys(aru).forEach((k) => {
    expect(aru[k], '★' + k + ' を 事務所で 直せません★').toBe(true);
  });

  // ★倉庫の 中身が 画面に 出ている★（作り話の 既定を 出していない）
  const v = await page.evaluate(() => ({
    night: document.getElementById('fNightRate').value,
    waitFree: document.getElementById('fWaitFree').value,
    tiers: document.querySelectorAll('#tiersList .kumi').length,
    veh: document.querySelectorAll('#fVehOn, #vehList, #btnVehAdd, #shashuSel').length,
    vehJi: document.getElementById('honbun').innerText.includes('車種'),
  }));
  expect(v.night, '★深夜の 倍率が 倉庫の 値では ありません★').toBe('1.25');
  expect(v.waitFree, '★待ちの 無料分が 倉庫の 値では ありません★').toBe('3');
  expect(v.tiers, '★段階が 出ていません★').toBe(1);
  expect([v.veh, v.vehJi], '★消した 車種の 欄が 出て います★').toEqual([0, false]);
});

// ★車種の 料金は 消した（SHASHU・2027-01-02）★ 前の 記録に 在っても 戻した 物には 入らない
test('★★⑧b 前の料金に戻す＝前の 記録の 車種は 送らない・画面は 落ちない★★', async ({ page }) => {
  const ayamari = [];
  page.on('pageerror', (e) => ayamari.push(String(e)));
  await login(page);
  const okutta = await souko(page);
  await page.route('**/dk_fare_config_history?select=before_config*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ before_config: { ...SOUKO, base_fare: 1200 } }]),
    })
  );
  await hiraku(page);
  const hontai = () => okutta.filter((o) => /\/dk_fare_config\?/.test(o.url));
  page.on('dialog', (d) => d.accept());
  await page.click('#btnUndo');
  await expect.poll(() => hontai().length, { message: '★戻りません★' }).toBe(1);
  const sent = JSON.parse(hontai()[0].body).config;
  expect([sent.base_fare, sent.vehiclesEnabled, 'vehicles' in sent]).toEqual([1200, false, false]);
  await expect(page.locator('#err')).toBeEmpty();
  expect(ayamari, '★画面の 誤りが 出ました★').toEqual([]);
});

test('★★⑨ 割増を 直して 保存すると その通り 送られる（他は 消えない）★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page);
  await hiraku(page);

  await page.fill('#fNightRate', '1.5');
  await page.fill('#fWaitRate', '150');
  await page.waitForTimeout(200);
  await page.click('#btnSave');
  await page.waitForTimeout(600);

  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  const sent = JSON.parse(hozon[0].body).config;
  expect(sent.autoSurcharges.night.rate, '★深夜の 倍率が 送られていません★').toBe(1.5);
  expect(sent.wait.ratePerMin, '★待ちの 単価が 送られていません★').toBe(150);
  // ★触っていない 物は そのまま★
  expect(sent.tiers, '★段階が 消えました★').toEqual(SOUKO.tiers);
  expect('vehicles' in sent, '★車種の 料金が 残って います★').toBe(false);
  expect(sent.base_fare, '★基本の 料金が 変わりました★').toBe(SOUKO.base_fare);
});

// ★★⑩ 土日・冬を 決める 日を 会社が 選べる（既定は 業務を 始めた 日）★★ 2026-10-08
//   司さん「デフォルトはそれでええけど会社で決めさせろや」
//   ★わざと壊して 赤（2026-10-08 実測）★ atsumeru の hiNoKijun を 書く 行を 外す ⇒ ★赤★
test('★★⑩ 土日・冬を 決める 日を 選んで 保存すると その通り 送られる★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page);
  await hiraku(page);
  await expect(page.locator('#fHiKijun'), '★既定が 業務を 始めた 日で ない★').toHaveValue('hajime');
  await page.selectOption('#fHiKijun', 'hashitta');
  await page.waitForTimeout(200);
  await page.click('#btnSave');
  await page.waitForTimeout(600);
  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  const sent = JSON.parse(hozon[0].body).config;
  expect(sent.autoSurcharges.hiNoKijun, '★選んだ 日の 決め方が 送られていません★').toBe('hashitta');
  expect(sent.autoSurcharges.night, '★深夜の 設定が 変わりました★').toEqual(
    SOUKO.autoSurcharges.night
  );
});

// ★★⑪ 期間の 割増を 好きなだけ 足して 保存できる・日付が 変なら 保存できない★★ 2026-10-08
//   司さん「冬だけやなかろがGWとかもあるし、そこは自由にカスタムできるようにしとけや」
//   ★わざと壊して 赤（2026-10-08 実測）★ 日付の 確かめを 外す ⇒ ★赤★（変な 日付で 保存が 押せる）
test('★★⑪ 期間の 割増（GW）を 足して 保存すると 送られる・日付が 変なら 押せない★★', async ({
  page,
}) => {
  await login(page);
  const okutta = await souko(page);
  await hiraku(page);
  await page.click('#btnKikanAdd');
  const ins = page.locator('#kikanList input');
  // 足した 直後は 言わない・日付が 空の まま 保存を 押したら「入れてください」で 送らない（2027-01-02）
  await expect(page.locator('#err')).toBeHidden();
  await page.click('#btnSave');
  await expect(page.locator('#err')).toHaveText('期間「期間1」の日付を入れてください');
  expect(okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0).length).toBe(0);
  // 片方だけ 入れたら 形の 字・保存は 押せない
  await ins.nth(0).fill('GW');
  await ins.nth(1).fill('4/29');
  await expect(page.locator('#err')).toContainText('始めと終わりを同じ形で入れてください');
  await expect(page.locator('#btnSave')).toBeDisabled();
  await ins.nth(1).fill('4/32');
  await ins.nth(2).fill('05-05');
  await ins.nth(3).fill('1.2');
  await page.waitForTimeout(200);
  await expect(page.locator('#btnSave'), '★変な 日付で 保存が 押せます★').toBeDisabled();
  await ins.nth(1).fill('4/29');
  await page.waitForTimeout(200);
  await page.click('#btnSave');
  await page.waitForTimeout(600);
  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  const k = JSON.parse(hozon[0].body).config.autoSurcharges.kikan;
  expect(k && k.length, '★期間が 送られていません★').toBe(1);
  expect({ name: k[0].name, from: k[0].from, to: k[0].to, rate: k[0].rate }).toEqual({
    name: 'GW',
    from: '04-29',
    to: '05-05',
    rate: 1.2,
  });
});

// ★★⑫ 重なった 時の 掛け方を 選んで 保存すると 送られる（既定は 項目 無し）★★ 2026-10-08
//   司さん「ユーザーが自由にカスタムできるようにしろや」
//   ★わざと壊して 赤（2026-10-08 実測）★ atsumeru の kasanari を 書く 行を 外す ⇒ ★赤★
// ★冬の 日付（A4・2027-01-01）★ 定め＝「12/15」は 黙って 1/1〜3/15 だけに 掛かっていた
const fuyuNoSouko = (enabled, from) => {
  const c = JSON.parse(JSON.stringify(SOUKO));
  c.autoSurcharges.winter = { enabled, from, to: '03-15', rate: 1.1 };
  return c;
};
const FUYU_JI = '冬の日付は、12/15 のように';
test('★★⑮ 冬の 日付が 変なら 保存を 押せない・直せば その通り 送られる★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page, { config: fuyuNoSouko(false, '12-15') });
  await hiraku(page);
  await page.locator('#fWinOn').check();
  for (const dame of ['13/15', '12', '']) {
    await page.fill('#fWinFrom', dame);
    await page.waitForTimeout(200);
    await expect(page.locator('#btnSave'), '★変な 冬の 日付で 押せます★').toBeDisabled();
    await expect(page.locator('#err')).toContainText(FUYU_JI);
  }
  // 切っても 空は 止まる（KARA 2027-01-02＝空を 黙って 12/15 に しない）。字が 在れば 切の 日付は 問わない
  await page.locator('#fWinOn').uncheck();
  await expect(page.locator('#btnSave')).toBeDisabled();
  await expect(page.locator('#err')).toContainText('冬の「から」を入れてください');
  await page.fill('#fWinFrom', '12');
  await page.selectOption('#fHiKijun', 'hashitta');
  await page.waitForTimeout(200);
  await expect(page.locator('#btnSave'), '★冬を 切っても 押せません★').toBeEnabled();
  await page.locator('#fWinOn').check();
  await page.fill('#fWinFrom', '１２／１５');
  await page.waitForTimeout(200);
  await page.click('#btnSave');
  await page.waitForTimeout(600);
  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  const w = JSON.parse(hozon[0].body).config.autoSurcharges.winter;
  expect({ on: w.enabled, from: w.from, to: w.to }).toEqual({
    on: true,
    from: '12-15',
    to: '03-15',
  });
});
for (const mae of ['12/15', ' 12-15']) {
  test(`★★⑮b 倉庫の 冬が「${mae}」なら 開いた 時に 赤い字・直せば 保存できる★★`, async ({
    page,
  }) => {
    await login(page);
    await souko(page, { config: fuyuNoSouko(true, mae) });
    await hiraku(page);
    await expect(page.locator('#err')).toContainText(FUYU_JI);
    await expect(page.locator('#fWinFrom'), '★効かない 日付が 正しく 見えます★').toHaveValue('');
    await page.fill('#fWinFrom', '12-15');
    await page.waitForTimeout(200);
    await expect(page.locator('#btnSave'), '★直しても 押せません★').toBeEnabled();
  });
}
test('★★⑯ 前の料金に戻す＝前の 冬の 日付が 変なら 書かずに 赤い字・正しければ 戻る★★', async ({
  page,
}) => {
  await login(page);
  const okutta = await souko(page);
  let mae = fuyuNoSouko(true, '12/15');
  await page.route('**/dk_fare_config_history?select=before_config*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ before_config: mae }]),
    })
  );
  await hiraku(page);
  const hontai = () => okutta.filter((o) => /\/dk_fare_config\?/.test(o.url)).length;
  page.on('dialog', (d) => d.accept());
  await page.click('#btnUndo');
  await expect(page.locator('#err')).toContainText('戻せませんでした。' + FUYU_JI);
  expect(hontai(), '★変な 日付を 書き戻しました★').toBe(0);
  mae = fuyuNoSouko(true, '12-15');
  await page.click('#btnUndo');
  await expect.poll(hontai, { message: '★正しい 前に 戻りません★' }).toBe(1);
});
// ★倍率＝0より 大きい 数だけ 保存できる・1未満（割引）も そのまま 送る★ 2027-01-01
const BAI_JI = '倍率は、0より大きい数で入れてください';
const teNoSouko = (rate) => {
  const c = fuyuNoSouko(false, '12-15');
  c.surcharges = [{ id: 'te1', name: '割引', rate }];
  return c;
};
const honbun = (o) => o.filter((x) => x.body && x.body.indexOf('"config"') >= 0);
const teNoRan = (page) => page.locator('#surList input[type="number"]');
test('★★⑰ 手で押す割増を 0.9 に して 保存＝0.9 の まま 送る★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page, { config: teNoSouko(1.2) });
  await hiraku(page);
  await teNoRan(page).fill('0.9');
  await page.waitForTimeout(200);
  await page.click('#btnSave');
  await expect.poll(() => honbun(okutta).length).toBeGreaterThan(0);
  expect(JSON.parse(honbun(okutta)[0].body).config.surcharges[0].rate).toBe(0.9);
});
for (const v of ['', '0', '-1']) {
  test(`★★⑰b 手で押す割増が「${v}」なら 赤い字で 保存させない★★`, async ({ page }) => {
    await login(page);
    const okutta = await souko(page, { config: teNoSouko(1.2) });
    await hiraku(page);
    await teNoRan(page).fill(v);
    await expect(page.locator('#err')).toContainText('運転手が押して付ける割増の' + BAI_JI);
    await expect(page.locator('#btnSave')).toBeDisabled();
    expect(honbun(okutta).length).toBe(0);
  });
}
test('★★⑰c 土日を 入に して 倍率が 空なら 保存させない★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page, { config: teNoSouko(1.2) });
  await hiraku(page);
  await page.locator('#fWeekOn').check();
  await page.fill('#fWeekRate', '');
  await expect(page.locator('#err')).toContainText('土日の' + BAI_JI);
  await expect(page.locator('#btnSave')).toBeDisabled();
  expect(honbun(okutta).length).toBe(0);
});
test('★★⑰d 前の料金に戻す＝前の 倍率が 0なら 書かずに 赤い字★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page);
  await page.route('**/dk_fare_config_history?select=before_config*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ before_config: teNoSouko(0) }]),
    })
  );
  await hiraku(page);
  page.on('dialog', (d) => d.accept());
  await page.click('#btnUndo');
  await expect(page.locator('#err')).toContainText(
    '戻せませんでした。運転手が押して付ける割増の' + BAI_JI
  );
  expect(okutta.filter((o) => /\/dk_fare_config\?/.test(o.url)).length).toBe(0);
});
test('★★⑫ 重なった 時の 掛け方を 選んで 保存すると その通り 送られる★★', async ({ page }) => {
  await login(page);
  const okutta = await souko(page);
  await hiraku(page);
  await expect(page.locator('#fKasanari'), '★既定が 掛け合わせる で ない★').toHaveValue('kakeru');
  await page.selectOption('#fKasanari', 'ookii');
  await page.waitForTimeout(200);
  await page.click('#btnSave');
  await page.waitForTimeout(600);
  const hozon = okutta.filter((o) => o.body && o.body.indexOf('"config"') >= 0);
  expect(hozon.length, '★保存が 送られていません★').toBeGreaterThan(0);
  expect(JSON.parse(hozon[0].body).config.autoSurcharges.kasanari).toBe('ookii');
});

// ★★⑬ 会社が 打った 期間の 名前・日付は「今の 料金」の 表で 字の まま（動かない・崩れない）★★ 2026-10-08 対立役
//   ★わざと壊して 赤（2026-10-08 実測）★ imaKami の esc を 外す ⇒ ★赤★（img が 動く）
test('★★⑬ 期間の 名前に タグを 入れても 表で 動かない★★', async ({ page }) => {
  await login(page);
  const c = JSON.parse(JSON.stringify(SOUKO));
  c.autoSurcharges.kikan = [
    {
      id: 'k1',
      name: '<img src=x onerror="window.__xss=1">GW',
      from: '04-29',
      to: '05-05',
      rate: 1.2,
    },
  ];
  await souko(page, { config: c });
  await page.goto('/ryokinhyou.html');
  await expect(page.locator('#imaBody')).toContainText('GW', { timeout: 15000 });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({
    xss: window.__xss || 0,
    img: document.querySelectorAll('#imaBody img').length,
    ji: document.getElementById('imaBody').textContent,
  }));
  expect(r.xss, '★名前の 字が 動いた★').toBe(0);
  expect(r.img, '★名前が タグとして 入った★').toBe(0);
  expect(r.ji).toContain('<img');
});

// ★★⑭ 電話の 幅で 選ぶ 欄が はみ出さない・字が 箱に 入る・16px★★ 2026-11-04
//   前は #fHiKijun が 一番 長い 字の 幅（368px）まで 広がり、390px で 頁が 399px に なって
//   下の 帯の「会社設定」が 画面の 外へ 押し出されていた（字も 13px＝iOS が 画面を 勝手に 寄せる）。
//   ★字の 切れも 見る★＝幅を 100% に しただけでは 長い 字が 箱の 中で 切れる（360px で「⇒ 1.65倍」が 読めなかった）
//   ★わざと壊して 赤（2026-11-04 実測）★ .row select の 決まりを 外す ⇒ 赤／option の 字を 前の 長い 字に 戻す ⇒ 赤
//   ★電話の 形（isMobile）で 回す★ 2026-11-04（本番前 taiketsu の 注）
//     机の 形（Desktop Chrome）では 頁が 広がっても 位置固定の 帯は 画面の 幅に 留まり、
//     「帯の ボタンが 外へ 出る」確かめが 直す前でも 緑だった。電話の 形では 帯ごと 399px まで 押し出される。
for (const w of [360, 390]) {
  test.describe(`⑭ ${w}px（電話の 形）`, () => {
    test.use({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true });
    test(`★★⑭ ${w}px で 選ぶ 欄が はみ出さず 字が 箱に 入る（16px）★★`, async ({ page }) => {
      await login(page);
      await souko(page);
      await hiraku(page);
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const cv = document.createElement('canvas').getContext('2d');
        const sels = ['fHiKijun', 'fKasanari'].map((id) => {
          const el = document.getElementById(id);
          const cs = getComputedStyle(el);
          cv.font = cs.fontSize + ' ' + cs.fontFamily;
          // 矢印の 分 24px を 引いた 中の 幅
          const naka =
            el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 24;
          const kireru = [...el.options]
            .map((o) => ({ ji: o.text.trim(), w: Math.ceil(cv.measureText(o.text.trim()).width) }))
            .filter((x) => x.w > naka)
            .map((x) => x.ji + ' ' + x.w + '>' + Math.floor(naka));
          return {
            id,
            px: parseFloat(cs.fontSize),
            migi: Math.round(el.getBoundingClientRect().right),
            kireru,
          };
        });
        const foot = [...document.querySelectorAll('.dk-foot-i')].filter((x) => x.offsetParent);
        const footMigi = foot.length
          ? Math.max(...foot.map((x) => x.getBoundingClientRect().right))
          : -1;
        return {
          vw,
          sw: document.documentElement.scrollWidth,
          sels,
          nFoot: foot.length,
          footMigi: Math.round(footMigi),
        };
      });
      expect(r.sw, '★頁が 横に はみ出して います★').toBeLessThanOrEqual(r.vw);
      for (const s of r.sels) {
        expect(s.migi, `★${s.id} が 画面の 右へ 出て います★`).toBeLessThanOrEqual(r.vw);
        expect(s.px, `★${s.id} の 字が 16px 未満（iOS が 画面を 寄せる）★`).toBeGreaterThanOrEqual(
          16
        );
        expect(s.kireru, `★${s.id} の 字が 箱の 中で 切れます★`).toEqual([]);
      }
      expect(r.nFoot, '★下の 帯が 出て いません★').toBeGreaterThan(0);
      expect(
        r.footMigi,
        '★下の 帯の ボタンが 画面の 外へ 押し出されて います★'
      ).toBeLessThanOrEqual(r.vw);
    });
  });
}
