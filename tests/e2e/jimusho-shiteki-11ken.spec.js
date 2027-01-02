// ============================================================
// ★★司さんの 指摘 11件（2026-09-08）★★
//
//   実機の 写真を もらって 出た 分。★1件ずつ 見張ります★。
//   （⑤⑥⑦⑧⑨⑩⑪ は 別の 見張りに 在る ので、ここは ①②③④）
//     ①入力 … 日付が 二重（欄と 下の 字）        → ★下の 字を 消す★
//     ②入力 … 「（円）」は ラベルでなく ★欄の 中★
//     ③入力 … 走った 記録が 無い 日に 高速代を どこに 入れる？
//     ④会社設定 … 「並び 10/20/30」が 分からない → ★▲▼★
//     ⑤⑥⑦ 料金表 → tests/e2e/jimusho-footer.spec.js
//     ⑧ 電子決済の 入力 → tests/e2e/denshi-higoto.spec.js
//     ⑨⑩⑪ 月ごとの 表 → tests/e2e/shukei-hyou-3mai.spec.js
//
//   ★★わざと壊して 赤に なる事を 見た（2026-09-08 実測 ＝ 下に 書く）★★
// ============================================================
const { test, expect } = require('@playwright/test');
const { zenbuAkeru } = require('./nyuryoku-akeru.js');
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

const ROOT = path.join(__dirname, '..', '..');
const NYU = fs.readFileSync(path.join(ROOT, 'nyuryoku.html'), 'utf8');
const DASH = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');

function stub(shifts) {
  const moto = fs.readFileSync(path.join(ROOT, 'js', 'dk-session.js'), 'utf8');
  const D = {
    co: { company_id: 'c1', name: 'ZERO代行' },
    SH: shifts || [],
    K: [{ kind_id: 'toll', label: '高速代', sort_order: 10, active: true }],
  };
  return (
    moto +
    ';(function(){var D=' +
    JSON.stringify(D) +
    ';var S=window.DKSession;window.__okutta=[];' +
    'function rows(p){ if(p.indexOf("dk_expense_kinds")===0)return D.K;' +
    ' if(p.indexOf("dk_device_labels")===0)return [{company_id:"c1",device_id:"d1",label:"4987",sort_order:1}];' +
    // ★倉庫と 同じ 読み方★ 2026-10-08（対立役：gte・lt を 1つずつ 効かせ、時間帯 無しの 字は UTC＝本物の 倉庫と 同じ・desc は 並べる）
    ' if(p.indexOf("dk_shifts")===0){ var qq=decodeURIComponent(p);' +
    ' var hasi=function(k){var m=new RegExp("[?&]started_at="+k+"\\.([^&]+)").exec(qq); if(!m)return null; var v=m[1]; if(!/(Z|[+-]\\d\\d:?\\d\\d)$/.test(v))v+="Z"; return +new Date(v);};' +
    ' var f=hasi("gte"), t=hasi("lt");' +
    ' var a=D.SH.filter(function(x){var d=+new Date(x.started_at); return (f===null||d>=f)&&(t===null||d<t);});' +
    ' if(/order=started_at\\.desc/.test(qq))a=a.slice().sort(function(x,y){return +new Date(y.started_at)-+new Date(x.started_at);});' +
    ' return a;} return [];}' +
    'S.ensure=function(){return Promise.resolve({access_token:"t"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return D.co.company_id;};S.pickCompany=function(){return {mode:"one",company:D.co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([D.co]);}});};' +
    'S.rest=function(s,p,o){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}}); if(o&&o.method)window.__okutta.push({saki:p,method:o.method,body:o.body}); return Promise.resolve({ok:true,status:200,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();'
  );
}

async function hiraku(page, gamen, shifts) {
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: stub(shifts),
    })
  );
  await page.route('**/auth/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"u1"}' })
  );
  // ★会社設定は DKSession を 通さず 自分で fetch する★ ので 通信を 差し替える
  await page.route('**/rest/v1/**', (r) => {
    const u = r.request().url();
    let body = '[]';
    if (u.indexOf('dk_expense_kinds') >= 0) {
      body = JSON.stringify([
        { company_id: 'c1', kind_id: 'toll', label: '高速代', sort_order: 10, active: true },
        { company_id: 'c1', kind_id: 'bridge', label: '橋代', sort_order: 20, active: true },
      ]);
    } else if (u.indexOf('dk_companies') >= 0) {
      body = JSON.stringify([{ company_id: 'c1', name: 'ZERO代行' }]);
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: body });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/' + gamen, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
}

