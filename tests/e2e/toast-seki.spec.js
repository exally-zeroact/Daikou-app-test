/* eslint-disable no-unused-vars -- 画面の 大域の 値を 本物の 名前で 書き換える */
/* global showScreen:readonly, showToast:readonly, showToastLong:readonly, Business:readonly, appState:writable, extras:writable, discounts:writable, surchargeOn:writable, openInvoiceModal:readonly, pickInvoiceCustomer:readonly, closeNoteGroupModal:readonly, clearInvoiceCustomer:readonly, openExtraModal:readonly, onSend:readonly */
// ★短い知らせ（#toast）の席（METER-AN1 P5b-1・2026-12-26）★
//   前：料金の真上に縦長で出る・画面の外へ出る・下に隠れた［✕］へ押しが素通しで、請求先や追加料金が黙って消えた。
//   答えは _obiOku の返す値でなく、画面の字の矩形・elementFromPoint・本物の指（touchscreen.tap）で確かめる。
const { test, expect } = require('@playwright/test');
const fs = require('fs');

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

// ★画面の形★ 本番は上の「テスト環境」の帯が無く、箱の高さが違う（12-26 本番だけ赤になった）。
//   名札（DKConfig.ENV）だけを差し替えて、どちらの repo でも同じ形で見る。倉庫の住所は変えない
async function katachi(page, env) {
  await page.route('**/js/dk-config.js*', async (route) => {
    const moto = await (await route.fetch()).text();
    const ato = moto.replace(/const ENV = '(test|prod)'/, `const ENV = '${env}'`);
    expect(ato).toContain(`const ENV = '${env}'`);
    await route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: ato });
  });
}

// ★画面の字体★ 本物は通信で後から届き、測った後に届くと行の高さが 1〜3px 縮む（12-27 CI が赤）。
//   手元の字体を渡し、届いてから測る＝ここで見るのは知らせの席だけ
const JITAI = [400, 700, 900];
async function jitaiWoWatasu(page) {
  const atama = { 'access-control-allow-origin': '*' };
  await page.route('https://fonts.googleapis.com/**', (r) =>
    r.fulfill({
      contentType: 'text/css',
      headers: atama,
      body: JITAI.map(
        (w) =>
          `@font-face{font-family:'Noto Sans JP';font-style:normal;font-weight:${w};font-display:swap;` +
          `src:url(https://fonts.gstatic.com/shiken/noto-sans-jp-${w}.woff2) format('woff2')}`
      ).join(''),
    })
  );
  await page.route('https://fonts.gstatic.com/**', (r) =>
    r.fulfill({
      contentType: 'font/woff2',
      headers: atama,
      body: fs.readFileSync('tests/e2e/fonts/' + r.request().url().split('/').pop()),
    })
  );
}
const jitaiGaTodoku = (page) =>
  page.waitForFunction(async (n) => {
    const noto = [...document.fonts].filter((f) => f.family.includes('Noto Sans JP'));
    await Promise.all(noto.map((f) => f.load()));
    return noto.length === n && noto.every((f) => f.status === 'loaded');
  }, JITAI.length);

