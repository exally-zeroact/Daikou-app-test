// tests/e2e/jusho-tsunagu-j4c.spec.js
/* global JushoTsunagu, Business */
// ============================================================
// ★J4c v2（12-21）住所の 置き場を 画面に 繋いだ 時の 本物の 画面（Chromium＋WebKit）★
//   定め＝C:/Users/zeroa/reports/daikome_j4c_v2_2026-12-21.md（Tests・要件5）
//   送り＝K1b v2（12-25）：宛先は 自分の 倉庫の 関数だけ・Sentry へは 0本
//   ①webdriver の 画面 → 倉庫へも Sentry へも 0本（shadow の 一式を 読み、押しても）
//   ②webdriver で ない 画面→ 本物の SDK に user_id・console・会社の 番号入りの 通信を 覚えさせた 後でも、住所の 送り 3種の 本文は 手書きの 鍵だけ
//     ②b SDK が 無くても 送れる
//   ③shadow の 住所 ＝ off の 住所（parity の 点・バイト 同じ）・shadow に 本当に なって いる（ban → sets → RUN6 一致）
//   ④A2a（2027-01-01）圏外で 数えた 数が つながった 時に 届く（地図は 本物の 形の 作り物 1枚・2回 開く）
//   倉庫（supabase）は 全部 止める・ban.json／sets/ と 数の 受け口だけ 自前で 返す。repo の ファイルは 触らない
// ============================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');
const { chizu } = require('../lib/jusho-tanmatsu.js');

const ROOT = path.join(__dirname, '..', '..');
const PTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'parity', 'points.json'), 'utf8'))
  .pts.slice(0, 40)
  .map((p) => ({ lat: p.la / 1e5, lng: p.lo / 1e5 }));
// この repo の 線の 名（テスト＝test・本番＝prod）。決め打ちに すると 本番へ 写した 時に 必ず 赤（12-25 本番前の 止め）
//   名そのものが repo と 合うかは tests/unit/env-badge.test.js が 縛る
const LINE = (/const ENV = '(test|prod)';/.exec(
  fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
) || [])[1];
// 数の 送り先（手書き）。鍵は その 線の 公開用の 鍵＝役が anon で あることも 下で 見る
const KURA = { test: 'khawdrnvssdenumbiwfg', prod: 'tnfwipbgfgjaymlszeid' }[LINE];
const OKURI = `https://${KURA}.supabase.co/rest/v1/rpc/dk_jusho_kage_ireru`;
const ANON = (/const ANON_KEY =\s*'([^']+)';/.exec(
  fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
) || [])[1];
const RUN64 = 'ab'.repeat(32);
const SET = '0123456789abcdef';
const AT = '2026-12-21T03:00:00.000Z';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// 画面が 読む Sentry の 束。WebKit の 組は 外の 網を 全部 塞ぐ（playwright.webkit.config.js）ので、試験の 側（node）が
//   本物を 取って 渡す。前は 読めない＝skip で、iPhone の 中身では ②が 1回も 走って いなかった（12-25）。取れない・中身が 違う＝赤
const TABA = 'https://browser.sentry-cdn.com/8.55.0/bundle.min.js';
const TABA_SHA = '2c29ccc109a609c9e45865ebfcde410f7bc2c6651e6e079ef4f18a7e5aa3ae0c';
async function taba() {
  let e = null;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(TABA, { signal: AbortSignal.timeout(8000) });
      const b = Buffer.from(await r.arrayBuffer());
      if (r.status === 200 && sha(b) === TABA_SHA) return b;
      e = new Error(`Sentry の 束が 違う（${r.status}・${sha(b)}）`);
    } catch (x) {
      e = x;
    }
  }
  throw e;
}

// service worker を 止める：WebKit では SW が 画面を 握った 後の 読みに page.route が 効かず、偽の ban.json が 届かない
//   ＝state が off の まま 赤（12-25 実測：握った 後 6/6 赤・止めると 6/6 緑）。sw.js は 別の ホストの 読みに 触らない＝アプリの 道は 同じ
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

