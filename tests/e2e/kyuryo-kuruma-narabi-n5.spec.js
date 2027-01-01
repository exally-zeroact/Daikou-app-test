// ============================================================
// ★車の 並びを 振り直す（欄に 打つ・長押しで 引っ張る）★ 2026-12-13 N5
//   司さん 12-06「車タブの並びで 2 を 3 に変えると 3 が2つになる → 自動で番号を振り直す＋長押しで並べ替え」
//   定め＝C:/Users/zeroa/dk-n5-narabi-sadame_2026-12-13.md v2
//   ・倉庫への 要求は 1回で 全部の 車（消した 車は 後ろ）＝S1・S2
//   ・返事を 捨てた（abort）後に もう1回 並べ替えても 倉庫の 番号が 重ならない（S1）
//   ・保存 失敗（500）＝赤字と 元の 並び
//   ・280〜440 幅と 横向きで つまみと 欄が 見切れない
//   わざと壊す：5300.js の 並びの 欄を 振り直し（narabiKaeru）でなく 1台だけ 保存に 戻す ⇒ 赤
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { zurasu, tsukiZurasu } = require('./kyuryo-harness');
const FIX = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'kyuryo-real.json'), 'utf8')
);
const CO = FIX.settings[0].company_id;
const A = 'dev-n5-aaaa';
const B = 'dev-n5-bbbb';
const C = 'dev-n5-cccc';
const D = 'dev-n5-kesita'; // 今月 消した 車
const LABELS = [
  { company_id: CO, device_id: A, label: '1001', sort_order: 1 },
  { company_id: CO, device_id: B, label: '2002', sort_order: 2 },
  { company_id: CO, device_id: C, label: '3003', sort_order: 3 },
  { company_id: CO, device_id: D, label: '4004', sort_order: 4 },
];
const KESU = [{ device_id: D, deleted_on: '2026-12-01' }];

// mode: 'ok' | 'abort'（倉庫には 書けたが 返事が 届かない）| 'fail'（500・書けない）
// o＝{ labels, kesu, ima（見本の 日を 今月へ 写す＝明細の 1期目に 出る）, ura（開く 先）, dKiroku（D に 記録） }
async function hiraku(page, mode, size, o) {
  o = o || {};
  const F0 = o.ima ? zurasu(JSON.parse(JSON.stringify(FIX)), tsukiZurasu(new Date())) : FIX;
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: CO, name: '見張り用' };
  const shifts = (F0.shifts || []).map((s, i) =>
    Object.assign({}, s, { device_id: [A, B, C][i % 3] })
  );
  const workHours = (F0.workHours || []).map((w, i) =>
    Object.assign({}, w, { device_id: [A, B, C][i % 3] })
  );
  // 見本の 手で 入れた 日も 3台へ（見本の 端末が 4台目として 出ない様に・12-13 CI で 4台目が 出た）
  const manualDays = (F0.manualDays || []).map((m, i) =>
    Object.assign({}, m, { device_id: [A, B, C][i % 3] })
  );
  // o.dKiroku＝消した 車 D にも 1日 記録を 足す（12-14 すぐ消す＝記録の 在る 期だけ 出る）
  if (o.dKiroku && manualDays.length)
    manualDays.push(Object.assign({}, manualDays[0], { device_id: D }));
  const t =
    moto +
    ';(function(){var F=' +
    JSON.stringify(
      Object.assign({}, F0, {
        labels: o.labels || LABELS,
        shifts,
        workHours,
        manualDays,
        kesu: o.kesu || KESU,
      })
    ) +
    ';var co=' +
    JSON.stringify(co) +
    ';window.__MODE=' +
    JSON.stringify(mode) +
    ';window.__POSTS=[];var SV=sessionStorage.getItem("n5kura");window.__KURA=SV?JSON.parse(SV):JSON.parse(JSON.stringify(F.labels));' +
    'function rows(p){ if(p.indexOf("dk_employees")===0)return F.emps||[]; if(p.indexOf("dk_device_labels")===0)return JSON.parse(JSON.stringify(window.__KURA));' +
    ' if(p.indexOf("dk_payroll_settings")===0)return F.settings||[]; if(p.indexOf("dk_shifts")===0)return F.shifts||[];' +
    ' if(p.indexOf("dk_shift_edits")===0)return F.edits||[]; if(p.indexOf("dk_work_hours")===0)return F.workHours||[];' +
    ' if(p.indexOf("dk_kuruma_kesu_mado")===0)return F.kesu||[];' +
    ' if(p.indexOf("dk_manual_days")===0)return F.manualDays||[]; return [];}' +
    'function kaku(b){(Array.isArray(b)?b:[b]).forEach(function(x){var h=null;window.__KURA.forEach(function(l){if(l.device_id===x.device_id)h=l;});if(!h){h={company_id:x.company_id,device_id:x.device_id};window.__KURA.push(h);}Object.keys(x).forEach(function(k){h[k]=x[k];});});sessionStorage.setItem("n5kura",JSON.stringify(window.__KURA));}' +
    'var S=window.DKSession;S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    'S.rest=function(s,p,o){if(o&&o.method==="POST"&&p.indexOf("dk_device_labels")===0){var b=JSON.parse(o.body);window.__POSTS.push(b);' +
    ' if(window.__MODE==="fail")return Promise.resolve({ok:false,status:500,text:function(){return Promise.resolve("x");},json:function(){return Promise.resolve({});}});' +
    ' kaku(b); if(window.__MODE==="abort"){window.__MODE="ok";return Promise.reject(new Error("abort"));}' +
    ' return Promise.resolve({ok:true,status:201,json:function(){return Promise.resolve([]);}});}' +
    ' return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();';
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: t })
  );
  await page.setViewportSize(size || { width: 390, height: 844 });
  await page.goto(o.ura || '/kyuryo.html?henshu=1#kuruma');
  await page.waitForTimeout(1800);
}

