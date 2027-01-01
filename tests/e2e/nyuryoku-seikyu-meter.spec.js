// ============================================================
// ★★入力の 請求書の 欄＝メーターで 請求書を 押した 額が 自動で 入る★★ 2026-10-30
//
//   司さん 10-29「入力の自動反映されてる項目でメーターの方で請求書押してるんやから請求書も自動で反映されるようにしろ」
//             「代行請求書アプリの方を修正しても事務所の方に反映されるようにしろ」
//   元＝窓 dk_meisai_gyoumu_goukei（請求書アプリの 明細を 業務ごとに 足した 額＝直し・消しが 入る）
//
//   ★ここで 守る 物★
//     ① 空の 欄の 見本の 字＝メーターの 額（車の 欄＝その 日の 回の 合計・明細の 日が 違う 行は 入れない）
//     ② 0 を 打った 欄は「0」と 描く（0＝請求書 なし）／打った 額は その まま
//     ③ 空に すると null を 送る（0 を 送ると 黙って「請求書 なし」に なる）・0 は 0
//     ④ 窓が 読めない 時は 赤い 字（黙って 0円と 出さない）
//     ⑤ 別の 回に 打った 車＝空の 回の 見本は 0（打った 額だけ 使う）
//
//   ★★わざと壊して 赤に なるのを 見た（2026-10-30 実測）★★
//     js/jippi-hozon.js yomuSeikyu で 空を null で なく 0 に する ⇒ ★赤 2本★（③ 空で 0 を 送った・⑤ 戻した 後の 見本が 0 の まま）
//     nyuryoku.html saveJippi の 読めない 字の 門（yomuSeikyu(value) === null）を 外す ⇒ ★赤 1本★（③-2 -5 を 送った）
//     （badInput・onblur の 門は 10-30 午後に 外した＝欄を 字の 欄に して 崩れた 字も change で 届く・③-2 ③-3 は その まま 緑）
//   ★★2026-10-30 午後（⑥〜⑨）わざと壊した★★
//     nyuryoku.html katachiDame を いつも false ⇒ ★赤 2本★（⑦ 実費・⑧ 手で 入れる 日）
//     js/jippi-hozon.js seiri で「,」「，」を 除かない ⇒ ★赤 3本★（⑥ 3,000・⑦ 1,500・⑧ 2,000）
//     nyuryoku.html 時数の 門で yomuKm を 見ない ⇒ ★赤 1本★（⑨ 1-2 を 1時間で 送った）
//     js/jippi-hozon.js seiri の 小数の 欄でも「,」を 消す ⇒ ★赤 2本★（⑨ 1,5 を 15時間・⑩ 手で 入れる 日の 時数・距離）
//     nyuryoku.html 電子決済の 欄を type=number に 戻す ⇒ ★赤 1本★（⑫）
//     js/jippi-hozon.js seiri で 途中の 空白も 消す ⇒ ★赤 3本★（⑦⑨⑩ の「7 5」が 75）
//     nyuryoku.html yomuKazu を 前の 消し方（,・空白を 消す）に 戻す ⇒ ★赤 1本★（⑬）
// ============================================================
const { test, expect } = require('@playwright/test');
const { zenbuAkeru } = require('./nyuryoku-akeru.js');
const fs = require('fs');
const path = require('path');

