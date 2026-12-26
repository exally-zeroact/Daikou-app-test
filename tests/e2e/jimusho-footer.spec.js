// ============================================================
// ★★事務所の 下の 帯（各ページへ 飛ぶ）★★ 2026-09-04（司さん）
//
//   ★司さんの言葉★
//     「★この事務所だけ 他の アプリと 違う 型式なんを 同じに しろや★」
//     「★フッター 作って 各ページに 飛ぶようにしろ★」「★分かりにくいって 前から いやろが★」
//
//   ★実測（直す前）★
//     ・下の 帯 … ★5枚とも 0個★（飲み屋 Castally には 在る）
//     ・行き先が ★画面ごとに バラバラ★
//         dashboard … ★どこへも 行けない（行き止まり）★
//         kyuryo/uriage/shukei … それぞれ 3か所（中身が 違う）
//     ・料金表へ 入る 口 … ★1枚からも 無い★
//     ・今 どこに 居るかの 印 … ★無い★
//
//   ★★わざと壊して 赤に なる事を 見た（2026-09-04 実測）★★
//     ①下の 帯の 読み込みを 1枚から 外す … ★赤★
//     ②今の 画面の 印（on）を 付けない … ★赤★
//     ③行き先を 1つ 減らす ………………… ★赤★
//     戻した後 … ★緑★
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

// 12-22 dashboard.html の頭は「開いて まだ どの 画面も 見て いない」時は 入力へ 移す（開き方を 問わない）。
//   ここの 試験は 会社設定 そのものを 見る＝先に「開いた 印」を 付けて から 開く（動きは 削らない）。
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    try {
      sessionStorage.setItem('dk_jimusho_hiraita', '1');
    } catch (_) {
      /* 保存が 使えない 時は dashboard も 移さない */
    }
  });
});
const FIX = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'kyuryo-real.json'), 'utf8')
);

// ★ログイン済みに する★（他の 試験と 同じ 形）
function tsukuru() {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: FIX.settings[0].company_id, name: '見張り用' };
  return (
    moto +
    ';(function(){var F=' +
    JSON.stringify(FIX) +
    ';var co=' +
    JSON.stringify(co) +
    ';' +
    'function rows(p){ if(p.indexOf("dk_employees")===0)return F.emps||[]; if(p.indexOf("dk_device_labels")===0)return F.labels||[];' +
    ' if(p.indexOf("dk_payroll_settings")===0)return F.settings||[]; if(p.indexOf("dk_shifts")===0)return F.shifts||[];' +
    ' if(p.indexOf("dk_shift_edits")===0)return F.edits||[]; if(p.indexOf("dk_work_hours")===0)return F.workHours||[];' +
    ' if(p.indexOf("dk_manual_days")===0)return F.manualDays||[]; return [];}' +
    'var S=window.DKSession;S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    'S.rest=function(s,p,o){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}});return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();'
  );
}

async function hairu(page) {
  // ★★外（本番の 倉庫）へ 出さない★★ 2026-09-06
  //   ★これは「赤を 緑に する 直し」では ありません★
  //   ★試験が 本番の 倉庫を 叩いていたのを 止めます★
  //   ★実測（2026-09-06）★
  //     dashboard.html:808 が SB_URL + '/auth/v1/user' を 直に 叩きます。
  //     ★手元（外へ 出られる）★ … 本番の supabase が ★403★
  //        ⇒ dashboard.html:1344 `if (!u || !u.id) return goLogin();`
  //        ⇒ ★login.html へ 飛ぶ★ ⇒ 帯を 見る前に 終わる（15秒 時間切れ）
  //     ★CI（外へ 出られない）★ … fetch が 落ちる ⇒ catch の 側 ⇒ 飛ばない ⇒ 緑
  //   ⇒★★手元の 赤も CI の 緑も、どちらも 中身を 見ていませんでした★★
  //   ⇒★手元でも CI でも ★同じ 道★ を 通す★
  await page.route('**/auth/v1/**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'u1', email: 'mihari@example.com' }),
    })
  );

  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(),
    })
  );
}

