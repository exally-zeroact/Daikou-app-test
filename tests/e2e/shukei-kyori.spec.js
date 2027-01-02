// ============================================================
// ★★月次集計の「距離」（年間／月ごと／日ごと）★★ 2026-09-05（司さん）
//
//   ★司さんの言葉★
//     「★Excelの 代行計算表2026の 距離の シートのように
//        回数、総走行距離、実車距離は どこに いれてる？★」
//     「★年間と 月ごと 日ごと 同じように 集計の 距離の 中でも
//        ボタンで 切り替えて 見れるようにして★」「★回数もど★」
//
//   ★実物の Excel「距離」シート（2026-09-05 実測）★
//     上 … 回数 4,254 ／ 実車距離 28,780.1 ／ 総距離 64,181.7（年の 合計）
//     下 … 日付・回数・実車距離・総距離 を 月ごとに 横へ 12か月ぶん
//   ⇒ ★同じ 3つ★を 年間／月ごと／日ごと で 出す
//
//   ★★わざと壊して 赤に なる事を 見た（2026-09-05 実測）★★
//     ①回数の 列を 出さない ……………… ★赤★
//     ②実車距離に 総走行距離を 入れる … ★赤★（年と 月と 日の 合計が 食い違う）
//     ③切り替えボタンを 消す …………… ★赤★
//     戻した後 … ★緑★
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

// ★本物と 同じ 形の 見本★（2つの 月に またがる／除外が 1本 混ざる）
const CO = '11111111-2222-3333-4444-555555555555';
const SHIFTS = [
  {
    shift_id: 's1',
    device_id: 'd1',
    started_at: '2026-01-02T10:00:00+09:00',
    ended_at: '2026-01-02T18:00:00+09:00',
    elapsed_sec: 28800,
    fare_total_yen: 20000,
    trip_count: 18,
    actual_total_m: 106700,
    total_distance_m: 218000,
  },
  {
    shift_id: 's2',
    device_id: 'd1',
    started_at: '2026-01-03T10:00:00+09:00',
    ended_at: '2026-01-03T18:00:00+09:00',
    elapsed_sec: 28800,
    fare_total_yen: 21000,
    trip_count: 14,
    actual_total_m: 127700,
    total_distance_m: 257600,
  },
  {
    shift_id: 's3',
    device_id: 'd2',
    started_at: '2026-02-02T10:00:00+09:00',
    ended_at: '2026-02-02T18:00:00+09:00',
    elapsed_sec: 28800,
    fare_total_yen: 9000,
    trip_count: 9,
    actual_total_m: 104400,
    total_distance_m: 204000,
  },
];
// ★答え（手で 足した）★
const KOTAE = {
  kaisuu: 18 + 14 + 9,
  jissha: (106700 + 127700 + 104400) / 1000,
  sou: (218000 + 257600 + 204000) / 1000,
};

function tsukuru(dir, ed) {
  const moto = fs.readFileSync(path.join(dir, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: CO, name: '見張り用' };
  return (
    moto +
    ';(function(){var S=window.DKSession;var co=' +
    JSON.stringify(co) +
    ';var SH=' +
    JSON.stringify(SHIFTS) +
    ';var ED=' +
    JSON.stringify(ed || []) +
    ';' +
    'function rows(p){ if(p.indexOf("dk_shifts")===0)return SH; if(p.indexOf("dk_shift_edits")===0)return ED; return [];}' +
    'S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    'S.rest=function(s,p){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}});return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();'
  );
}

async function hiraku(page, ed) {
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(__dirname, ed),
    })
  );
  await page.setViewportSize({ width: 390, height: 900 });
  // ★時計を 止める★ 2027-01-01：中身は 2026年・画面は 今日の 年で 開く ⇒ 年を またぐと 0円で 赤（空で 緑も）
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  // ★10-05★ 細かい 表は 畳んだ（主役は 紙）＝司さんと 同じく 開いてから 見る
  await page.locator('#motoHyou > summary').click({ timeout: 15000 });
  await page.locator('#kyoriTbl').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1200);
}

