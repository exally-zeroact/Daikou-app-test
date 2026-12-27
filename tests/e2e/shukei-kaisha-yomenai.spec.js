// ============================================================
// ★★見張り：月次集計＝会社が 読めない・無い・選んでいない 時の 画面★★ 2026-12-27 J9a00
//   前：読めない（401/403/500・誰か 分からない）会社に「会社を登録してください」と 出た。
//       通信が 切れると #sub と 紙の 所が「読み込み中…」の まま。細かい 表の 切り替えを 押すと 0 の 行が 出た。
//   今：F（読めない）／Z（0件）／C（2件 以上・選んでいない）の 訳が、札・切り替え・年を 押しても 残る。
//   ★出る 字は この 試験に 手で 書く★（shukei.html から 読まない）
//   ★わざと壊して 赤に なった 記録★（2026-12-27・chromium・15本の うち）
//     !r.ok を 見ない＝1本 赤／noUid を 見ない＝1本 赤／kaneHiNai が 会社の 訳を 上書き＝1本 赤
//     電子決済の 描きが 会社の 訳を 見ない＝13本 赤／紙の 札が 会社の 訳を 見ない＝13本 赤
//     訳の 行を 折り返さない＝狭い 幅の 試験が 赤（chromium・webkit とも）
//   倉庫は 偽物だけ（DKSession.myCompanies・rest・softList を 差し替え）
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const CO = '11111111-2222-3333-4444-555555555555';
const CO2 = '66666666-7777-8888-9999-000000000000';
test.use({ timezoneId: 'Asia/Tokyo' });

const F = {
  sub: '',
  err: '会社の読み込みに失敗しました。通信を確認してください。',
  msg: '',
  bun: '会社の読み込みに失敗しました。通信を確認してください。',
};
const Z = {
  sub: '会社が登録されていません',
  err: '',
  msg: '先に「会社設定」で会社を登録してください。',
  bun: '先に「会社設定」で会社を登録してください。',
};
const C = {
  sub: '会社を選んでください',
  err: '',
  msg: '会社が複数あります。事務所の画面でどの会社を出すか選んでください。',
  bun: '会社が複数あります。事務所の画面でどの会社を出すか選んでください。',
};

function shift(id, hi, yen) {
  return {
    shift_id: id,
    device_id: 'd1',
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
  dk_shifts: [shift('s1', '2026-01-10', 3000), shift('s2', '2026-12-15', 20000)],
  dk_device_labels: [{ device_id: 'd1', label: '1号車', sort_order: 1 }],
  dk_payroll_settings: [
    {
      company_id: CO,
      period_end_mode: 'shime',
      period_shime: { kind: 'tsuki', hi: [20], nazuke: 'shime' },
    },
  ],
};

// myCompanies の 返事（js の 字）。js(x)＝json() が x を 返す
const js = (x) => 'json:function(){return Promise.resolve(' + JSON.stringify(x) + ');}';
const ok = (x) => 'Promise.resolve({ok:true,status:200,' + js(x) + '})';
const ICHI = [{ company_id: CO, name: '見張り用' }];
const HENJI = {
  noUid: 'Promise.resolve({ok:false,noUid:true,status:0})', // js/dk-session.js と 同じ 形
  // noUid の 印だけで 止まるか（ok に 頼らない）
  'noUid（ok は true）': 'Promise.resolve({ok:true,noUid:true,status:200,' + js([]) + '})',
  返事が無い: 'Promise.resolve(null)',
  401: 'Promise.resolve({ok:false,status:401,' + js({ message: 'JWT expired' }) + '})',
  403: 'Promise.resolve({ok:false,status:403,' + js({ message: 'permission denied' }) + '})',
  // 中身が 配列でも ok で なければ 読めていない（0件と 取り違えない）
  500: 'Promise.resolve({ok:false,status:500,' + js([]) + '})',
  '200 だが 配列でない': ok({ message: 'x' }),
  通信が切れた: 'Promise.reject(new TypeError("Failed to fetch"))',
  jsonが読めない:
    'Promise.resolve({ok:true,status:200,json:function(){return Promise.reject(new SyntaxError("Unexpected token"));}})',
  会社のidが無い行: ok([{ name: '見張り用' }]),
};

function tsukuru(henji, loadNageru) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  return (
    moto +
    ';(function(){var S=window.DKSession;var T=' +
    JSON.stringify(T) +
    ';function rows(p){return T[String(p).split("?")[0]]||[];}' +
    'S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return null;};' + // pickCompany は 本物
    'S.myCompanies=function(){return ' +
    henji +
    ';};' +
    'S.rest=function(s,p){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}});return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};' +
    // 1回目＝画面の 頭（var LOAD）・2回目＝load() の 中 ⇒ load() が その場で 投げる
    (loadNageru
      ? 'var n=0,mae=S.newLoadState;S.newLoadState=function(){n++;if(n>1)throw new Error("わざと");return mae();};'
      : '') +
    '})();'
  );
}