test('★★① 日付は 1つだけ（曜日は 残す）★★', async ({ page }) => {
  await hiraku(page, 'nyuryoku.html');
  const r = await page.evaluate(() => {
    const hon = document.body.innerText;
    return {
      // ★下の「2026年9月3日（木）」の 行は 消した★
      furui: !!document.getElementById('hiJi'),
      hi: (document.getElementById('hiSel') || {}).value || '',
      youbi: (document.querySelector('.hib[aria-current="date"] small') || {}).textContent || '',
      // ★年月日を 2回 書いていない★
      nendo: (hon.match(/\d{4}年\d{1,2}月\d{1,2}日/g) || []).length,
    };
  });
  // eslint-disable-next-line no-console
  console.log('★日付★ ' + JSON.stringify(r));
  expect(r.furui, '★消したはずの 日付の 行が 残っています★').toBe(false);
  expect(r.hi, '★日付の 欄が 空です★').toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(r.youbi, '★曜日が 出ていません★').toMatch(/[日月火水木金土]/);
  expect(r.nendo, '★年月日が 2か所に 出ています（二重）★').toBe(0);
});

test('★★② 単位「円」は 欄の 中★★', async ({ page }) => {
  // ★車ごとの 実費の 欄も 出す★（走った 記録を 積む）
  await hiraku(page, 'nyuryoku.html', [
    { shift_id: 's1', device_id: 'd1', started_at: '2026-09-20T10:00:00+09:00' },
  ]);
  await page.fill('#hiSel', '2026-09-20');
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1200);
  // ★車は 既定で 畳む★ 2026-10-23＝名前を 押して 開いてから 測る・打つ（tests/e2e/nyuryoku-akeru.js）
  await zenbuAkeru(page);
  const r = await page.evaluate(() => {
    const lab = [...document.querySelectorAll('.flabel')].map((x) => x.textContent.trim());
    const en = document.querySelector('.fen .en');
    // ★★2026-09-11 電子決済は 車ごとに なりました★★
    //   ⇒ 日ごとの #denshiYen は もう 無い。★車ごとの 欄★で 見る。
    const inp = document.querySelector('#shaList .fen .finput');
    if (!en || !inp) return { aru: false, lab: lab };
    const eb = en.getBoundingClientRect();
    const ib = inp.getBoundingClientRect();
    return {
      aru: true,
      lab: lab,
      ji: en.textContent.trim(),
      // ★欄の 中に 重なっている★
      naka: eb.left > ib.left && eb.right <= ib.right + 1,
    };
  });
  // eslint-disable-next-line no-console
  console.log('★円★ ' + JSON.stringify(r));
  expect(r.aru, '★「円」が ありません★').toBe(true);
  expect(r.ji, '★「円」の 字が 違います★').toBe('円');
  expect(r.naka, '★「円」が 欄の 外に 在ります★').toBe(true);
  expect(r.lab.join(','), '★ラベルに（円）が 残っています★').not.toContain('（円）');
  // ★★実費の 欄も 同じ★★ 2026-09-08
  //   ★電子決済だけ 直して 車ごとの 実費を 残していました★（1か所で 終わりに しない）
  //   ⇒ ★全部の 欄★について「円が 欄の 中に 在る」事を 場所で 見る。
  const zenbu = await page.evaluate(() => {
    const out = { ran: 0, naka: 0, lab: [] };
    document.querySelectorAll('.frow').forEach((row) => {
      // 2026-10-30 打つ 欄は 字の 欄（type=number を やめた）＝数の 欄の 形（fnum）で 拾う
      const inp = row.querySelector('input.fnum');
      if (!inp) return;
      out.ran++;
      const en = row.querySelector('.fen .en');
      if (en) {
        const eb = en.getBoundingClientRect();
        const ib = inp.getBoundingClientRect();
        if (eb.left > ib.left && eb.right <= ib.right + 1) out.naka++;
      }
      const l = row.querySelector('.flabel');
      if (l) out.lab.push(l.textContent.trim());
    });
    return out;
  });
  // eslint-disable-next-line no-console
  console.log('★欄と 円★ ' + JSON.stringify(zenbu));
  expect(zenbu.ran, '★打つ 欄が ありません★').toBeGreaterThan(1);
  expect(zenbu.naka, '★円が 欄の 外の 物が あります★').toBe(zenbu.ran);
  expect(zenbu.lab.join(','), '★ラベルに（円）が 残っています★').not.toContain('（円）');
});