function yomu(page) {
  return page.evaluate(() => {
    const head = [...document.querySelectorAll('#kyoriHead th')].map((x) => x.textContent.trim());
    const rows = [...document.querySelectorAll('#kyoriBody tr')].map((tr) =>
      [...tr.children].map((td) => td.textContent.trim())
    );
    return { head: head, rows: rows };
  });
}

test('★年間／月ごと／日ごと で 切り替わり、合計は どれも 同じ★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page);

  // ★出だしは 月ごと★
  let r = await yomu(page);
  console.log('★月ごと★ 見出し ' + JSON.stringify(r.head));
  expect(r.head, '★Excel と 同じ 3つが ありません★').toEqual([
    '月',
    '回数',
    '実車距離',
    '総走行距離',
  ]);
  expect(r.rows.length, '★12ヶ月ぶん 出ていません★').toBe(13); // 12ヶ月 + 合計
  const tsuki1 = r.rows.find((x) => x[0] === '1月');
  console.log('★1月★ ' + JSON.stringify(tsuki1));
  expect(tsuki1[1], '★1月の 回数が 違います★').toBe(String(18 + 14));
  expect(tsuki1[2], '★1月の 実車距離が 違います★').toBe('234.4 km');
  expect(tsuki1[3], '★1月の 総走行距離が 違います★').toBe('475.6 km');

  const gou = (x) => x[x.length - 1];
  const mGou = gou(r.rows);
  console.log('★月ごとの 合計★ ' + JSON.stringify(mGou));
  expect(mGou[1], '★合計の 回数が 違います★').toBe(String(KOTAE.kaisuu));
  expect(mGou[2], '★合計の 実車距離が 違います★').toBe(KOTAE.jissha.toFixed(1) + ' km');
  expect(mGou[3], '★合計の 総走行距離が 違います★').toBe(KOTAE.sou.toFixed(1) + ' km');

  // ★年間★
  await page.locator('[data-kyori="year"]').click();
  await page.waitForTimeout(400);
  r = await yomu(page);
  console.log('★年間★ ' + JSON.stringify(r.rows));
  expect(r.head[0], '★見出しが 年に なっていません★').toBe('年');
  expect(r.rows[0][1], '★年の 回数が 違います★').toBe(String(KOTAE.kaisuu));
  expect(r.rows[0][2], '★年の 実車距離が 違います★').toBe(KOTAE.jissha.toFixed(1) + ' km');
  expect(r.rows[0][3], '★年の 総走行距離が 違います★').toBe(KOTAE.sou.toFixed(1) + ' km');

  // ★★日ごとは 1ヶ月ぶんだけ★★ 2026-09-05（司さん「日毎は 1ヶ月分だけに しろや」）
  //   ★前は 1年ぶん 出していた★（実測 336日＝表 13,787px＝★画面 20枚ぶん★）
  //   ⇒ ★上の「月ごと」で 押した 月★の 日数だけ 出す
  //   ⇒ 押していない 時は ★今の 月★（この 見本には 記録が 無いので 「記録がありません」と 言う）
  await page.locator('[data-kyori="day"]').click();
  await page.waitForTimeout(400);
  r = await yomu(page);
  console.log('★日ごと（月を 押す前）★ ' + JSON.stringify(r.rows));
  expect(r.rows[0][0], '★0件を 黙って 空に しています★').toBe('この月は記録がありません');

  // ★1月の 行を 押す ⇒ 日ごとも 1月に なる★
  await page.locator('#tbody [data-m="1"]').click();
  await page.waitForTimeout(500);
  r = await yomu(page);
  console.log('★日ごと（1月）★ ' + JSON.stringify(r));
  expect(r.head[0], '★見出しに 月が 出ていません★').toBe('1月の日');
  expect(r.rows.length, '★1月に 走った 日の 数が 違います★').toBe(2 + 1); // 2日 + 合計
  expect(r.rows[0][0], '★日付の 出し方が 違います★').toBe('02日');
  expect(r.rows[0][1], '★1/2 の 回数が 違います★').toBe('18');
  expect(r.rows[0][2], '★1/2 の 実車距離が 違います★').toBe('106.7 km');
  expect(r.rows[0][3], '★1/2 の 総走行距離が 違います★').toBe('218.0 km');

  // ★★合計は「出している 分」と 同じ★★（年の 合計を 出すと 足し算が 合わない）
  const dGou = gou(r.rows);
  expect(dGou[1], '★1月の 合計の 回数が 違います★').toBe(String(18 + 14));
  expect(dGou[2], '★1月の 合計の 実車距離が 違います★').toBe('234.4 km');
  expect(dGou[3], '★1月の 合計の 総走行距離が 違います★').toBe('475.6 km');

  expect(err, '★画面が 落ちました★').toEqual([]);
  // ★★多い時は 箱の 中で スクロール★★ 2026-09-05（司さん）
  //   「それを 多いけん スクロールして 見せるようにしろ」
  //   ★ページを 伸ばさない★＝下の 帯や 他の 箱が 遠くへ 行かない
  const sc = await page.evaluate(() => {
    const box = document.querySelector('.kyori-sc');
    const t = document.getElementById('kyoriTbl');
    const cs = getComputedStyle(box);
    const th = box.querySelector('thead th');
    return {
      overflowY: cs.overflowY,
      hakoH: Math.round(box.getBoundingClientRect().height),
      hyouH: Math.round(t.getBoundingClientRect().height),
      mado: window.innerHeight,
      thKotei: th ? getComputedStyle(th).position : null,
    };
  });
  console.log('★スクロール★ ' + JSON.stringify(sc));
  expect(sc.overflowY, '★縦に スクロールしません★').toBe('auto');
  expect(sc.hakoH, '★箱が 窓より 大きい（ページが 伸びます）★').toBeLessThan(sc.mado);
  expect(sc.thKotei, '★見出しが 貼り付いていません★').toBe('sticky');

  await page.locator('#kyoriTbl').scrollIntoViewIfNeeded();
  await page.screenshot({
    path: 'C:/Users/zeroa/dk-tokei-2026-09-02/tokei/shot-kyori.png',
  });
});