// jotai.ban／jotai.meta（Buffer か null）を 返す。sentry の 受け口は 数えて 止める
async function hiraku(page, jotai, webdriver) {
  page.on('dialog', (d) => d.accept());
  await page.route(/sentry\.io\//, async (r) => {
    jotai.ingest.push(r.request().postData() || '');
    (jotai.urls = jotai.urls || []).push(r.request().url());
    await r.fulfill({
      status: 200,
      body: '{}',
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.route(/supabase\.co\//, async (r) => {
    const u = r.request().url();
    (jotai.tometa = jotai.tometa || []).push(u);
    if (jotai.down) return r.abort('internetdisconnected'); // ④ 圏外
    if (u.includes('/rpc/dk_jusho_kage_ireru')) {
      // 下見（OPTIONS）は 数えない。本物の 受け口と 同じ 形＝200 で 中身が true
      if (r.request().method() !== 'OPTIONS')
        jotai.okuri.push({
          url: u,
          method: r.request().method(),
          headers: r.request().headers(),
          body: r.request().postData() || '',
        });
      return r.fulfill({
        status: 200,
        body: 'true',
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'apikey, authorization, content-type',
        },
      });
    }
    const m = u.match(/\/storage\/v1\/object\/public\/jusho\/([^?]+)/);
    if (!m) return r.abort();
    jotai.gets.push(m[1]);
    // ④ 地図の 中身（kaku＝丸ごと・タイル＝Range）
    const f = jotai.files && m[1].startsWith('f/') ? jotai.files[m[1].slice(2)] : null;
    if (f) {
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'range',
      };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers });
      const h = /bytes=(\d+)-(\d+)/.exec(r.request().headers().range || '');
      if (!h) return r.fulfill({ status: 200, body: Buffer.from(f), headers });
      headers['content-range'] = `bytes ${h[1]}-${h[2]}/${f.length}`;
      return r.fulfill({ status: 206, body: Buffer.from(f.slice(+h[1], +h[2] + 1)), headers });
    }
    const b = m[1] === 'ban.json' ? jotai.ban : m[1] === `sets/${SET}.json` ? jotai.meta : null;
    if (!b) return r.fulfill({ status: 404, body: 'nai' });
    return r.fulfill({ status: 200, body: b, contentType: 'application/json' });
  });
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.addInitScript((wd) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => wd, configurable: true });
    sessionStorage.setItem('sensor_permission_active', '1');
    sessionStorage.setItem('sensorGranted', '1');
    sessionStorage.setItem('dl_just_completed', '1');
    localStorage.setItem('daikome_training_consent', 'dismissed');
    localStorage.setItem('pwa_banner_dismissed', '1');
    localStorage.setItem('apk_banner_dismissed', '1');
    localStorage.setItem('tutorial_done', '1');
    // 裏の 比べは iPhone・Android だけ（P2a）＝PC の 名乗りの 画面は Android に する
    if (!/iPhone|iPod|Android/.test(navigator.userAgent)) {
      const ua =
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
      Object.defineProperty(Navigator.prototype, 'userAgent', {
        get: () => ua,
        configurable: true,
      });
    }
  }, webdriver);
  await page.goto('/', { waitUntil: 'load' });
  await hajimaru(page);
}
// 住所の 比べが 始まる（版が 数えられる）まで
async function hajimaru(page) {
  await page.waitForFunction(
    () =>
      typeof Business !== 'undefined' &&
      typeof JushoTsunagu !== 'undefined' &&
      typeof JushoTsunagu._one === 'function' &&
      JushoTsunagu._one() !== null &&
      JushoTsunagu._one()._ps.runTag !== null,
    null,
    { timeout: 30000 }
  );
}

// 画面の RUN6 で meta を 作り、ban（state）を 返す 様に する → 読み直させる
async function shadowNi(page, jotai, state, chizuMeta) {
  const run = await page.evaluate(() => JushoTsunagu._one()._ps.run);
  expect(run && Object.keys(run).length).toBe(6);
  const mb = Buffer.from(
    JSON.stringify({
      v: 3,
      files: { 'kaku.bin': '1'.repeat(64) },
      hdr: {},
      ...(chizuMeta || {}),
      run,
    })
  );
  jotai.meta = mb;
  jotai.ban = Buffer.from(
    JSON.stringify({ v: 4, state, set: SET, metaSha: sha(mb), head: 'x', at: AT, rireki: [] })
  );
  // 起動の 時の 読み（「無い」の 返事）が 走って いる 間の read() は それに 相乗りする（決め）＝終わらせてから 読み直す（待たないと 3/3 赤）
  await page.evaluate(async () => {
    const one = JushoTsunagu._one();
    if (one._ps.reading) await one._ps.reading;
    await one.read();
  });
  expect(await page.evaluate(() => JushoTsunagu._one()._ps.state)).toBe(state);
}

async function osu(page) {
  return page.evaluate((pts) => {
    const out = [];
    for (const p of pts) {
      Business.notifyRawGps(p.lat, p.lng, 5, false);
      out.push(Business.onTripStart(p.lat, p.lng, 5));
    }
    return out;
  }, PTS);
}

