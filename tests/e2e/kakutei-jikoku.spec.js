/* eslint-disable no-undef -- page.evaluate() 内はブラウザ(page)コンテキストの app グローバルを参照する */
// ★履歴の 終わりの 時刻は 最初に［確定］を 押した 時の まま★（2026-12-29 司さん「そうして」・KAKUTEI-JIKOKU）
//   読み直しの 復元が 確定画面を もう一度 描き、開き直した 時刻に 書き換えて いないかを 見る。
//   時計：画面の Date だけを ずらす（始まり＝2026-10-21 12:00 日本時間・割増の 境目を 跨がない）。刻み（setInterval）は 本物の まま。
//   期待の 時刻は 押した 前後に 試験が 取った 時刻で 挟む。押す 時どうしは 7分 以上 離す＝HH:MM も 必ず 違う。
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    for (const k of ['sensor_permission_active', 'sensorGranted', 'dl_just_completed'])
      sessionStorage.setItem(k, '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    for (const k of ['pwa_banner_dismissed', 'apk_banner_dismissed', 'tutorial_done'])
      localStorage.setItem(k, '1');

    const Honmono = Date;
    if (!sessionStorage.getItem('t_zure'))
      sessionStorage.setItem(
        't_zure',
        String(Honmono.parse('2026-10-21T12:00:00+09:00') - Honmono.now())
      );
    let zure = Number(sessionStorage.getItem('t_zure'));
    window.Date = class extends Honmono {
      constructor(...a) {
        if (a.length) super(...a);
        else super(Honmono.now() + zure);
      }
      static now() {
        return Honmono.now() + zure;
      }
    };
    window.__susumeru = (fun) => {
      zure += fun * 60 * 1000;
      sessionStorage.setItem('t_zure', String(zure));
    };

    // 落ちた 時に 端末に 残って いた 物＝前の 画面が 閉じる 時の 書きの 後・アプリが 読む 前に 置く
    const plan = JSON.parse(sessionStorage.getItem('t_plan') || 'null');
    sessionStorage.removeItem('t_plan');
    if (plan && plan.hikae)
      for (const k of Object.keys(plan.hikae)) localStorage.setItem(k, plan.hikae[k]);
    if (plan && plan.atNashi) {
      const b = JSON.parse(localStorage.getItem('daikou_business_state'));
      delete b.current_trip.end_press.at;
      localStorage.setItem('daikou_business_state', JSON.stringify(b));
    }
  });
});

const susumeru = (page, fun) => page.evaluate((f) => window.__susumeru(f), fun);

// 乗せて 走る（3km・10分）
async function noseru(page) {
  await page.evaluate(() => {
    if (!Business.getState().active) Business.start();
    Business.onTripStart(30.01, 135.01, 10);
    appState = 'driving';
    extras = [];
    surchargeOn = false;
    Meter.start();
    Meter.setDistance(3000);
    Meter.setLastGps(30.01, 135.01, 0, 0, Date.now());
    localStorage.setItem('daikou_last_start', Date.now().toString()); // 無いと 便が 記録に 積まれない
    if (typeof startUiTimer === 'function') startUiTimer();
    Business.save();
  });
  // 刻みが 走行の 控えを 1度 書くまで（無い まま 開き直すと 走行に 戻らない）
  await page.waitForFunction(() => {
    const t = localStorage.getItem('daikou_driving_state');
    return !!t && JSON.parse(t).distance_m === 3000;
  });
  await susumeru(page, 10);
}
async function hajimeru(page) {
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  await noseru(page);
}

// 走行画面の［確定］／窓の［この時刻で確定］。押した 前後の 時刻を 返す
const kakutei = (page) =>
  page.evaluate(() => {
    if (appState !== 'driving') throw new Error('走行画面でない: ' + appState);
    const mae = Date.now();
    onSend();
    return { mae, ato: Date.now() };
  });
async function madoDeKakutei(page, T) {
  await expect(page.locator('#ochiMado')).toBeVisible({ timeout: 8000 });
  if (T) await page.locator('#ochiMadoJikan').fill(T);
  await expect(page.locator('#ochiMadoKakutei')).toBeEnabled();
  const oshita = await page.evaluate(() => {
    const mae = Date.now();
    document.getElementById('ochiMadoKakutei').click();
    return { mae, ato: Date.now() };
  });
  await expect(page.locator('#ochiMado')).toBeHidden();
  expect(await page.evaluate(() => appState)).toBe('fare');
  return oshita;
}
async function madaNoseteiru(page) {
  await expect(page.locator('#ochiMado')).toBeVisible({ timeout: 8000 });
  await page.locator('#ochiMadoMada').click();
  await expect(page.locator('#ochiMado')).toBeHidden();
  expect(await page.evaluate(() => appState)).toBe('driving');
}
const modoruBotan = (page) =>
  page.locator('#btnBackPortrait:visible, #btnBackLandscape:visible').first().click();

