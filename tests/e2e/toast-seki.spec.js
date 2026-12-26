/* eslint-disable no-unused-vars -- 画面の 大域の 値を 本物の 名前で 書き換える */
/* global showScreen:readonly, showToast:readonly, showToastLong:readonly, Business:readonly, appState:writable, extras:writable, discounts:writable, surchargeOn:writable, openInvoiceModal:readonly, pickInvoiceCustomer:readonly, closeNoteGroupModal:readonly, clearInvoiceCustomer:readonly, openExtraModal:readonly, onSend:readonly */
// ★短い知らせ（#toast）の席（METER-AN1 P5b-1・2026-12-26）★
//   前：料金の真上に縦長で出る・画面の外へ出る・下に隠れた［✕］へ押しが素通しで、請求先や追加料金が黙って消えた。
//   答えは _obiOku の返す値でなく、画面の字の矩形・elementFromPoint・本物の指（touchscreen.tap）で確かめる。
const { test, expect } = require('@playwright/test');

test.use({ hasTouch: true, serviceWorkers: 'block' });

const KYAKU = {
  customer_id: '902',
  name: '株式会社北海道旭川神楽岡グランドハイツ管理サービス',
  active: true,
  note_groups: [],
};
const MIJIKAI =
  '請求書: 株式会社北海道旭川神楽岡グランドハイツ管理サービス 旭川中央営業所 第二営業部';
const JUSHO = '✓ 北海道旭川市神楽岡12条7丁目3番地の18 グランドハイツ神楽岡203号 を記録しました';
const NAGAI =
  '前の 業務が まだ 端末に 保存できていません（アプリの 保存場所が 一杯 等）。\nアプリを 閉じると 前の 業務が 消えます。閉じずに 業務終了まで 続けてください。事務所へ 連絡してください。';
const OOKISA = [
  [320, 568],
  [360, 667],
  [390, 844],
  [667, 375],
  [844, 390],
];

async function hiraku(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(
    (k) => {
      for (const x of ['pwa_banner_dismissed', 'apk_banner_dismissed', 'tutorial_done'])
        localStorage.setItem(x, '1');
      localStorage.setItem('daikome_training_consent', 'dismissed');
      localStorage.setItem('dk_customers_cache', JSON.stringify(k));
      sessionStorage.setItem('sensor_permission_active', '1');
      sessionStorage.setItem('sensorGranted', '1');
      sessionStorage.setItem('dl_just_completed', '1');
    },
    [KYAKU]
  );
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => typeof showScreen === 'function' && typeof Meter !== 'undefined' && window._obiOku
  );
  await page.evaluate(() => {
    for (const id of ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner'])
      document.getElementById(id)?.remove();
  });
}

// 請求先・追加料金の入った代行中。kata＝'zenbu'（両方）／'seikyu'（請求先だけ）／'tsuika'（追加料金だけ）／'fare'（精算）
const bamen = (page, kata) =>
  page.evaluate((k) => {
    if (!(Business.getState() || {}).active) Business.start();
    appState = 'driving';
    extras = [];
    discounts = [];
    surchargeOn = false;
    showScreen('driving');
    Meter.start();
    Business.onTripStart(35, 135, 10);
    Meter.setDistance(3000);
    openInvoiceModal();
    pickInvoiceCustomer('902');
    closeNoteGroupModal();
    if (k === 'tsuika') clearInvoiceCustomer();
    if (k !== 'seikyu')
      extras = [
        { name: '高速代', amount: 1500 },
        { name: '駐車場代', amount: 800 },
      ];
    for (const f of ['renderExtras', 'renderExtraList', 'updateExtraBadges', 'renderInvoiceRow'])
      if (typeof window[f] === 'function') window[f]();
    if (k === 'fare') onSend();
    document.getElementById(k === 'fare' ? 'fareTotalAmount' : 'driveFare').textContent =
      '1,234,567';
    window._obiOku();
  }, kata);

