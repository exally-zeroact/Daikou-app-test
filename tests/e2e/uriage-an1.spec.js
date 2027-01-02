// ============================================================
// ★★売上表の 上半分（月・売上／回数・距離・数字の 表・PDF の 釦）★★ 2026-12-27 J8a（案1・12-26 司さんが 選んだ）
//   ①画面の マス＝PDF に 渡る 紙の マス＝手で 書いた 円
//   ②止める 時（読めない・会社が 決まらない・部品が 古い …）は 数字 0・棒 0・［PDF］が 押せない・訳が 出る
//   ③PDF を 作って いる 間：2度押し・月／紙の 切り替え・共有の 画面が 返らない・途中で 止まった
//   ④幅 280〜440・横向き・PC（巻き棒あり）で はみ出し・重なり 0（8台・22字の 車・−1,234,567・31日）
//   ★わざと壊して 赤に なるのを 見た（12-27）★ 止める 行・釦の 行を 1つずつ 外した 結果は 引き継ぎの 紙 j8/kowasu.txt
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { kuraJi } = require('./_kane-kura.js');
const { hako, tomatta, deta } = require('./_uriage-gamen.js');

test.use({ timezoneId: 'Asia/Tokyo' });

const CO = '11111111-2222-3333-4444-555555555555';
const co = { company_id: CO, name: '見張り用' };
const gyou = (id, dev, hi, yen, o) =>
  Object.assign(
    {
      shift_id: id,
      company_id: CO,
      device_id: dev,
      started_at: hi + 'T20:00:00+09:00',
      ended_at: hi + 'T23:00:00+09:00',
      elapsed_sec: 10800,
      fare_total_yen: yen,
      trip_count: 1,
      actual_total_m: 1000,
      total_distance_m: 2000,
      excluded: false,
      denshi_meter_yen: null,
      denshi_uchi_ochi_at: null,
    },
    o
  );
const naoshi = (id, o) =>
  Object.assign(
    {
      shift_id: id,
      company_id: CO,
      toll_yen: 0,
      seikyu_yen: null,
      denshi_uchi_yen: null,
      denshi_uchi_kieta: null,
      uriage_yen: null,
      uriage_at: null,
    },
    o
  );
const kuruma = (d, na, i) => ({ company_id: CO, device_id: d, label: na, sort_order: i });
function dai(o) {
  return Object.assign(
    {
      dk_shifts: [],
      dk_shift_edits: [],
      dk_manual_days: [],
      dk_device_labels: [],
      dk_sales_settings: [{ company_id: CO, kaisha_shime_hi: 20 }],
      dk_payroll_settings: [
        {
          company_id: CO,
          period_end_mode: 'shime',
          period_shime: { kind: 'tsuki', hi: [20], nazuke: 'shime' },
        },
      ],
      dk_month_extras: [],
      dk_day_extras: [],
      dk_meisai_hi_goukei: [],
      dk_meisai_gyoumu_goukei: [],
    },
    o
  );
}
// uriage-kami-tate.spec.js と 同じ 数（売上 10000＋7500＋7000＋5700＋6000＝36,200）
function kura(mashi) {
  const T = dai({
    dk_shifts: [
      gyou('s1', 'd1', '2026-12-21', 10000, { denshi_meter_yen: 3000 }),
      gyou('s2', 'd2', '2026-12-25', 8000),
      gyou('s4', 'd2', '2027-01-03', 4000, { excluded: true }),
      gyou('s3', 'd1', '2027-01-05', 9000),
      gyou('s5', 'd2', '2027-01-10', 6000, { denshi_meter_yen: 1000 }),
    ],
    dk_shift_edits: [
      naoshi('s2', { toll_yen: 500, seikyu_yen: 2000, denshi_uchi_yen: 1000 }),
      naoshi('s3', { uriage_yen: 7000, uriage_at: '2027-01-06T10:00:00+09:00' }),
    ],
    dk_manual_days: [
      {
        company_id: CO,
        device_id: 'd3',
        work_date: '2027-01-08',
        sales_yen: 6000,
        toll_yen: 300,
        seikyu_hi_yen: null,
        seikyu_jun: null,
        seikyu_ato: 0,
        seikyu_ban: null,
      },
    ],
    dk_device_labels: [
      kuruma('d1', '1号車', 1),
      kuruma('d2', '2号車', 2),
      kuruma('d3', '3号車', 3),
    ],
  });
  if (mashi) mashi(T);
  return T;
}
const HI = Array.from({ length: 31 }, (_, i) =>
  new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10)
);
const NAGAI = '見本のとても長い名前の車三郎左衛門号の二代目'; // 22字
function ookii() {
  const sh = [];
  const ed = [];
  HI.forEach((h, i) => {
    if (i === 3 || i === 6) return;
    for (let c = 1; c <= 8; c++) {
      const id = 'x' + i + '_' + c;
      sh.push(
        gyou(id, 'd' + c, h, 141000 + i * 1210 + c * 100, {
          trip_count: 9 + (c % 3),
          actual_total_m: 123400 + i * 1000,
          total_distance_m: 246800 + i * 2100,
          denshi_meter_yen: 21000,
        })
      );
      ed.push(naoshi(id, { toll_yen: 300, seikyu_yen: 31000 + c, denshi_uchi_yen: 21000 }));
    }
  });
  sh.push(gyou('mi', 'd1', HI[3], 0));
  ed.push(naoshi('mi', { toll_yen: 1234567, seikyu_yen: 1234567 })); // 売上も 現金も マイナスの 日
  return dai({
    dk_shifts: sh,
    dk_shift_edits: ed,
    dk_device_labels: Array.from({ length: 8 }, (_, i) =>
      kuruma('d' + (i + 1), i === 1 ? NAGAI : i + 1 + '号車', i + 1)
    ),
  });
}