test('①webdriver → 倉庫へも Sentry へも 0本（shadow で 20回 押しても）', async ({ page }) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [], okuri: [] };
  await hiraku(page, jotai, true);
  await shadowNi(page, jotai, 'shadow');
  await page.evaluate(() => Business.start());
  await osu(page);
  await page.waitForTimeout(500);
  const sent = await page.evaluate(() =>
    JushoTsunagu.sender({
      root: window,
      ls: localStorage,
      now: Date.now,
      rnd16: () => '0123456789abcdef',
    }).send('jusho-why', { 'jusho.why': 'run' }, { set: '0123456789abcdef', at: 'x', run: 'r' })
  );
  expect(sent).toBe(false);
  expect(jotai.okuri.length).toBe(0);
  expect(jotai.ingest.length).toBe(0);
});

// Sentry へ 出た 住所の 送り（SDK 自身の 送りは URL に sentry_client が 在る）
function sentryNoJusho(jotai) {
  return (jotai.urls || []).filter(
    (u, i) => !u.includes('sentry_client') || /"message":"jusho-/.test(jotai.ingest[i])
  );
}
const USER = 'himitsu-user-7f3a';
const KAISHA = 'himitsu-kaisha-91c2';
const CONSOLE = 'himitsu-console-55de';
// 3種を 順に 送る（画面の 本物の fetch・本物の 乱数）
async function sanshu(page) {
  return page.evaluate(async (run) => {
    const snd = JushoTsunagu.sender({
      root: window,
      ls: localStorage,
      now: Date.now,
      rnd16: () =>
        [...crypto.getRandomValues(new Uint8Array(8))]
          .map((x) => x.toString(16).padStart(2, '0'))
          .join(''),
    });
    const base = { set: '0123456789abcdef', at: '2026-12-21T03:00:00.000Z', run };
    const kazu = { 'jusho.n': 20, 'jusho.throw': 0, 'jusho.diff': 2, 'jusho.town': 19 };
    return [
      await snd.send('jusho-prepare-start', { 'jusho.set': base.set }, base),
      await snd.send('jusho-shadow-sum', kazu, base),
      await snd.send('jusho-why', { 'jusho.why': 'run' }, base),
    ];
  }, RUN64);
}
// 宛先・頭・本文が 手書きと 完全に 同じか（鍵を 1つ 足しても 赤）
function okuriWoMiru(jotai) {
  const okuri = jotai.okuri;
  expect(['test', 'prod']).toContain(LINE);
  expect(JSON.parse(Buffer.from(ANON.split('.')[1], 'base64url').toString()).role).toBe('anon');
  expect(okuri.length).toBe(3);
  const kyotsu = {
    p_set: '0123456789abcdef',
    p_at: '2026-12-21T03:00:00.000Z',
    p_run: RUN64,
    p_dev: expect.stringMatching(/^[0-9a-f]{16}$/),
    p_os: expect.stringMatching(/^(ios|android)$/),
  };
  const nashi = { p_n: null, p_throw: null, p_diff: null, p_town: null };
  const machi = [
    { ...kyotsu, p_msg: 'start', p_why: '', ...nashi },
    { ...kyotsu, p_msg: 'sum', p_why: '', p_n: 20, p_throw: 0, p_diff: 2, p_town: 19 },
    { ...kyotsu, p_msg: 'why', p_why: 'run', ...nashi },
  ];
  okuri.forEach((o, i) => {
    expect(o.url).toBe(OKURI);
    expect(o.method).toBe('POST');
    expect(o.headers.apikey).toBe(ANON);
    expect(o.headers.authorization).toBe('Bearer ' + ANON);
    expect(o.headers['content-type']).toBe('application/json');
    for (const x of ['cookie', 'referer', 'baggage', 'sentry-trace', 'x-client-info'])
      expect(o.headers[x]).toBeUndefined();
    expect(JSON.parse(o.body)).toEqual(machi[i]);
    for (const x of [USER, KAISHA, CONSOLE])
      expect(o.body + JSON.stringify(o.headers)).not.toContain(x);
  });
  expect(new Set(okuri.map((o) => JSON.parse(o.body).p_dev)).size).toBe(1);
  expect(sentryNoJusho(jotai)).toEqual([]);
}