const narabi = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#carBody tr[data-car-row]')].map((tr) => ({
      id: tr.getAttribute('data-car-row'),
      n: tr.querySelector('[data-f="sort_order"]').value,
    }))
  );
const posts = (page) => page.evaluate(() => window.__POSTS);
const kura = (page) =>
  page.evaluate(() =>
    window.__KURA.map((l) => l.sort_order).filter((v) => v !== null && v !== undefined)
  );

// つまみを 画面の 下の 方へ 出す（390幅で 車の 行は 1台 266px＝3台目の つまみは 最初 画面の 外）
async function tsumamiMiseru(page, id) {
  await page.evaluate((d) => {
    const r = document.querySelector('#carBody [data-tsumami="' + d + '"]').getBoundingClientRect();
    window.scrollBy(0, r.top - (window.innerHeight - 120));
  }, id);
  await page.waitForTimeout(100);
  const hb = await page.locator(`#carBody [data-tsumami="${id}"]`).boundingBox();
  const vh = page.viewportSize().height;
  expect(hb.y >= 0 && hb.y + hb.height <= vh, '★つまみが 画面の 外＝押せていない★').toBe(true);
  return hb;
}

async function utsu(page, id, n) {
  const i = page.locator(`#carBody [data-car="${id}"][data-f="sort_order"]`);
  await i.fill(String(n));
  await i.dispatchEvent('change');
  await page.waitForTimeout(500);
}

test('2 番目に 3 を 打つ＝1,2,3 で 重なり0・要求は 1回で 全部の 車（消した 車は 後ろ）', async ({
  page,
}) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page, 'ok');
  expect((await narabi(page)).map((x) => x.id)).toEqual([A, B, C]);
  await utsu(page, B, 3);
  const r = await narabi(page);
  expect(r.map((x) => x.id)).toEqual([A, C, B]);
  expect(r.map((x) => x.n)).toEqual(['1', '2', '3']);
  const p = await posts(page);
  expect(p.length, '倉庫への 要求は 1回').toBe(1);
  expect(p[0]).toHaveLength(4);
  expect(p[0].map((x) => [x.device_id, x.sort_order])).toEqual([
    [A, 1],
    [C, 2],
    [B, 3],
    [D, 4],
  ]);
  // 列は company_id,device_id,sort_order,updated_at だけ（label を 送らない）
  p[0].forEach((x) =>
    expect(Object.keys(x).sort()).toEqual(['company_id', 'device_id', 'sort_order', 'updated_at'])
  );
  const k = await kura(page);
  expect(new Set(k).size, '倉庫の 番号が 重ならない').toBe(k.length);
  expect(err).toEqual([]);
});