// 開く（ato＝偽の 倉庫の 後に 足す js・S＝DKSession）
async function hiraku(page, o) {
  o = o || {};
  if (!page.err) {
    page.err = [];
    page.on('pageerror', (e) => page.err.push(e.message));
  }
  await page.clock.setFixedTime(new Date(o.ima || '2027-01-10T12:00:00+09:00'));
  await page.unroute('**/js/dk-session.js*');
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body:
        kuraJi(o.T || kura(), co, [co], o.bad) +
        ';(function(S){window.__shippai=null;var m=S.softList;S.softList=function(s,p,st){' +
        'if(window.__shippai&&String(p).indexOf(window.__shippai)===0){st.tried++;st.failed++;return Promise.resolve([]);}' +
        'return m(s,p,st);};' +
        (o.ato || '') +
        '})(window.DKSession);',
    })
  );
  await page.setViewportSize(o.size || { width: 390, height: 844 });
  await page.goto('/uriage.html', { waitUntil: 'domcontentloaded' });
}
async function yoi(page, o) {
  await hiraku(page, o);
  await deta(expect, page);
}
// PDF を 作る 口を 手で 返せる 物に 替える（furui＝呼ぶ 側の dekita を 呼ばない 古い 部品）
function nigiru(page) {
  return page.evaluate(() => {
    window.__d = [];
    window.KamiPdf.dasu = function (itas, na, opt) {
      const x = { na: na, opt: opt || {}, el: [].concat(itas).map((i) => i.el) };
      window.__d.push(x);
      return new Promise((ok, ng) => {
        x.ok = ok;
        x.ng = ng;
      });
    };
  });
}
const kaesu = (page, i, how) =>
  page.evaluate(
    ([i, how]) => window.__d[i].ok({ mai: 1, size: 1, missing: [], how: how || 'hiraita' }),
    [i, how]
  );
const kazu = (page) => page.evaluate(() => window.__d.length);
const msg = (page) => page.locator('#kamiMsg').textContent();
const PDF = '#kamiPdf';

// 画面の 表を 行ごとに
const hyou = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#kamiMado table')).map((t) =>
      Array.from(t.rows).map((r) => Array.from(r.cells).map((c) => c.textContent))
    )
  );

// 画面の 日の 行 → 紙の マス（画面は 記録 無し＝「—」・0円＝「0」／紙は どちらも 空）
const kamiNoMasu = (r) => (r[0] === '合計' ? r : r.map((x) => (x === '—' || x === '0' ? '' : x)));

test('★① 売上：画面の マス＝PDF の 紙の マス＝手で 書いた 円（31日＋合計・棒 31本）★', async ({
  page,
}) => {
  await yoi(page);
  const [t] = await hyou(page);
  expect(t.length).toBe(33); // 見出し＋31日＋合計
  expect(t[0]).toEqual(['日付', '現金', '請求書', '電子決済']);
  // 手で 書いた 円：現金＝メーターの 合計−請求書−電子決済（高速代は その場の 現金の 経費では ない＝引かない・紙の 下の 決まり）
  expect(t[1]).toEqual(['12/21（月）', '7,000', '0', '3,000']);
  expect(t[2]).toEqual(['12/22（火）', '—', '—', '—']); // 記録の 無い 日
  expect(t[5]).toEqual(['12/25（金）', '5,000', '2,000', '1,000']);
  expect(t[14]).toEqual(['1/3（日）', '—', '—', '—']); // 除いた 業務
  expect(t[16]).toEqual(['1/5（火）', '7,000', '0', '0']);
  expect(t[19]).toEqual(['1/8（金）', '6,000', '0', '0']);
  expect(t[21]).toEqual(['1/10（日）', '5,000', '0', '1,000']);
  expect(t[31][0]).toBe('1/20（水）');
  expect(t[32]).toEqual(['合計', '30,000', '2,000', '5,000']);
  await expect(page.locator('#kamiMado .g-ookii')).toHaveText('36,200 円');
  // メーターの合計 − 経費 ＝ 売上（37,000 − 800）
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('#kamiMado .g-gyou')).map((x) =>
        Array.from(x.children).map((c) => c.textContent)
      )
    )
  ).toEqual([
    ['メーターの合計', '37,000 円'],
    ['経費', '− 800 円'],
    ['売上', '36,200 円'],
  ]);
  // 棒＝日の 売上（一番 高い 10,000 が 100%・無い 日は 切れ端）
  const b = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#kamiMado .g-bou i')).map((x) => [
      x.className,
      x.style.height,
    ])
  );
  expect(b.length).toBe(31);
  expect(b[0]).toEqual(['', '100%']);
  expect(b[4]).toEqual(['', '75%']);
  expect(b[1]).toEqual(['z', '3%']);
  expect(b.filter((x) => !x[0]).length).toBe(5);
  expect(
    await page.locator('#kamiMado .g-jiku span').allTextContents(),
    '★目盛り（1・10・20番目・終わりの 日）★'
  ).toEqual(['12/21', '12/30', '1/9', '1/20']);
  // 日曜の 行だけ 薄い 赤
  expect(await page.locator('#kamiMado tr.g-nichi td:first-child').allTextContents()).toEqual([
    '12/27（日）',
    '1/3（日）',
    '1/10（日）',
    '1/17（日）',
  ]);
  // 紙の マス
  await nigiru(page);
  await page.click(PDF);
  const k = await page.evaluate(() => {
    const e = window.__d[0].el[0];
    return {
      na: window.__d[0].na,
      t: Array.from(e.querySelectorAll('tr')).map((r) =>
        Array.from(r.cells).map((c) => c.textContent)
      ),
      big: e.querySelector('.big .v').textContent,
    };
  });
  expect(k.t, '★画面の マス ≠ 紙の マス★').toEqual(t.map(kamiNoMasu));
  expect(k.big).toBe('36,200');
  expect(k.na).toBe('見張り用_売上表_2027-01');
  expect(page.err).toEqual([]);
});

