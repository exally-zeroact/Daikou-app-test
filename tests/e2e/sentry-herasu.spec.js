// tests/e2e/sentry-herasu.spec.js
/* global JushoTsunagu */
// ============================================================
// SENTRY-HERASU-1（2026-12-25）本物の 画面・本物の Sentry の 束で、出て行く 字を 見る（Chromium＋WebKit）
//   仕込んだ 会社番号・住所・氏名・電話・メール・#鍵・端末番号が 操作の記録・札・user に 0件
//   本体の 誤り を 見る。住所の 送り口（js/jusho-tsunagu.js）は K1b（12-25）から 自分の 倉庫へ＝Sentry へ 0通・倉庫への 1通も 見る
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
  const okuri = [];
  const b = await taba();
  page.on('dialog', (d) => d.accept());
  // 頭の 許しは 名前で 書く（'*' は authorization を 含まない）
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'apikey, authorization, content-type',
  };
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
  await page.route(/supabase\.co\/rest\/v1\/rpc\/dk_jusho_kage_ireru/, (r) => {
    if (r.request().method() !== 'OPTIONS') okuri.push(r.request().postData() || '');
    return r.fulfill({ status: 200, body: 'true', contentType: 'application/json', headers: cors });
  });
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
      // 目印は 残る 字（状態番号）で 探す。決めた 文句 以外は 伏せられる（HERASU-2）
      throw new Error('HTTP 418 herasu shiken');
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
      { set: '0123456789abcdef', at: '2026-12-21T03:00:00.000Z', run: 'ab'.repeat(32) }
    )
  );
  expect(sent).toBe(true);

  const all = events(ingest);
  const hontai = all.find((e) => JSON.stringify(e.exception || '').includes('HTTP 418'));
  expect(hontai).toBeTruthy();
  // 住所の 送り口は 自分の 倉庫へ 1通だけ・Sentry へは 0通
  expect(all.filter((e) => /^jusho-/.test(e.message || ''))).toEqual([]);
  expect(okuri.length).toBe(1);
  expect(JSON.parse(okuri[0])).toMatchObject({ p_msg: 'why', p_why: 'run' });
  for (const s of SHIKOMI) expect(okuri[0]).not.toContain(s);

  for (const e of all) {
    const ji = JSON.stringify([e.breadcrumbs, e.tags, e.user]);
    for (const s of SHIKOMI) expect(ji).not.toContain(s);
    expect(ji).not.toMatch(/ehime/i);
    expect(e.user).toBeUndefined();
    expect(e.sdk.settings.infer_ip).toBe('never');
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
});

// ============================================================
// SENTRY-HERASU-2：誤り 本体から 出て行く 字 全部に 仕込んだ 値が 0件（本物の 束・本物の 画面）
// ============================================================
const SHIKOMI2 = SHIKOMI.concat([
  '8c1d2f30-1a2b-4c2d-8e3f-444455556666',
  '34.0661',
  '132.9975',
  'Taro',
  '愛媛',
]);