// 知らせを出して、その瞬間の画面を測る
const hakaru = ({ bun, nagai, ryokin }) => {
  const t = document.getElementById('toast');
  t.style.transition = 'none';
  const obi = () =>
    ['obdReconnectBar', 'calibBanner', 'tripLimitWarningBanner', 'sensorRestoreBanner']
      .map((i) => {
        const r = document.getElementById(i).getBoundingClientRect();
        return [r.left, r.top, r.width, r.height].map(Math.round).join();
      })
      .concat(
        ['screenDriving', 'screenFare'].map(
          (i) => getComputedStyle(document.getElementById(i)).paddingBottom
        )
      )
      .join('|');
  const mae = obi();
  (nagai ? showToastLong : showToast)(bun);
  const T = t.getBoundingClientRect();
  const kasanari = (r) =>
    Math.min(r.right, T.right) - Math.max(r.left, T.left) > 1 &&
    Math.min(r.bottom, T.bottom) - Math.max(r.top, T.top) > 1;
  const g = document.createRange();
  g.selectNodeContents(document.getElementById(ryokin));
  const ji = [...g.getClientRects()];
  const kutan = [
    ...document.querySelectorAll('#btnMain,#btnDrivingConfirm,.btn-area button'),
  ].filter((e) => e.getClientRects().length);
  let temae = 0;
  for (let i = 1; i < 8; i++)
    for (let j = 1; j < 4; j++)
      if (
        t.contains(
          document.elementFromPoint(T.left + (T.width * i) / 8, T.top + (T.height * j) / 4)
        )
      )
        temae++;
  return {
    ryokinMita: ji.length > 0,
    ryokin: ji.filter(kasanari).length,
    soto: T.left < 0 || T.top < 0 || T.right > innerWidth || T.bottom > innerHeight,
    kire: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1,
    kutanMita: kutan.length > 0,
    kutan: kutan
      .filter((e) => kasanari(e.getBoundingClientRect()))
      .map((e) => e.id || e.textContent.trim()),
    obiUgoita: obi() !== mae,
    temae,
  };
};
const YOI = {
  ryokinMita: true,
  ryokin: 0,
  soto: false,
  kire: false,
  kutanMita: true,
  kutan: [],
  obiUgoita: false,
  temae: 21,
};

for (const [w, h] of OOKISA) {
  test(`知らせが料金・下の釦に被らず、画面に収まる ${w}x${h}`, async ({ page }) => {
    await hiraku(page, w, h);
    for (const [kata, ryokin] of [
      ['zenbu', 'driveFare'],
      ['fare', 'fareTotalAmount'],
    ]) {
      await bamen(page, kata);
      for (const obi of [false, true]) {
        // 帯4本と「戻せませんでした」の知らせが出ている時も、手前に出て、帯を動かさない
        await page.evaluate((o) => {
          for (const i of [
            'obdReconnectBar',
            'calibBanner',
            'tripLimitWarningBanner',
            'sensorRestoreBanner',
          ])
            document.getElementById(i).style.display = o ? 'block' : 'none';
          // 本物の道と同じく .show と body の印を 一緒に 付ける
          document.getElementById('modosenaiShirase').classList.toggle('show', o);
          document.body.classList.toggle('modosenai-deru', o);
          window._autoCalibKDegraded = o;
          window._obiOku();
        }, obi);
        for (const [bun, nagai] of [
          [MIJIKAI, false],
          [JUSHO, false],
          [NAGAI, true],
        ])
          expect(
            await page.evaluate(hakaru, { bun, nagai, ryokin }),
            `${kata} 帯${obi} ${bun.slice(0, 8)}`
          ).toEqual(YOI);
      }
    }
  });
}