test('★① 回数・距離：年・月・日・車の 順・画面の マス＝紙の マス＝手で 書いた 数★', async ({
  page,
}) => {
  await yoi(page);
  await page.click('#kamiSoukou');
  const g = await page.evaluate(() => ({
    h2: Array.from(document.querySelectorAll('#kamiMado h2')).map((x) => x.textContent),
    gyou: Array.from(document.querySelectorAll('#kamiMado .g-gyou')).map((x) =>
      Array.from(x.children).map((c) => c.textContent)
    ),
  }));
  expect(g.h2).toEqual(['1月', '日ごと', '車ごと']);
  // 4業務（除いた 1本は 入らない）＝4回・実車 4.0・総走行 8.0
  const goukei = [
    ['回数', '4'],
    ['実車距離', '4.0 km'],
    ['総走行距離', '8.0 km'],
  ];
  expect(g.gyou).toEqual(goukei); // 1月は 年の 合計と 同じ＝1回だけ
  const [hi, sha] = await hyou(page);
  expect(hi.length).toBe(33);
  expect(hi[1]).toEqual(['12/21（月）', '1', '1.0', '2.0']);
  expect(hi[2]).toEqual(['12/22（火）', '—', '—', '—']);
  expect(hi[32]).toEqual(['合計', '4', '4.0', '8.0']);
  expect(sha).toEqual([
    ['車', '回数', '実車距離', '総走行距離'],
    ['1号車', '2', '2.0', '4.0'],
    ['2号車', '2', '2.0', '4.0'],
    ['3号車', '—', '—', '—'],
    ['合計', '4', '4.0', '8.0'],
  ]);
  await nigiru(page);
  await page.click(PDF);
  const k = await page.evaluate(() => {
    const e = window.__d[0].el[0];
    const T = Array.from(e.querySelectorAll('table')).map((t) =>
      Array.from(t.rows).map((r) => Array.from(r.cells).map((c) => c.textContent))
    );
    return {
      T: T,
      v: Array.from(e.querySelectorAll('.big .v')).map((x) => x.textContent),
      na: window.__d[0].na,
    };
  });
  expect(k.na).toBe('見張り用_回数距離_2027-01');
  // 紙は 1月も 年の 合計と 月の 合計の 2つ
  expect(k.v).toEqual([...goukei, ...goukei].map((x) => x[1]));
  // 紙は 前半・後半の 2つ＝日を 横に 並べた 表（最後の 列は 半分の 計）
  for (let j = 0; j < 3; j++)
    expect([...k.T[0][j + 1].slice(1, -1), ...k.T[1][j + 1].slice(1, -1)]).toEqual(
      hi.slice(1, 32).map((r) => r[j + 1])
    );
  // 紙の 3号車は 前の まま（0.0）
  expect(k.T[2]).toEqual(sha.map((r) => (r[0] === '3号車' ? ['3号車', '—', '0.0', '0.0'] : r)));
  expect(page.err).toEqual([]);
});

test('★① 実費を 入れた 後も 画面＝紙・棒も 替わる★', async ({ page }) => {
  await yoi(page);
  await page.evaluate(() => {
    document.getElementById('motoHyou').open = true;
    document.querySelector('.rmore[data-key="d1"]').click();
  });
  const i = page.locator('.yen[data-sid="s1"][data-f="toll"]');
  await i.fill('5000');
  await i.dispatchEvent('change');
  await expect(page.locator('#kamiMado .g-ookii')).toHaveText('31,200 円');
  // 高速代は 売上から 引く・現金からは 引かない（紙の 下の 決まり）＝棒だけ 替わる（5,000 ÷ 一番 高い 7,500）
  const [t] = await hyou(page);
  expect(t[1]).toEqual(['12/21（月）', '7,000', '0', '3,000']);
  expect(t[32]).toEqual(['合計', '30,000', '2,000', '5,000']);
  const b = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#kamiMado .g-bou i')).map((x) =>
      parseFloat(x.style.height)
    )
  );
  expect(b[0]).toBeCloseTo(66.667, 2);
  expect(b[4]).toBe(100);
  await nigiru(page);
  await page.click(PDF);
  const k = await page.evaluate(() =>
    Array.from(window.__d[0].el[0].querySelectorAll('tr')).map((r) =>
      Array.from(r.cells).map((c) => c.textContent)
    )
  );
  expect(k).toEqual(t.map(kamiNoMasu));
});

test('★① 記録が 0件の 月：日は「—」・合計は 0・「まだ 記録が ありません」・PDF は 押せる★', async ({
  page,
}) => {
  await yoi(page, { T: dai({ dk_sales_settings: [{ company_id: CO, kaisha_shime_hi: null }] }) });
  expect(await msg(page)).toBe('この月はまだ記録がありません');
  await expect(page.locator('#kamiMado .g-ookii')).toHaveText('0 円');
  const [t] = await hyou(page);
  expect(t.length).toBe(33);
  expect(t[1]).toEqual(['1/1（金）', '—', '—', '—']);
  expect(t[32]).toEqual(['合計', '0', '0', '0']);
  expect(await page.locator('#kamiMado .g-bou i:not(.z)').count()).toBe(0);
  expect(await page.locator('#kamiMado .g-jiku span').allTextContents()).toEqual([
    '1日',
    '10日',
    '20日',
    '31日',
  ]);
  await page.click('#kamiSoukou');
  await expect(page.locator(PDF)).toBeEnabled();
});