const CO = { company_id: 'c1', name: 'ZERO代行' };
const HI = '2026-09-02';
const LABELS = [
  { company_id: 'c1', device_id: 'd1', label: '4987', sort_order: 1 },
  { company_id: 'c1', device_id: 'd2', label: '1466', sort_order: 2 },
  // d3＝この 日 走っていない 車（手で 入れる 欄）2026-10-30
  { company_id: 'c1', device_id: 'd3', label: '7777', sort_order: 3 },
];
// d1 は 1日 2回（s1・s1b）・d2 は 1回（s2）
const SH = [
  { shift_id: 's1', device_id: 'd1', started_at: HI + 'T10:00:00Z', fare_total_yen: 10000 },
  { shift_id: 's1b', device_id: 'd1', started_at: HI + 'T13:00:00Z', fare_total_yen: 5200 },
  { shift_id: 's2', device_id: 'd2', started_at: HI + 'T11:00:00Z', fare_total_yen: 8000 },
];
// 窓の 返り（業務×明細の 日）。s2 の 9/3 の 行は 請求書アプリで 日を 動かした 明細＝この 日には 入れない
const G = [
  { shift_id: 's1', date: HI, goukei: 3000, saigo: null },
  { shift_id: 's1b', date: HI, goukei: 2000, saigo: null },
  { shift_id: 's2', date: HI, goukei: 4500, saigo: null },
  { shift_id: 's2', date: '2026-09-03', goukei: 999, saigo: null },
];

async function hiraku(page, edits, gDame) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const stub =
    moto +
    ';(function(){var D=' +
    JSON.stringify({ co: CO, L: LABELS, SH: SH, HI: HI, E: edits || [], G: G, GD: !!gDame }) +
    ';var S=window.DKSession;' +
    'if(!S){window.__dameSession=1;return;}window.__okutta=[];window.__gYonda=0;' +
    'function rows(p){p=String(p);' +
    ' if(p.indexOf("dk_shift_edits")===0)return D.E;' +
    ' if(p.indexOf("dk_meisai_gyoumu_goukei")===0){window.__gYonda++;' +
    '  var m=/date=eq\\.([^&]*)/.exec(p);var hi=m?decodeURIComponent(m[1]):null;' +
    '  return D.G.filter(function(r){return !hi||r.date===hi;}).concat(D.G.filter(function(r){return hi&&r.date!==hi;}));}' +
    ' if(p.indexOf("dk_shifts")===0){var m=/select=([^&]*)/.exec(p);if(!m)return D.SH;' +
    ' var c=decodeURIComponent(m[1]).split(",");return D.SH.map(function(r){var o={};' +
    ' c.forEach(function(k){if(k in r)o[k]=r[k];});return o;});}' +
    ' if(p.indexOf("dk_device_labels")===0)return D.L; return [];}' +
    'S.ensure=function(){return Promise.resolve({access_token:"t"});};' +
    'S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return D.co.company_id;};' +
    'S.pickCompany=function(){return {mode:"one",company:D.co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){' +
    ' return Promise.resolve([D.co]);}});};' +
    'S.rest=function(s,p,o){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}}); if(o&&o.method)window.__okutta.push({saki:p,body:o.body});' +
    // 足した 経費を 鍵1つだけ 直す 関数（2027-01-02 T2）＝書けた 返り
    ' if(String(p).indexOf("rpc/dk_keihi_")===0)return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve({ok:true});}});' +
    // ★請求書は 関数で 書く（2027-01-02 M2b2c）★＝見た 物どおりに 書けた 返り（判じの 食い違いは nyuryoku-seikyu-uchi.spec.js）
    ' if(String(p).indexOf("rpc/dk_seikyu_uchi")===0){var ub=JSON.parse(o.body),um=ub.p_mita;return Promise.resolve({ok:true,status:200,' +
    ' json:function(){return Promise.resolve({ok:true,gyou:um.gyou.map(function(g){if(g.id!==ub.p_shift)return g;' +
    ' return {id:g.id,hazu:g.hazu,yen:ub.p_yen,mita:ub.p_yen===null?null:um.goukei+"@"+(um.saigo||"")+"@"+ub.p_yen+"@1700000000000"};})});}});}' +
    ' return Promise.resolve({ok:true,status:200,text:function(){return Promise.resolve("");},' +
    ' json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;' +
    ' if(D.GD&&String(p).indexOf("dk_meisai_gyoumu_goukei")===0){if(st)st.failed++;return Promise.resolve([]);}' +
    ' return Promise.resolve(rows(p));};})();';
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: stub })
  );
  await page.route('**/auth/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"u1"}' })
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/nyuryoku.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  await page.fill('#hiSel', HI);
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1500);
  await zenbuAkeru(page);
  const dame = await page.evaluate(() => !!window.__dameSession);
  expect(dame, '★作り物（DKSession）が 効いていません★＝この 試験は 何も 見ていません').toBe(false);
}

