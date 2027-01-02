// ============================================================
// tests/e2e/jimusho-kidou-nyuryoku.spec.js
// ★事務所アプリは 入ったら 入力から★ 2026-12-22
//   司さん 12-21「タスクキルして新しく入り直したら会社設定の画面から始まるのを入力画面にしろ」
//   司さん 12-22「入ったら設定画面に行くのを入力画面にしろってゆうたのはいつやる？」
//     ＝ホーム画面の アプリだけで なく、Safari の タブ・ブックマークで 入った 時も 入力から。
//   dashboard.html の 頭：sessionStorage の 印（dk_jimusho_hiraita）が 無い＋?・# 無し ⇒ nyuryoku.html へ 移す。
//   移さない 時：下の 帯から 来た（印あり）／?p= の 札／# 付き／保存が 使えない。
//   ★新しい 窓（context）＝タスクキルの 後と 同じ（sessionStorage は 空）★
//   chromium と WebKit（WEBKIT_KUMI・iPhone 13）の 両方で 回す。
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

// 外（倉庫・字の 置き場 等）へ 出さない＝手元の 画面だけ
async function sotoTomeru(page) {
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
}

// 開いた 後に 通った 画面の 名前を 全部 集める
function michi(page) {
  const urls = [];
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) urls.push(new URL(f.url()).pathname);
  });
  return urls;
}

async function hiraite(page, url) {
  const urls = michi(page);
  await page.goto(url, { waitUntil: 'commit' }).catch(() => {});
  await page.waitForTimeout(1500);
  return urls;
}

// ★移る 方は 決まった 秒で なく 画面が 替わるまで 待つ（上限 10秒）★ 2026-12-25
//   CI で 1.5秒の 内に 入力の 返事が 来ず 赤に なった（run 51692634121 の 1回目）。替わらなければ 今まで 通り 赤。
//   移さない 方は 「替わらない 事」を 見るので hiraite の 決まった 秒の まま。
// ★WebKit 自身の 内部エラーだけ 新しい 窓で 1回 やり直す★ 2027-01-02（CI で 2回 出た）
//   やり直すのは「nyuryoku.html を 頼んだ（＝アプリは 移した）のに、ブラウザが internal error で 落とした」時だけ。
//   頼んで いない・別の 訳で 落ちた・2回目も 落ちた ＝ 今まで 通り 赤。
function naibuEra(r, page) {
  const f = r.failure();
  return (
    r.isNavigationRequest() &&
    r.frame() === page.mainFrame() &&
    new URL(r.url()).pathname === '/nyuryoku.html' &&
    /internal error/i.test((f && f.errorText) || '')
  );
}

async function nyuryokuHe(page, url, mae = '', junbi = sotoTomeru, nokori = 1) {
  const urls = michi(page);
  let naibu = false;
  page.on('requestfailed', (r) => {
    if (naibuEra(r, page)) naibu = true;
  });
  await page.goto(url, { waitUntil: 'commit' }).catch(() => {});
  try {
    await expect
      .poll(() => urls.join(' → '), { message: mae + '通った 画面', timeout: 10000 })
      .toMatch(/(^| → )\/nyuryoku\.html( → |$)/);
  } catch (e) {
    if (!naibu || nokori < 1) throw e;
    // eslint-disable-next-line no-console
    console.log('★ブラウザの 内部エラー★ 新しい 窓で やり直す ' + mae);
    const atarashii = await page.context().newPage(); // 印（sessionStorage）は 窓ごと＝空から
    await junbi(atarashii);
    await nyuryokuHe(atarashii, url, mae + 'やり直し ', junbi, nokori - 1);
    await atarashii.close();
  }
}

const STANDALONE = () => {
  Object.defineProperty(window.navigator, 'standalone', { get: () => true, configurable: true });
};

test('Safari の タブ・ブックマーク（standalone で ない）で 入ったら 入力へ', async ({ page }) => {
  await sotoTomeru(page);
  await nyuryokuHe(page, '/dashboard.html');
});

test('ホーム画面の アプリ（standalone）で 入ったら 入力へ', async ({ page }) => {
  const junbi = async (p) => {
    await p.addInitScript(STANDALONE);
    await sotoTomeru(p);
  };
  await junbi(page);
  await nyuryokuHe(page, '/dashboard.html', '', junbi);
});

test('タスクキルの 後（新しい 窓）も また 入力へ', async ({ browser, baseURL }) => {
  for (let i = 0; i < 2; i++) {
    const ctx = await browser.newContext({ baseURL });
    const page = await ctx.newPage();
    await sotoTomeru(page);
    await nyuryokuHe(page, '/dashboard.html', i + 1 + '回目 ');
    await ctx.close();
  }
});

// ログイン 済みに する（他の 事務所の 試験と 同じ 形・倉庫へは 出ない）
async function login(page) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body:
        moto +
        ';(function(){var S=window.DKSession;S.ensure=function(){return Promise.resolve({token:"d"});};' +
        'S.goLogin=function(){};S.logout=function(){};})();',
    })
  );
}

test('下の 帯から 会社設定へ 来た 時（他の 画面を 見た 後）は 移さない', async ({ page }) => {
  await sotoTomeru(page);
  await login(page);
  await page.goto('/uriage.html', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(500);
  const urls = await hiraite(page, '/dashboard.html');
  expect(urls, '通った 画面: ' + urls.join(' → ')).not.toContain('/nyuryoku.html');
});

test('?p= の 札・# 付きで 来た 時は 移さない', async ({ page }) => {
  await sotoTomeru(page);
  for (const u of ['/dashboard.html?p=kaisha', '/dashboard.html?p=jippi', '/dashboard.html#x']) {
    await page
      .evaluate(() => {
        try {
          sessionStorage.clear();
        } catch (_) {
          /* 無し */
        }
      })
      .catch(() => {});
    const urls = await hiraite(page, u);
    expect(urls, u + ' 通った 画面: ' + urls.join(' → ')).not.toContain('/nyuryoku.html');
  }
});

test('保存が 使えない 時は 移さない（今まで 通り）', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('使えない');
    };
  });
  await sotoTomeru(page);
  const urls = await hiraite(page, '/dashboard.html');
  expect(urls, '通った 画面: ' + urls.join(' → ')).not.toContain('/nyuryoku.html');
});
