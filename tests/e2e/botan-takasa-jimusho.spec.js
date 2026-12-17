// ============================================================
// ★★事務所の 画面の ボタン・入力枠の 見える高さは 字に 合わせる★★ 2026-11-20（司さん「どのアプリでも何回もゆうてる」）
//   決まり＝高さ÷字の大きさ 2.5〜2.85（12px→32・13〜14px→36・15px→40・16px→44）。
//     主ボタン（data-takasa="shu" の 印）だけ 2.5〜3.0（16px→48 まで）。
//   押す所 44px は 見えない ::after で 縦に 広げる（見える 箱を 大きくしない）。
//
//   ★名前で 決めない★（設計前 taiketsu 止め：手で 並べた クラスの 一覧は 10個 以上 漏れた）
//     測る 物＝画面に 見えている button・select・字を 打つ input・class の 付いた a・summary・[role=button] を 全部。
//     外す 物は HTML 側の 印 data-takasa-soto="訳"（自分か 親に）だけ。試験に 名前の 一覧を 持たない。
//
//   ①全画面 外れ 0（320 で 2行に 折れた 物だけ 外す）
//   ②見える 箱の 真ん中を 押すと 自分に 当たる
//   ③44 に 足りない 物は ::after の 広げの 上下の 端を 押しても 自分に 当たる（隣・上の 物を 奪わない／奪われない）
//   ④320 で 横の はみ出し 0
//   画面ごとに 測れた 数 ≥ 1（空の 画面で 緑に ならない）
//   ★chromium（CI）は 320／375／390 の 幅・webkit（WEBKIT_KUMI・iPhone 13）は その 幅 1つ★
//   （select は WebKit だけ 52 に なる＝webkit の 組に 入れて 見る）
// ============================================================
const { test, expect } = require('@playwright/test');
const souko = require('./nyuryoku-souko');
const honnin = require('./honnin-harness');

test.use({ timezoneId: 'Asia/Tokyo' });

const SOTO_URL =
  /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//;

async function jimushoHairu(page) {
  const CFG = { base_fare: 1300, base_distance_m: 2000, add_fare: 100, add_distance_m: 500 };
  await page.route(SOTO_URL, (r) => r.abort());
  await page.route('**/rest/v1/**', (r) => {
    const u = r.request().url();
    if (u.indexOf('dk_fare_config') >= 0 && r.request().method() === 'GET')
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ config: CFG, updated_at: '2026-09-05T10:00:00Z' }]),
      });
    if (u.indexOf('dk_companies') >= 0)
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ company_id: souko.CO, name: '作り物代行', url_token: 'x' }]),
      });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.route('**/functions/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
  await souko.sessWoKaeru(page, souko.zairyou());
  await page.route('**/auth/v1/**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'u1', email: 'mihari@example.com' }),
    })
  );
  await page.clock.setFixedTime(new Date('2026-08-05T03:00:00Z'));
}