// ★★2026-09-08（2回目）★★ 司さん「日付選んどんやけん入力するとこ出しとけや」
//   ★前★ 走っていない 日は ★欄が 1つも 出なかった★（訳を 書いただけ）
//   ★今★ ★会社の 車を 全部 出して 打てる★（手で 入れた 1日ぶん＝dk_manual_days）
//         ★売上は 0 の まま★＝走っていない 日に 売上は 立ちません。
test('★★③ 走った 記録が 無い 日でも 入れる 所が 出る★★', async ({ page }) => {
  await hiraku(page, 'nyuryoku.html', [
    { shift_id: 's1', device_id: 'd1', started_at: '2026-09-20T10:00:00+09:00' },
  ]);
  await page.fill('#hiSel', '2026-09-03');
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({
    msg: (document.getElementById('msg') || {}).textContent || '',
    btn: (document.getElementById('hashittaHi') || {}).style.display,
    ji: (document.getElementById('btnLastRun') || {}).textContent || '',
    // ★打てる 欄が 出ている★（手で 入れた 1日ぶん）
    ran: document.querySelectorAll('#shaList [data-dev]').length,
    sha: [...document.querySelectorAll('#shaList .sha-na')].map((x) => x.textContent.trim()),
  }));
  // eslint-disable-next-line no-console
  console.log('★記録が 無い 日★ ' + JSON.stringify(r));
  expect(r.ran, '★走っていない 日に 打つ 欄が 出ていません★').toBeGreaterThan(0);
  expect(r.sha.length, '★会社の 車が 出ていません★').toBeGreaterThan(0);
  expect(r.msg, '★記録が 無い 事が 書いてありません★').toContain('記録はありません');
  expect(r.btn, '★走った 日へ 飛ぶ ボタンが 出ていません★').not.toBe('none');
  expect(r.ji, '★飛び先の 日が 書いてありません★').toContain('9/20');
});

// ★★打った 分は 手で 入れた 1日ぶんへ 行く★★ 2026-09-08
test('★★③-2 打つと dk_manual_days へ 行く（売上は 0 の まま）★★', async ({ page }) => {
  await hiraku(page, 'nyuryoku.html', [
    { shift_id: 's1', device_id: 'd1', started_at: '2026-09-20T10:00:00+09:00' },
  ]);
  await page.fill('#hiSel', '2026-09-03');
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1500);
  // ★車は 既定で 畳む★ 2026-10-23＝名前を 押して 開いてから 測る・打つ（tests/e2e/nyuryoku-akeru.js）
  await zenbuAkeru(page);
  // ★★2026-09-11 1つ目の 欄は 売上に なりました★★
  //   ⇒ ★高速代を 名指し★する（並びに 寄りかからない）
  const kou = page.locator('#shaList [data-dev][data-f="toll"]').first();
  await kou.fill('1500');
  await kou.dispatchEvent('change');
  await page.waitForTimeout(600);
  const okutta = await page.evaluate(() => window.__okutta || []);
  // eslint-disable-next-line no-console
  console.log('★送った 先★ ' + JSON.stringify(okutta.map((x) => x.saki)));
  const md = okutta.filter((x) => x.saki.indexOf('dk_manual_days') === 0);
  expect(md.length, '★手で 入れた 1日ぶんへ 行っていません★').toBe(1);
  const body = JSON.parse(md[0].body);
  expect(body.work_date, '★日が 違います★').toBe('2026-09-03');
  expect(body.toll_yen, '★打った 額が 入っていません★').toBe(1500);
  // 売上は 送らない（T1 2027-01-02）＝新しい 行は 倉庫の 既定 0 の まま
  expect(body.sales_yen, '★打っていない 売上を 送っています★').toBeUndefined();
  expect(Object.assign({ sales_yen: 0 }, body).sales_yen, '★売上を 立てています★').toBe(0);
  expect(
    okutta.filter((x) => /dk_shifts|dk_trips/.test(x.saki)).length,
    '★元データに 書いています★'
  ).toBe(0);
});

test('★★④ 実費の 順番は ▲▼（数字を 見せない）★★', async ({ page }) => {
  await hiraku(page, 'dashboard.html');
  await page.locator('[data-dkchip="jippi"]').click();
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => ({
    th: [...document.querySelectorAll('#jippiTbl thead th')].map((x) => x.textContent.trim()),
    ue: document.querySelectorAll('#jippiBody [data-ue]').length,
    shita: document.querySelectorAll('#jippiBody [data-shita]').length,
    // ★並びの 数字を 打つ 欄は 無い★
    suji: document.querySelectorAll('#jippiBody [data-f="sort_order"]').length,
  }));
  // eslint-disable-next-line no-console
  console.log('★実費の 順番★ ' + JSON.stringify(r));
  expect(r.th.join(','), '★「並び」の 字が 残っています★').not.toContain('並び');
  expect(r.th.join(','), '★「順番」の 見出しが ありません★').toContain('順番');
  expect(r.suji, '★並びの 数字を 打つ 欄が 残っています★').toBe(0);
  expect(r.ue, '★▲が ありません★').toBeGreaterThan(0);
  expect(r.shita, '★▼が ありません★').toBeGreaterThan(0);
});

