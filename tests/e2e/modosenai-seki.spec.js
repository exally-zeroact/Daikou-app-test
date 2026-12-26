/* eslint-disable no-unused-vars -- 画面の 大域の 値を 本物の 名前で 書き換える */
/* global Business, appState:writable, showScreen, renderSurchargeButtons, showOverlay, surchargeOn */
// 「戻せませんでした」の知らせ（#modosenaiShirase）は 青バーの下に 挟まり、何も 隠さない（METER-AN1 P5b-2）。
// 前は 浮いていて 料金を 丸ごと 隠した。正解は 画面の座標と elementFromPoint で 見る。
const { test, expect } = require('@playwright/test');

test.use({ hasTouch: true, serviceWorkers: 'block' });

const BUN =
  '前回の続きから　8,888,888円 / 888.8km\n割増は 開いた 時刻で 判じました\n追加料金・値引き・割増の一部を戻せませんでした。精算画面で確かめて下さい';
const OOKISA = [
  [320, 568],
  [390, 844],
  [568, 320],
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

async function hiraku(page, w, h) {
  await katachi(page, 'prod');
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => {
    for (const x of ['pwa_banner_dismissed', 'apk_banner_dismissed', 'tutorial_done'])
      localStorage.setItem(x, '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    sessionStorage.setItem('sensor_permission_active', '1');
    sessionStorage.setItem('sensorGranted', '1');
    sessionStorage.setItem('dl_just_completed', '1');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof showScreen === 'function' && window._obiOku);
  await page.evaluate(() => {
    for (const id of ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner'])
      document.getElementById(id)?.remove();
    if (!(Business.getState() || {}).active) Business.start();
    Meter.setFareConfig({
      ...Meter.getFareConfig(),
      surcharges: [{ id: 'a', name: '深夜割増', rate: 1.2 }],
    });
    appState = 'driving';
    showScreen('driving');
    Meter.start();
    document.getElementById('restoreBanner').classList.add('show');
    document.getElementById('driveFare').textContent = '1,234,567';
    document.getElementById('fareTotalAmount').textContent = '1,234,567';
  });
}

// 本物の道（_nyuuryokuNoShirase）で 一番長い 文を 出す
const dasu = (page) =>
  page.evaluate((bun) => {
    window._fukugenNotice = bun.slice(0, bun.lastIndexOf('\n'));
    window._nyuuryokuModosenai = true;
    window._nyuuryokuNoShirase();
    window._obiOku();
  }, BUN);

const hakaru = (page, ryokin) =>
  page.evaluate((id) => {
    const b = document.getElementById('modosenaiShirase');
    const B = b.getBoundingClientRect();
    const kasanaru = (r) =>
      Math.min(r.right, B.right) - Math.max(r.left, B.left) > 1 &&
      Math.min(r.bottom, B.bottom) - Math.max(r.top, B.top) > 1;
    // 知らせの 席に 重なる 物（中身・釦の列・割増の列・青バー）
    const kasanari = ['#appbar', '#surchargeGroup', '#content', '.btn-area']
      .map((s) => document.querySelector(s))
      .filter((e) => e.getClientRects().length && kasanaru(e.getBoundingClientRect()))
      .map((e) => e.id || e.className);
    const e = document.getElementById(id);
    const r = e.getBoundingClientRect();
    // 数字の 全部（字の 上端〜下端を 5段×左右5点）が 手前に 出て いるか。まん中 1点だけでは 半分 隠れても 気づかない
    const han = document.createRange();
    han.selectNodeContents(e);
    const j = han.getBoundingClientRect();
    const c = document.createElement('canvas').getContext('2d');
    c.font = getComputedStyle(e).font;
    const m = c.measureText('0123456789');
    const ue = j.top + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent + 1;
    const shita = j.top + m.fontBoundingBoxAscent + m.actualBoundingBoxDescent - 1;
    const mieru = [0, 1, 2, 3, 4].every((a) =>
      [0, 1, 2, 3, 4].every((b) => {
        const x = j.left + 2 + ((j.width - 4) * b) / 4;
        const t = document.elementFromPoint(x, ue + ((shita - ue) * a) / 4);
        return !!t && (e.contains(t) || t.contains(e));
      })
    );
    return {
      kasanari,
      naka: B.left >= 0 && B.top >= 0 && B.right <= innerWidth && B.bottom <= innerHeight,
      ryokin: mieru && r.top >= 0 && r.bottom <= innerHeight,
    };
  }, ryokin);

const zahyou = (page) =>
  page.evaluate(() =>
    ['#surchargeGroup', '#content', '.btn-area', '#driveFare'].map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom].map(Math.round).join();
    })
  );