// 車の 上の 欄（.ran-ue）の 請求書の 欄と 下の 字
async function ueNoRan(page, na) {
  const i = page.locator('.sha', { hasText: na }).locator('.ran-ue input[data-f="seikyu_yen"]');
  await expect(i, '★' + na + ' の 請求書の 欄が 無い★').toHaveCount(1);
  return {
    i,
    value: await i.inputValue(),
    ph: await i.getAttribute('placeholder'),
    hint: await i.evaluate((el) => {
      const h = el.closest('.frow').querySelector('[data-seikyu-hint]');
      return h ? h.textContent : '';
    }),
  };
}

test('★★① 空の 欄の 見本＝メーターで 請求書を 押した 額（車の 日の 合計・日を 動かした 明細は 入れない）★★', async ({
  page,
}) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page);
  const d1 = await ueNoRan(page, '4987');
  const d2 = await ueNoRan(page, '1466');
  // eslint-disable-next-line no-console
  console.log(
    '★①★ ' + JSON.stringify({ d1: [d1.value, d1.ph, d1.hint], d2: [d2.value, d2.ph, d2.hint] })
  );
  expect(err, '★画面が 落ちました★').toEqual([]);
  expect(await page.evaluate(() => window.__gYonda), '★窓を 読んでいません★').toBeGreaterThan(0);
  expect(d1.value, '★打っていないのに 字が 入っている★').toBe('');
  expect(d1.ph, '★2回 走った 車の 見本が 回の 合計（3,000＋2,000）で ない★').toBe('5000');
  expect(d1.hint, '★空の 時に 説明の 字が 残っています★').toBe('');
  expect(d2.ph, '★日を 動かした 明細（999）を 混ぜた か、額が 違う★').toBe('4500');
});

test('★★② 0 は「0」・打った 額は その まま（見本の 字では ない）★★', async ({ page }) => {
  await hiraku(page, [
    { shift_id: 's1b', seikyu_yen: 7000 },
    { shift_id: 's2', seikyu_yen: 0 },
  ]);
  const d1 = await ueNoRan(page, '4987');
  const d2 = await ueNoRan(page, '1466');
  // eslint-disable-next-line no-console
  console.log('★②★ ' + JSON.stringify({ d1: [d1.value, d1.hint], d2: [d2.value, d2.hint] }));
  expect(d1.value, '★打った 額が 出ない★').toBe('7000');
  expect(d1.hint).toContain('メーター');
  expect(d1.hint, '★打った 時の メーターの 額が 出ない★').toContain('5,000円');
  expect(d2.value, '★0 を 空に 描いた（メーターの 額と 読まれる）★').toBe('0');
});

test('★★③ 空に すると null・0 は 0 を 送る★★', async ({ page }) => {
  await hiraku(page, [{ shift_id: 's2', seikyu_yen: 6000 }]);
  const d2 = await ueNoRan(page, '1466');
  for (const [ji, kitai] of [
    ['', null],
    ['0', 0],
    ['4800', 4800],
  ]) {
    await page.evaluate(() => {
      window.__okutta = [];
    });
    await d2.i.fill(ji);
    await d2.i.dispatchEvent('change');
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => window.__okutta || []);
    expect(r.length, '★「' + ji + '」を 打っても 送っていません★').toBeGreaterThan(0);
    const b = JSON.parse(r[r.length - 1].body);
    expect(r[r.length - 1].saki).toBe('rpc/dk_seikyu_uchi');
    expect(b.p_yen, '★「' + ji + '」で 送った 額が 違う★').toBe(kitai);
  }
  // 空に した 後は 見本が メーターの 額に 戻る
  await d2.i.fill('');
  await d2.i.dispatchEvent('change');
  await page.waitForTimeout(600);
  const ato = await ueNoRan(page, '1466');
  expect(ato.ph, '★空に した 後の 見本が メーターの 額で ない★').toBe('4500');
  expect(ato.hint).toBe('');
});