test('★押した ボタンが どれか 分かる★', async ({ page }) => {
  await hiraku(page);
  const ima = () =>
    page.evaluate(() => {
      const b = document.querySelector('[data-kyori][aria-current]');
      return b ? b.getAttribute('data-kyori') : null;
    });
  expect(await ima(), '★出だしが 月ごとで ありません★').toBe('month');
  await page.locator('[data-kyori="year"]').click();
  await page.waitForTimeout(300);
  expect(await ima(), '★年間に なっていません★').toBe('year');
  await page.locator('[data-kyori="day"]').click();
  await page.waitForTimeout(300);
  expect(await ima(), '★日ごとに なっていません★').toBe('day');

  // ★★色でも 分かる事を 数える★★ 2026-09-05
  //   ★絵を 開いたら 3つとも 同じ 色だった★（この画面には 薄い 見た目が 無かった）
  //   ⇒ ★選ばれている 物と いない 物で 背景が 違う事★を 機械で 見る
  const iro = await page.evaluate(() =>
    [...document.querySelectorAll('[data-kyori]')].map((b) => ({
      m: b.getAttribute('data-kyori'),
      on: b.hasAttribute('aria-current'),
      bg: getComputedStyle(b).backgroundColor,
    }))
  );
  console.log('★ボタンの 色★ ' + JSON.stringify(iro));
  const erabareta = iro.filter((x) => x.on).map((x) => x.bg);
  const sonota = iro.filter((x) => !x.on).map((x) => x.bg);
  expect(erabareta.length, '★選ばれている 物が 1つでは ありません★').toBe(1);
  expect(
    sonota.filter((x) => x === erabareta[0]),
    '★選ばれている 物と 同じ 色の ボタンが あります（見分けが つきません）★'
  ).toEqual([]);
});