test('★① 年の 読みだけ 失敗：年は「読めません」（数字も「—」も 出さない）・月と PDF は そのまま★', async ({
  page,
}) => {
  const T = kura();
  T.dk_shifts = [gyou('g1', 'd1', '2027-06-05', 12000)];
  T.dk_shift_edits = [];
  T.dk_manual_days = [];
  const ima = '2027-06-10T12:00:00+09:00';
  await yoi(page, { T, ima });
  await page.click('#kamiSoukou');
  const nen = () =>
    page.evaluate(() => {
      const h = document.querySelector('#kamiMado h2');
      const out = [];
      for (let e = h.nextElementSibling; e && e.tagName !== 'H2'; e = e.nextElementSibling)
        out.push(e.textContent);
      return { dai: h.textContent, naka: out };
    });
  expect(await nen()).toEqual({
    dai: '2027年1月〜6月の合計',
    naka: ['回数1', '実車距離1.0 km', '総走行距離2.0 km'],
  });
  // 前の 月までの 業務（2026-12-01〜）だけ 読めない
  await yoi(page, {
    T,
    ima,
    ato:
      'var m2=S.rest;S.rest=function(s,p,o){if(/^dk_shifts/.test(p)&&decodeURIComponent(p).indexOf("gte.2026-11-30T15:00")>0)' +
      'return Promise.resolve({ok:false,status:500,json:function(){return Promise.resolve({});}});return m2(s,p,o);};',
  });
  await page.click('#kamiSoukou');
  const n = await nen();
  expect(n.naka).toEqual(['記録を読めないので出せません']);
  const [hi] = await hyou(page);
  expect(hi[hi.length - 1]).toEqual(['合計', '1', '1.0', '2.0']);
  await expect(page.locator(PDF)).toBeEnabled();
});

// ---------- ② 止める ----------
const TOME = [
  ['手で入れた記録が 読めない', { bad: ['dk_manual_days'] }, '手で入れた記録を読めない'],
  ['実費が 読めない', { bad: ['dk_shift_edits'] }, '経費を読めない'],
  ['会社の締め日を読めない', { bad: ['dk_sales_settings'] }, '会社の締め日を読めない'],
  [
    '売上の 直しが 読めない 業務',
    { T: kura((T) => (T.dk_shift_edits[1].uriage_yen = -5)) },
    '売上の数が正しくない記録がある',
  ],
  ['お金を読めない', { bad: ['dk_day_extras'] }, '請求書・電子決済を読めない', 'uri'],
  ['業務が 読めない', { bad: ['dk_shifts'] }, '読み込めませんでした'],
  [
    '会社が 無い',
    {
      ato: 'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([]);}});};',
    },
    '会社が登録されていない',
  ],
  [
    '会社を 選ぶ 前',
    { ato: 'S.pickCompany=function(){return {mode:"many"};};' },
    '会社を選んでいない',
  ],
  [
    '会社の 読みが 失敗',
    { ato: 'S.myCompanies=function(){return Promise.reject(new Error("x"));};' },
    '会社を読めない',
  ],
];
for (const [na, o, ji, dake] of TOME) {
  test(`★② 止める：${na}＝数字 0・棒 0・押せない・訳（紙を 切り替えても 同じ）★`, async ({
    page,
  }) => {
    await yoi(page);
    await hiraku(page, o);
    await expect(page.locator('#kamiMsg')).toContainText(ji, { timeout: 15000 });
    await tomatta(expect, page);
    await page.click('#kamiSoukou');
    if (dake === 'uri') {
      // お金だけが 読めない＝回数・距離は 出す
      await deta(expect, page);
      await page.click('#kamiUri');
    }
    await expect(page.locator('#kamiMsg'), '★切り替えたら 訳が 変わった★').toContainText(ji);
    await tomatta(expect, page);
    expect(page.err).toEqual([]);
  });
}

test('★② 読み込む 前・読み込み中は 押せない（HTML の 初めから）★', async ({ page }) => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'uriage.html'), 'utf8');
  expect(src).toMatch(/<button id="kamiPdf" type="button" disabled>PDF<\/button>/);
  await yoi(page);
  await hiraku(page, { ato: 'S.myCompanies=function(){return new Promise(function(){});};' });
  await tomatta(expect, page);
  await page.click('#kamiSoukou');
  expect((await tomatta(expect, page)).msg).toBe('読み込み中…');
});

test('★② 月を 替えて 読む 間・読みが 失敗した 後・描く 所で 転んだ 時★', async ({ page }) => {
  await yoi(page);
  // 描く 途中で 転ぶ（紙の 切り替え＝前は 受ける 所が 無かった）
  await page.evaluate(() => {
    window.__moto = window.KamiHyou.soukouTsuki;
    window.KamiHyou.soukouTsuki = function () {
      const r = window.__moto.apply(null, arguments);
      delete r[0].gamen.tsuki; // 途中まで 描いてから 転ぶ
      return r;
    };
  });
  await page.click('#kamiSoukou');
  const h = await tomatta(expect, page, '★途中まで 描いた 数字が 残った★');
  expect(h.msg).toContain('PDFを出せません：');
  expect(h.msg, '★英語の 訳を 画面に 出した★').not.toMatch(/undefined|TypeError|Cannot/);
  await page.evaluate(() => (window.KamiHyou.soukouTsuki = window.__moto));
  await page.click('#kamiUri');
  await deta(expect, page);
  // 読みが 返らない 間
  await page.evaluate(() => {
    window.__rest = window.DKSession.rest;
    window.DKSession.rest = () => new Promise(() => {});
  });
  await page.click('#prevM');
  expect((await tomatta(expect, page)).msg).toBe('読み込み中…');
  // 速く ‹ › ＝最後の 月だけが 出る
  await page.evaluate(() => (window.DKSession.rest = window.__rest));
  for (const b of ['#prevM', '#nextM', '#nextM', '#prevM', '#nextM']) await page.click(b);
  await deta(expect, page);
  await expect(page.locator('#monthLabel')).toHaveText('2027年1月（12/21 〜 1/20）');
  await expect(page.locator('#kamiMado .g-ookii')).toHaveText('36,200 円');
  // 業務の 読みが 失敗
  await page.evaluate(() => {
    window.DKSession.rest = () => Promise.reject(new Error('x'));
  });
  await page.click('#prevM');
  await expect(page.locator('#kamiMsg')).toHaveText(
    '読み込めませんでした。「もう一度読む」を押してください'
  );
  await tomatta(expect, page);
});

