// tests/e2e/sentry-herasu.spec.js
/* global JushoTsunagu */
// ============================================================
// SENTRY-HERASU-1（2026-12-25）本物の 画面・本物の Sentry の 束で、出て行く 字を 見る（Chromium＋WebKit）
//   仕込んだ 会社番号・住所・氏名・電話・メール・#鍵・端末番号が 操作の記録・札・user に 0件
//   本体の 誤り と 住所の 送り口（js/jusho-tsunagu.js＝SDK を 使わず 自分で 組む・P1a 12-25）の 2通とも 見る
//   ★誤り本体の request.url・誤りの字は HERASU-2 の 範囲＝ここでは 数えない★
//   sentry.io は 偽の 返事で 止める（外へ 出ない）。残る 欄の 一覧は 手書き
// ============================================================
const crypto = require('node:crypto');
const { test, expect } = require('@playwright/test');

// 束は 試験の 側で 本物を 取って 渡す（WebKit の 組は 外の 網を 塞ぐ・jusho-tsunagu-j4c と 同じ）
const TABA = 'https://browser.sentry-cdn.com/8.55.0/bundle.min.js';
const TABA_SHA = '2c29ccc109a609c9e45865ebfcde410f7bc2c6651e6e079ef4f18a7e5aa3ae0c';
async function taba() {
  let e = null;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(TABA, { signal: AbortSignal.timeout(8000) });
      const b = Buffer.from(await r.arrayBuffer());
      const h = crypto.createHash('sha256').update(b).digest('hex');
      if (r.status === 200 && h === TABA_SHA) return b;
      e = new Error(`Sentry の 束が 違う（${r.status}・${h}）`);
    } catch (x) {
      e = x;
    }
  }
  throw e;
}

const TANMATSU = 'u_tanmatsu_abc999';
const SHIKOMI = ['KAISHA777', '今治市', '愛媛太郎', '09011112222', 'taro@', 'HASHKEY', TANMATSU];
const NOKORU = ['category', 'data', 'level', 'timestamp', 'type'];
const NOKORU_DATA = ['from', 'method', 'status_code', 'to', 'url'];
const EXP = [
  'daikome.exp.fare_display_mode',
  'daikome.exp.viterbi_n_ios',
  'daikome.exp.warmup_retry_count',
];

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function events(ingest) {
  const out = [];
  for (const body of ingest) {
    const L = body.split('\n');
    for (let i = 1; i + 1 < L.length; i += 2) {
      if (JSON.parse(L[i]).type === 'event') out.push(JSON.parse(L[i + 1]));
    }
  }
  return out;
}