// 座標が 続けて3回 同じに なるまで 待ってから 取る（組み立ての 途中を 前の形に しない）
async function ochitsuku(page) {
  let mae = '';
  let onaji = 0;
  await expect
    .poll(
      async () => {
        const ima = JSON.stringify(await zahyou(page));
        onaji = ima === mae ? onaji + 1 : 0;
        mae = ima;
        return onaji >= 3;
      },
      { intervals: [100] }
    )
    .toBe(true);
  return JSON.parse(mae);
}

for (const [w, h] of OOKISA) {
  for (const warimashi of [false, true]) {
    test(`知らせは 何も隠さず 閉じれば 元の形 ${w}x${h} 割増${warimashi ? 'あり' : 'なし'}`, async ({
      page,
    }) => {
      await hiraku(page, w, h);
      if (warimashi) await page.evaluate(() => renderSurchargeButtons());
      const mae = await ochitsuku(page);
      await dasu(page);
      for (const [gamen, ryokin] of [
        ['fare', 'fareTotalAmount'],
        ['driving', 'driveFare'],
      ]) {
        await page.evaluate((g) => showScreen(g), gamen);
        await ochitsuku(page); // 料金の 字は 0.3秒 かけて 縮む＝落ち着いてから 測る
        expect(await hakaru(page, ryokin), gamen).toEqual({
          kasanari: [],
          naka: true,
          ryokin: true,
        });
      }
      const chu = await zahyou(page);
      if (w > h) expect(chu[0], '横の 割増の列は 動かない').toBe(mae[0]);
      expect(chu[2], '下／右の 釦の列は 動かない').toBe(mae[2]);
      // 本物の指で［閉じる］→ 同じ 画面の 間は 何も 動かない → 画面が 替わると 前の 形へ 戻る
      const p = await page.evaluate(() => {
        const r = document.getElementById('modosenaiShiraseTojiru').getBoundingClientRect();
        return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      });
      await page.touchscreen.tap(p.x, p.y);
      await expect(page.locator('#modosenaiShiraseJi')).toBeHidden();
      await page.waitForTimeout(1000); // 前は 0.7秒 後に 詰めて 動いた
      expect(await ochitsuku(page), '閉じた 後 指の 下で 動かない').toEqual(chu);
      await page.evaluate(() => showScreen('driving'));
      expect(await zahyou(page), '同じ 画面の 呼び直しでは 動かない').toEqual(chu);
      await page.evaluate(() => {
        showScreen('fare');
        showScreen('driving');
      });
      await expect(page.locator('#modosenaiShirase')).toBeHidden();
      expect(await page.evaluate(() => document.body.classList.contains('modosenai-deru'))).toBe(
        false
      );
      expect(await ochitsuku(page)).toEqual(mae);
    });
  }
}

test('横の 業務開始でも 青バーの下に 挟まる', async ({ page }) => {
  await hiraku(page, 667, 375);
  await page.evaluate(() => showScreen('businessStart'));
  await dasu(page);
  const r = await page.evaluate(() => {
    const z = (s) => document.querySelector(s).getBoundingClientRect();
    const b = z('#modosenaiShirase');
    return { ue: b.top >= z('#appbar').bottom, shita: b.bottom <= z('#content').top + 1 };
  });
  expect(r).toEqual({ ue: true, shita: true });
});

test('設定を 開いている 時、帯は 後ろの 知らせに つられて 下がらない', async ({ page }) => {
  await hiraku(page, 390, 844);
  // 空車＝帯が 青バーの下に 座る 画面（代行中の 帯は 下の 釦の 上なので 比べに ならない）
  await page.evaluate(() => {
    appState = 'idle';
    showScreen('idle');
  });
  await dasu(page);
  const r = await page.evaluate(() => {
    const e = document.getElementById('obdReconnectBar');
    e.style.display = 'block';
    showOverlay('settings');
    window._obiOku();
    return (
      e.getBoundingClientRect().top -
      document.getElementById('modosenaiShirase').getBoundingClientRect().bottom
    );
  });
  expect(r).toBeLessThan(0);
});