const GAMEN = [
  { f: 'dashboard.html', na: '会社設定' },
  { f: 'kyuryo.html', na: '給料' },
  { f: 'uriage.html', na: '売上表' },
  // ★★入力（フッターに 1枚）★★ 2026-09-07（司さん「フッターに作れってこやろがぼけ」）
  { f: 'nyuryoku.html', na: '入力' },
  { f: 'shukei.html', na: '月次集計' },
  // ★★2026-09-08 料金表の 札は 消しました★★（司さん「料金表タブは消して」）
  //   ⇒ 会社設定 →「料金」の 中に ★窓★で 出す。
  //   画面は 残る ので ★帯は 出る（札は 無い）★ … 下の 別の 試験で 見ます。
];
// ★並びは 司さんの 決め★ 2026-09-05「月と給料 入れ替えて」
// ★★2026-09-07 に 1つ 増えた★★（司さん「フッターに作れってこやろがぼけ」）
//   毎日 打つ 物（電子決済・高速代・橋代…）を 入れる 1枚。
const SAKI = ['月次集計', '売上表', '入力', '給料', '会社設定'];

for (const g of GAMEN) {
  test('★下の 帯（' + g.f + '）★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await hairu(page);
    await hairu(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/' + g.f, { waitUntil: 'domcontentloaded' });
    await page.locator('#dkFooter').waitFor({ state: 'visible', timeout: 15000 });
    const r = await page.evaluate(() => {
      const n = document.getElementById('dkFooter');
      const b = n.getBoundingClientRect();
      const cs = getComputedStyle(n);
      const items = [...n.querySelectorAll('[data-dkgo]')].map((x) => ({
        go: x.getAttribute('data-dkgo'),
        // ★字は 名前だけで 比べる★（印は 線の SVG＝字を 持たない）
        ji: (x.querySelector('.dk-foot-lb') || {}).textContent || '',
        on: x.classList.contains('on'),
        w: Math.round(x.getBoundingClientRect().width),
      }));
      // ★下に 貼り付いているか★
      return {
        kotei: cs.position,
        shita: Math.round(window.innerHeight - b.bottom),
        hamidashi: b.right > window.innerWidth + 1,
        items: items,
        // ★本文が 帯に 隠れていないか★
        aki: parseInt(getComputedStyle(document.body).paddingBottom, 10) || 0,
        takasa: Math.round(b.height),
      };
    });
    console.log('★' + g.f + '★ ' + JSON.stringify(r));
    console.log('★落ち★ ' + err.length + '件');
    expect(r.kotei, '★下に 貼り付いていません★').toBe('fixed');
    expect(r.shita, '★下に ぴったり 付いていません★').toBeLessThanOrEqual(1);
    expect(r.hamidashi, '★横に はみ出しています★').toBe(false);
    // ★行き先は 5つ・どの画面でも 同じ★
    expect(
      r.items.map((x) => x.ji),
      '★行き先が 画面ごとに 違います★'
    ).toEqual(SAKI);
    // ★今 居る 画面に 印が 付いている★（1つだけ）
    const on = r.items.filter((x) => x.on);
    expect(on.length, '★今 どこに 居るかの 印が 1つでは ありません★').toBe(1);
    expect(on[0].go, '★印が 別の 画面に 付いています★').toBe(g.f);
    expect(on[0].ji, '★印の 字が 違います★').toBe(g.na);
    // ★本文が 帯に 隠れない★
    expect(r.aki, '★下の 空きが 足りません（帯に 隠れます）★').toBeGreaterThanOrEqual(r.takasa);
    expect(err, '★画面が 落ちました★').toEqual([]);
    await page.screenshot({
      path:
        'C:/Users/zeroa/dk-tokei-2026-09-02/tokei/shot-foot-' + g.f.replace('.html', '') + '.png',
    });
  });
}

