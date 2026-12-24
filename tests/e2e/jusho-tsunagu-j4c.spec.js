// tests/e2e/jusho-tsunagu-j4c.spec.js
/* global JushoTsunagu, Business */
// ============================================================
// ★J4c v2（12-21）住所の 置き場を 画面に 繋いだ 時の 本物の 画面（Chromium＋WebKit）★
//   定め＝C:/Users/zeroa/reports/daikome_j4c_v2_2026-12-21.md（Tests・要件5）
//   ①webdriver の 画面 → Sentry へ 0本（shadow の 一式を 読み、押しても）
//   ②webdriver で ない 画面（P1a v5・12-25）→ 本物の SDK に user_id・console・会社の 番号入りの 通信を 覚えさせた 後でも、住所の 送り 3種の 本文は 手書きの 鍵だけ
//     ②b SDK が 無くても 送れる
//   ③shadow の 住所 ＝ off の 住所（parity の 点・バイト 同じ）・shadow に 本当に なって いる（ban → sets → RUN6 一致）
//   倉庫（supabase）は 全部 止める・ban.json／sets/ だけ 自前で 返す。repo の ファイルは 触らない
// ============================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..', '..');
const PTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'parity', 'points.json'), 'utf8'))
  .pts.slice(0, 40)
  .map((p) => ({ lat: p.la / 1e5, lng: p.lo / 1e5 }));
// この repo の 線の 名（テスト＝test・本番＝prod）。決め打ちに すると 本番へ 写した 時に 必ず 赤（12-25 本番前の 止め）
//   名そのものが repo と 合うかは tests/unit/env-badge.test.js が 縛る
const LINE = (/const ENV = '(test|prod)';/.exec(
  fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
) || [])[1];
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
    const m = u.match(/\/storage\/v1\/object\/public\/jusho\/([^?]+)/);
    if (!m) return r.abort();
    jotai.gets.push(m[1]);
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
async function shadowNi(page, jotai, state) {
  const run = await page.evaluate(() => JushoTsunagu._one()._ps.run);
  expect(run && Object.keys(run).length).toBe(6);
  const mb = Buffer.from(
    JSON.stringify({ v: 3, files: { 'kaku.bin': '1'.repeat(64) }, hdr: {}, run })
  );
  jotai.meta = mb;
  jotai.ban = Buffer.from(
    JSON.stringify({ v: 3, state, set: SET, metaSha: sha(mb), head: 'x', at: AT, rireki: [] })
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

test('①webdriver → Sentry へ 0本（shadow で 20回 押しても）', async ({ page }) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [] };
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
  expect(jotai.ingest.length).toBe(0);
});

// 住所の 送りだけ（SDK 自身の 送りは URL に sentry_client が 在る）
function jushoDake(jotai) {
  const out = [];
  (jotai.urls || []).forEach((u, i) => {
    if (!u.includes('sentry_client')) out.push({ url: u, body: jotai.ingest[i] });
  });
  return out;
}
const USER = 'himitsu-user-7f3a';
const KAISHA = 'himitsu-kaisha-91c2';
const CONSOLE = 'himitsu-console-55de';
// 3種を 順に 送る（画面の 本物の fetch・本物の 乱数）
async function sanshu(page) {
  return page.evaluate(async () => {
    const snd = JushoTsunagu.sender({
      root: window,
      ls: localStorage,
      now: Date.now,
      rnd16: () =>
        [...crypto.getRandomValues(new Uint8Array(8))]
          .map((x) => x.toString(16).padStart(2, '0'))
          .join(''),
    });
    const base = { set: '0123456789abcdef', at: '2026-12-21T03:00:00.000Z', run: 'r'.repeat(64) };
    const kazu = { 'jusho.n': 20, 'jusho.throw': 0, 'jusho.diff': 2, 'jusho.town': 19 };
    return [
      await snd.send('jusho-prepare-start', { 'jusho.set': base.set }, base),
      await snd.send('jusho-shadow-sum', kazu, base),
      await snd.send('jusho-why', { 'jusho.why': 'run' }, base),
    ];
  });
}
// 本文が 手書きの 一覧と 完全に 同じか（鍵を 1つ 足しても 赤）
function honbunWoMiru(okuri) {
  expect(['test', 'prod']).toContain(LINE);
  expect(okuri.length).toBe(3);
  const kyotsu = {
    'jusho.set': '0123456789abcdef',
    'jusho.at': '2026-12-21T03:00:00.000Z',
    'jusho.run': 'r'.repeat(64),
    'jusho.dev': expect.stringMatching(/^[0-9a-f]{16}$/),
    'jusho.os': expect.stringMatching(/^(ios|android|other)$/),
    'daikome.line': LINE,
  };
  const machi = [
    ['jusho-prepare-start', {}],
    [
      'jusho-shadow-sum',
      { 'jusho.n': '20', 'jusho.throw': '0', 'jusho.diff': '2', 'jusho.town': '19' },
    ],
    ['jusho-why', { 'jusho.why': 'run' }],
  ];
  const ids = new Set();
  okuri.forEach((o, i) => {
    expect(o.url).toMatch(
      /^https:\/\/[^/]+\.sentry\.io\/api\/\d+\/envelope\/\?sentry_version=7&sentry_key=[0-9a-f]+$/
    );
    const gyou = o.body.split('\n').map((x) => JSON.parse(x));
    const id = gyou[0].event_id;
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    ids.add(id);
    expect(gyou).toEqual([
      { event_id: id, sent_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/) },
      { type: 'event' },
      {
        event_id: id,
        platform: 'other',
        level: 'info',
        message: machi[i][0],
        tags: { ...kyotsu, ...machi[i][1] },
      },
    ]);
    for (const x of [USER, KAISHA, CONSOLE]) expect(o.body).not.toContain(x);
  });
  expect(ids.size).toBe(3);
}

test('②webdriver で ない → 本物の SDK が 人・会社・console を 覚えていても 送る 字は 手書きの 鍵だけ', async ({
  page,
}) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [], urls: [] };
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
  honbunWoMiru(jushoDake(jotai));
});

test('②b SDK が 読めない 画面でも 住所の 送りは 出る', async ({ page }) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [], urls: [] };
  await page.route(TABA, (r) => r.abort());
  await hiraku(page, jotai, false);
  expect(await page.evaluate(() => typeof window.Sentry)).toBe('undefined');
  expect(await sanshu(page)).toEqual([true, true, true]);
  honbunWoMiru(jushoDake(jotai));
});

test('③shadow の 住所 ＝ off の 住所（parity の 点・バイト 同じ）', async ({ page }) => {
  const jotai = { ban: null, meta: null, gets: [], ingest: [] };
  await hiraku(page, jotai, true);
  expect(await page.evaluate(() => JushoTsunagu._one()._ps.state)).toBe('off');
  await page.evaluate(() => Business.start());
  const off = await osu(page);
  await shadowNi(page, jotai, 'shadow');
  const sh = await osu(page);
  expect(JSON.stringify(sh)).toBe(JSON.stringify(off));
  expect(jotai.gets).toContain(`sets/${SET}.json`);
});