test('★② 描いた 後に 転んだ 時（一覧の 描き）も 数字を 残さない★', async ({ page }) => {
  await yoi(page);
  await page.evaluate(() => {
    window.UriageAgg.total = function () {
      if (/subText|render/.test(new Error().stack)) throw new Error('x');
      return { trip_count: 0, actual_total_m: 0, total_distance_m: 0, net_fare_yen: 0 };
    };
  });
  await page.click('#prevM');
  await page.click('#nextM');
  await expect(page.locator('#kamiMsg')).toHaveText(
    '読み込めませんでした。「もう一度読む」を押してください'
  );
  await tomatta(expect, page);
});

const NAI = 'PDFを出せません。開き直してください';
test('★② 部品が 古い・無い（控えの js）＝空の 表を 出さず 止める★', async ({ page }) => {
  const JS = { status: 200, contentType: 'application/javascript; charset=utf-8' };
  const h = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'kami-hyou.js'), 'utf8');
  await yoi(page);
  // 画面の 字を 返さない 前の kami-hyou.js（返す 所は 6つ＝月次集計 J9b・売上表・年の 2枚 J9c・売上・回数と 距離）
  const furui = h.replace(/, gamen: gamen \}/g, ' }');
  expect(furui.length).toBe(h.length - 6 * ', gamen: gamen'.length);
  await page.route('**/js/kami-hyou.js*', (r) => r.fulfill(Object.assign({ body: furui }, JS)));
  await hiraku(page);
  await expect(page.locator('#kamiMsg')).toHaveText(NAI);
  await tomatta(expect, page);
  // 日の 数が 期間と 合わない
  await page.unroute('**/js/kami-hyou.js*');
  await yoi(page);
  await page.evaluate(() => {
    const m = window.KamiHyou.soukouTsuki;
    window.KamiHyou.soukouTsuki = function () {
      const r = m.apply(null, arguments);
      r[0].gamen.hi.pop();
      return r;
    };
  });
  await page.click('#kamiSoukou');
  await expect(page.locator('#kamiMsg')).toHaveText(NAI);
  await tomatta(expect, page);
  // kami-hyou.js が 読めない
  await page.route('**/js/kami-hyou.js*', (r) => r.abort());
  await hiraku(page);
  await expect(page.locator('#kamiMsg')).toHaveText(NAI);
  await tomatta(expect, page);
  await page.unroute('**/js/kami-hyou.js*');
  // kami-pdf.js が 読めない
  await page.route('**/js/kami-pdf.js*', (r) => r.abort());
  await hiraku(page);
  await expect(page.locator('#kamiMsg')).toHaveText(NAI);
  await tomatta(expect, page);
});

test('★② 押した 時に 紙が 作れない＝黙らず 止める★', async ({ page }) => {
  await yoi(page);
  await nigiru(page);
  // 出した 後に お金の 元が 読めなく なった 形（釦は まだ 押せる）
  await page.evaluate(() => {
    window.__uriageKane.dame = 'keisan';
    document.getElementById('kamiPdf').click();
  });
  expect((await tomatta(expect, page)).msg).toBe('計算できないので、PDFを出せません');
  expect(await kazu(page)).toBe(0);
});

// ---------- ③ 作って いる 間 ----------
test('★③ 2度 押しても PDF は 1枚・終われば 押せる（失敗・その場で 転ぶ・古い 部品も）★', async ({
  page,
}) => {
  await yoi(page);
  await nigiru(page);
  await page.evaluate(() => {
    const b = document.getElementById('kamiPdf');
    b.click();
    b.click();
  });
  expect(await kazu(page), '★2度押しで 2枚 作った★').toBe(1);
  await expect(page.locator(PDF)).toBeDisabled();
  expect(await msg(page)).toBe('PDFを作っています…');
  // 古い kami-pdf.js＝呼ぶ 側の dekita を 呼ばない ⇒ 返事で 戻る
  await kaesu(page, 0);
  await expect(page.locator(PDF)).toBeEnabled();
  expect(await msg(page)).toBe('出しました（1枚）');
  await page.click(PDF);
  await expect(page.locator(PDF)).toBeDisabled();
  await page.evaluate(() => window.__d[1].ng(new Error('Failed to fetch')));
  await expect(page.locator(PDF)).toBeEnabled();
  expect(await msg(page)).toMatch(/^出せませんでした：/);
  expect(await msg(page)).not.toMatch(/Failed|fetch/);
  // その場で 転ぶ
  await page.evaluate(() => {
    window.KamiPdf.dasu = () => {
      throw new Error('x');
    };
  });
  await page.click(PDF);
  await expect(page.locator(PDF)).toBeEnabled();
  expect(await msg(page)).toMatch(/^出せませんでした：/);
  expect((await hako(page)).hyou).toBe(1);
  expect(page.err).toEqual([]);
});

test('★③ 作り終えたら（dekita）共有の 画面を 待たずに 押せる★', async ({ page }) => {
  await yoi(page);
  await nigiru(page);
  await page.click(PDF);
  await expect(page.locator(PDF)).toBeDisabled();
  await page.evaluate(() => window.__d[0].opt.dekita());
  await expect(page.locator(PDF)).toBeEnabled();
  // 2枚目を 作って いる 間に 1枚目の 返事が 来ても 字も 釦も 動かさない
  await page.click(PDF);
  await kaesu(page, 0);
  await page.waitForTimeout(100);
  await expect(page.locator(PDF)).toBeDisabled();
  expect(await msg(page)).toBe('PDFを作っています…');
});