test('★★③-2 読めない 字（-5・1.5・1e3）は 送らず 赤い 字（黙って メーターの 額に しない）★★', async ({
  page,
}) => {
  await hiraku(page, [{ shift_id: 's2', seikyu_yen: 6000 }]);
  const d2 = await ueNoRan(page, '1466');
  const errJi = () => page.evaluate(() => (document.getElementById('err') || {}).textContent || '');
  for (const ji of ['-5', '1.5', '1e3']) {
    await page.evaluate(() => {
      window.__okutta = [];
    });
    await d2.i.fill(ji);
    await d2.i.dispatchEvent('change');
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => window.__okutta || []);
    const err = await errJi();
    // eslint-disable-next-line no-console
    console.log('★③-2★ ' + ji + ' 送った=' + r.length + ' 字=' + JSON.stringify(err));
    expect(r.length, '★読めない「' + ji + '」を 送った（null＝メーターの 額で 保存される）★').toBe(
      0
    );
    expect(err, '★読めない「' + ji + '」で 赤い 字が 出ない★').toContain('マイナスは不可');
  }
  // 形の 崩れた 字（3-000）＝欄の value は 空・badInput（Android の Chrome 等）＝空と 読んで メーターの 額を 送らない（対立役 止1）
  await page.evaluate(() => {
    window.__okutta = [];
  });
  await d2.i.click();
  await d2.i.press('Control+A');
  await page.keyboard.type('3-000');
  await d2.i.press('Tab');
  await page.waitForTimeout(600);
  const bad = await d2.i.evaluate((el) => ({ v: el.value, bad: el.validity.badInput }));
  const rBad = await page.evaluate(() => window.__okutta || []);
  // eslint-disable-next-line no-console
  console.log('★③-2★ 3-000 ' + JSON.stringify(bad) + ' 送った=' + rBad.length);
  expect(rBad.length, '★形の 崩れた「3-000」を 空（null）で 送った★').toBe(0);
  expect(await errJi(), '★形の 崩れた「3-000」で 赤い 字が 出ない★').toContain('マイナスは不可');
  // 直して 打てば 送り、赤い 字は 消える
  await d2.i.fill('4800');
  await d2.i.dispatchEvent('change');
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => window.__okutta || []);
  expect(r.length, '★直した 額を 送っていない★').toBeGreaterThan(0);
  expect(JSON.parse(r[r.length - 1].body).p_yen).toBe(4800);
  expect(await errJi(), '★直した 後も 赤い 字が 残る★').not.toContain('マイナスは不可');
});