test('操作の記録・札・IP から 人と 会社を たどれない（本体と 住所の 送り口）', async ({ page }) => {
  const ingest = [];
  const b = await taba();
  page.on('dialog', (d) => d.accept());
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route(TABA, (r) =>
    r.fulfill({ status: 200, body: b, contentType: 'application/javascript', headers: cors })
  );
  await page.route(/sentry\.io\//, async (r) => {
    ingest.push(r.request().postData() || '');
    await r.fulfill({ status: 200, body: '{}', headers: cors });
  });
  await page.route(/supabase\.co\//, (r) =>
    r.fulfill({ status: 404, body: '{}', contentType: 'application/json', headers: cors })
  );
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.addInitScript((tanmatsu) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    Math.random = () => 0.1; // 本体は 半分だけ 送る 決め（sampleRate 0.5）＝必ず 送る 側に
    localStorage.setItem('daikome_ab_user_id', tanmatsu);
    localStorage.setItem('daikome_training_consent', 'dismissed');
    localStorage.setItem('tutorial_done', '1');
    sessionStorage.setItem('dl_just_completed', '1');
  }, TANMATSU);
  await page.goto('/index.html?company_id=KAISHA777#tok=HASHKEY', { waitUntil: 'load' });
  await page.waitForFunction(
    () => window.Sentry?.BrowserClient && typeof JushoTsunagu !== 'undefined',
    null,
    { timeout: 30000 }
  );

  await page.evaluate(async () => {
    const q = '?company_id=eq.KAISHA777&mail=taro@example.com&tel=09011112222';
    await fetch('https://shiken.supabase.co/rest/v1/dk_jobs' + q);
    await new Promise((k) => {
      const x = new XMLHttpRequest();
      x.onloadend = k;
      x.open('GET', 'https://shiken.supabase.co/functions/v1/dk-sync-jobs' + q);
      x.send();
    });
    await fetch('/data/roads-ehime.js', { method: 'HEAD' });
    const btn = document.createElement('button');
    btn.setAttribute('aria-label', '愛媛太郎');
    btn.title = '愛媛県今治市1-2-3';
    document.body.appendChild(btn);
    btn.click();
    history.pushState({}, '', '/index.html?company_id=KAISHA777&z=1#tok=HASHKEY2');
    // 記録は 新しい 100件だけ 残る＝console が 捨てられて いなければ ここに 残る
    console.log('愛媛太郎 今治市1-2-3', { company_id: 'KAISHA777' });
    setTimeout(() => {
      throw new Error('herasu shiken');
    }, 0);
  });
  await expect
    .poll(() => events(ingest).filter((e) => e.exception).length, { timeout: 15000 })
    .toBeGreaterThan(0);
  const sent = await page.evaluate(() =>
    JushoTsunagu.sender({
      root: window,
      ls: localStorage,
      now: Date.now,
      rnd16: () => '0123456789abcdef',
    }).send(
      'jusho-why',
      { 'jusho.why': 'run' },
      { set: '0123456789abcdef', at: '2026-12-21T03:00:00.000Z', run: 'r'.repeat(64) }
    )
  );
  expect(sent).toBe(true);
  await expect
    .poll(() => events(ingest).filter((e) => e.message === 'jusho-why').length)
    .toBeGreaterThan(0);

  const all = events(ingest);
  const hontai = all.find((e) => JSON.stringify(e.exception || '').includes('herasu shiken'));
  const jusho = all.find((e) => e.message === 'jusho-why');
  expect(hontai).toBeTruthy();
  // 住所の 送りは SDK を 通らない＝操作の記録・人・SDK の 印・本体の 札が 1つも 載らない
  expect(Object.keys(jusho).sort()).toEqual(['event_id', 'level', 'message', 'platform', 'tags']);
  expect(Object.keys(jusho.tags).filter((k) => !k.startsWith('jusho.'))).toEqual(['daikome.line']);

  for (const e of all) {
    const ji = JSON.stringify([e.breadcrumbs, e.tags, e.user]);
    for (const s of SHIKOMI) expect(ji).not.toContain(s);
    expect(ji).not.toMatch(/ehime/i);
    expect(e.user).toBeUndefined();
    if (e !== jusho) expect(e.sdk.settings.infer_ip).toBe('never');
    for (const c of e.breadcrumbs || []) {
      expect(NOKORU).toEqual(expect.arrayContaining(Object.keys(c)));
      expect(NOKORU_DATA).toEqual(expect.arrayContaining(Object.keys(c.data)));
    }
  }
  // 全部 落として 緑に しない：直しに 要る物は 本体の 1通に 残る
  const url = hontai.breadcrumbs.map((c) => `${c.category} ${c.data.url || c.data.to}`).join('\n');
  expect(url).toContain('fetch https://shiken.supabase.co/rest/v1/dk_jobs');
  expect(url).toContain('xhr https://shiken.supabase.co/functions/v1/dk-sync-jobs');
  expect(url).toMatch(/fetch http:\/\/[^/]+\/data\/roads-:x/);
  expect(url).toMatch(/navigation http:\/\/[^/]+\/index\.html/);
  expect(Object.keys(hontai.tags).sort()).toEqual(['daikome.app', ...EXP, 'daikome.platform']);
  expect(jusho.tags['jusho.why']).toBe('run');
  expect(jusho.tags['jusho.set']).toBe('0123456789abcdef');
});