// ★★行が 多い時に 箱の 中で 止まるか★★ 2026-09-05（司さん）
//   「それを 多いけん スクロールして 見せるようにしろ」
//   ★上の 見本は 3日ぶんで 元から 窓に 収まる★ので 別に 1ヶ月ぶんで 見る
//   ★実測（直す前）★ 1ヶ月＝29行で 表 1,222px ⇒ ページ 5.4画面
//   ★★わざと壊して 赤に なる事を 見た★★ … max-height を none に する ⇒ ★赤★
test('★1ヶ月ぶんでも 箱の 中で 止まる★', async ({ page }) => {
  const HITOTSUKI = [];
  for (let d = 1; d <= 28; d++) {
    const dd = (d < 10 ? '0' : '') + d;
    HITOTSUKI.push({
      shift_id: 's' + dd,
      device_id: 'd1',
      started_at: '2026-01-' + dd + 'T10:00:00+09:00',
      ended_at: '2026-01-' + dd + 'T18:00:00+09:00',
      elapsed_sec: 28800,
      fare_total_yen: 20000,
      trip_count: 18,
      actual_total_m: 106700,
      total_distance_m: 218000,
    });
  }
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: CO, name: '見張り用' };
  const t =
    moto +
    ';(function(){var S=window.DKSession;var co=' +
    JSON.stringify(co) +
    ';var SH=' +
    JSON.stringify(HITOTSUKI) +
    ';' +
    'function rows(p){ if(p.indexOf("dk_shifts")===0)return SH; return [];}' +
    'S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    'S.rest=function(s,p){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}});return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();';
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: t })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  // ★10-05★ 細かい 表は 畳んだ（主役は 紙）＝司さんと 同じく 開いてから 見る
  await page.locator('#motoHyou > summary').click({ timeout: 15000 });
  await page.locator('#kyoriTbl').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.locator('#tbody [data-m="1"]').click();
  await page.waitForTimeout(400);
  await page.locator('[data-kyori="day"]').click();
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    // ★★箱は 表から 辿る★★ 2026-09-05
    //   ★.kyori-sc は 売上と 距離の 2つ あります★（売上の箱が 先）
    //   querySelector で 先頭を 掴むと ★売上の 箱を 測って しまい★
    //   中に #kyoriBody の 行が 無いので ★見える 日数 0★に なりました（実際に なった）
    const t2 = document.getElementById('kyoriTbl');
    const box = t2.closest('.kyori-sc');
    box.scrollTop = 99999;
    return {
      gyou: document.querySelectorAll('#kyoriBody tr').length,
      hakoH: Math.round(box.getBoundingClientRect().height),
      hyouH: Math.round(t2.getBoundingClientRect().height),
      sukuroru: box.scrollTop > 0,
      page: Math.round(document.body.scrollHeight),
      mado: window.innerHeight,
    };
  });
  console.log('★1ヶ月ぶん★ ' + JSON.stringify(r) + ' ＝ ' + (r.page / r.mado).toFixed(1) + '画面');
  expect(r.gyou, '★1ヶ月ぶん 出ていません★').toBe(29);
  // ★★2026-09-05 紙の 表に なりました★★（司さん「紙にして スクロールせんでええようにしろ」）
  //   ★字 13px→11px・ますの 余白 8px→3px★に なったので 表の 高さが 縮みました
  //   ★実測★ 1,222px → ★638px★（29行）
  //   ⇒ ★中で 縦に スクロールする★事は 変わらない（箱 447px より 高い）
  expect(r.hyouH, '★表が 短すぎます（見本が 効いていません）★').toBeGreaterThan(500);
  expect(r.hakoH, '★箱が 窓より 大きい（ページが 伸びます）★').toBeLessThan(r.mado);
  expect(r.sukuroru, '★中で スクロールしません★').toBe(true);

  // ★★何日ぶん 見えるか★★ 2026-09-05（司さん「何日分の 窓に しとんど」「バランス考えて」）
  //   ★締めの 区切りが 1〜10日／11〜20日／21〜末日★なので ★10日★で 揃えた
  //   ★前は vh で 決めていて 端末で 6〜8行に ぶれた★（iPhone13 8／SE 6）
  //   ⇒ px で 決めて どの 端末でも 10日ぶん（★小さい SE だけ 8日★＝窓の 60%で 止める）
  const mieru = await page.evaluate(() => {
    const box = document.getElementById('kyoriTbl').closest('.kyori-sc');
    box.scrollTop = 0;
    const b2 = box.getBoundingClientRect();
    const th = box.querySelector('thead th').getBoundingClientRect();
    return [...box.querySelectorAll('#kyoriBody tr')].filter((tr) => {
      const q = tr.getBoundingClientRect();
      return q.top >= th.bottom - 1 && q.bottom <= b2.bottom + 1;
    }).length;
  });
  console.log('★見える 日数★ ' + mieru + '日ぶん');
  expect(mieru, '★見える 日数が 減りました★').toBeGreaterThanOrEqual(8);
  expect(mieru, '★大きすぎます（下の 箱が 隠れます）★').toBeLessThanOrEqual(12);
});