test('★★③-3 空の 欄に 崩れた 字（3-000）＝change が 来ない＝離れた 時に 赤い 字・空に 戻すと 消える・正しい 字は 1回だけ★★', async ({
  page,
}) => {
  await hiraku(page, []);
  const d2 = await ueNoRan(page, '1466');
  const errJi = () => page.evaluate(() => (document.getElementById('err') || {}).textContent || '');
  const okutta = () => page.evaluate(() => window.__okutta || []);
  const kara = () =>
    page.evaluate(() => {
      window.__okutta = [];
    });
  // 空の 欄から 3-000（本番で 一番 多い 形＝null 24行）
  await kara();
  await d2.i.click();
  await page.keyboard.type('3-000');
  await d2.i.press('Tab');
  await page.waitForTimeout(600);
  const st = await d2.i.evaluate((el) => ({ v: el.value, bad: el.validity.badInput }));
  // eslint-disable-next-line no-console
  console.log('★③-3★ 空から 3-000 ' + JSON.stringify(st) + ' 送った=' + (await okutta()).length);
  expect((await okutta()).length, '★崩れた 字を 送った★').toBe(0);
  expect(await errJi(), '★空の 欄に 崩れた 字を 打っても 赤い 字が 出ない★').toContain(
    'マイナスは不可'
  );
  // 赤い 字の 後に 欄を 空に して 離れる（change は 来ない）＝赤い 字は 消える
  //   2027-01-02 Y1：塗る字（空）と 同じ＝送らない（他の 端末の 直しを null で 消さない）
  await kara();
  await d2.i.click();
  await d2.i.press('Control+A');
  await d2.i.press('Delete');
  await d2.i.press('Tab');
  await page.waitForTimeout(600);
  const r1 = await okutta();
  expect(r1.length, '★元の 空に 戻しただけで 送った★').toBe(0);
  expect(await errJi(), '★空に 戻した 後も 赤い 字が 残る★').not.toContain('マイナスは不可');
  // 正しい 字は change で 1回だけ（離れた 時に 二重に 送らない）
  await kara();
  await d2.i.click();
  await page.keyboard.type('4500');
  await d2.i.press('Tab');
  await page.waitForTimeout(600);
  const r2 = await okutta();
  expect(r2.length, '★正しい 字を 二重に 送った／送らない★').toBe(1);
  expect(JSON.parse(r2[0].body).p_yen).toBe(4500);
});

test('★★④ 窓が 読めない 時は 赤い 字（黙って 0円に しない）★★', async ({ page }) => {
  await hiraku(page, [], true);
  const d2 = await ueNoRan(page, '1466');
  // eslint-disable-next-line no-console
  console.log('★④★ ' + JSON.stringify([d2.ph, d2.hint]));
  expect(d2.ph, '★読めないのに 見本に 額を 出した★').toBe('');
  expect(d2.hint).toBe('メーターの請求書を読めません。開き直してください');
  await expect(d2.i, '★読めないのに 打てる★').toBeDisabled();
});

test('★★⑤ 別の 回に 打った 車＝空の 回の 見本は 0（打った 額だけ 使う）★★', async ({ page }) => {
  // 1回目（s1）に 打った＝別の 回にも 額が 在る＝回ごとの 欄が 出る
  await hiraku(page, [{ shift_id: 's1', seikyu_yen: 1000 }]);
  const kai = page
    .locator('.sha', { hasText: '4987' })
    .locator('.kai[data-kai-sid="s1b"] input[data-f="seikyu_yen"]');
  await expect(kai, '★2回目の 請求書の 欄が 無い★').toHaveCount(1);
  const ph = await kai.getAttribute('placeholder');
  const hint = await kai.evaluate(
    (el) => el.closest('.frow').querySelector('[data-seikyu-hint]').textContent
  );
  // eslint-disable-next-line no-console
  console.log('★⑤★ ' + JSON.stringify([ph, hint]));
  expect(ph, '★空の 回に メーターの 額を 見せた（月次では 0円）★').toBe('0');
  expect(hint).toContain('別の回に入れた額だけ');
  // 1回目を 空に 戻すと 2回目の 見本は メーターの 額（2,000）に 戻る
  const ichi = page
    .locator('.sha', { hasText: '4987' })
    .locator('.kai[data-kai-sid="s1"] input[data-f="seikyu_yen"]');
  await ichi.fill('');
  await ichi.dispatchEvent('change');
  await page.waitForTimeout(600);
  expect(await kai.getAttribute('placeholder'), '★戻した 後の 見本が メーターの 額で ない★').toBe(
    '2000'
  );
});

// ★★⑥〜⑨ 打った 字の 読み方（2026-10-30・欄は 字の 欄＝type=number を やめた）★★
//   前は 数の 欄＝「1,000」は 欄が 読めず 0円・Safari は「1-2」を 12・実費や 手で 入れる 日は 崩れた 字を 黙って 0 で 保存した
//   今は 全部の 欄で ★全角・「,」・円 は 揃えて 読み、崩れた 字は 送らず 赤い 字★
const errJi = (page) =>
  page.evaluate(() => (document.getElementById('err') || {}).textContent || '');
