// ============================================================
// ★★見張り：月次集計＝PDF と 同じ 紙を そのまま 見せる★★ 2026-10-05
//
//   司さん「PDFつくっとんやけんそれを見せろやぼけ」「何をくどくど訳わからんこと見せとんど」
//   ★前★ ボタン 4つ＋説明。押すと PDF が 出るだけ。画面には 細かい 表が 5箱 並んでいた。
//   ★今★ 月と 紙の 種類を 選ぶと ★その 紙が 画面に 出る★。押すと PDF。表は 畳む（消していない）。
//
//   ★2026-12-27 J9b・J9c★ 4つの 札とも 縮めた 紙を やめて 紙と 同じ 数字を 出す。PDF は［PDF］の 釦だけ。
//
//   ★押す物の一覧（先に書く）★ 1. 月次集計を 開く 2. 紙の 種類 3.［PDF］
//
//   ★★わざと壊して 赤に なるのを 見た（2026-10-05 実測）★★
//     shukei.html を 前の 形に 戻す ⇒ ★赤★（紙が 0枚）
//   ★10-05 対立役に 叩かれて 締めた★ 縮めた 紙を そのまま PDF へ ⇒ ★赤★／幅が 変わっても 描き直さない ⇒ ★赤★
//     年を 変えた 直後に 古い 紙が 残る ⇒ ★赤★
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const CO = '11111111-2222-3333-4444-555555555555';

// ★2台 × 2日（1月）＋ 別の月（3月）★
const SHIFTS = [
  {
    shift_id: 's1',
    device_id: 'd1',
    started_at: '2026-01-05T20:00:00+09:00',
    ended_at: '2026-01-06T04:00:00+09:00',
    elapsed_sec: 28800,
    fare_total_yen: 40000,
    trip_count: 12,
    actual_total_m: 80000,
    total_distance_m: 150000,
  },
  {
    shift_id: 's2',
    device_id: 'd2',
    started_at: '2026-01-05T20:00:00+09:00',
    ended_at: '2026-01-06T04:00:00+09:00',
    elapsed_sec: 28800,
    fare_total_yen: 25000,
    trip_count: 8,
    actual_total_m: 50000,
    total_distance_m: 90000,
  },
  {
    shift_id: 's3',
    device_id: 'd1',
    started_at: '2026-03-10T20:00:00+09:00',
    ended_at: '2026-03-11T04:00:00+09:00',
    elapsed_sec: 28800,
    fare_total_yen: 31000,
    trip_count: 9,
    actual_total_m: 61000,
    total_distance_m: 110000,
  },
];
// ★高速代（実費）★＝売上から 引かれる
const EDITS = [{ shift_id: 's1', toll_yen: 3000, bridge_yen: 0, other_yen: 0, hours: 8 }];
const LABELS = [
  { device_id: 'd1', label: '4987', sort_order: 1 },
  { device_id: 'd2', label: '1466', sort_order: 2 },
];
// ★★請求書の もと＝請求書アプリの 明細（meisai）★★ 2026-10-06（1/5 に 6,000円）
//   ★消した 明細（9,999円）は 数えない★／★運転手の アプリの 請求書払い（TRIPS）は もう 数えない★
//   （TRIPS を 6,000 の まま 残す＝二重に 数えたら 現金が 49,000 に なって 赤）
//   ★2026-10-25 から 倉庫の 窓 dk_meisai_hi_goukei が 日ごとに 足した 額を 返す★（消した 明細は 窓の 中で 除く＝
//   supabase/apply-dk-meisai-hi-goukei.sql・当てた 後の 確かめ ATO_NO_KAKUNIN）＝まねは 窓の 返りの 形（1日 1行）
const MEISAI = [{ date: '2026-01-05', goukei: 6000 }];
// 運転手の アプリの 請求書払い（1/5 に 6,000円）＝もう 足さない
const TRIPS = [
  { fare_yen: 6000, started_at: '2026-01-05T21:00:00+09:00', payment_type: 'invoice' },
];
// ★電子決済（日ごと）★（1/5 に 4,000円）
const DAY_EXTRAS = [{ pay_date: '2026-01-05', denshi_yen: 4000 }];

// ★手で 足した 答え★（紙と 突き合わせる）
//   1月の 売上 ＝ (40000 − 3000) + 25000 ＝ 62,000
//   1月の 実費 ＝ 3,000 ／ 請求書 6,000 ／ 電子決済 4,000 ／ 現金 ＝ メーター 65,000 − 10,000 ＝ 55,000（実費 3,000 は 種類の 表に 無い＝会社が 後払い＝現金から 引かない・12-21 GENKIN-KEIHI）
const KOTAE = { uriage: 62000, keihi: 3000, seikyu: 6000, denshi: 4000, genkin: 55000 };