async function hiraku(page, henji, o) {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00+09:00'));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(henji, o && o.loadNageru),
    })
  );
  if (o && o.kaneHiAbort) await page.route('**/js/kane-hi.js*', (r) => r.abort());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  return err;
}

// 画面の 今（全部の 字を そのまま）
const ima = () => {
  const el = (id) => document.getElementById(id);
  const t = (id) => el(id).textContent;
  const mieru = (id) => el(id).style.display !== 'none';
  const gyou = (id) => Array.from(el(id).rows).map((r) => r.textContent);
  return {
    sub: t('sub'),
    err: t('err'),
    errMieru: mieru('err'),
    msg: t('msg'),
    msgMieru: mieru('msg'),
    kamiMsg: t('kamiMsg'),
    kamiMado: el('kamiMado').innerHTML,
    atama: ['uriHead', 'kyoriHead', 'dkHead', 'chushaHead'].map((id) => el(id).innerHTML),
    hyou: ['uriBody', 'kyoriBody', 'dkBody', 'chushaBody'].map(gyou),
    hoka: ['thead', 'tbody', 'thead2', 'tbody2', 'thead3', 'tbody3', 'kpis', 'tsukiSel'].map(
      (id) => el(id).innerHTML
    ),
    nen: t('yearLabel'),
    kakusu: ['kikanNote', 'meisaiGaiObi', 'seikyuShirase'].map(mieru),
    obi: !!el('dkUnknownBar') && el('dkUnknownBar').style.display !== 'none',
  };
};
const matsu = (x) => ({
  sub: x.sub,
  err: x.err,
  errMieru: x.err !== '',
  msg: x.msg,
  msgMieru: x.msg !== '',
  kamiMsg: x.bun,
  kamiMado: '',
  atama: ['', '', '', ''],
  hyou: [[x.bun], [x.bun], [x.bun], [x.bun]],
  hoka: ['', '', '', '', '', '', '', ''],
  nen: '—',
  kakusu: [false, false, false],
  obi: false,
});

// 押す 所 全部（紙の 札 4つ・細かい 表の 切り替え・前の 年）
const OSU = [
  '#kamiUriM',
  '#kamiSoukouN',
  '#kamiYear',
  '#kamiMonth',
  '#segKyu',
  '#segNokori',
  '#segUri',
  '[data-uri="year"]',
  '[data-uri="day"]',
  '[data-uri="month"]',
  '[data-uriwake="kuruma"]',
  '[data-uriwake="zentai"]',
  '[data-kyori="year"]',
  '[data-kyori="day"]',
  '[data-kyori="month"]',
  '#dkSegD',
  '#dkSegM',
  '#prevY',
];

async function tomaru(page, x) {
  // すぐ
  await expect.poll(() => page.evaluate(ima), { timeout: 5000 }).toEqual(matsu(x));
  // 0.5秒 後
  await page.waitForTimeout(500);
  expect(await page.evaluate(ima), '★0.5秒 後に 変わった★').toEqual(matsu(x));
  // 1つ 押す たび
  await page.locator('#motoHyou > summary').click();
  for (const s of OSU) {
    await page.locator(s).click();
    expect(await page.evaluate(ima), '★' + s + ' を 押すと 変わった★').toEqual(matsu(x));
  }
  await page.waitForTimeout(300);
  const ato = await page.evaluate(ima);
  expect(ato, '★押した 後に 変わった★').toEqual(matsu(x));
  expect(JSON.stringify([ato.atama, ato.hyou, ato.hoka]), '★表に 数が 出た★').not.toMatch(/\d/);
}

for (const na of Object.keys(HENJI)) {
  test(
    '★F 会社が 読めない（' + na + '）⇒読めなかったと 出す・登録しろと 言わない★',
    async ({ page }) => {
      const err = await hiraku(page, HENJI[na]);
      await tomaru(page, F);
      const zenbu = await page.evaluate(
        (ids) => ids.map((id) => document.getElementById(id).textContent).join(''),
        ['sub', 'err', 'msg', 'kamiCard', 'motoHyou']
      );
      expect(zenbu, '★登録の 字が 出た★').not.toContain('登録');
      expect(err).toEqual([]);
    }
  );
}

test('★Z 会社が 0件⇒会社設定で 登録★', async ({ page }) => {
  const err = await hiraku(page, ok([]));
  await tomaru(page, Z);
  expect(err).toEqual([]);
});

test('★C 会社が 2件・選んでいない⇒選んでください（登録の 字は 無い）★', async ({ page }) => {
  const err = await hiraku(page, ok([ICHI[0], { company_id: CO2, name: '見張り用2' }]));
  await tomaru(page, C);
  expect(err).toEqual([]);
});