// 確定の 前の 控え（本物の 保存の 口で 書いた 物を 取る）
async function hikaeWoToru(page) {
  return page.evaluate(() => {
    _saveMeterSnapshot();
    const h = {};
    for (const k of ['dk_meter_snapshot', 'daikou_driving_state']) h[k] = localStorage.getItem(k);
    if (JSON.parse(h.dk_meter_snapshot).billing_frozen) throw new Error('控えが もう 凍って いる');
    return h;
  });
}

// 8分 後に 開き直す。plan＝{ hikae: 控えを 確定の 前に 戻す, atNashi: 前の 版の 便に する }
async function yominaosu(page, plan) {
  await page.evaluate((p) => {
    if (p) sessionStorage.setItem('t_plan', JSON.stringify(p));
    window.__susumeru(8);
  }, plan || null);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => typeof Meter !== 'undefined' && typeof Business !== 'undefined');
}
async function hirakiNaosu(page, plan) {
  await yominaosu(page, plan);
  await page.waitForFunction(() => appState === 'fare', null, { timeout: 8000 });
}

// 履歴の 書きだけ 転ばせる（端末の 空きが 足りない 時と 同じ・開き直すと 直る）
const rirekiWoKorobasu = (page) =>
  page.evaluate(() => {
    const moto = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (/^daikou_history_/.test(k)) throw new DOMException('full', 'QuotaExceededError');
      return moto.call(this, k, v);
    };
  });

const gyou = (page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => /^daikou_history_/.test(k))
      .flatMap((k) => JSON.parse(localStorage.getItem(k)) || [])
      .map((r) => ({ end_time: r.end_time, time: r.time, fare: r.fare, distance_m: r.distance_m }))
  );
const jifun = (ms) =>
  new Date(ms + 9 * 3600 * 1000).toISOString().slice(11, 16); /* 日本時間の HH:MM */

function jikokuWa(r, oshita) {
  expect(r.end_time).toBeGreaterThanOrEqual(oshita.mae);
  expect(r.end_time).toBeLessThanOrEqual(oshita.ato);
  expect(r.time).toBe(jifun(r.end_time));
}
const kane = (r) => ({ fare: r.fare, distance_m: r.distance_m });

// 行が 1つで、終わりが 押した 時刻。その 行を 返す
async function hitotsu(page, oshita) {
  const g = await gyou(page);
  expect(g).toHaveLength(1);
  jikokuWa(g[0], oshita);
  expect(g[0].distance_m).toBe(3000);
  expect(g[0].fare).toBeGreaterThan(0);
  return g[0];
}

test('1 読み直しても 終わりの 時刻は 確定を 押した 時の まま・金額と 距離も 同じ', async ({
  page,
}) => {
  await hajimeru(page);
  const mae = await hitotsu(page, await kakutei(page));
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([mae]);
});

test('2 2回 読み直しても 同じ', async ({ page }) => {
  await hajimeru(page);
  const mae = await hitotsu(page, await kakutei(page));
  await hirakiNaosu(page);
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([mae]);
});

test('3 走行に戻る → 再確定 → 読み直し＝2回目の 時刻', async ({ page }) => {
  await hajimeru(page);
  const ichi = await hitotsu(page, await kakutei(page));
  await modoruBotan(page);
  await susumeru(page, 7);
  const ni = await hitotsu(page, await kakutei(page));
  expect(kane(ni)).toEqual(kane(ichi));
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([ni]);
});

test('4 再確定の 履歴の 書きが 転ぶ → 読み直し＝2回目の 時刻', async ({ page }) => {
  await hajimeru(page);
  const ichi = await hitotsu(page, await kakutei(page));
  await modoruBotan(page);
  await susumeru(page, 7);
  await rirekiWoKorobasu(page);
  const oshita = await kakutei(page);
  expect(await gyou(page)).toEqual([ichi]); // 書けて いない
  await hirakiNaosu(page);
  expect(kane(await hitotsu(page, oshita))).toEqual(kane(ichi));
});

test('5 控えが 凍る前の まま 落ちる → 窓で 確定＝最初に 押した 時刻', async ({ page }) => {
  await hajimeru(page);
  const hikae = await hikaeWoToru(page);
  const mae = await hitotsu(page, await kakutei(page));
  await yominaosu(page, { hikae });
  await madoDeKakutei(page, '12:03');
  expect(await gyou(page)).toEqual([mae]);
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([mae]);
});