test('★③ 作って いる 間に 月を 替えて 読めない 月に 着いた＝止めた 訳を 残す・押せない まま★', async ({
  page,
}) => {
  await yoi(page);
  await nigiru(page);
  await page.click(PDF);
  await page.evaluate(() => (window.__shippai = 'dk_shift_edits'));
  await page.click('#prevM');
  await expect(page.locator('#kamiMsg')).toContainText('経費を読めない');
  const mae = await tomatta(expect, page);
  await page.evaluate(() => window.__d[0].opt.dekita());
  await kaesu(page, 0);
  await page.waitForTimeout(100);
  const ato = await tomatta(expect, page, '★前の 月の PDF の 返事で 釦が 押せた★');
  expect(ato.msg).toBe(mae.msg);
  // 送るのを 止めた 時の 字も 止めた 訳の 上に 書かない
  await page.evaluate(() => (window.__shippai = null));
  await page.click('#nextM');
  await deta(expect, page);
  await page.click(PDF);
  await page.evaluate(() => (window.__shippai = 'dk_shift_edits'));
  await page.click('#prevM');
  await expect(page.locator('#kamiMsg')).toContainText('経費を読めない');
  await kaesu(page, 1, 'kawatta');
  await page.waitForTimeout(100);
  expect((await tomatta(expect, page)).msg).toBe(mae.msg);
});

test('★③ 作って いる 間に 紙を 切り替えた＝すぐ 押せる・送らなかった 訳だけ 出す★', async ({
  page,
}) => {
  await yoi(page);
  await nigiru(page);
  await page.click(PDF);
  await page.click('#kamiSoukou');
  await expect(page.locator(PDF)).toBeEnabled();
  expect(await msg(page)).toBe('');
  await kaesu(page, 0, 'kawatta');
  await expect(page.locator('#kamiMsg')).toHaveText(
    'PDFを選び直したので、送っていません。もう一度押してください'
  );
  // ほかの 返事は 書かない
  await page.click(PDF);
  await page.click('#kamiUri');
  await kaesu(page, 1);
  await page.waitForTimeout(100);
  expect(await msg(page)).toBe('');
  await expect(page.locator(PDF)).toBeEnabled();
});

test('★③ 作って いる 間に「もう一度読む」（同じ 月）＝釦が 戻る★', async ({ page }) => {
  await yoi(page, { bad: ['dk_device_labels'] }); // 車の 名前だけ 読めない＝止めないが 帯が 出る
  await expect(page.locator('#dkUnknownBarBtn')).toBeVisible();
  await nigiru(page);
  await page.click(PDF);
  await expect(page.locator(PDF)).toBeDisabled();
  await page.click('#dkUnknownBarBtn');
  await deta(expect, page, '★読み直しても 作り中の まま★');
  // 読み直した 先で 止まった 時は 押せない まま
  await page.click(PDF);
  await page.evaluate(() => (window.__shippai = 'dk_manual_days'));
  await page.click('#dkUnknownBarBtn');
  await expect(page.locator('#kamiMsg')).toContainText('手で入れた記録を読めない');
  await kaesu(page, 1);
  await page.waitForTimeout(100);
  await tomatta(expect, page);
});

test('★③ 作って いる 間に 実費を 入れて お金が 読めなく なった＝訳が 残る★', async ({ page }) => {
  await yoi(page);
  await nigiru(page);
  await page.click(PDF);
  await page.evaluate(() => {
    const m = window.KaneHi;
    Object.keys(m).forEach((k) => {
      if (typeof m[k] === 'function')
        m[k] = () => {
          throw new Error('x');
        };
    });
    document.getElementById('motoHyou').open = true;
    document.querySelector('.rmore[data-key="d1"]').click();
  });
  const i = page.locator('.yen[data-sid="s1"][data-f="toll"]');
  await i.fill('500');
  await i.dispatchEvent('change');
  await expect(page.locator('#kamiMsg')).toContainText('PDFを出せません');
  const mae = await tomatta(expect, page);
  await page.evaluate(() => window.__d[0].opt.dekita());
  await kaesu(page, 0);
  await page.waitForTimeout(100);
  expect((await tomatta(expect, page)).msg).toBe(mae.msg);
});

// 本物の 部品で：iPhone の 共有の 画面が 返らない／作って いる 間に 切り替えた
for (const kiri of [false, true]) {
  test(`★③ 本物の PDF・iPhone：${kiri ? '間に 紙を 切り替えた＝共有を 開かない' : '共有の 画面が 返らなくても 釦が 戻る'}★`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.addInitScript(() => {
      window.__share = [];
      const ok = (k, v) => Object.defineProperty(navigator, k, { configurable: true, value: v });
      ok('platform', 'MacIntel');
      ok('maxTouchPoints', 5);
      ok('canShare', () => true);
      ok('share', (d) => {
        window.__share.push(d.files[0].name);
        return new Promise(() => {});
      });
    });
    await yoi(page);
    await page.evaluate(() => {
      window.__owari = 0;
      const m = window.KamiPdf.dasu;
      window.KamiPdf.dasu = function () {
        const p = m.apply(null, arguments);
        p.then(() => window.__owari++);
        return p;
      };
    });
    // 続けて 押す（PDF は 1秒 かからず 出来る 事が ある＝間を 空けると 共有の 後に なる）
    const osenai = await page.evaluate((kiri) => {
      document.getElementById('kamiPdf').click();
      const d = document.getElementById('kamiPdf').disabled;
      if (kiri) document.getElementById('kamiSoukou').click();
      return d;
    }, kiri);
    expect(osenai).toBe(true);
    if (kiri) {
      await expect(page.locator(PDF)).toBeEnabled();
      await page.waitForFunction(() => window.__owari === 1, null, { timeout: 60000 });
      await expect(page.locator('#kamiMsg')).toContainText('PDFを選び直した');
      expect(await page.evaluate(() => window.__share)).toEqual([]);
    } else {
      await page.waitForFunction(() => window.__share.length === 1, null, { timeout: 60000 });
      await expect(page.locator(PDF), '★共有の 画面が 閉じるまで 押せない★').toBeEnabled();
      expect(await page.evaluate(() => [window.__share, window.__owari])).toEqual([
        ['見張り用_売上表_2027-01.pdf'],
        0,
      ]);
    }
    expect(page.err).toEqual([]);
  });
}