test('②webdriver で ない → 本物の SDK が 人・会社・console を 覚えていても 送る 字は 手書きの 鍵だけ', async ({
  page,
}) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [], urls: [], okuri: [] };
  const b = await taba();
  await page.route(TABA, (r) =>
    r.fulfill({
      status: 200,
      body: b,
      contentType: 'application/javascript',
      headers: { 'access-control-allow-origin': '*' },
    })
  );
  await hiraku(page, jotai, false);
  // SDK が 本当に 覚えて いるか を SDK 自身の 1通で 見る（覚えて いない なら この 試験は 空）
  await page.evaluate(
    async ([u, k, c]) => {
      // 素の 設定で 始め直す＝アプリの 側の 篩（sentry-config.js）に 頼らず、SDK が 全部 混ぜる 一番 悪い 形で 見る
      const dsn = document.querySelector('meta[name="sentry-dsn"]').getAttribute('content');
      window.Sentry.init({ dsn, sampleRate: 1 });
      window.Sentry.setUser({ id: u });
      console.log(c);
      await fetch('/manifest.json?company_id=eq.' + k).catch(() => {});
      window.Sentry.captureMessage('sdk-no-1tsuu');
    },
    [USER, KAISHA, CONSOLE]
  );
  await expect
    .poll(() => jotai.ingest.filter((x) => x.includes('sdk-no-1tsuu')).length)
    .toBeGreaterThan(0);
  const sdk = jotai.ingest.find((x) => x.includes('sdk-no-1tsuu'));
  for (const x of [USER, KAISHA, CONSOLE]) expect(sdk).toContain(x);
  expect(await sanshu(page)).toEqual([true, true, true]);
  okuriWoMiru(jotai);
});

test('②b SDK が 読めない 画面でも 住所の 送りは 出る', async ({ page }) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [], urls: [], okuri: [] };
  await page.route(TABA, (r) => r.abort());
  await hiraku(page, jotai, false);
  expect(await page.evaluate(() => typeof window.Sentry)).toBe('undefined');
  expect(await sanshu(page)).toEqual([true, true, true]);
  okuriWoMiru(jotai);
});

test('③shadow の 住所 ＝ off の 住所（parity の 点・バイト 同じ）', async ({ page }) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [], okuri: [] };
  await hiraku(page, jotai, true);
  expect(await page.evaluate(() => JushoTsunagu._one()._ps.state)).toBe('off');
  await page.evaluate(() => Business.start());
  const off = await osu(page);
  await shadowNi(page, jotai, 'shadow');
  const sh = await osu(page);
  expect(JSON.stringify(sh)).toBe(JSON.stringify(off));
  expect(jotai.gets).toContain(`sets/${SET}.json`);
});

// ---------- ④ A2a T1（定め＝reports/daikome_kengai_A2a_v11_2027-01-01.md）----------
//   圏外＝倉庫の 住所だけ 全部 切る（この 試験は SW を 止めて いるので、本当に 切ると 画面を 開き直せない）
//   Chromium は 最後に 本物の 圏外 → 圏内（online の 事）。WebKit は setOffline の 後が 崩れる（設定の 注釈）＝事だけ 起こす
const TEN = [3385000, 13277000]; // 1e-5 度・町は 作り物
// 町の 束（今の 道の 字）を 置き、地図が 答えられる まで 待つ
async function junbi(page) {
  const miru = () =>
    page.evaluate(async ([la, lo]) => {
      const d = 400;
      const bbox = [la - d, lo - d, la + d, lo + d];
      const ring = [
        [la - d, lo - d],
        [la - d, lo + d],
        [la + d, lo + d],
        [la + d, lo - d],
        [la - d, lo - d],
      ];
      window.TOWN_POLYGONS_KAKUU = {
        v: 1,
        precision: 100000,
        bbox,
        items: [{ n: '見本台', c: '架空市', rings: [ring], bbox }],
      };
      const p = { lat: la / 1e5, lng: lo / 1e5, n: 3 };
      Business.notifyRawGps(p.lat, p.lng, 5, false);
      const one = JushoTsunagu._one();
      const ps = one._ps;
      const mada = async (w) =>
        JSON.stringify({
          w,
          state: ps.state,
          pair: !!ps.pair,
          modoshita: !!ps.modoshita,
          reading: !!ps.reading,
          stop: localStorage.getItem('jusho-stop'),
          iki: localStorage.getItem('jusho-iki'),
          hako: await caches.has('jusho-f'),
        });
      if (ps.state !== 'shadow') return mada('state');
      if (!Business.__addressFormatter.chimeiAt(p.lat, p.lng)) return mada('chimei');
      await one._inner.tick();
      const a = one._inner.answer(p);
      return a && a.ok && a.town ? 'ok' : mada('chizu');
    }, TEN);
  // waitForFunction は async の 答えを 待たない（Promise が 真＝1回で 通る）→ poll で 待つ。赤の 時は 中の 様子が 出る
  await expect.poll(miru, { timeout: 30000, intervals: [200] }).toBe('ok');
}
// 1便＝出発と 到着の 2押し（止まって いる 本物の 点を 4つ 入れて から 押す）
async function noru(page, bin) {
  await page.evaluate(
    async ([la, lo, n]) => {
      const lat = la / 1e5;
      const lng = lo / 1e5;
      const tomaru = async () => {
        for (let i = 0; i < 4; i++) {
          Business.notifyRawGps(lat, lng, 5, false);
          await new Promise((r) => setTimeout(r, 15));
        }
      };
      for (let i = 0; i < n; i++) {
        await tomaru();
        Business.onTripStart(lat, lng, 5);
        await tomaru();
        Business.setEndAddress(lat, lng, 5);
        Business.onTripEnd(1000, 1000, Date.now());
      }
      await new Promise((r) => setTimeout(r, 50));
    },
    [...TEN, bin]
  );
}
// 試験の WebKit（playwright 1.60）は 頁を 開き直すと 箱の 中身を 捨てる（名前だけ 残る・アプリの 無い 空の 頁でも 同じ
//   2027-01-01 測った）。アプリと 関わりの 無い 箱に 目印を 置き、ブラウザが 捨てたのか うちが 消したのかを 分ける
const mejirushi = (page) =>
  page.evaluate(async () => {
    const c = await caches.open('shiken-mejirushi');
    await c.put('/shiken-mejirushi', new Response('1', { status: 200 }));
  });