// 画面の js の ふりを する 1枚（種類・ファイル・行・関数が 残るかを 見る）
// 間を 150ms 空ける：Sentry の 束は 投げの 直後の 知らせを 無視する（詰めると WebKit で 時々 reject が 1通 消えた）
const NAGE_JS = `
function shikenNage(f, ms) { setTimeout(function shikenYobu() { f(); }, ms * 15); }
function shikenZenbu() {
  const U = '8c1d2f30-1a2b-4c2d-8e3f-444455556666';
  const S = window.Sentry;
  S.setUser({ id: 'KAISHA777', email: 'taro@example.com' });
  S.setTags({ name: '愛媛太郎', 'daikome.exp.shiken': 'KAISHA777' });
  S.setExtra('a', '愛媛太郎');
  S.setContext('kaisha', { id: 'KAISHA777', tel: '09011112222' });
  S.getCurrentScope().setTransactionName('KAISHA777');
  S.getCurrentScope().addAttachment({ filename: 'KAISHA777.txt', data: '愛媛太郎' });
  window.DaikomeSentryConfig.captureBillingAnomaly('distance_m became NaN 愛媛太郎', {
    distance_m: NaN, fare_yen: 1800, name: '愛媛太郎',
  });
  shikenNage(() => { throw new Error('id ' + U); }, 0);
  shikenNage(() => { throw new Error('"KAISHA777" u_tanmatsu_abc999 愛媛太郎 taro@example.com 09011112222'); }, 10);
  shikenNage(() => { throw new Error('q https://x.supabase.co/rest/v1/dk_jobs?name=eq.Taro Yamada'); }, 20);
  shikenNage(() => { throw new Error('pos 34.0661,132.9975', { cause: new Error('CAUSE KAISHA777') }); }, 30);
  shikenNage(() => { JSON.parse('{"name":"Taro Ehime","tel":x}'); }, 40);
  shikenNage(() => { const j = {}; j.list.find((x) => x.name === 'Taro'); }, 50);
  shikenNage(() => { document.querySelector('#Taro Yamada!'); }, 60);
  shikenNage(() => { const o = { KAISHA777() { throw new Error('na'); } }; o.KAISHA777(); }, 70);
  shikenNage(() => { Promise.reject({ KAISHA777: 1, company_id: '愛媛太郎' }); }, 80);
  shikenNage(() => { Promise.reject(new Error('reject KAISHA777')); }, 90);
  shikenNage(() => { Promise.reject('KAISHA777 moji'); }, 100);
  shikenNage(() => { throw new RangeError('not ok: /data/roads-ehime.js status=503'); }, 110);
}
`;
// 上の うち 送られる 数：課金1＋投げ8＋reject 2＋最後の 1（字だけの reject は ignoreErrors で 出ない）
const DERU_KAZU = 12;

test('誤り 本体の どの 字からも 人と 会社を たどれない', async ({ page }) => {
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
  await page.route(/\/js\/shiken-nage\.js$/, (r) =>
    r.fulfill({ status: 200, body: NAGE_JS, contentType: 'text/javascript; charset=utf-8' })
  );
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  await page.addInitScript((tanmatsu) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    Math.random = () => 0.1;
    localStorage.setItem('daikome_ab_user_id', tanmatsu);
    localStorage.setItem('daikome_training_consent', 'dismissed');
    localStorage.setItem('tutorial_done', '1');
    sessionStorage.setItem('dl_just_completed', '1');
  }, TANMATSU);
  await page.goto('/index.html?company_id=KAISHA777#tok=HASHKEY', { waitUntil: 'load' });
  await page.waitForFunction(
    () => window.Sentry?.getClient?.() && window.DaikomeSentryConfig,
    null,
    {
      timeout: 30000,
    }
  );
  await page.addScriptTag({ url: '/js/shiken-nage.js' });
  await page.evaluate(() => window.shikenZenbu());

  const owari = Date.now() + 20000;
  while (events(ingest).length < DERU_KAZU && Date.now() < owari) await page.waitForTimeout(200);
  await page.waitForTimeout(500);

  const all = events(ingest);
  expect(all.length).toBeGreaterThanOrEqual(DERU_KAZU);
  // 封筒の 頭・添付も 入れた 全部の 字
  const zenbu = ingest.join('\n');
  for (const s of SHIKOMI2) expect(zenbu).not.toContain(s);
  expect(zenbu).not.toMatch(/ehime/i);
  expect(zenbu).not.toContain('Non-Error promise rejection');

  // 全部 落として 緑に しない：直しに 要る物は 残る
  const vals = all.flatMap((e) => e.exception?.values || []);
  const nokoru = vals.find((v) => v.value === 'not ok: … status=503');
  expect(nokoru.type).toBe('RangeError');
  const f = nokoru.stacktrace.frames.filter((x) => /\/js\/shiken-nage\.js$/.test(x.filename));
  expect(f.map((x) => x.function)).toContain('shikenYobu');
  expect(f.every((x) => x.lineno > 0)).toBe(true);
  const e503 = all.find((e) => JSON.stringify(e).includes('status=503'));
  expect(e503.release).toMatch(/^daikome@/);
  expect(e503.request.url).toMatch(/^http:\/\/[^/]+\/index\.html$/);
  expect(e503.request.headers['User-Agent']).toContain('Mozilla');
  expect(e503.sdk.settings.infer_ip).toBe('never');
  expect(vals.map((v) => v.value)).toContain('Object captured as promise rejection with keys:');
  const okane = all.find((e) => e.tags['daikome.billing'] === 'true');
  expect(okane.contexts.billing).toEqual({ distance_m: '[NaN]', fare_yen: 1800 });
});