// ---------- ④ 幅 ----------
const UE = '.top, .sub, .monthbar, #kamiSeg, .ue-kami';
const HAKARU = (basho) => {
  const W = document.documentElement.clientWidth;
  const o = { yoko: document.documentElement.scrollWidth - W, soto: [], kasanari: [], hikui: [] };
  const L = [];
  document.querySelectorAll(basho).forEach((oya) => {
    const w = document.createTreeWalker(oya, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!n.nodeValue.trim() || !n.parentElement.offsetParent) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      const k = (
        n.parentElement.closest('button,td,th') || n.parentElement
      ).getBoundingClientRect();
      Array.from(r.getClientRects()).forEach((q) => {
        if (!q.width) return;
        if (q.left < -0.5 || q.right > W + 0.5 || q.left < k.left - 0.5 || q.right > k.right + 0.5)
          o.soto.push(n.nodeValue + ' ' + [q.left, q.right, k.left, k.right].map(Math.round));
        // 重なりは 字の 大きさの 高さで 見る（範囲の 箱は 字体の 上下の 空き ぶん 高い）
        const f = parseFloat(getComputedStyle(n.parentElement).fontSize);
        const naka = (q.top + q.bottom) / 2;
        L.push([{ left: q.left, right: q.right, top: naka - f / 2, bottom: naka + f / 2 }, n]);
      });
    }
  });
  for (let i = 0; i < L.length; i++)
    for (let j = i + 1; j < L.length; j++) {
      const a = L[i][0];
      const b = L[j][0];
      if (L[i][1] === L[j][1]) continue;
      if (
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
      )
        o.kasanari.push(L[i][1].nodeValue + '×' + L[j][1].nodeValue);
    }
  document.querySelectorAll('.wrap button').forEach((b) => {
    const r = b.getBoundingClientRect();
    if (r.width && r.height < 35.5) o.hikui.push(b.id + ' ' + r.height);
  });
  // 数字の 折れ（1つの マスの 数字が 2行）
  o.ore = Array.from(document.querySelectorAll('#kamiMado td:not(:first-child)')).filter((t) => {
    const r = document.createRange();
    r.selectNodeContents(t);
    return r.getClientRects().length > 1;
  }).length;
  return o;
};
const HABA = [
  [280, 653],
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [440, 956],
  [768, 1024],
  [1280, 900],
  [740, 360],
];
for (const [w, h] of HABA) {
  test(`★④ ${w}×${h}：8台・22字の 車・−1,234,567・31日で はみ出し・重なり 0★`, async ({ page }) => {
    await yoi(page, { T: ookii(), size: { width: w, height: h } });
    const ok = { yoko: 0, soto: [], kasanari: [], hikui: [], ore: 0 };
    expect((await hyou(page))[0][4], '★マイナスの 日★').toEqual([
      '12/24（木）',
      '-1,234,567',
      '1,234,567',
      '0',
    ]);
    expect(await page.evaluate(HAKARU, UE), '売上').toEqual(ok);
    await page.click('#kamiSoukou');
    expect((await hyou(page))[1].length).toBe(10);
    expect((await hyou(page))[1][2][0]).toBe(NAGAI);
    expect(await page.evaluate(HAKARU, UE), '回数・距離').toEqual(ok);
    // 止めた 時の 長い 訳
    await page.evaluate(() => (window.__shippai = 'dk_shift_edits'));
    await page.click('#prevM');
    await expect(page.locator('#kamiMsg')).toContainText('経費を読めない');
    expect(await page.evaluate(HAKARU, UE), '止めた 時').toEqual(ok);
  });
}

// ---------- ⑤ 下の 一覧（J8b） ----------
const kesu = (t) => t.replace(/\s+/g, ' ').trim();
// 倉庫 kura() から 手で 書いた 数（名前・売上・回数と 距離・釦）
const ONE = '1回 実車距離 1.0 km 総走行距離 2.0 km';
const TWO = '2回 実車距離 2.0 km 総走行距離 4.0 km';
const ZERO = '0回 実車距離 0.0 km 総走行距離 0.0 km';
const KEI = ['合計', '36,200 円', '4回 実車距離 4.0 km 総走行距離 8.0 km経費 −800 円', ''];
const KURUMA = [
  ['1号車', '17,000 円', TWO, '日ごと・経費を入れる ▼'],
  ['2号車', '13,500 円', TWO + '経費 −500 円', '日ごと・経費を入れる ▼'],
  ['3号車', '5,700 円', ZERO + '経費 −300 円', '日ごと・経費を入れる ▼'],
  KEI,
];
const HIGOTO = [
  ['12/21（月）', '10,000 円', ONE, '車ごと ▼'],
  ['12/25（金）', '7,500 円', ONE + '経費 −500 円', '車ごと ▼'],
  ['1/5（火）', '7,000 円', ONE, '車ごと ▼'],
  ['1/8（金）', '5,700 円', ZERO + '経費 −300 円', '車ごと ▼'],
  ['1/10（日）', '6,000 円', ONE, '車ごと ▼'],
  KEI,
];
const ichiran = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#list > .row')).map((r) => {
      const c = r.querySelector('.carname');
      const t = (x) => (r.querySelector(x) || { textContent: '' }).textContent;
      return [c ? c.value : t('.rname'), t('.ramt'), t('.rsub'), t('.rmore')];
    })
  );