// ★★見た目は 司さんが 選んだ 案1★★ 2026-12-26
//   帯＝線の 印（絵文字に 戻さない）・字 11.5px・選んだ 所 #0a5fd0／チップ＝薄い 地の 上で 選んだ 所だけ 白い 札
//   どの 幅でも 字を 切らない・横に 出さない・押す所 44。紙には 出さない。
//   ★直す 前の js では 赤に なる事を 見た★（印が 絵文字・チップの 最小幅 43）
test('★帯と チップは 案1の 見た目・280〜440 と 横向きで 切れない★', async ({ page }) => {
  await hairu(page);
  await page.goto('/dashboard.html?p=kaisha', { waitUntil: 'domcontentloaded' });
  await page.locator('#dkChipRow').waitFor({ state: 'visible', timeout: 15000 });
  for (const [w, h] of [
    [280, 653],
    [320, 568],
    [375, 667],
    [390, 844],
    [440, 956],
    [667, 375],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const dame = [];
      const W = document.documentElement.clientWidth;
      const miru = (b, ji) => {
        const g = document.createRange();
        g.selectNodeContents(ji);
        const t = g.getBoundingClientRect();
        const q = b.getBoundingClientRect();
        const na = b.textContent.trim();
        const osu = Math.max(q.height, parseFloat(getComputedStyle(b, '::after').height) || 0);
        if (t.left < q.left - 0.5 || t.right > q.right + 0.5) dame.push(na + ' 字が 切れる');
        if (q.left < -0.5 || q.right > W + 0.5) dame.push(na + ' 横に 出る');
        if (q.width < 44 || osu < 44) dame.push(na + ' 押す所 ' + q.width + 'x' + osu);
      };
      const obi = [...document.querySelectorAll('#dkFooter button')];
      const chip = [...document.querySelectorAll('#dkChipRow button')];
      obi.forEach((b) => miru(b, b.querySelector('.dk-foot-lb')));
      chip.forEach((b) => miru(b, b));
      const iro = (s) => getComputedStyle(document.querySelector(s));
      return {
        dame,
        n: [obi.length, chip.length],
        sen: obi.filter((b) => b.querySelector('svg[aria-hidden="true"] path')).length,
        emoji: obi.filter((b) => /\p{Extended_Pictographic}/u.test(b.textContent)).length,
        ji: iro('.dk-foot-lb').fontSize,
        obiOn: iro('.dk-foot-i.on').color,
        chipOn: [iro('.dk-chip.on').color, iro('.dk-chip.on').backgroundColor],
        ji2: iro('#dkChipRow').backgroundColor,
      };
    });
    expect(r, '★' + w + 'x' + h + '★').toEqual({
      dame: [],
      n: [5, 5],
      sen: 5,
      emoji: 0,
      ji: '11.5px',
      obiOn: 'rgb(10, 95, 208)',
      chipOn: ['rgb(10, 95, 208)', 'rgb(255, 255, 255)'],
      ji2: 'rgb(237, 241, 246)',
    });
  }
  await page.emulateMedia({ media: 'print' });
  expect(await page.locator('#dkFooter').isVisible(), '★紙に 帯が 出る★').toBe(false);
  expect(await page.locator('#dkChipRow').isVisible(), '★紙に チップが 出る★').toBe(false);
});

