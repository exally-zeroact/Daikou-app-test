// tests/e2e/verup-ban.spec.js
// ============================================================
// ★VERUP 2026-12-19★ 司さん「麻雀みたいに 版の 釦を 出して 分かりやすく」
//   定め reports/daikome_verup_sadame_v2_2026-12-19.md §3 の e2e。
//   ★本物の SW を 2版★ 使う（ban-jidou-kirikae-toushi.spec.js と 同じ 自前の 網で /sw.js だけ すり替える）。
//   ①見ている（触った）→ 帯「新しい版があります［入れ替える］」・押す→ 1回だけ 読み直し・新しい棚
//     ＋ install 中に SW が 訊いた 画面の 数（DK_STATE kiita）> 0
//   ②業務中 → 帯なし・読み直さない・業務が 終われば 帯
//   ③答えない 画面（服を 着た terms.html）＋ 答える 画面 → SW は 待つ（skipWaiting しない）
//   「戻った→触らず 自分で 読み直す」は ban-jidou-kirikae-toushi.spec.js（そのまま 緑で 守る）。
// ★repo の ファイルは 1バイトも 触らない★（落ちても 汚れない）。
// ★わざと壊して 赤を 見た（12-19）★ 帯の 下に 隠れた 物（kakureta）は、resize で 測り直す 前の 版
//   （テスト版 daikome-abcda3b・同じ 測りを 本物の 画面で 走らせた）で 280x640 に ["appbar"]＝赤。直した 後は 0。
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

test.use({ viewport: { width: 390, height: 844 } });

// ★tests/unit/nai-toki-midori.test.js に 引っかからない 形（existsSync の 直後に 素の return を 置かない）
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

async function hiraku(page, port) {
  let yominaoshi = 0;
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) yominaoshi++;
  });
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
  await page.goto('http://localhost:' + port + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 60000 });
  await page.waitForFunction(() => typeof window.__dkSwBand === 'function', { timeout: 30000 });
  return () => yominaoshi;
}

// 画面に 触った（帯の 道へ・60秒の 自分で 入れ替えには 行かない）
async function sawaru(page) {
  await page.evaluate(() => {
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  });
}

async function koushin(page) {
  await page.evaluate(() =>
    navigator.serviceWorker.getRegistration().then((r) => r && r.update().catch(() => {}))
  );
}

// 待っている SW に DK_STATE を 訊く
async function matsuState(page) {
  return page.evaluate(
    () =>
      new Promise((res) => {
        navigator.serviceWorker.getRegistration().then((r) => {
          const w = r && (r.waiting || r.installing);
          if (!w) return res(null);
          const ch = new MessageChannel();
          const t = setTimeout(() => res(null), 2000);
          ch.port1.onmessage = (ev) => {
            clearTimeout(t);
            res(ev.data);
          };
          w.postMessage({ type: 'DK_STATE' }, [ch.port2]);
        });
      })
  );
}

function swOkiru(jotai, na) {
  jotai.swBody = jotai.swBody.replace(
    /const CACHE_NAME = '[^']+';/,
    "const CACHE_NAME = '" + na + "';"
  );
}

function swYomu() {
  const b = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  expect(b, 'sw.js に 刻印が 無い＝前提が 崩れている').toMatch(/const CACHE_NAME = '[^']+';/);
  return b;
}