function tsukuru(dir, ed) {
  const moto = fs.readFileSync(path.join(dir, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: CO, name: '見張り用' };
  const hyou = {
    dk_shifts: SHIFTS,
    dk_shift_edits: ed || EDITS,
    dk_device_labels: LABELS,
    dk_trips: TRIPS,
    dk_meisai_hi_goukei: MEISAI,
    dk_day_extras: DAY_EXTRAS,
  };
  return (
    moto +
    ';(function(){var S=window.DKSession;var co=' +
    JSON.stringify(co) +
    ';var T=' +
    JSON.stringify(hyou) +
    ';' +
    'function rows(p){var na=String(p).split("?")[0];return T[na]||[];}' +
    'S.ensure=function(){return Promise.resolve({token:"d"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    'S.rest=function(s,p){if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0)return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve({code:"42703"});}});return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(rows(p));}});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve(rows(p));};})();'
  );
}

test('★月次集計＝紙を そのまま 見せる・はみ出さない・押すと PDF・表は 畳む★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(__dirname),
    })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  // ★時計を 止める★ 2027-01-01：中身は 2026年・画面は 今日の 年で 開く ⇒ 年を またぐと 0円で 赤（空で 緑も）
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  const gm = page.locator('#kamiMado .gm'); // 4つの 札とも 数字（J9b・J9c）
  await expect(gm, '★開いても 数字が 出ない★').toBeVisible({ timeout: 15000 });
  await expect(page.locator('#motoHyou'), '★細かい 表が 畳まれていない★').not.toHaveAttribute(
    'open',
    ''
  );

  // ★紙の 中身が 材料どおり★（1月の 月次集計の 紙に 手で 足した 売上と 現金が 出る）
  await page.selectOption('#kamiTsuki', '1');
  await page.waitForTimeout(300);
  // ★手で 足した 額＝画面の 行＝PDF に 渡す 紙の マス★
  const ji1 = (await gm.textContent()) || '';
  const y = (v) => v.toLocaleString('ja-JP');
  expect(ji1, '★1月に 売上が 出ていない★').toContain('売上' + y(KOTAE.uriage) + ' 円');
  expect(ji1, '★1月に 現金が 出ていない★').toContain('現金' + y(KOTAE.genkin) + ' 円');
  expect(ji1).toContain('請求書' + y(KOTAE.seikyu) + ' 円');
  expect(ji1).toContain('電子決済' + y(KOTAE.denshi) + ' 円');
  expect(ji1).toContain('経費− ' + y(KOTAE.keihi) + ' 円');

  // 紙の 種類を 変えると 紙が 変わる
  const mae = await gm.textContent();
  await page.locator('#kamiUriM').click();
  await page.waitForTimeout(300);
  expect(await gm.textContent(), '★売上表を 選んでも 数字が 変わらない★').not.toBe(mae);
  // ★売上表も 手で 足した 額★（1/5 の 行＝売上・現金・請求書・電子決済・経費の 順）
  const h5 = page.locator('#kamiMado .g-okane tr').filter({ hasText: '1/5（' });
  await expect(h5.locator('td')).toHaveText([
    '1/5（月）',
    y(KOTAE.uriage),
    y(KOTAE.genkin),
    y(KOTAE.seikyu),
    y(KOTAE.denshi),
    y(KOTAE.keihi),
  ]);

  // はみ出さない
  const hami = await page.evaluate(() => {
    const d = document.documentElement;
    const w = document.querySelector('#kamiMado .g-okane');
    const r = w.firstElementChild.getBoundingClientRect();
    return {
      page: d.scrollWidth - d.clientWidth,
      waku: Math.round(r.right - w.getBoundingClientRect().right),
    };
  });
  expect(hami.page, '★ページが 横に はみ出している★').toBeLessThanOrEqual(0);
  expect(hami.waku, '★表が 箱から はみ出している（見切れる）★').toBeLessThanOrEqual(1);

  // 押すと PDF（紙は 作らせず 横取り）
  await page.evaluate(() => {
    window.__dasu = 0;
    window.__ikiteru = null;
    window.KamiPdf.dasu = function (itas) {
      window.__dasu++;
      // ★押した 時は 紙を 作り直して 渡す★（画面で 縮めた 板を 渡すと 測り直しが ずれる・画面の 紙も 消える）
      window.__ji = [].concat(itas || [])[0].el.textContent;
      window.__ikiteru = [].concat(itas || []).some(function (x) {
        return x.el.isConnected || !!x.el.style.transform;
      });
      return Promise.resolve({ mai: 1, size: 1 });
    };
  });
  await gm.click(); // 数字を 押しても PDF は 出ない（口は 釦だけ）
  expect(await page.evaluate(() => window.__dasu)).toBe(0);
  await page.locator('#kamiPdf').click();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__dasu), '★釦を 押しても PDF に ならない★').toBe(1);
  expect(
    await page.evaluate(() => window.__ikiteru),
    '★画面に 在る 物を そのまま PDF に 渡している★'
  ).toBe(false);
  const uriJi = await page.evaluate(() => window.__ji);
  expect(uriJi, '★売上表の 紙に 売上が 出ていない★').toContain('売上' + y(KOTAE.uriage));
  expect(uriJi, '★売上表の 紙に 現金が 出ていない★').toContain('現金' + y(KOTAE.genkin));
  // ★下も 切れない・幅を 変えても 切れない★
  const shita = await page.evaluate(() => {
    const w = document.querySelector('#kamiMado .gm');
    const b = Math.max(
      ...Array.from(w.querySelectorAll('td,th,div')).map((x) => x.getBoundingClientRect().bottom)
    );
    return Math.round(b - w.getBoundingClientRect().bottom);
  });
  expect(shita, '★数字の 下が 箱で 切れている★').toBeLessThanOrEqual(1);
  // ★広い 画面で 描いてから 縮める★
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(400);
  // 月次集計の PDF は 釦から（紙の マスにも 手で 足した 額）
  await page.locator('#kamiMonth').click();
  await page.locator('#kamiPdf').click();
  expect(await page.evaluate(() => window.__dasu)).toBe(2);
  const kamiJi = await page.evaluate(() => window.__ji);
  expect(kamiJi, '★1月の 紙に 売上が 出ていない★').toContain('売上' + y(KOTAE.uriage));
  expect(kamiJi, '★1月の 紙に 現金が 出ていない★').toContain('現金' + y(KOTAE.genkin));
  await page.locator('#kamiUriM').click(); // 1280 の 幅で 描かせる
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  const hami2 = await page.evaluate(() => {
    const w = document.querySelector('#kamiMado .g-okane');
    return Math.round(
      w.firstElementChild.getBoundingClientRect().right - w.getBoundingClientRect().right
    );
  });
  expect(hami2, '★幅を 変えたら 表の 右が 切れた★').toBeLessThanOrEqual(1);
  // ★年を 変えたら 古い 年の 数字を 残さない★（押すと 札と 数の 年が 食い違った）
  //   押した その 瞬間は 箱が 空（読み込み中）で なければ 赤
  const ima = Number(
    ((await page.locator('#yearLabel').textContent()) || '').replace(/[^0-9]/g, '')
  );
  // ★先に その 年の 題と 額が 在るのを 見る★（無いと 下の「残っていない」が 空振りに なる）
  await expect(gm).toContainText(ima + '年 1月');
  await expect(gm).toContainText(y(KOTAE.uriage));
  const sugu = await page.evaluate(() => {
    document.getElementById('prevY').click();
    return document.getElementById('kamiMado').textContent;
  });
  expect(sugu, '★年を 変えた 直後に 古い 年の 数字が 残っている★').toBe('');
  await page.waitForTimeout(800);
  expect((await gm.textContent()) || '', '★年を 変えたのに 新しい 年の 数字に ならない★').toContain(
    String(ima - 1) + '年'
  );
  await expect(gm).not.toContainText(ima + '年');
  // 月次集計の 数字も 同じ（押した その 瞬間に 前の 年の 数字が 残らない）
  await page.locator('#kamiMonth').click();
  await expect(gm).toContainText(String(ima - 1) + '年');
  const sugu2 = await page.evaluate(() => {
    document.getElementById('nextY').click();
    return document.getElementById('kamiMado').textContent;
  });
  expect(sugu2, '★年を 変えた 直後に 古い 年の 数字が 残っている★').toBe('');
  await expect(gm).toContainText(ima + '年');
  await expect(gm).toContainText(y(KOTAE.uriage));
  expect(err, '★画面が 落ちた★').toEqual([]);
});