async function utsu(page, i, ji) {
  await page.evaluate(() => {
    window.__okutta = [];
  });
  // 本物の 打ち方（欄に 打って 離れる＝ブラウザが change を 1回 出す）
  await i.fill(ji);
  await i.evaluate((el) => el.blur());
  await page.waitForTimeout(600);
  return page.evaluate(() => window.__okutta || []);
}

test('★★⑥ 請求書：「3,000」「１２００」は 読む・「1-2」は 送らず 赤い 字（Safari で 12 に なった 形）★★', async ({
  page,
}) => {
  await hiraku(page, []);
  const d2 = await ueNoRan(page, '1466');
  for (const [ji, kitai] of [
    ['3,000', 3000],
    ['１２００', 1200],
    ['2500円', 2500],
  ]) {
    const r = await utsu(page, d2.i, ji);
    expect(r.length, '★「' + ji + '」を 送っていない★').toBe(1);
    expect(JSON.parse(r[0].body).p_yen, '★「' + ji + '」の 読み方が 違う★').toBe(kitai);
  }
  const r = await utsu(page, d2.i, '1-2');
  // eslint-disable-next-line no-console
  console.log('★⑥★ 1-2 送った=' + r.length + ' 字=' + JSON.stringify(await errJi(page)));
  expect(r.length, '★「1-2」を 送った（12 や 空で 保存される）★').toBe(0);
  expect(await errJi(page)).toContain('マイナスは不可');
});

test('★★⑦ 実費（メーターの 車）：崩れた 字は 送らず 赤い 字・「1,500」は 1500★★', async ({
  page,
}) => {
  await hiraku(page, []);
  const i = page.locator('.sha', { hasText: '1466' }).locator('.ran-ue input[data-f="toll"]');
  await expect(i, '★高速代の 欄が 無い★').toHaveCount(1);
  for (const ji of ['1-2', 'abc', '-300', '1.5', '7 5']) {
    const r = await utsu(page, i, ji);
    // eslint-disable-next-line no-console
    console.log('★⑦★ ' + ji + ' 送った=' + r.length);
    expect(r.length, '★崩れた「' + ji + '」を 送った（黙って 0円や 1円で 保存）★').toBe(0);
    expect(await errJi(page), '★「' + ji + '」で 赤い 字が 出ない★').toContain('金額を1円単位で');
  }
  const r = await utsu(page, i, '1,500');
  expect(r.length, '★「1,500」を 送っていない★').toBe(1);
  expect(JSON.parse(r[0].body).toll_yen, '★「1,500」を 1500 と 読まない★').toBe(1500);
  expect(await errJi(page), '★正しく 打った 後も 赤い 字が 残る★').not.toContain('マイナスは不可');
  // 空は 今まで 通り 0
  const r0 = await utsu(page, i, '');
  expect(JSON.parse(r0[0].body).toll_yen).toBe(0);
});