test('★押すと その 画面へ 行く★', async ({ page }) => {
  await hairu(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/kyuryo.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#dkFooter').waitFor({ state: 'visible', timeout: 15000 });
  // ★★2026-09-08 料金表の 札は 消しました★★（司さん「料金表タブは消して」）
  //   ⇒ ここでは ★入力★へ 行けるかを 見ます（毎日 押す 所）。
  await page.locator('[data-dkgo="nyuryoku.html"]').click();
  await page.waitForURL('**/nyuryoku.html', { timeout: 15000 });
  // eslint-disable-next-line no-console
  console.log('★行った先★ ' + new URL(page.url()).pathname);
  expect(new URL(page.url()).pathname, '★入力へ 行けません★').toContain('nyuryoku.html');
  await page.locator('#dkFooter').waitFor({ state: 'visible', timeout: 15000 });
  const on = await page.evaluate(() =>
    document.querySelector('#dkFooter .on').getAttribute('data-dkgo')
  );
  expect(on, '★行った先で 印が 付いていません★').toBe('nyuryoku.html');
});

// ★★料金は 会社設定の チップから 料金の 決める 画面へ（窓は やめた）★★ 2026-11-04
//   ★司さん★「赤丸の所のボタン 訳分からん仕組み」「ボタン押してからの動きに統一感ないし」
//   ★前★ 2026-09-08 から 会社設定 →「料金」の 中の 窓（iframe）＝窓の 中に テストの 帯が もう1本・押すと 窓の 外ごと 移る 別の 動き
//   ★今★ 5つの チップと 同じ 動き＝料金の 画面へ 移り、チップの 列が 残って「料金」が 光る・帯は「会社設定」が 光る
test('★料金は チップから 料金の 画面へ（列が 残り 料金が 光る）★', async ({ page }) => {
  await hairu(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard.html', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-dkchip="ryokin"]').waitFor({ state: 'visible', timeout: 15000 });
  expect(await page.locator('#ryokinMado').count(), '★料金の 窓が 残っています★').toBe(0);
  await page.locator('[data-dkchip="ryokin"]').click();
  await page.waitForURL(/ryokinhyou\.html\?henshu=1$/, { timeout: 15000 });
  await page.locator('[data-dkchip="ryokin"]').waitFor({ state: 'visible', timeout: 15000 });
  const r = await page.evaluate(() => ({
    on: [...document.querySelectorAll('[data-dkchip].on')].map((b) => b.textContent.trim()),
    foot: (document.querySelector('#dkFooter .on') || {}).getAttribute
      ? document.querySelector('#dkFooter .on').getAttribute('data-dkgo')
      : null,
  }));
  // eslint-disable-next-line no-console
  console.log('★料金の 画面★ ' + JSON.stringify(r));
  expect(r.on, '★チップの「料金」が 光っていません★').toEqual(['料金']);
  expect(r.foot, '★帯で 会社設定が 光っていません★').toBe('dashboard.html');
});

test('★本人の 画面（?t=）には 出さない★', async ({ page }) => {
  await hairu(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/kyuryo.html?t=dummy-token-1234', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  const aru = await page.evaluate(() => !!document.getElementById('dkFooter'));
  console.log('★本人の 画面に 帯が 在るか★ ' + aru + '（false が 正しい）');
  expect(aru, '★従業員に 事務所の 帯が 見えています★').toBe(false);
});

// ★★ログイン画面には 出さない★★ 2026-09-04
//   ★dashboard は ログインしていないと login.html へ 飛ばす★
//   ⇒ ★飛ぶ 前の 一瞬に 帯が 出ていた★（絵を 開いて 気づいた）
//   ★★わざと壊して 赤に なる事を 見た★★ … 名簿の 見張りを 外す ⇒ ★赤★
test('★ログイン画面には 帯を 出さない★', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  const aru = await page.evaluate(() => !!document.getElementById('dkFooter'));
  console.log('★ログイン画面に 帯が 在るか★ ' + aru + '（false が 正しい）');
  expect(aru, '★ログイン画面に 帯が 出ています★').toBe(false);
  await page.screenshot({
    path: 'C:/Users/zeroa/dk-tokei-2026-09-02/tokei/shot-foot-login.png',
  });
});

// ★ログインしていない dashboard でも 出さない★（飛ぶ 前の 一瞬）
test('★ログイン前の 事務所でも 帯を 出さない★', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({
    url: location.pathname,
    aru: !!document.getElementById('dkFooter'),
  }));
  console.log('★ログイン前★ ' + JSON.stringify(r));
  expect(r.aru, '★ログイン画面に 帯が 出ています★').toBe(false);
});