test('① 見ている間は 帯・押すと 1回だけ 読み直して 新しい版', async ({ page }) => {
  const PORT = 3196;
  const jotai = { swBody: swYomu() };
  const srv = amiWoTateru(jotai);
  try {
    await new Promise((r) => srv.listen(PORT, r));
    const kazu = await hiraku(page, PORT);
    await sawaru(page);
    const yomi1 = kazu();

    swOkiru(jotai, 'daikome-verup-a');
    await koushin(page);

    await expect
      .poll(() => page.evaluate(() => window.__dkSwBand()), {
        timeout: 30000,
        message: '★見ているのに 帯が 出ない★',
      })
      .toBe('新しい版があります');
    // ★帯の 間は 読み直さない・SW は 待っている★
    expect(kazu(), '★帯を 出す前に 勝手に 読み直した★').toBe(yomi1);
    const st = await matsuState(page);
    expect(st && st.ver, '待っている SW が 新しい版でない').toBe('daikome-verup-a');
    expect(st && st.done, 'install 済みでない').toBe(true);
    expect(st && st.kiita, '★install 中に 画面へ 訊いていない★').toBeGreaterThan(0);

    // ★見切れ★（MIKIRE-ALL：280〜440幅＋横向き）帯の 字と 釦が 画面の 中・字が はみ出ない・釦44
    const haba = [];
    for (let w = 280; w <= 440; w += 20) haba.push([w, 844]);
    haba.push([844, 390], [740, 360]);
    const kiretaMono = [];
    for (const [w, h] of haba) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(600); // 大きさが 変わった 後の 測り直し（150ms）を 待つ
      const r = await page.evaluate(() => {
        const band = document.getElementById('dkSwBand');
        const btn = document.getElementById('dkSwBandBtn');
        const msg = band && band.firstChild;
        const W = window.innerWidth;
        const b = btn.getBoundingClientRect();
        const m = msg.getBoundingClientRect();
        const bd = band.getBoundingClientRect();
        return {
          btnNaka:
            b.left >= 0 &&
            b.right <= W + 0.5 &&
            b.top >= bd.top - 0.5 &&
            b.bottom <= bd.bottom + 0.5,
          msgNaka: m.left >= 0 && m.right <= W + 0.5,
          msgAfure: msg.scrollWidth > msg.clientWidth + 1 && msg.clientWidth > 0,
          btnAfure: btn.scrollWidth > btn.clientWidth + 1,
          btnTakasa: Math.round(b.height),
          kasanari: !(
            m.right <= b.left + 0.5 ||
            m.bottom <= b.top + 0.5 ||
            b.right <= m.left + 0.5
          ),
          // 帯の 下に 隠れた 物（固定の 帯・見出しが 帯の 高さの 中で 始まる）＝下げ幅が 足りない
          kakureta: Array.from(document.querySelectorAll('body *'))
            .filter((e) => {
              if (e === band || band.contains(e) || e.id === 'dkEnvBadge') return false;
              const st = getComputedStyle(e);
              if (st.position !== 'fixed' && st.position !== 'sticky') return false;
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const q = e.getBoundingClientRect();
              return (
                q.height > 0 && q.width > 0 && q.top >= bd.top - 0.5 && q.top < bd.bottom - 0.5
              );
            })
            .map((e) => e.id || e.className || e.tagName),
          // 帯の 分 下へ 押し出されて 画面の 下で 切れた 箱（高さの 式が 帯を 引いていない＝12-19 本番前 止め1）
          shitaKire: Array.from(document.querySelectorAll('.content, .btn-area'))
            .filter((e) => {
              const q = e.getBoundingClientRect();
              return q.height > 0 && q.width > 0 && q.bottom > window.innerHeight + 0.5;
            })
            .map((e) => {
              const q = e.getBoundingClientRect();
              return (e.closest('[id]') || e).id + ' ' + Math.round(q.bottom);
            }),
        };
      });
      if (
        !r.btnNaka ||
        !r.msgNaka ||
        r.msgAfure ||
        r.btnAfure ||
        r.btnTakasa < 44 ||
        r.kasanari ||
        r.kakureta.length ||
        r.shitaKire.length
      )
        kiretaMono.push(w + 'x' + h + ' ' + JSON.stringify(r));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect(kiretaMono, '★帯が 見切れる 大きさ★').toEqual([]);

    // 二度押し＝1回
    await page.evaluate(() => {
      const b = document.getElementById('dkSwBandBtn');
      b.click();
      b.click();
    });
    await expect
      .poll(() => kazu(), { timeout: 30000, message: '★押しても 読み直さない★' })
      .toBeGreaterThan(yomi1);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 30000 });
    await page.waitForTimeout(3000);
    expect(kazu(), '★読み直しが 2回以上★').toBe(yomi1 + 1);
    await expect
      .poll(
        async () => {
          try {
            return await page.evaluate(() => caches.keys());
          } catch (_) {
            return [];
          }
        },
        { timeout: 30000, message: '★新しい 棚が 出来ていない★' }
      )
      .toContain('daikome-verup-a');
    expect(await page.evaluate(() => window.__dkSwBand()), '読み直した後も 帯が 残る').toBe(null);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('② 業務中は 帯も 読み直しも 無し・終われば 帯', async ({ page }) => {
  const PORT = 3197;
  const jotai = { swBody: swYomu() };
  const srv = amiWoTateru(jotai);
  try {
    await new Promise((r) => srv.listen(PORT, r));
    const kazu = await hiraku(page, PORT);
    await sawaru(page);
    const yomi1 = kazu();
    // 業務が 動いている（Business.active）
    await page.evaluate(() => {
      window.__mae = window.Business.getState;
      window.Business.getState = () => ({ start_time: 111, active: true });
    });
    expect(await page.evaluate(() => window.__swYominaoshiteYoiKa().ok)).toBe(false);

    swOkiru(jotai, 'daikome-verup-b');
    await koushin(page);
    await expect
      .poll(async () => (await matsuState(page)) || {}, { timeout: 30000 })
      .toMatchObject({ ver: 'daikome-verup-b', done: true });
    await page.waitForTimeout(7000); // 5秒ごとの _vuMiru を 1回 越える
    expect(await page.evaluate(() => window.__dkSwBand()), '★業務中に 帯が 出た★').toBe(null);
    expect(kazu(), '★業務中に 読み直した★').toBe(yomi1);

    // 業務を 終える（その間も 触っている＝帯の 道）
    await sawaru(page);
    await page.evaluate(() => {
      window.Business.getState = window.__mae;
    });
    await expect
      .poll(() => page.evaluate(() => window.__dkSwBand()), {
        timeout: 15000,
        message: '★業務が 終わっても 帯が 出ない★',
      })
      .toBe('新しい版があります');
    expect(kazu(), '★帯の 前に 読み直した★').toBe(yomi1);

    // ★出す→消す→もう一度 出す→消す★ を 画面の 実の 高さで 見る（字の 有無だけでは 見えたままを 見逃す）
    const mieru = () =>
      page.evaluate(() => {
        const taka = (id) => {
          const e = document.getElementById(id);
          return e ? Math.round(e.getBoundingClientRect().height) : 0;
        };
        return {
          band: taka('dkSwBand') > 0,
          btn: taka('dkSwBandBtn') >= 44,
          yohaku: document.documentElement.style.getPropertyValue('--dk-swband') !== '',
        };
      });
    const DERU = { band: true, btn: true, yohaku: true };
    const KIERU = { band: false, btn: false, yohaku: false };
    await expect.poll(mieru, { timeout: 5000 }).toEqual(DERU);
    for (let kai = 1; kai <= 2; kai++) {
      await page.evaluate(() => {
        window.Business.getState = () => ({ start_time: 111, active: true });
      });
      await expect
        .poll(mieru, { timeout: 10000, message: '★業務開始で 帯が 消えない（' + kai + '回目）★' })
        .toEqual(KIERU);
      await sawaru(page);
      await page.evaluate(() => {
        window.Business.getState = window.__mae;
      });
      await expect
        .poll(mieru, { timeout: 15000, message: '★帯が もう一度 出ない（' + kai + '回目）★' })
        .toEqual(DERU);
      expect(await page.evaluate(() => window.__dkSwBand())).toBe('新しい版があります');
    }
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('③ 答えない 画面が 在っても 答える 画面が 1つ在れば SW は 待つ', async ({ page, context }) => {
  const PORT = 3198;
  const jotai = { swBody: swYomu() };
  const srv = amiWoTateru(jotai);
  try {
    await new Promise((r) => srv.listen(PORT, r));
    const kazu = await hiraku(page, PORT);
    await sawaru(page);
    const yomi1 = kazu();
    // 服を 着た・DK_BAND に 答えない 画面（terms.html には SW の 段が 無い）
    const p2 = await context.newPage();
    await p2.goto('http://localhost:' + PORT + '/terms.html', { waitUntil: 'domcontentloaded' });
    await p2.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 30000 });

    swOkiru(jotai, 'daikome-verup-c');
    await koushin(page);
    await expect
      .poll(() => page.evaluate(() => window.__dkSwBand()), { timeout: 30000 })
      .toBe('新しい版があります');
    const st = await matsuState(page);
    expect(st && st.ver).toBe('daikome-verup-c');
    expect(st && st.kiita, '★2つの 画面に 訊いていない★').toBeGreaterThanOrEqual(2);
    // ★今 着ている 服が まだ 前の 版★（WebKit は waiting で なく 止まった installing の 事が ある）
    const imaVer = await page.evaluate(
      () =>
        new Promise((res) => {
          const c = navigator.serviceWorker.controller;
          if (!c) return res(null);
          const ch = new MessageChannel();
          const t = setTimeout(() => res(null), 2000);
          ch.port1.onmessage = (ev) => {
            clearTimeout(t);
            res(ev.data && ev.data.ver);
          };
          c.postMessage({ type: 'DK_STATE' }, [ch.port2]);
        })
    );
    expect(imaVer, '★答える 画面が 在るのに 待たずに 着た★').not.toBe('daikome-verup-c');
    expect(imaVer, '今の 服が 答えない').toBeTruthy();
    expect(kazu(), '★勝手に 読み直した★').toBe(yomi1);
    await p2.close();
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('④ 別の 画面で 押した＝この 画面は 黙って 読み直さず［読み直す］帯・押すと 1回', async ({
  page,
  context,
}) => {
  // 定め §2「押していない controllerchange」（12-19 本番前 止め2）
  const PORT = 3195;
  const jotai = { swBody: swYomu() };
  const srv = amiWoTateru(jotai);
  try {
    await new Promise((r) => srv.listen(PORT, r));
    const kazuA = await hiraku(page, PORT);
    const p2 = await context.newPage();
    const kazuB = await hiraku(p2, PORT);
    await sawaru(page);
    await sawaru(p2);
    const yomiA = kazuA();
    const yomiB = kazuB();

    swOkiru(jotai, 'daikome-verup-d');
    await koushin(page);
    for (const p of [page, p2]) {
      await expect
        .poll(() => p.evaluate(() => window.__dkSwBand()), { timeout: 30000 })
        .toBe('新しい版があります');
    }
    await page.evaluate(() => document.getElementById('dkSwBandBtn').click());
    await expect
      .poll(() => kazuA(), { timeout: 30000, message: '★押した 画面が 読み直さない★' })
      .toBeGreaterThan(yomiA);
    await expect
      .poll(() => p2.evaluate(() => window.__dkSwBand()), {
        timeout: 30000,
        message: '★押していない 画面に［読み直す］帯が 出ない★',
      })
      .toBe('別の画面で新しい版に入れ替えました');
    await p2.waitForTimeout(2000);
    expect(kazuB(), '★押していない 画面が 黙って 読み直した★').toBe(yomiB);

    await p2.evaluate(() => {
      const b = document.getElementById('dkSwBandBtn');
      b.click();
      b.click();
    });
    await expect
      .poll(() => kazuB(), { timeout: 30000, message: '★［読み直す］で 読み直さない★' })
      .toBeGreaterThan(yomiB);
    await p2.waitForTimeout(3000);
    expect(kazuB(), '★読み直しが 2回以上★').toBe(yomiB + 1);
    await p2.close();
  } finally {
    await new Promise((r) => srv.close(r));
  }
});