test('返事を 捨てた 後に もう1回＝倉庫の 番号が 重ならない（S1）', async ({ page }) => {
  await hiraku(page, 'abort');
  await utsu(page, B, 3); // 倉庫には 書けた が 返事が 来ない
  await expect(page.locator('#err')).toContainText('順番を保存できたか確かめられませんでした');
  // 読み直して 倉庫に 合わせた 並び
  expect((await narabi(page)).map((x) => x.id)).toEqual([A, C, B]);
  await utsu(page, A, 3);
  const k = await kura(page);
  expect(new Set(k).size).toBe(k.length);
  expect((await narabi(page)).map((x) => x.n)).toEqual(['1', '2', '3']);
});

test('保存 失敗（500）＝赤字と 元の 並び', async ({ page }) => {
  await hiraku(page, 'fail');
  await utsu(page, B, 3);
  await expect(page.locator('#err')).toContainText('順番を保存できたか確かめられませんでした');
  const r = await narabi(page);
  expect(r.map((x) => x.id)).toEqual([A, B, C]);
  expect(r.map((x) => x.n)).toEqual(['1', '2', '3']);
});

test('長押しで 3 番目を 1 番目へ＝1,2,3', async ({ page }) => {
  await hiraku(page, 'ok');
  const hb = await tsumamiMiseru(page, C);
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(550);
  // 1番目の 行は 画面の 上の 外＝上の 端で 止めて 自動で 送らせる
  await page.mouse.move(hb.x + hb.width / 2, 10, { steps: 12 });
  await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 5000 });
  await page.mouse.move(hb.x + hb.width / 2, 12);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const r = await narabi(page);
  expect(r.map((x) => x.id)).toEqual([C, A, B]);
  expect(r.map((x) => x.n)).toEqual(['1', '2', '3']);
  expect((await posts(page)).length).toBe(1);
});

test('長押し せずに 動かした＝並べ替えない（倉庫へ 送らない）', async ({ page }) => {
  await hiraku(page, 'ok');
  const hb = await tsumamiMiseru(page, C);
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + hb.width / 2, hb.y - 200, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect((await narabi(page)).map((x) => x.id)).toEqual([A, B, C]);
  expect((await posts(page)).length).toBe(0);
});

for (const size of [
  { width: 280, height: 640 },
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 440, height: 956 },
  { width: 844, height: 390 },
  // 12-13 横向きの 小さい スマホ＝表だと［消す］の 列が 右に 切れた（WebKit 実測 740-798 > 667）
  { width: 667, height: 375 },
  { width: 812, height: 375 },
]) {
  test(`つまみと 欄が 見切れない ${size.width}x${size.height}`, async ({ page }) => {
    await hiraku(page, 'ok', size);
    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const bad = [];
      document
        .querySelectorAll('#carBody .car-tsumami, #carBody [data-f="sort_order"]')
        .forEach((e) => {
          const r = e.getBoundingClientRect();
          if (!r.width || r.left < -0.5 || r.right > vw + 0.5) bad.push(e.outerHTML.slice(0, 60));
        });
      // 欄と 釦は 全部（［消す］も）＝見えている 物は 画面の 幅に 収まる
      document.querySelectorAll('#carBody button, #carBody input').forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.width && (r.left < -0.5 || r.right > vw + 0.5)) bad.push(e.outerHTML.slice(0, 60));
      });
      const kesu = document.querySelectorAll('#carBody [data-kuruma-kesu]').length;
      const t = document.querySelector('#carBody .car-tsumami').getBoundingClientRect();
      return { bad, kesu, h: t.height, w: t.width };
    });
    expect(m.bad).toEqual([]);
    expect(m.kesu, '［消す］が 無い＝見ていない').toBe(3);
    expect(m.h).toBeGreaterThanOrEqual(44);
    expect(m.w).toBeGreaterThanOrEqual(44);
  });
}