// ★★月の 選び方は 代行請求書アプリと 同じ★★ 2026-09-06（司さん）
//   ★司さんの言葉★「これを 代行請求書アプリのように 月を 選んだら…」
//                   「代行請求書のアプリの月選ぶボタン見てこい」
//   ★1度 外しました★ … ボタンを 12個 並べた ⇒ ★実物と 違う★と 言われた
//   ★実物を 見て 合わせた★ … daikou-seikyu.html 3290-3296行
//     <div class="filterbar"> の 中に <select class="fselect">
//     1行目は「― 月を選択 ―」＝★選ぶ 1つ★（ボタンを 並べない）
//   ★中身が 在る 月には ●★
//   ★★わざと壊して 赤に なる事を 見た（2026-09-06 実測）★★
//     ①tsukibar() の 呼び出しを 消す … ★赤★
//     ②選んでも 月が 変わらない ように する … ★赤★
test('★★月を 選ぶと 内訳が 切り替わる（代行請求書と 同じ 形）★★', async ({ page }) => {
  await hiraku(page);
  const mae = await page.evaluate(() => {
    const s = document.getElementById('tsukiSel');
    const bar = s ? s.closest('.filterbar') : null;
    return {
      aru: !!s,
      cls: s ? s.className : '',
      bar: !!bar,
      kazu: s ? s.options.length : 0,
      atama: s && s.options.length ? s.options[0].textContent.trim() : '',
      ima: s ? s.value : '',
      ttl: (document.getElementById('oneTtl') || {}).textContent || '',
    };
  });
  // eslint-disable-next-line no-console
  console.log('★はじめ★ ' + JSON.stringify(mae));
  expect(mae.aru, '★月を 選ぶ 所が ありません★').toBe(true);
  // ★代行請求書アプリと 同じ 形★（filterbar の 中の fselect）
  expect(mae.cls, '★fselect（実物と 同じ 形）に なっていません★').toContain('fselect');
  expect(mae.bar, '★filterbar の 中に 入っていません★').toBe(true);
  expect(mae.kazu, '★全体＋12ヶ月＝13行 ありません★').toBe(13);
  expect(mae.atama, '★1行目が 1年の 合計に なっていません★').toContain('1年の合計');
  expect(mae.ttl, '★まるごとの 内訳に なっていません★').toContain('まるごと');

  // ★9月を 選ぶ★
  await page.selectOption('#tsukiSel', '9');
  await page.waitForTimeout(400);
  const ato = await page.evaluate(() => ({
    ima: (document.getElementById('tsukiSel') || {}).value || '',
    ttl: (document.getElementById('oneTtl') || {}).textContent || '',
  }));
  // eslint-disable-next-line no-console
  console.log('★9月を 選んだ後★ ' + JSON.stringify(ato));
  expect(ato.ima, '★選んだ 月が 残っていません★').toBe('9');
  expect(ato.ttl, '★内訳が その月に 切り替わっていません★').toContain('9月の内訳');
});