test('窓が開いている時も、知らせが一番手前に出る', async ({ page }) => {
  await hiraku(page, 360, 667);
  await bamen(page, 'zenbu');
  await page.evaluate(() => openExtraModal());
  await expect(page.locator('.modal-overlay.show').first()).toBeVisible();
  const r = await page.evaluate(hakaru, { bun: MIJIKAI, nagai: false, ryokin: 'driveFare' });
  expect([r.temae, r.soto, r.kire]).toEqual([21, false, false]);
});

const sotchi = (page) =>
  page.evaluate(() => ({
    kyaku: String((Business.getTripCustomer() || {}).customer_id || ''),
    tsuika: extras.length,
  }));
// ［✕］を送って知らせに重ね、重なった所のまん中を返す（重ならなければ null）
const kasaneru = (page, q) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    const T = document.getElementById('toast').getBoundingClientRect();
    let oya = e.parentElement;
    while (oya && oya.scrollHeight <= oya.clientHeight + 1) oya = oya.parentElement;
    const r0 = e.getBoundingClientRect();
    if (oya) oya.scrollTop += (r0.top + r0.bottom - T.top - T.bottom) / 2;
    const r = e.getBoundingClientRect();
    const [x0, x1] = [Math.max(r.left, T.left), Math.min(r.right, T.right)];
    const [y0, y1] = [Math.max(r.top, T.top), Math.min(r.bottom, T.bottom)];
    return x1 - x0 > 2 && y1 - y0 > 2 ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : null;
  }, q);

// 360x667＝v1 で請求先が、4つの大きさで追加料金が本当に消えた所
for (const [w, h] of OOKISA) {
  test(`知らせの下の［✕］は押しても効かず、退いたら押せる ${w}x${h}`, async ({ page }) => {
    await hiraku(page, w, h);
    let kabutta = 0;
    for (const [kata, q, kara] of [
      ['seikyu', '[onclick*="clearInvoiceCustomer"]', { kyaku: '', tsuika: 0 }],
      ['tsuika', '[onclick*="removeExtra(0)"]', { kyaku: '', tsuika: 1 }],
    ]) {
      await bamen(page, kata);
      const mae = await sotchi(page);
      expect(mae).toEqual(
        kata === 'seikyu' ? { kyaku: '902', tsuika: 0 } : { kyaku: '', tsuika: 2 }
      );
      // 字の幅は端末で違い、短いと［✕］に届かない事がある（WebKit 390x844）＝重なるまで文を足す
      let m = null;
      for (let n = 1; n <= 4 && !m; n++) {
        await page.evaluate((b) => showToastLong(b), Array(n).fill(NAGAI).join('\n'));
        m = await kasaneru(page, q);
      }
      if (m) {
        kabutta++;
        await page.touchscreen.tap(m.x, m.y);
        await expect(page.locator('#toast'), '押した時に知らせが出ていた').toHaveClass(/show/);
        expect(await sotchi(page), `${kata}：隠れた✕を押しても残る`).toEqual(mae);
      }
      await expect(page.locator('#toast')).not.toHaveClass(/show/, { timeout: 8000 });
      await page.locator(q).first().tap();
      await expect.poll(() => sotchi(page), `${kata}：退いた後は押せる`).toEqual(kara);
    }
    // 1回も重ならなければ、この試験は何も見ていない
    expect(kabutta).toBeGreaterThan(0);
  });

  test(`知らせが出たまま［確定］を押すと精算へ進む ${w}x${h}`, async ({ page }) => {
    await hiraku(page, w, h);
    await bamen(page, 'seikyu');
    await page.evaluate((b) => showToastLong(b), NAGAI);
    // locator.tap() は知らせが退くのを待ってしまうので、座標で押す
    const r = await page.locator('#btnDrivingConfirm').boundingBox();
    await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
    await expect(page.locator('#toast'), '押した時に知らせが出ていた').toHaveClass(/show/);
    await expect.poll(() => page.evaluate(() => window.__dkScreen)).toBe('fare');
  });
}