test('★★⑧ 手で 入れる 日の 車：売上・回数・請求書・実費の 崩れた 字は 送らない・「2,000」は 2000★★', async ({
  page,
}) => {
  await hiraku(page, []);
  const car = page.locator('.sha', { hasText: '7777' });
  const ran = (f) => car.locator('input[data-dev="d3"][data-f="' + f + '"]').first();
  for (const f of ['sales_yen', 'trip_count', 'seikyu_yen', 'toll']) {
    await expect(ran(f), '★手で 入れる 車に ' + f + ' の 欄が 無い★').toHaveCount(1);
    const r = await utsu(page, ran(f), '1-2');
    // eslint-disable-next-line no-console
    console.log('★⑧★ ' + f + ' 1-2 送った=' + r.length);
    expect(
      r.length,
      '★手で 入れる 日の ' + f + ' に 崩れた 字を 送った（黙って 0 や 1 で 保存）★'
    ).toBe(0);
    expect(await errJi(page)).toContain('マイナスは不可');
  }
  // 崩れた 字を 打った 4つの 欄を 全部 直す（直さない 欄の 赤い 字は 残る＝正しい）
  for (const [f, ji, kitai, kagi] of [
    ['sales_yen', '2,000', 2000],
    ['seikyu_yen', '１０００', 1000],
    ['trip_count', '3', 3],
    ['toll', '1,200', 1200, 'toll_yen'],
  ]) {
    const r = await utsu(page, ran(f), ji);
    expect(r.length, '★' + f + ' の「' + ji + '」を 送っていない★').toBe(1);
    expect(r[0].saki).toContain('dk_manual_days');
    expect(JSON.parse(r[0].body)[kagi || f], '★' + f + ' の「' + ji + '」の 読み方が 違う★').toBe(
      kitai
    );
  }
  expect(await errJi(page), '★正しく 打った 後も 赤い 字が 残る★').not.toContain('マイナスは不可');
});

test('★★⑨ 時数：「1-2」を 1時間に しない（送らず 赤い 字）★★', async ({ page }) => {
  await hiraku(page, []);
  const i = page.locator('.sha', { hasText: '1466' }).locator('input[data-hours-sid]').first();
  await expect(i, '★時数の 欄が 無い★').toHaveCount(1);
  // 「1,5」「1，5」＝小数の つもり＝15時間に しない（対立役 10-30 止1）
  for (const ji of ['1-2', '1,5', '1，5', '7 5', '７　５']) {
    const r = await utsu(page, i, ji);
    // eslint-disable-next-line no-console
    console.log('★⑨★ ' + ji + ' 送った=' + r.length + ' 字=' + JSON.stringify(await errJi(page)));
    expect(r.length, '★「' + ji + '」を 時数で 送った（1 や 15 時間）★').toBe(0);
    expect(await errJi(page)).toContain('時間を0以上の数で');
  }
  const r2 = await utsu(page, i, '1.5');
  expect(r2.length, '★「1.5」を 送っていない★').toBe(1);
});

test('★★⑩ 手で 入れる 日の 時数・距離：「1-2」「1,5」は 送らない・「2.5」「１２．３」は 読む★★', async ({
  page,
}) => {
  await hiraku(page, []);
  const car = page.locator('.sha', { hasText: '7777' });
  const ran = (f) => car.locator('input[data-dev="d3"][data-f="' + f + '"]').first();
  for (const f of ['hours', 'actual_total_km', 'total_distance_km']) {
    await expect(ran(f), '★手で 入れる 車に ' + f + ' の 欄が 無い★').toHaveCount(1);
    for (const ji of ['1-2', '1,5', '7 5']) {
      const r = await utsu(page, ran(f), ji);
      // eslint-disable-next-line no-console
      console.log('★⑩★ ' + f + ' ' + ji + ' 送った=' + r.length);
      expect(r.length, '★' + f + ' に 崩れた「' + ji + '」を 送った★').toBe(0);
    }
  }
  for (const [f, ji, kagi, kitai] of [
    ['hours', '2.5', 'hours', 2.5],
    ['actual_total_km', '１２．３', 'actual_total_m', 12300],
    ['total_distance_km', '20', 'total_distance_m', 20000],
  ]) {
    const r = await utsu(page, ran(f), ji);
    expect(r.length, '★' + f + ' の「' + ji + '」を 送っていない★').toBe(1);
    expect(JSON.parse(r[0].body)[kagi], '★' + f + ' の「' + ji + '」の 読み方が 違う★').toBe(kitai);
  }
  expect(await errJi(page), '★正しく 打った 後も 赤い 字が 残る★').not.toContain('0以上の数');
});