// ★★内訳も 紙で 見せる★★ 2026-09-06（司さん「なんで紙で見せるになってないんど」）
//   ★前★ 1つ 1つが 大きい 箱＝11個で ★画面 3枚ぶん★（スクロールしないと 読めない）
//   ★司さんの 前の 指示★「給料明細以外は 分かりやすいように 紙にして
//                         スクロールせんでええようにしろ」
//   ⇒ 月ごと・売上表・料金表と ★同じ table.kami★（罫線の 紙）に そろえる
//   ★★わざと壊して 赤に なる事を 見た（2026-09-06 実測）★★
//     ①紙を やめて 元の 箱に 戻す … ★赤★
//     ②項目を 1つ 減らす ……… ★赤★（11行 の 数が 合わない）
test('★★内訳が 紙（罫線の表）で 出る／短い★★', async ({ page }) => {
  await hiraku(page);
  const r = await page.evaluate(() => {
    const box = document.getElementById('kpis');
    const t = box ? box.querySelector('table.kami') : null;
    const tr = t ? [...t.querySelectorAll('tbody tr')] : [];
    return {
      kami: !!t,
      head: t ? [...t.querySelectorAll('thead th')].map((x) => x.textContent.trim()) : [],
      gyou: tr.length,
      hi: t ? t.querySelectorAll('tbody tr.hi').length : 0,
      atama: tr.length ? tr[0].children[0].textContent.trim() : '',
      takasa: box ? Math.round(box.getBoundingClientRect().height) : 0,
      hamidashi: box ? box.scrollWidth - box.clientWidth : 0,
    };
  });
  // eslint-disable-next-line no-console
  console.log('★内訳の 紙★ ' + JSON.stringify(r));
  expect(r.kami, '★紙（罫線の表）に なっていません★').toBe(true);
  expect(r.head, '★見出しが 違います★').toEqual(['項目', '金額']);
  expect(r.gyou, '★項目の 数が 合いません★').toBe(11);
  expect(r.hi, '★大事な 行（売上・会社に残る分）の 印が ありません★').toBe(2);
  expect(r.atama, '★1行目が 売上では ありません★').toContain('売上');
  // ★横に すべらない★（司さんの 決め）
  expect(r.hamidashi, '★横に はみ出しています★').toBeLessThanOrEqual(1);
  // ★短い★＝1画面（844px）に 収まる
  expect(r.takasa, '★長すぎます（画面に 収まりません）★').toBeLessThan(844);
});

// ★★事務所が 直した 回数・距離（dk_shift_edits の *_naoshi）で 数える★★ 2026-10-25
//   （入力の 画面で メーターの 車の 回数・距離を 直せる＝月次の 距離も 直した 数・UriageAgg.kazuOf の 1か所）
//   わざと壊す：shukei.html の kyoriTasu で kazuOf を 通さず x.trip_count を 足す ⇒ ★赤★（1月が 32回・234.4 km の まま）
test('★直した 回数・実車距離で 1月を 数える（総走行は メーターの まま）★', async ({ page }) => {
  await hiraku(page, [{ shift_id: 's1', trip_count_naoshi: 20, actual_total_m_naoshi: 110000 }]);
  const r = await yomu(page);
  const tsuki1 = r.rows.find((x) => x[0] === '1月');
  expect(tsuki1[1], '★直した 回数で 数えていない★').toBe(String(20 + 14));
  expect(tsuki1[2], '★直した 実車距離で 数えていない★').toBe('237.7 km');
  expect(tsuki1[3]).toBe('475.6 km');
});