test('★⑤ 一覧：初めは 畳む・車ごと／日ごとの 数＝手で 書いた 数・説明の 字は 無い★', async ({
  page,
}) => {
  await yoi(page);
  await expect(page.locator('#list')).toBeHidden();
  await page.click('#motoHyou > summary');
  await expect(page.locator('#list')).toBeVisible();
  const l = (await ichiran(page)).map((r) => r.map(kesu));
  expect(l).toEqual(KURUMA);
  await page.click('#segDay');
  const h = (await ichiran(page)).map((r) => r.map(kesu));
  expect(h).toEqual(HIGOTO);
  await expect(page.locator('#motoHyou .note')).toHaveCount(0);
  expect(page.err).toEqual([]);
});
test('★⑤ 開いた 1件ずつの 額＝経費を 引いた 額・足すと 車の 額に 合う★ 2027-01-02', async ({
  page,
}) => {
  await yoi(page);
  await page.click('#motoHyou > summary');
  await page.click('.rmore[data-key="d2"]');
  const g = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#list .dline')).map((x) => ({
      gaku: Number(
        x
          .querySelector('.dgaku')
          .textContent.split('（')[0]
          .replace(/[^0-9-]/g, '')
      ),
      hiku: (x.querySelector('.rhiku') || { textContent: '' }).textContent.replace(/\s/g, ''),
    }))
  );
  expect(g.length).toBe(2);
  expect(g.reduce((t, x) => t + x.gaku, 0)).toBe(13500); // 2号車の 額（KURUMA）
  expect(g.map((x) => x.hiku).filter(Boolean)).toEqual(['経費−500円']);
  expect(page.err).toEqual([]);
});
test('★⑤ 実費を 入れる＝送る 中身は 決めた 列だけ・1回・読めない 字は 送らない★', async ({
  page,
}) => {
  await yoi(page);
  await page.click('#motoHyou > summary');
  await page.click('.rmore[data-key="d2"]');
  const i = page.locator('.yen[data-sid="s2"][data-f="toll"]');
  await i.fill('1,200');
  await i.press('Tab');
  await expect.poll(() => page.evaluate(() => window.__okutta.length)).toBe(1);
  const o = await page.evaluate(() => window.__okutta[0]);
  expect(o.p).toContain('dk_shift_edits');
  expect(JSON.parse(o.body)).toMatchObject({ shift_id: 's2', toll_yen: 1200 });
  await i.fill('1-2');
  await i.press('Tab');
  // 訳は 経費の 箱（#madaErr）に 出る・上の #err には 出さない（T3b 2027-01-02）
  await expect(page.locator('#madaErr')).toContainText('保存していません');
  await expect(page.locator('#err')).toBeHidden();
  expect(await page.evaluate(() => window.__okutta.length)).toBe(1);
});
for (const [w, h] of HABA) {
  test(`★⑤ ${w}×${h}：一覧（車ごと・開いた 欄・日ごと）で はみ出し・重なり 0★`, async ({
    page,
  }) => {
    await yoi(page, { T: ookii(), size: { width: w, height: h } });
    await page.click('#motoHyou > summary');
    const ok = { yoko: 0, soto: [], kasanari: [], hikui: [], ore: 0 };
    expect(await page.evaluate(HAKARU, '#motoHyou'), '車ごと').toEqual(ok);
    await page.click('.rmore[data-key="d1"]');
    await expect(page.locator('.yen').first()).toBeVisible();
    expect(await page.evaluate(HAKARU, '#motoHyou'), '開いた 時').toEqual(ok);
    const ran = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#motoHyou :is(.yen, .carname)')).map((i) => {
        const r = i.getBoundingClientRect();
        const o = i.closest('.row').getBoundingClientRect();
        return {
          takasa: Math.round(r.height),
          ji: getComputedStyle(i).fontSize,
          soto: r.right > o.right + 0.5 || r.left < o.left - 0.5,
          // 22字の 名前は 16px で 352px＝390 より 狭い 画面では 欄の 中で 送って 読む
          kire:
            i.scrollWidth > i.clientWidth + 1 && (i.value.length < 15 || window.innerWidth >= 390),
        };
      })
    );
    expect(ran.length).toBeGreaterThan(90);
    expect(
      ran.filter((x) => x.takasa !== 44 || x.ji !== '16px' || x.soto || x.kire),
      '★欄の 高さ・字・はみ出し・切れ★'
    ).toEqual([]);
    await page.click('#segDay');
    await page.click('.rmore[data-key="2026-12-24"]');
    await page.click('.rmore[data-key="2026-12-21"]');
    await expect(page.locator('.rdetail').first()).toContainText(NAGAI);
    expect(await page.evaluate(HAKARU, '#motoHyou'), '日ごと').toEqual(ok);
  });
}

test('★④ 幅を 変えても 作り直さず 収まる・巻いた 位置が 飛ばない★', async ({ page }) => {
  await yoi(page, { T: ookii(), size: { width: 390, height: 664 } });
  await page.evaluate(() => {
    window.__el = document.querySelector('#kamiMado table');
    window.scrollTo(0, 1e6);
  });
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(200);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => [window.scrollY, window.__el.isConnected])).toEqual([y, true]);
  await page.setViewportSize({ width: 320, height: 664 });
  await page.waitForTimeout(400);
  expect((await page.evaluate(HAKARU)).yoko).toBe(0);
});

test('★CSS は 画面の 箱から 書き始める（PDF の 紙は この 頁の 中で 測る）★', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', '..', 'uriage.html'), 'utf8');
  const css = s
    .slice(s.indexOf('<style>') + 7, s.indexOf('</style>'))
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const sel = Array.from(css.matchAll(/([^{}]+)\{/g)).map((m) => m[1].trim());
  expect(sel.length).toBeGreaterThan(40);
  // 紙の 中の 物（素の 札・紙の class）に 当たる 決まり
  const warui = sel
    .join(',')
    .split(/,(?![^(]*\))/)
    .map((x) => x.trim())
    .filter((x) =>
      /^(table|thead|tbody|tr|th|td|h2|small|b|p|div|span)\b|^\.(big|hd|co|ttl|k|v|aka|uri|uritate|sum|nichi|yb|z|ft|hiyoko|nibun|hanbun|uw|dk-kami|nen-dame)\b/.test(
        x
      )
    );
  expect(warui).toEqual([]);
  const body = css.match(/\n\s*body \{([^}]*)\}/)[1];
  expect(body).toMatch(/line-height: 1\.7;/);
  expect(body, '★body の 字の 太さ・間・大きさを 変えると 紙が 動く★').not.toMatch(
    /font-weight|letter-spacing|font-size|font-variant|word-|text-/
  );
});