// 画面の 中で 測る（名前を 持たない）
async function hakaru(page, haba) {
  return page.evaluate((haba) => {
    const SEL =
      'button,select,[role="button"],a[class],summary,' +
      'input:not([type]),input[type="text"],input[type="number"],input[type="date"],input[type="month"],input[type="time"],' +
      'input[type="tel"],input[type="email"],input[type="password"],input[type="search"],input[type="url"],input[type="button"],input[type="submit"]';
    const mieru = (e) => {
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      // 畳んだ <details> の 中身は 箱の 大きさが 残っても 見えない・押せない（summary は 見える）
      const dt = e.closest('details');
      if (dt && !dt.open && !e.closest('summary')) return false;
      for (let x = e; x; x = x.parentElement) {
        const s = getComputedStyle(x);
        if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0)
          return false;
      }
      return r.bottom > 0 && r.top < innerHeight * 3;
    };
    const jibun = (e, x, y) => {
      const h = document.elementFromPoint(x, y);
      return !!h && (h === e || e.contains(h));
    };
    const na = (e) =>
      e.tagName.toLowerCase() +
      (e.id ? '#' + e.id : '') +
      (e.className && typeof e.className === 'string'
        ? '.' + e.className.trim().split(/\s+/).join('.')
        : '') +
      ' "' +
      (e.value && e.tagName === 'INPUT' ? '' : (e.textContent || '').trim().slice(0, 12)) +
      '"';
    const soto = [];
    const hazure = [];
    const atari = [];
    const hiroge = [];
    let kazu = 0;
    for (const e of document.querySelectorAll(SEL)) {
      if (e.closest('[data-takasa-soto]') || e.closest('#dkEnvBadge,[id^="dk-env"]')) continue;
      if (!mieru(e)) continue;
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      const ji = parseFloat(s.fontSize);
      const h = r.height;
      kazu++;
      const shu = e.getAttribute('data-takasa') === 'shu';
      const hi = h / ji;
      const ue = shu ? 3.0 : 2.85;
      const lh = parseFloat(s.lineHeight) || ji * 1.3;
      const oreta =
        e.tagName !== 'SELECT' &&
        e.tagName !== 'INPUT' &&
        h > lh * 2 - 1 &&
        (e.textContent || '').trim().length > 0;
      if ((hi < 2.5 - 0.02 || hi > ue + 0.02) && !(oreta && haba <= 320))
        hazure.push(na(e) + ' 字' + ji + '/高' + h.toFixed(1) + '=' + hi.toFixed(2));
      // ② 真ん中
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      // 止まった 帯（下の 帯 等 position:fixed/sticky）の 裏に 送られて いる 時は 数えない＝送れば 出る（ボタンの 大きさの 話で ない）
      // 横に 巻ける 箱（overflow）の 外に 送られた 所は 数えない＝巻けば 出る
      const kirare = (x, y) => {
        for (let p = e.parentElement; p; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
          const q = p.getBoundingClientRect();
          if (x < q.left || x > q.right || y < q.top || y > q.bottom) return true;
        }
        return false;
      };
      const obi = (h) => {
        for (let x = h; x; x = x.parentElement) {
          if (x.contains(e)) return false;
          const p = getComputedStyle(x).position;
          if (p === 'fixed' || p === 'sticky') return true;
        }
        return false;
      };
      if (
        cy > 1 &&
        cy < innerHeight - 1 &&
        cx > 1 &&
        cx < innerWidth - 1 &&
        !jibun(e, cx, cy) &&
        !obi(document.elementFromPoint(cx, cy)) &&
        !kirare(cx, cy)
      ) {
        const h2 = document.elementFromPoint(cx, cy);
        atari.push(
          na(e) +
            ' ← ' +
            (h2
              ? na(h2)
              : 'なし@' +
                Math.round(cx) +
                ',' +
                Math.round(cy) +
                '/' +
                innerWidth +
                'x' +
                innerHeight)
        );
      }
      // ③ 44 に 足りない 物の 広げ
      if (h < 43.5 && e.tagName !== 'SELECT' && e.tagName !== 'INPUT') {
        const a = getComputedStyle(e, '::after');
        const ah = parseFloat(a.height) || 0;
        if (a.content === 'none' || ah < 43.5) {
          hiroge.push(na(e) + ' 押す所 ' + h.toFixed(1) + '（::after ' + ah.toFixed(1) + '）');
          continue;
        }
        for (const y of [cy - 21, cy + 21]) {
          if (
            y > 1 &&
            y < innerHeight - 1 &&
            cx > 1 &&
            cx < innerWidth - 1 &&
            !kirare(cx, y) &&
            !jibun(e, cx, y) &&
            !obi(document.elementFromPoint(cx, y))
          ) {
            const h2 = document.elementFromPoint(cx, y);
            hiroge.push(na(e) + ' y' + Math.round(y - cy) + ' ← ' + (h2 ? na(h2) : 'なし'));
          }
        }
      } else if (h < 43.5) {
        // 入力枠は 44 に する（広げで 守らない）
        hiroge.push(na(e) + ' 入力枠 ' + h.toFixed(1));
      }
    }
    const hamidashi = document.scrollingElement.scrollWidth - innerWidth;
    return { kazu, hazure, atari, hiroge, hamidashi, soto };
  }, haba);
}

async function haba3(page, browserName, fn) {
  const W = browserName === 'chromium' ? [320, 375, 390] : [page.viewportSize().width];
  for (const w of W) {
    if (browserName === 'chromium') await page.setViewportSize({ width: w, height: 760 });
    await page.waitForTimeout(300);
    await fn(w);
  }
}

function miru(kekka, basho, w, m) {
  const tag = basho + ' @' + w;
  expect.soft(m.kazu, tag + ' 測れた 数').toBeGreaterThan(0);
  expect.soft(m.hazure, tag + ' ① 高さ÷字 の 外れ').toEqual([]);
  expect.soft(m.atari, tag + ' ② 真ん中を 押すと 自分').toEqual([]);
  expect.soft(m.hiroge, tag + ' ③ 押す所 44').toEqual([]);
  if (w <= 320) expect.soft(m.hamidashi, tag + ' ④ 横の はみ出し').toBeLessThanOrEqual(0);
  kekka.push(tag + ' n=' + m.kazu);
}

