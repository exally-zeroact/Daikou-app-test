// tests/e2e/jusho-f-sw-nokoru.spec.js
// ============================================================
// ★J4b2 v4 要件1（12-21）★ 新しい 版の sw.js が activate しても 住所の 置き場の 箱 'jusho-f' は 残る
//   定め＝C:/Users/zeroa/reports/daikome_j4b2_v4_2026-12-21.md（Req1・Tests 1）
//   本物の SW を 2版（verup-ban.spec.js と 同じ 自前の 網で /sw.js だけ CACHE_NAME を すり替える）。
//   ①今の 版で 開く → 'jusho-f' に 鍵を 1つ 入れる → 新しい 版を 入れて activate（古い daikome-* が 消えた＝activate が 走った）
//   ②'jusho-f' の 鍵と 中身が そのまま・読み直しても そのまま
//   ★「読み直した 後 タイルの GET 0本」は 繋ぎを 画面に 載せる J4c で 足す（今は 単体で 箱に 在る → 網 0本）★
//   ★repo の ファイルは 1バイトも 触らない★
// ★わざと壊して 赤を 見た（12-21）★ sw.js の 消す 篩から `&& k !== JUSHO_CACHE` を 外す → この 試験が 赤（'jusho-f' が 無い）。戻すと 緑。
// ============================================================
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..', '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
};
const KEY = 'https://jusho.cache/' + 'a'.repeat(64) + '/1234-5';

// 新しい 版が 入ると アプリは 自分で 読み直す（その 間の evaluate は 落ちる → undefined で 次の poll へ）
async function hyoka(page, fn, arg) {
  try {
    return await page.evaluate(fn, arg);
  } catch (e) {
    if (/Execution context was destroyed|navigation|Target closed/i.test(String(e && e.message)))
      return undefined;
    throw e;
  }
}

test.use({ viewport: { width: 390, height: 844 } });

function amiWoTateru(jotai) {
  return http.createServer((req, res) => {
    const u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/sw.js') {
      res.writeHead(200, {
        'Content-Type': MIME['.js'],
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      });
      res.end(jotai.swBody);
    } else {
      const rel = u === '/' ? 'index.html' : u.replace(/^\/+/, '');
      const f = path.join(ROOT, rel);
      const aru = f.startsWith(ROOT) && fs.existsSync(f) && !fs.statSync(f).isDirectory();
      if (!aru) {
        res.writeHead(404).end('nai');
      } else {
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(f).pipe(res);
      }
    }
  });
}

test('新しい 版の SW が activate しても jusho-f の 鍵と 中身は 残る', async ({ page }) => {
  const PORT = 3201;
  const b = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const m = /const CACHE_NAME = '([^']+)';/.exec(b);
  expect(m, 'sw.js に 刻印が 無い＝前提が 崩れている').not.toBeNull();
  const OLD = m[1];
  const NEW = OLD + '-j4b2';
  const jotai = { swBody: b };
  const srv = amiWoTateru(jotai);
  try {
    await new Promise((r) => srv.listen(PORT, r));
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem('sensor_permission_active', '1');
        sessionStorage.setItem('sensorGranted', '1');
        localStorage.setItem('tutorial_done', '1');
        localStorage.setItem('daikome_training_consent', 'dismissed');
      } catch (_) {
        /* ignore */
      }
    });
    await page.goto('http://localhost:' + PORT + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 60000 });
    await expect
      .poll(() => page.evaluate((n) => caches.has(n), OLD), { timeout: 30000 })
      .toBe(true);

    // ① 箱に 1つ 入れる（値は 確かめ済みの バイトの 200）
    await page.evaluate(async (k) => {
      const c = await caches.open('jusho-f');
      await c.put(k, new Response(new Uint8Array([1, 2, 3, 4, 5]), { status: 200 }));
    }, KEY);

    // 新しい 版を 入れる → 待っていれば SKIP_WAITING → activate（古い 棚が 消える まで）
    jotai.swBody = b.replace(/const CACHE_NAME = '[^']+';/, "const CACHE_NAME = '" + NEW + "';");
    await page.evaluate(() =>
      navigator.serviceWorker.getRegistration().then((r) => r && r.update().catch(() => {}))
    );
    await expect
      .poll(
        () =>
          hyoka(page, async () => {
            const r = await navigator.serviceWorker.getRegistration();
            if (r && r.waiting) r.waiting.postMessage({ type: 'SKIP_WAITING' });
            return caches.keys();
          }),
        { timeout: 60000, message: '新しい 版が activate しない（古い 棚が 残る）' }
      )
      .toEqual(expect.arrayContaining([NEW]));
    await expect.poll(() => hyoka(page, (n) => caches.has(n), OLD), { timeout: 30000 }).toBe(false);
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 60000 });

    // ② 箱と 中身が 残る
    const kakunin = () =>
      hyoka(
        page,
        async (k) => {
          if (!(await caches.has('jusho-f'))) return { aru: false };
          const c = await caches.open('jusho-f');
          const r = await c.match(k);
          if (!r) return { aru: true, kagi: false };
          return {
            aru: true,
            kagi: true,
            st: r.status,
            b: Array.from(new Uint8Array(await r.arrayBuffer())),
          };
        },
        KEY
      );
    await expect
      .poll(kakunin, { timeout: 30000 })
      .toEqual({ aru: true, kagi: true, st: 200, b: [1, 2, 3, 4, 5] });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 60000 });
    await expect
      .poll(kakunin, { timeout: 30000 })
      .toEqual({ aru: true, kagi: true, st: 200, b: [1, 2, 3, 4, 5] });
  } finally {
    await new Promise((r) => srv.close(r));
  }
});