test('★★⑤ 経費の 画面に 道順の 説明を 出さない・「入力」が 経費の 一覧を 使う★★', async ({
  page,
}) => {
  // ★売上表の「実費入力」は もう 在りません★（下の 帯の「入力」に なった）
  expect(DASH, '★古い 道順が 残っています★').not.toContain('売上表 →「実費入力」');
  // ★説明の 字は 出さない★ 2027-01-01 司さん（K1）＝どこに 出るかは 帯の「入力」の 釦だけで 示す
  await hiraku(page, 'dashboard.html');
  await page.locator('[data-dkchip="jippi"]').click();
  const pane = page.locator('[data-pane="jippi"]');
  await expect(pane).toBeVisible();
  await expect(pane, '★説明の 字が 戻っています★').not.toContainText(/下の\s*帯|そのまま\s*出ます/);
  await expect(page.locator('[data-dkgo="nyuryoku.html"]'), '★入力の 口が 無い★').toBeVisible();
  expect(NYU, '★入力の 画面が 実費の 一覧を 使っていません★').toContain('dk_expense_kinds');
});

// ★★走った 日へ＝倉庫の 時刻（+00:00）でも 日本の 日で 出す★★ 2026-10-07（対立役 10-07 M）
//   ★前★ String(started_at).slice(0, 10)＝UTC の 日付 ⇒ 日本時間 0〜9時の 業務（9/20 03:30）は「9/19」
//   ★わざと壊して 赤（2026-10-07 実測）★ slice(0, 10) に 戻す ⇒ ★赤★（9/19）
//   （excluded=not.is.true の 絞りは 作り物の 倉庫が 再現しない＝ここでは 見ない）
test('★★③-3 走った 日へ は 日本の 日（倉庫の +00:00 の 時刻でも）★★', async ({ page }) => {
  await hiraku(page, 'nyuryoku.html', [
    { shift_id: 's1', device_id: 'd1', started_at: '2026-09-19T18:30:00+00:00' },
  ]);
  await page.fill('#hiSel', '2026-09-03');
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1500);
  const ji = await page.evaluate(
    () => (document.getElementById('btnLastRun') || {}).textContent || ''
  );
  // eslint-disable-next-line no-console
  console.log('★走った 日へ★ ' + ji);
  expect(ji, '★UTC の 日付（9/19）で 出た★').toContain('9/20');
});

// ★★走った 日へ は その 月の 中だけ（前の 月を 見ている 時に 次の 月へ 飛ばない）★★ 2026-10-08（対立役）
//   ★わざと壊して 赤（2026-10-08 実測）★ 上の 端（lt）を 外す ⇒ ★赤★（10/5 へ 飛ぶ）
//   （日本時間 1日 0〜9時の 業務が 落ちない 事は 作り物の 倉庫が 時間帯 無しの 字を 端末の 時刻で 読む 為 ここでは 見られない）
test('★★③-4 走った 日へ は 見ている 月の 中だけ★★', async ({ page }) => {
  await hiraku(page, 'nyuryoku.html', [
    { shift_id: 's2', device_id: 'd1', started_at: '2026-10-05T01:00:00+00:00' },
    { shift_id: 's1', device_id: 'd1', started_at: '2026-09-20T01:00:00+00:00' },
  ]);
  await page.fill('#hiSel', '2026-09-03');
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1500);
  const ji = await page.evaluate(
    () => (document.getElementById('btnLastRun') || {}).textContent || ''
  );
  // eslint-disable-next-line no-console
  console.log('★月の 中★ ' + ji);
  expect(ji, '★見ている 月の 外（10/5）へ 飛ぶ★').toContain('9/20 の');
});

// ★★走った 日へ は 日本時間 1日 0〜9時の 業務も 拾う★★ 2026-10-08（対立役：前は 時間帯 無しの 月の 頭＝倉庫は UTC と 読み 落ちた）
//   作り物の 倉庫も 時間帯 無しの 字を UTC と 読む 様に した（上）
//   ★わざと壊して 赤（2026-10-08 実測）★ 下の 端を 前の 書き方（tsuki + '-01T00:00:00'）に 戻す ⇒ ★赤★（ボタンが 出ない）
test('★★③-5 走った 日へ は 日本時間 1日 03:30 の 業務も 拾う★★', async ({ page }) => {
  await hiraku(page, 'nyuryoku.html', [
    { shift_id: 's1', device_id: 'd1', started_at: '2026-08-31T18:30:00+00:00' },
  ]);
  await page.fill('#hiSel', '2026-09-03');
  await page.dispatchEvent('#hiSel', 'change');
  await page.waitForTimeout(1500);
  const ji = await page.evaluate(
    () => (document.getElementById('btnLastRun') || {}).textContent || ''
  );
  // eslint-disable-next-line no-console
  console.log('★1日 03:30★ ' + ji);
  expect(ji, '★日本時間 1日 0〜9時の 業務が 落ちた★').toContain('9/1 の');
});