// ★★⑫ 打つ 欄に 数の 欄（type=number）を 戻さない★★（対立役 10-30 任3）
//   戻すと Safari で「1-2」が 12・Chrome で「1,000」が 空＝0円に なる（読む 側の 門では 捕まらない）
test('★★⑫ 打てる 欄に type=number が 1つも 無い★★', async ({ page }) => {
  await hiraku(page, [{ shift_id: 's1', seikyu_yen: 1000 }]);
  const n = await page.evaluate(() => ({
    kazu: document.querySelectorAll('#shaList input[type=number]:not([disabled])').length,
    ran: document.querySelectorAll('#shaList input.fnum:not([disabled])').length,
  }));
  // eslint-disable-next-line no-console
  console.log('★⑫★ ' + JSON.stringify(n));
  expect(n.ran, '★打てる 欄が 見つからない（何も 見ていない）★').toBeGreaterThan(10);
  expect(n.kazu, '★数の 欄（type=number）が 戻った★').toBe(0);
});

// ★★⑬ メーターの 車の 回数・距離の 直し：距離の「1,5」「7 5」は 崩れた 字・回数の「1,000」は 1000★★ 2026-10-30（対立役 任1）
//   前は yomuKazu が「,」と 途中の 空白を 消した＝距離「1,5」が 15km
test('★★⑬ メーターの 車の 距離の 直し：「1,5」「7 5」を 15km・75km に しない★★', async ({
  page,
}) => {
  await hiraku(page, []);
  const i = page
    .locator('.sha', { hasText: '1466' })
    .locator('input[data-kazu-sid][data-kz="actual_total_m_naoshi"]')
    .first();
  await expect(i, '★実車距離の 直しの 欄が 無い★').toHaveCount(1);
  for (const ji of ['1,5', '7 5']) {
    const r = await utsu(page, i, ji);
    // eslint-disable-next-line no-console
    console.log('★⑬★ ' + ji + ' 送った=' + r.length);
    expect(r.length, '★距離の「' + ji + '」を 送った★').toBe(0);
  }
  const r = await utsu(page, i, '１．５');
  expect(r.length, '★「１．５」を 送っていない★').toBe(1);
  expect(JSON.parse(r[0].body).actual_total_m_naoshi).toBe(1500);
  // 回数は 円の 欄と 同じ 読み（「1,000」＝1000）
  const kai = page
    .locator('.sha', { hasText: '1466' })
    .locator('input[data-kazu-sid][data-kz="trip_count_naoshi"]')
    .first();
  const rk = await utsu(page, kai, '1,000');
  expect(rk.length, '★回数の「1,000」を 送っていない★').toBe(1);
  expect(JSON.parse(rk[0].body).trip_count_naoshi).toBe(1000);
});

// ★★⑭ メーターの 車の 売上の 直し：途中の 空白（7 5・1 000）は 送らない・「9,800」は 9800★★ 2026-10-30（対立役 3回目 止1）
//   前は UriageAgg.yomuUriage が 空白を 全部 消した＝「7 5」が 75円
//   わざと壊す：js/uriage-agg.js yomuUriage で 空白を 全部 消す ⇒ ★赤 1本★（2026-10-30 実測）
test('★★⑭ メーターの 売上の 直し：「7 5」を 75円に しない★★', async ({ page }) => {
  await hiraku(page, []);
  const i = page.locator('.sha', { hasText: '1466' }).locator('input[data-uri-sid]').first();
  await expect(i, '★売上の 直しの 欄が 無い★').toHaveCount(1);
  for (const ji of ['7 5', '1 000']) {
    const r = await utsu(page, i, ji);
    // eslint-disable-next-line no-console
    console.log('★⑭★ ' + ji + ' 送った=' + r.length);
    expect(r.length, '★売上に「' + ji + '」を 送った★').toBe(0);
    expect(await errJi(page)).toContain('売上を1円単位で');
  }
  const r = await utsu(page, i, '9,800');
  expect(r.length, '★「9,800」を 送っていない★').toBe(1);
  expect(JSON.parse(r[0].body).uriage_yen).toBe(9800);
});