test('★F で kane-hi.js も 無い⇒年を 押しても 会社の 訳の まま★', async ({ page }) => {
  const err = await hiraku(page, HENJI['通信が切れた'], { kaneHiAbort: true });
  await tomaru(page, F);
  expect(err).toEqual([]);
});

test('★会社は 読めて load() が その場で 投げる⇒会社の せいに しない★', async ({ page }) => {
  const err = await hiraku(page, ok(ICHI), { loadNageru: true });
  const E = '読み込みに失敗しました。通信を確認してください。';
  await expect
    .poll(() => page.evaluate(ima).then((r) => [r.sub, r.err, r.kamiMsg, r.kamiMado]), {
      timeout: 5000,
    })
    .toEqual(['見張り用', E, E, '']);
  await page.waitForTimeout(500);
  const r = await page.evaluate(ima);
  expect([r.sub, r.err, r.kamiMsg, r.kamiMado]).toEqual(['見張り用', E, E, '']);
  expect(JSON.stringify([r.atama, r.hyou, r.hoka])).not.toMatch(/\d/);
  expect(err).toEqual([]);
});

test('★1社＝名前・紙・表は 今まで通り★', async ({ page }) => {
  const err = await hiraku(page, ok(ICHI));
  await expect
    .poll(() => page.evaluate(ima).then((r) => [r.sub, r.nen, r.kamiMsg]), { timeout: 15000 })
    .toEqual(['見張り用', '2026年', '']); // 月次集計は 数字（J9b）
  await page.locator('#motoHyou > summary').click();
  await page.locator('[data-uri="year"]').click();
  await page.locator('[data-kyori="year"]').click();
  const r = await page.evaluate(ima);
  expect([r.err, r.errMieru, r.msg, r.msgMieru, r.obi]).toEqual(['', false, '', false, false]);
  expect(r.kamiMado, '★数字が 出ていない★').toContain('class="gm"');
  await page.locator('#kamiTsuki').selectOption('12');
  await expect(page.locator('#kamiMado .g-ookii')).toHaveText('20,000 円');
  expect(r.hyou[0].join('|'), '★売上＝3,000＋20,000★').toContain('23,000');
  expect(r.hyou[1].join('|'), '★距離＝実車 1+1・総 2+2 km★').toMatch(/2\.0.*4\.0/);
  expect(r.atama[2]).toContain('メーター');
  expect(r.hyou[2].length, '★電子決済＝12か月★').toBe(12);
  expect(r.atama[3]).toContain('10月の 日');
  expect(r.hoka[1], '★月ごとの 表★').toContain('20,000');
  // 札を 変えても 数字が 出る
  await page.locator('#kamiYear').click();
  const r2 = await page.evaluate(ima);
  expect(r2.kamiMsg).toBe('');
  expect(r2.kamiMado).toContain('23,000');
  // ★会社の 名前は 紙に 載る★（画面の 数字には 出ない・J9c）＝釦で 渡す 紙で 見る
  const kami = await page.evaluate(() => {
    let ji = '';
    window.KamiPdf.dasu = (mai) => {
      ji = [].concat(mai)[0].el.textContent;
      return Promise.resolve({ mai: 1, missing: [] });
    };
    document.getElementById('kamiPdf').click();
    return ji;
  });
  expect(kami, '★紙に 会社の 名前が 無い★').toContain('見張り用');
  expect(kami).toContain('23,000');
  expect(err).toEqual([]);
});

test('★細かい 表の 訳の 行は 狭い 幅でも 切れない（折り返す）★', async ({ page }) => {
  await hiraku(page, ok([ICHI[0], { company_id: CO2, name: '見張り用2' }])); // 一番 長い 訳＝C
  await expect.poll(() => page.evaluate(ima).then((r) => r.hyou[3])).toEqual([C.bun]);
  await page.locator('#motoHyou > summary').click();
  for (const width of [280, 320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    // WebKit は 幅を 変えた 直後の 1回目だけ 前の 幅の 箱を 返す（249 → 289）＝並べ直しを 待ち、1回 読み捨てる
    await page.evaluate(
      () =>
        new Promise((k) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              document.getElementById('uriTbl').parentElement.getBoundingClientRect();
              k();
            })
          )
        )
    );
    const deta = await page.evaluate(() =>
      ['uriBody', 'kyoriBody', 'dkBody', 'chushaBody'].map((id) => {
        const td = document.querySelector('#' + id + ' td');
        const ji = document.createRange();
        ji.selectNodeContents(td);
        const hako = td.closest('table').parentElement.getBoundingClientRect();
        return ji.getBoundingClientRect().right > hako.right + 0.5;
      })
    );
    expect(deta, '★幅' + width + 'で 訳が 切れた★').toEqual([false, false, false, false]);
  }
});