const mejirushiAru = (page) =>
  page.evaluate(async () => {
    const c = await caches.open('shiken-mejirushi');
    return !!(await c.match('/shiken-mejirushi'));
  });
const kazuYomu = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('jusho-kazu') || '[]').map((r) => r.sum));

test('④圏外で 10便（20押し）→ 圏外で 開き直して 1便 → つながる → 22・22 が 届く', async ({
  page,
  context,
  browserName,
}) => {
  test.setTimeout(120000);
  const c = chizu(...TEN, '架空市見本台');
  const jotai = { ban: null, meta: null, gets: [], ingest: [], okuri: [], files: c.files };
  const deta = [];
  page.on('request', (r) => /supabase\.co\//.test(r.url()) && deta.push(r.url()));
  await hiraku(page, jotai, false);
  // 倉庫の 住所が 偽物に 替わって いなければ ここで 赤（本番の repo では 向き先が 本番）
  expect(jotai.gets).toContain('ban.json');
  await shadowNi(page, jotai, 'shadow', c.meta);
  await junbi(page);
  await expect
    .poll(() => jotai.okuri.map((o) => JSON.parse(o.body).p_msg), { timeout: 20000 })
    .toEqual(['start']);

  jotai.down = true;
  await page.evaluate(() => Business.start());
  await noru(page, 10);
  expect(await kazuYomu(page)).toEqual([{ n: 20, throw: 0, diff: 0, town: 20, acked: 0 }]);
  await mejirushi(page);
  await page.reload({ waitUntil: 'load' });
  await hajimaru(page);
  const nokoru = await mejirushiAru(page);
  if (browserName === 'chromium') expect(nokoru).toBe(true);
  // 目印が 残る → 札と 地図も 箱から 戻る はず。目印ごと 消えた → 数えた 20 が 残り、つながれば 届く 事だけ
  const N = nokoru ? 22 : 20;
  if (nokoru) {
    await junbi(page); // 箱の 札と 地図だけで 続く
    if (browserName === 'chromium') await context.setOffline(true);
    await noru(page, 1);
  }
  expect(await kazuYomu(page)).toEqual([{ n: N, throw: 0, diff: 0, town: N, acked: 0 }]);
  expect(jotai.okuri.length).toBe(1);

  jotai.down = false;
  if (browserName === 'chromium') await context.setOffline(false);
  else await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => jotai.okuri.length, { timeout: 20000 }).toBe(2);
  const [a, b] = jotai.okuri.map((o) => JSON.parse(o.body));
  expect(b).toEqual({ ...a, p_msg: 'sum', p_n: N, p_throw: 0, p_diff: 0, p_town: N });
  await expect.poll(async () => (await kazuYomu(page))[0].acked).toBe(N);
  for (const o of jotai.okuri) expect(o.url).toBe(OKURI);
  // 出た 呼びは 全部 この 試験が 受けた（1本も 素通り して いない）
  expect(deta.filter((u) => !jotai.tometa.includes(u))).toEqual([]);
});