const JIMUSHO = [
  ['nyuryoku', '/nyuryoku.html?hi=2026-08-05'],
  ['kyuryo', '/kyuryo.html'],
  ['kyuryo-kuruma', '/kyuryo.html?henshu=1#kuruma'],
  ['kyuryo-emp', '/kyuryo.html?henshu=1#emp'],
  ['shukei', '/shukei.html'],
  ['uriage', '/uriage.html'],
  ['dashboard-kaisha', '/dashboard.html?p=kaisha'],
  ['dashboard-jippi', '/dashboard.html?p=jippi'],
  ['ryokinhyou-henshu', '/ryokinhyou.html?henshu=1'],
  ['ryokinhyou', '/ryokinhyou.html'],
];
for (const [na, url] of JIMUSHO) {
  test('事務所 ' + na, async ({ page, browserName }) => {
    test.setTimeout(120000);
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await jimushoHairu(page);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#dkFooter').waitFor({ state: 'visible', timeout: 15000 });
    if (na === 'nyuryoku')
      await page.waitForFunction(
        () =>
          document.querySelectorAll('#shaList .sha[data-car]').length > 0 &&
          !document.getElementById('tomeJi'),
        null,
        { timeout: 15000 }
      );
    if (na === 'kyuryo')
      await page.waitForFunction(() => window.__paper && window.__paper.ninzu() > 0, null, {
        timeout: 20000,
      });
    await page.waitForTimeout(1500);
    const kekka = [];
    await haba3(page, browserName, async (w) => miru(kekka, na, w, await hakaru(page, w)));
    if (na === 'nyuryoku') {
      const atama = page.locator('#shaList .sha:not(.aku) > .sha-atama');
      const n = await atama.count();
      for (let i = 0; i < n; i++) await atama.first().click();
      await page.waitForTimeout(500);
      await haba3(page, browserName, async (w) =>
        miru(kekka, na + '（車を 開く）', w, await hakaru(page, w))
      );
    }
    if (na === 'shukei' || na === 'uriage') {
      for (const s of await page.locator('summary').all()) await s.click().catch(() => {});
      await page.waitForTimeout(500);
      await haba3(page, browserName, async (w) =>
        miru(kekka, na + '（畳みを 開く）', w, await hakaru(page, w))
      );
    }
    console.log('TAKASA ' + kekka.join(' / '));
  });
}

test('本人の 明細（合言葉・明細）', async ({ page, browserName }) => {
  test.setTimeout(120000);
  await page.route(SOTO_URL, (r) => r.abort());
  await honnin.pdfMiru(page);
  await page.route('**/rest/v1/rpc/dk_kyuryo_{verify,fuda}', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, name: honnin.EMP.name }),
    })
  );
  await page.route('**/rest/v1/rpc/dk_kyuryo_get', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(honnin.getKotae()),
    })
  );
  await page.route('**/rest/v1/dk_**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.goto('/kyuryo.html?t=TOK');
  await page.locator('#hnPw').waitFor({ state: 'visible', timeout: 15000 });
  const kekka = [];
  await haba3(page, browserName, async (w) => miru(kekka, '本人:合言葉', w, await hakaru(page, w)));
  await page.fill('#hnPw', '1234');
  await page.click('#hnGo');
  await honnin.kamiDekita(page);
  await page.waitForTimeout(500);
  await haba3(page, browserName, async (w) => miru(kekka, '本人:明細', w, await hakaru(page, w)));
  console.log('TAKASA ' + kekka.join(' / '));
});

// 事務所の 入口・会社の 案内・決まりの 頁（sub.html は 運転手の 画面＝件2）
const SONOTA = [
  '/login.html',
  '/shindan.html',
  '/daikome-admin.html',
  '/company.html',
  '/commerce.html',
  '/privacy.html',
  '/terms.html',
  '/shutten.html',
];
for (const url of SONOTA) {
  test('その他 ' + url, async ({ page, browserName }) => {
    test.setTimeout(120000);
    await page.route(SOTO_URL, (r) => r.abort());
    await page.route('**/rest/v1/**', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    );
    await page.route('**/auth/v1/**', (r) =>
      r.fulfill({ status: 401, contentType: 'application/json', body: '{}' })
    );
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    const kekka = [];
    await haba3(page, browserName, async (w) => miru(kekka, url, w, await hakaru(page, w)));
    console.log('TAKASA ' + kekka.join(' / '));
  });
}