async function hiraku(page, w, h, env = 'prod') {
  await katachi(page, env);
  await jitaiWoWatasu(page);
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
  await jitaiGaTodoku(page);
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
        // 箱は知らせの手前で切れるが、中の字と釦は動かない
        ['driveFare', 'fareTotalAmount', 'btnMain'].map((i) =>
          Math.round(document.getElementById(i).getBoundingClientRect().top)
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

// ［✕］を知らせの端の近くへ送ってから知らせを出す。見えている所（箱に切られた分を除く）の重なりと、動いた量を返す
const hashiHe = (page, q, d, bun) =>
  page.evaluate(
    ([s, zure, b]) => {
      const t = document.getElementById('toast');
      // 薄れるのを待たずに、消え切った形にする
      const kesu = () => {
        t.style.transition = 'none';
        t.classList.remove('show');
        window._obiOku();
        t.style.transition = '';
      };
      kesu();
      showToastLong(b);
      const ue = t.getBoundingClientRect().top;
      kesu();
      const e = [...document.querySelectorAll(s)].pop();
      let hako = e.parentElement;
      const okureru = (n) =>
        n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY);
      while (hako && !okureru(hako)) hako = hako.parentElement;
      if (hako) hako.scrollTop += e.getBoundingClientRect().bottom - (ue + zure);
      const basho = () =>
        [e, document.getElementById('driveFare'), document.getElementById('btnMain')].map(
          (n) => n.getBoundingClientRect().top
        );
      const mae = basho();
      showToastLong(b);
      const ugoki = Math.max(...basho().map((y, i) => Math.abs(y - mae[i])));
      const T = t.getBoundingClientRect();
      const kasanari = [...document.querySelectorAll('#screenDriving [onclick]')].filter((n) => {
        const r = n.getBoundingClientRect();
        let [a, z] = [r.top, r.bottom];
        for (let p = n.parentElement; p; p = p.parentElement) {
          const c = getComputedStyle(p);
          if (c.overflowY === 'visible') continue;
          const g = p.getBoundingClientRect();
          const kiri = /^inset\(0px 0px ([\d.]+)px/.exec(c.clipPath); // 知らせの下は絵だけ切ってある
          a = Math.max(a, g.top);
          z = Math.min(z, g.bottom - (kiri ? +kiri[1] : 0));
        }
        return (
          Math.min(z, T.bottom) - Math.max(a, T.top) > 0.5 &&
          Math.min(r.right, T.right) - Math.max(r.left, T.left) > 0.5
        );
      }).length;
      const r = e.getBoundingClientRect();
      return {
        x: Math.min(Math.max((r.left + r.right) / 2, T.left + 4), T.right - 4),
        ue: T.top,
        shita: T.bottom,
        // 試しが空回りしていない印：［✕］が知らせの端の近く（iPhone が押しをずらす範囲）に在る
        chikai: Math.abs(r.bottom - T.top) < 45,
        kasanari,
        ugoki,
      };
    },
    [q, d, bun]
  );

for (const env of ['prod', 'test'])
  for (const [w, h] of OOKISA) {
    test(`知らせは［✕］に被らず、端を押しても消えず、退いたら押せる ${env} ${w}x${h}`, async ({
      page,
    }) => {
      await hiraku(page, w, h, env);
      let chikakatta = 0;
      for (const [kata, q, kara] of [
        ['seikyu', '[onclick*="clearInvoiceCustomer"]', { kyaku: '', tsuika: 0 }],
        ['tsuika', '[onclick*="removeExtra("]', { kyaku: '', tsuika: 1 }],
      ]) {
        await bamen(page, kata);
        const mae = await sotchi(page);
        expect(mae).toEqual(
          kata === 'seikyu' ? { kyaku: '902', tsuika: 0 } : { kyaku: '', tsuika: 2 }
        );
        for (const bun of [NAGAI, '追加料金を入れました'])
          for (const d of [-20, 0, 12]) {
            const m = await hashiHe(page, q, d, bun);
            const na = `${kata} ${bun.length}字 ${d}`;
            expect([m.kasanari, m.ugoki < 1], `${na}：被り0・中身は動かない`).toEqual([0, true]);
            if (m.chikai) chikakatta++;
            for (const y of [m.ue + 1, m.ue + 6, m.ue + 14, m.shita - 1]) {
              await page.evaluate((b) => showToastLong(b), bun);
              await page.touchscreen.tap(m.x, y);
              expect(await sotchi(page), `${na}：端 y=${y} を押しても残る`).toEqual(mae);
              expect(await page.evaluate(() => window.__dkScreen)).toBe('driving');
            }
          }
        await page.evaluate(() => {
          const t = document.getElementById('toast');
          t.style.transition = 'none';
          t.classList.remove('show');
          window._obiOku();
          t.style.transition = '';
        });
        await page.locator(q).first().tap();
        await expect.poll(() => sotchi(page), `${kata}：退いた後は押せる`).toEqual(kara);
      }
      // 1回も近くに来なければ、この試験は何も見ていない
      expect(chikakatta).toBeGreaterThan(0);
    });
  }

// ★知らせが消える所★（12-27）
//   箱の余白で避けると、消えた時に送れる長さが変わって行がずれ、同じ場所を押すと別の追加料金が消えた。
//   薄れている 0.2秒の間は 見えているのに 押しが 下へ 通っていた。
const NAMAE = ['高速代', '駐車場代', '待ち', '橋代', '洗車'];
const naraberu = (page, n, obi) =>
  page.evaluate(
    ([na, o]) => {
      extras = na.map((name) => ({ name, amount: 800 }));
      window.renderExtras();
      document.getElementById('calibBanner').style.display = o ? 'block' : 'none';
      window._autoCalibKDegraded = o;
      window._obiOku();
    },
    [NAMAE.slice(0, n), obi]
  );
const namae = (page) => page.evaluate(() => extras.map((x) => x.name));

for (const [w, h] of OOKISA) {
  test(`最後まで送った所で知らせが消えても、狙った追加料金だけが消える ${w}x${h}`, async ({
    page,
  }) => {
    await hiraku(page, w, h);
    await bamen(page, 'tsuika');
    let mita = 0;
    for (const obi of [false, true])
      for (const n of [2, 5])
        for (const bun of [NAGAI, '追加料金を入れました']) {
          await naraberu(page, n, obi);
          const m = await page.evaluate((b) => {
            const f = document.getElementById('screenDriving');
            showToastLong(b);
            f.scrollTop = 99999;
            const T = document.getElementById('toast').getBoundingClientRect();
            const ue = f.getBoundingClientRect().top;
            const q = [...document.querySelectorAll('[onclick*="removeExtra("]')]
              .map((e, i) => ({ i, r: e.getBoundingClientRect() }))
              .filter((x) => x.r.top >= ue && x.r.bottom <= T.top)
              .pop();
            document.getElementById('toast').classList.remove('show');
            return {
              okuri: f.scrollTop,
              i: q ? q.i : -1,
              x: q ? (q.r.left + q.r.right) / 2 : 0,
              y: q ? (q.r.top + q.r.bottom) / 2 : 0,
            };
          }, bun);
          const na = `帯${obi} ${n}件 ${bun.length}字`;
          await expect
            .poll(() =>
              page.evaluate(() => getComputedStyle(document.getElementById('toast')).visibility)
            )
            .toBe('hidden');
          await page.waitForTimeout(600); // 0.5秒ごとの置き直しも通す
          const ato = await page.evaluate(() => {
            const f = document.getElementById('screenDriving');
            return [f.scrollTop, f.style.clipPath];
          });
          expect(ato, `${na}：送った所のまま・切った絵は戻る`).toEqual([m.okuri, '']);
          if (m.i < 0) continue; // 小さい画面の長文：✕が全部 知らせの下
          mita++;
          await page.touchscreen.tap(m.x, m.y);
          await expect
            .poll(() => namae(page), `${na}：狙った行だけ`)
            .toEqual(NAMAE.slice(0, n).filter((_, i) => i !== m.i));
        }
    expect(mita).toBeGreaterThan(0);
  });

  test(`薄れている間の知らせを押しても、下の［✕］は押されない ${w}x${h}`, async ({ page }) => {
    await hiraku(page, w, h);
    await bamen(page, 'tsuika');
    for (const d of [0, 12]) {
      const m = await hashiHe(page, '[onclick*="removeExtra("]', d, NAGAI);
      for (const y of [m.ue + 1, m.ue + 8]) {
        // 薄れる時間を延ばし、見えている間に必ず押す
        await page.evaluate((b) => {
          const t = document.getElementById('toast');
          t.style.transition = 'none'; // 先に出し切る
          showToastLong(b);
          t.getBoundingClientRect();
          t.style.transition = '';
          t.style.transitionDuration = '20s';
          t.classList.remove('show');
          window._obiOku();
        }, NAGAI);
        await page.touchscreen.tap(m.x, y);
        const r = await page.evaluate(() => {
          const t = document.getElementById('toast');
          const mieru = +getComputedStyle(t).opacity > 0.3;
          t.style.transitionDuration = '';
          return [mieru, extras.length, window.__dkScreen];
        });
        expect(r, `${d} 端 y=${y}`).toEqual([true, 2, 'driving']);
      }
    }
  });
}

for (const [w, h] of OOKISA) {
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