// 2026-10-14 売上の 直しが 読めない 業務が 在る 時の 止めの 字は「払い方の 設定」を 選び直させない
//   （選び直しの 保存は 本物の 設定を 上書き し得る）。紙も 出さない
//   ★わざと壊して 赤に なるのを 見た★：字を 分ける 前の shukei.html で 赤（払い方の 字が 出た）
test('売上の 直しが 読めない 時は 紙を 出さず、払い方の 設定を 選び直させない', async ({
  page,
}) => {
  // 先に 読める 時の 数字を 見る（見ないと 下の「出ていない」が 空振りに なる）
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(__dirname),
    })
  );
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#kamiPdf')).toBeEnabled({ timeout: 15000 });
  await page.selectOption('#kamiTsuki', '1');
  await expect(page.locator('#kamiMado')).toContainText('62,000');
  await page.unroute('**/js/dk-session.js*');
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(__dirname, [{ shift_id: 's1', uriage_yen: -5 }]),
    })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#err')).toContainText('売上の数が正しくない記録が', {
    timeout: 15000,
  });
  await expect(page.locator('#err')).not.toContainText('選び直して');
  await expect(page.locator('#kamiMado')).toBeEmpty();
  await expect(page.locator('#kamiPdf')).toBeDisabled();
  await expect(page.locator('#kamiMsg')).toContainText('PDFを出せません');
});