// ［閉じる］の 2度押し：2回目が 下から 上がってきた 割増・［✕］等に 当たると 料金が 変わる
for (const [w, h] of OOKISA) {
  for (const [gamen, ma] of [
    ['driving', 120],
    ['driving', 400],
    ['fare', 120],
    ['fare', 400],
  ]) {
    test(`［閉じる］を 2度押し しても 何も 押されない ${w}x${h} ${gamen} ${ma}ms`, async ({
      page,
    }) => {
      await hiraku(page, w, h);
      await page.evaluate(() => renderSurchargeButtons());
      await dasu(page);
      await page.evaluate((g) => showScreen(g), gamen);
      await ochitsuku(page);
      const p = await page.evaluate(() => {
        window.__oshita = [];
        document.addEventListener(
          'click',
          (e) => {
            const b = e.target.closest('button,[onclick],input');
            // <body> は どこを 押しても 拾う（画面を 点けておく onclick）＝釦に 数えない
            window.__oshita.push(
              b && b !== document.body ? b.id || b.tagName + b.textContent.trim().slice(0, 12) : '-'
            );
          },
          true
        );
        window.__ima = () =>
          JSON.stringify([
            document.getElementById('surchargeGroup').innerHTML,
            surchargeOn,
            document.getElementById('driveFare').textContent,
            document.getElementById('fareTotalAmount').textContent,
            window.__dkScreen,
          ]);
        window.__mae = window.__ima();
        const r = document.getElementById('modosenaiShiraseTojiru').getBoundingClientRect();
        return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      });
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForTimeout(ma);
      await page.touchscreen.tap(p.x, p.y);
      await expect(page.locator('#modosenaiShiraseJi')).toBeHidden();
      const r = await page.evaluate(() => ({
        oshita: window.__oshita,
        onaji: window.__ima() === window.__mae,
      }));
      expect(r).toEqual({
        oshita: ['modosenaiShiraseTojiru', '-'],
        onaji: true,
      });
    });
  }
}

// 復元の 帯は GPS で 足した 距離と 金額を 言う（知らせとは 別の 事）。畳む 画面でも 読める
for (const [w, h] of OOKISA) {
  test(`足した 距離と 金額は 知らせが 出ていても 読める ${w}x${h}`, async ({ page }) => {
    await hiraku(page, w, h);
    await page.evaluate(() => {
      document.getElementById('restoreBanner').textContent =
        '✅ 走行データを復元しました（+1200m・¥400補完）';
      document.getElementById('modosenaiShiraseHokan').textContent = '復元の補完 +1200m・¥400';
    });
    await dasu(page);
    await ochitsuku(page);
    const yomeru = await page.evaluate(
      () =>
        ['restoreBanner', 'modosenaiShiraseHokan'].filter((id) => {
          const e = document.getElementById(id);
          const r = e.getBoundingClientRect();
          if (!r.height || !e.textContent.includes('¥400')) return false;
          const t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return !!t && (t === e || e.contains(t)) && e.scrollWidth <= e.clientWidth;
        }).length
    );
    expect(yomeru).toBe(1);
    expect((await hakaru(page, 'driveFare')).ryokin).toBe(true);
  });
}

// ★数字の字体が後から届いた時★ 12-26 本番の WebKit だけ、料金の字が 1px 古い大きさで残った。
//   字体を合図まで止め、代わりの字体（幅が違う）で先に大きさを決めさせてから届ける
for (const [w, h] of [
  [568, 320],
  [667, 375],
]) {
  test(`数字の字体が後から届いても、料金の字は初めから在る時と同じ大きさ ${w}x${h}`, async ({
    page,
  }) => {
    const ookisa = () =>
      page.evaluate(
        () =>
          getComputedStyle(document.getElementById('driveFare').closest('.meter-value')).fontSize
      );
    const ryokin = () =>
      page.evaluate(() => {
        if (!(Business.getState() || {}).active) Business.start();
        appState = 'driving';
        showScreen('driving');
        document.getElementById('driveFare').textContent = '1,234,567';
      });
    await hiraku(page, w, h);
    await ryokin();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    const seikai = await ookisa();

    const jitai = [];
    let todokeru;
    const aizu = new Promise((r) => (todokeru = r));
    await page.route('**/osoi-*.woff2', async (route) => {
      await aizu;
      const n = Number(/osoi-(\d+)/.exec(route.request().url())[1]);
      await route.fulfill({ contentType: 'font/woff2', body: jitai[n] });
    });
    await page.route(
      (u) => u.pathname === '/',
      async (route) => {
        const moto = await (await route.fetch()).text();
        const body = moto
          .replace(/url\('data:font\/woff2;base64,([^']+)'\)/g, (_, b64) => {
            jitai.push(Buffer.from(b64, 'base64'));
            return `url('/osoi-${jitai.length - 1}.woff2')`;
          })
          .replaceAll("'DK Suji',", "'DK Suji', Arial,");
        await route.fulfill({ contentType: 'text/html; charset=utf-8', body });
      }
    );
    await hiraku(page, w, h);
    expect(jitai.length).toBe(2);
    await ryokin();
    // 届く前は違う大きさ＝この試しが空回りしていない印
    await expect.poll(ookisa).not.toBe(seikai);
    todokeru();
    await expect.poll(ookisa).toBe(seikai);
  });
}
