// ============================================================
// ★★見張り：お金の 日ごと（js/kane-hi.js）が 無い・作れない ⇒ 止めの 字・お金の マスは 0★★ 2026-12-20 U2a
//   紙 reports/daikome_uriage_a4_u2a_v3.1_2026-12-20.md R3（T1）
//   ①/js/kane-hi.js が 届かない（abort）⇒「読み込みに失敗しました。通信を確認してください。」・表と 紙は 空
//   ②A年（2026）を 読めた 後、B年（2027）へ 変えた 時に KaneHi.paysTsukuru が throw
//     ⇒ 年の 札は B・止めの 字・前の 年の 額（23,000）を 出さない・請求書の 知らせを 出さない
//   ★わざと壊して 赤に なるか＝未測定★（テスト線へ 押す前は 手元で e2e を 回さない 決まり＝CI の chromium で 測る）
//     壊す 案：recalc の catch で kaneHiDame() を 呼ばない ⇒ ②が 赤の 筈／load の 頭の !window.KaneHi を 外す ⇒ ①が 赤の 筈
//     同じ 止めの 形（kaneHiDame の 中身・load と recalc の 頭・render の 分かれ）は 単体 tests/unit/kane-hi.test.js ④で 字を 見ている
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const CO = '11111111-2222-3333-4444-555555555555';
const E = '読み込みに失敗しました。通信を確認してください。';
test.use({ timezoneId: 'Asia/Tokyo' });

function shift(id, dev, hi, yen) {
  return {
    shift_id: id,
    device_id: dev,
    started_at: hi + 'T20:00:00+09:00',
    ended_at: hi + 'T23:00:00+09:00',
    elapsed_sec: 10800,
    fare_total_yen: yen,
    trip_count: 1,
    actual_total_m: 1000,
    total_distance_m: 2000,
  };
}
const T = {
  dk_shifts: [
    shift('s1', 'd1', '2026-01-10', 3000),
    shift('s2', 'd1', '2026-12-15', 20000),
    shift('s3', 'd1', '2027-01-10', 7000),
  ],
  dk_device_labels: [{ device_id: 'd1', label: '1号車', sort_order: 1 }],
  dk_payroll_settings: [
    {
      company_id: CO,
      period_end_mode: 'shime',
      period_shime: { kind: 'tsuki', hi: [20], nazuke: 'shime' },
    },
  ],
};

function tsukuru() {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: CO, name: '見張り用' };
  return (
    moto +
    ';(function(){var S=window.DKSession;var co=' +
    JSON.stringify(co) +
    ';var T=' +
    JSON.stringify(T) +
    ';' +
    'function rows(p){var na=String(p).split("?")[0];return T[na]||[];}' +
    'S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co,list:[co]};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    'S.rest=function(s,p){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}});return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();'
  );
}

async function hiraku(page, kaneHiAbort) {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00+09:00'));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(),
    })
  );
  if (kaneHiAbort) await page.route('**/js/kane-hi.js*', (r) => r.abort());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
}

// お金の マス（表・札・紙）の 字を 全部
const kaneNoMasu = () =>
  ['tbody', 'tbody2', 'tbody3', 'kpis', 'uriBody', 'kyoriBody', 'dkBody', 'kamiMado']
    .map((id) => (document.getElementById(id) || {}).textContent || '')
    .join('');

test('★①kane-hi.js が 届かない⇒止めの 字・お金の マスは 0★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page, true);
  await page.waitForFunction((e) => (document.getElementById('err') || {}).textContent === e, E, {
    timeout: 15000,
  });
  await page.waitForTimeout(800);
  const r = {
    err: await page.evaluate(() => document.getElementById('err').textContent),
    kane: await page.evaluate(kaneNoMasu),
  };
  expect(r.err).toBe(E);
  expect(r.kane, '★お金の マスが 出た★').not.toMatch(/\d/);
  expect(err).toEqual([]);
});

test('★②年を 変えた 後に paysTsukuru が throw⇒B年の 札・止めの 字・前の 年の 額を 出さない★', async ({
  page,
}) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page, false);
  await page.waitForFunction(
    () => document.getElementById('yearLabel').textContent === '2026年',
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-uri="year"]').click());
  await page.waitForTimeout(300);
  const a = await page.evaluate(kaneNoMasu);
  expect(a, '★A年（2026）の 額が 出ていない（場面が 作れていない）★').toContain('23,000');

  await page.evaluate(() => {
    window.KaneHi.paysTsukuru = function () {
      throw new Error('わざと');
    };
    document.getElementById('nextY').click();
  });
  await page.waitForFunction(
    (e) =>
      document.getElementById('yearLabel').textContent === '2027年' &&
      (document.getElementById('err') || {}).textContent === e,
    E,
    { timeout: 15000 }
  );
  await page.waitForTimeout(800);
  const b = await page.evaluate(() => ({
    year: document.getElementById('yearLabel').textContent,
    err: document.getElementById('err').textContent,
    shirase: (document.getElementById('seikyuShirase') || {}).textContent || '',
  }));
  const kane = await page.evaluate(kaneNoMasu);
  expect(b.year).toBe('2027年');
  expect(b.err).toBe(E);
  expect(kane, '★前の 年の 額が 残った★').not.toContain('23,000');
  expect(kane, '★お金の マスが 出た★').not.toMatch(/\d/);
  expect(b.shirase, '★請求書の 知らせが 出た★').toBe('');
  expect(err).toEqual([]);
});