test('6 窓で 確定・行が 書けない → 読み直し＝窓を 押した 時刻で 窓に 入れた 時刻でない', async ({
  page,
}) => {
  await hajimeru(page);
  await hikaeWoToru(page);
  const meter = await page.evaluate(() => Meter.getState().fare_yen);
  await yominaosu(page); // 確定せずに 落ちた
  await rirekiWoKorobasu(page);
  const oshita = await madoDeKakutei(page, '12:03');
  expect(await gyou(page)).toEqual([]);
  await hirakiNaosu(page);
  const r = await hitotsu(page, oshita);
  expect(r.time).not.toBe('12:03');
  expect(r.fare).toBe(meter);
  // 窓の 時刻は 料金の 判定には 今まで通り 使われて いる
  expect(jifun(await page.evaluate(() => Meter.getState().fare_time_ms))).toBe('12:03');
});

test('7 押した 時刻を 持たない 前の 版の 便＝行の 時刻の まま', async ({ page }) => {
  await hajimeru(page);
  const mae = await hitotsu(page, await kakutei(page));
  // 行の 字を そのまま 写すか（end_time から 作り直さないか）を 見る 印
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => /^daikou_history_/.test(x));
    const h = JSON.parse(localStorage.getItem(k));
    h[0].time = '12:09';
    localStorage.setItem(k, JSON.stringify(h));
  });
  await hirakiNaosu(page, { atNashi: true });
  expect(await page.evaluate(() => Business.getEndPressAt())).toBeNull();
  expect(await gyou(page)).toEqual([{ ...mae, time: '12:09' }]);
});

// 1つ目の 便を 精算終了まで 終え、2つ目を 乗せる
async function futatsume(page) {
  await hajimeru(page);
  const ichi = await hitotsu(page, await kakutei(page));
  await page.evaluate(() => onMainBtn());
  await page.waitForFunction(() => Business.getState().trips.length === 1);
  await susumeru(page, 7);
  await noseru(page);
  return ichi;
}

test('8 別の 便へ 漏れない：次の 便を 窓で 確定＝窓を 押した 時刻・前の 行は そのまま', async ({
  page,
}) => {
  const ichi = await futatsume(page);
  await hikaeWoToru(page);
  await yominaosu(page);
  const oshita = await madoDeKakutei(page);
  const g = await gyou(page);
  expect(g).toHaveLength(2);
  expect(g[0]).toEqual(ichi);
  jikokuWa(g[1], oshita);
  expect(kane(g[1])).toEqual(kane(ichi));
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual(g);
});

test('8b 別の 便へ 漏れない：押した 時刻も 行も 無い 便は 前の 便の 行の 時刻を 借りない', async ({
  page,
}) => {
  const ichi = await futatsume(page);
  await rirekiWoKorobasu(page);
  await kakutei(page);
  expect(await gyou(page)).toEqual([ichi]);
  await hirakiNaosu(page, { atNashi: true });
  const ato = await page.evaluate(() => Date.now());
  const g = await gyou(page);
  expect(g).toHaveLength(2);
  expect(g[0]).toEqual(ichi);
  jikokuWa(g[1], { mae: ichi.end_time + 20 * 60 * 1000, ato }); // 7＋10＋8分 後に 開き直した 時刻
  expect(kane(g[1])).toEqual(kane(ichi));
});

// 確定 → 控えが 凍る前の まま 落ちる → 窓の［まだ乗せている］
async function madaMade(page) {
  await hajimeru(page);
  const hikae = await hikaeWoToru(page);
  const ichi = await hitotsu(page, await kakutei(page));
  await yominaosu(page, { hikae });
  await madaNoseteiru(page);
  return ichi;
}

test('9 控えが 凍る前の まま → まだ乗せている → 確定＝2回目の 時刻', async ({ page }) => {
  const ichi = await madaMade(page);
  await susumeru(page, 7);
  const ni = await hitotsu(page, await kakutei(page));
  expect(kane(ni)).toEqual(kane(ichi));
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([ni]);
});

test('10 9の まだ乗せている の 後 もう1度 落ちる → 窓で 確定＝窓を 押した 時刻', async ({
  page,
}) => {
  const ichi = await madaMade(page);
  await yominaosu(page);
  const ni = await hitotsu(page, await madoDeKakutei(page, '12:03'));
  expect(kane(ni)).toEqual(kane(ichi));
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([ni]);
});

test('11 窓で 確定 → 走行に戻る → 窓 → そのまま 確定＝最初に 押した 時刻', async ({ page }) => {
  await hajimeru(page);
  await hikaeWoToru(page);
  await yominaosu(page);
  const mae = await hitotsu(page, await madoDeKakutei(page, '12:03'));
  await susumeru(page, 7);
  await modoruBotan(page);
  await madoDeKakutei(page);
  expect(await gyou(page)).toEqual([mae]);
  await hirakiNaosu(page);
  expect(await gyou(page)).toEqual([mae]);
});