// ★S2★ 今月 消した 車が 並びの 先頭に 居ても、振り直すと 後ろ（N+1）へ 回り、
//   明細の 売上1・2・3… の 順が 車タブの 表の 順と 合って 消した 車が 最後（記録が 在る 時）
//   ★12-14 すぐ消す★ 記録の 無い 期の 明細には 消した 車の 列が 出ない
test('S2 消した 車が 先頭でも 振り直すと 後ろ・明細の 売上n は 表と 同じ 順で 消した 車が 最後', async ({
  page,
}) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  const ima = new Date();
  const tsuki1 = ima.getFullYear() + '-' + String(ima.getMonth() + 1).padStart(2, '0') + '-01';
  const labels = [
    { company_id: CO, device_id: D, label: '4004', sort_order: 1 },
    { company_id: CO, device_id: A, label: '1001', sort_order: 2 },
    { company_id: CO, device_id: B, label: '2002', sort_order: 3 },
    { company_id: CO, device_id: C, label: '3003', sort_order: 4 },
  ];
  const kesu = [{ device_id: D, deleted_on: tsuki1 }];
  await hiraku(page, 'ok', null, { labels, kesu, ima: true });
  expect((await narabi(page)).map((x) => x.id)).toEqual([A, B, C]);
  await utsu(page, C, 1);
  const hyou = await narabi(page);
  expect(hyou.map((x) => x.id)).toEqual([C, A, B]);
  expect(hyou.map((x) => x.n)).toEqual(['1', '2', '3']);
  const p = await posts(page);
  expect(p.length, '倉庫への 要求は 1回').toBe(1);
  expect(p[0].map((x) => [x.device_id, x.sort_order])).toEqual([
    [C, 1],
    [A, 2],
    [B, 3],
    [D, 4],
  ]);
  // 明細（事務所の 画面の 紙・1人目の 1枚目）を 開き直す＝倉庫の 並びは 振り直した 後の 物
  const uriYomu = async (dKiroku) => {
    await hiraku(page, 'ok', null, { labels, kesu, ima: true, ura: '/kyuryo.html', dKiroku });
    await expect(page.locator('#slips .kami-mado .hn-kami-waku').first()).toBeVisible({
      timeout: 15000,
    });
    return page.evaluate(() => {
      const w = document.querySelector('#slips .kami-mado .hn-kami-waku');
      const out = [];
      w.querySelectorAll('th').forEach((th) => {
        const d = th.querySelector('div');
        const m = /^売上(\d+)$/.exec(((d && d.textContent) || '').trim());
        if (m) out.push([m[1], th.textContent.replace(d.textContent, '').trim()]);
      });
      return out;
    });
  };
  expect(await uriYomu(true), '★明細の 売上n が 表の 順（消した 車は 最後）と 違う★').toEqual([
    ['1', '3003'],
    ['2', '1001'],
    ['3', '2002'],
    ['4', '4004'],
  ]);
  expect(
    await uriYomu(false),
    '★記録の 無い 消した 車の 列が 明細に 出た（12-14 すぐ消す）★'
  ).toEqual([
    ['1', '3003'],
    ['2', '1001'],
    ['3', '2002'],
  ]);
  expect(err, '★画面が 落ちた★').toEqual([]);
});

// ★本番前 taiketsu 止め1（12-13）★ 札の 行が 無い 車（記録は 在る）は 振り直しで 行を 作らない
//   行を 作ると 記録の 無い 月の 明細にも 空の 売上列が 出る＝送るのは 行の 在る 車だけ・動かす 車に 行が 無ければ 保存しない
test('札の 行が 無い 車は 送らない・その 車を 動かすと 保存せず 先に 名前を', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  const labels = [
    { company_id: CO, device_id: A, label: '1001', sort_order: 1 },
    { company_id: CO, device_id: B, label: '2002', sort_order: 2 },
    { company_id: CO, device_id: D, label: '4004', sort_order: 3 },
  ];
  await hiraku(page, 'ok', null, { labels });
  expect((await narabi(page)).map((x) => x.id)).toEqual([A, B, C]);
  await utsu(page, A, 2);
  const p = await posts(page);
  expect(p.length, '倉庫への 要求は 1回').toBe(1);
  expect(
    p[0].map((x) => [x.device_id, x.sort_order]),
    '★行の 無い 車を 送った★'
  ).toEqual([
    [B, 1],
    [A, 2],
    [D, 3],
  ]);
  expect(await page.evaluate((c) => window.__KURA.some((l) => l.device_id === c), C)).toBe(false);
  await utsu(page, C, 1);
  expect((await posts(page)).length, '★行の 無い 車を 動かして 送った★').toBe(1);
  await expect(page.locator('#err')).toContainText('先に車の名前を');
  expect((await narabi(page)).map((x) => x.id)).toEqual([B, A, C]);
  expect(err).toEqual([]);
});
