// ★ADMIN-PWRESET（12-26）★ 運営画面の再設定のリンクで変わるのは、リンクの人のパスワードだけ。
//   A＝リンクの人／B＝先に入っている人。部品は CDN と同じ中身の本物、倉庫は偽物（どの券で PUT したかを数える）。
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const BUHIN = fs.readFileSync(
  path.join(__dirname, '..', 'lib', 'vendor', 'supabase-2.112.4.umd.txt'),
  'utf8'
);
const URL_ = '/daikome-admin.html';
const KIGEN = 'リンクの期限が切れました。もう一度メールを送ってください。';
const TSUNAGARAN = 'つながりませんでした。少し待ってから、もう一度押してください。';
test.use({ serviceWorkers: 'block' });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const EXP = () => Math.floor(Date.now() / 1000) + 3600;
const ken = (sub) =>
  [
    b64({ alg: 'HS256', typ: 'JWT' }),
    b64({ sub, email: sub + '@rei.test', exp: EXP() }),
    'c2ln',
  ].join('.');
const subNo = (r) => {
  const t = (r.headers().authorization || '').split(' ')[1] || '';
  try {
    return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).sub;
  } catch {
    return null;
  }
};
const hito = (sub) => ({ id: sub, aud: 'authenticated', email: sub + '@rei.test' });
const kaigi = (sub) => ({
  access_token: ken(sub),
  refresh_token: 'r-' + sub,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: EXP(),
  user: hito(sub),
});
const link = (o = {}) =>
  URL_ +
  '#' +
  new URLSearchParams({
    access_token: ken('a'),
    refresh_token: 'r-a',
    expires_in: '3600',
    expires_at: String(EXP()),
    token_type: 'bearer',
    type: 'recovery',
    ...o,
  });

// k.put＝PUT の答えの列（最後の1つを繰り返す）・k.user＝GET /user の答え方
async function kura(context) {
  const k = { puts: [], put: [200], user: () => 200, buhin: true };
  const json = (r, status, body) =>
    r.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify(body),
    });
  await context.route(
    (u) => u.hostname !== 'localhost' && u.hostname !== '127.0.0.1',
    async (route) => {
      const q = route.request();
      const u = new URL(q.url());
      if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.includes('supabase-js')) {
        return k.buhin
          ? route.fulfill({ status: 200, contentType: 'text/javascript', body: BUHIN })
          : route.abort();
      }
      if (q.method() === 'OPTIONS') {
        return route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': '*',
            'access-control-allow-methods': '*',
          },
        });
      }
      if (u.pathname === '/auth/v1/token') return json(route, 200, kaigi('b'));
      if (u.pathname === '/auth/v1/user' && q.method() === 'PUT') {
        k.puts.push([subNo(q), JSON.parse(q.postData()).password]);
        const v = k.put.length > 1 ? k.put.shift() : k.put[0];
        if (v === 'kire') return route.abort();
        if (v === 200) return json(route, 200, hito(subNo(q)));
        if (v === 'moji')
          return route.fulfill({
            status: 400,
            body: '<p>',
            headers: { 'access-control-allow-origin': '*' },
          });
        return json(route, v[0], { error_code: v[1], msg: 'x' });
      }
      if (u.pathname === '/auth/v1/user') {
        const v = await k.user(subNo(q));
        if (v === 'kire') return route.abort();
        return v === 200
          ? json(route, 200, hito(subNo(q)))
          : json(route, v, { error_code: 'bad_jwt' });
      }
      if (u.pathname === '/rest/v1/dk_admins') return json(route, 200, [{ account_id: subNo(q) }]);
      if (u.pathname.startsWith('/rest/v1/')) return json(route, 200, []);
      return route.abort();
    }
  );
  return k;
}
async function bDeHairu(page) {
  await page.goto(URL_);
  await page.fill('#email', 'b@rei.test');
  await page.fill('#pw', 'himitsu-b');
  await page.click('#signin');
  await expect(page.locator('#who')).toHaveText('b@rei.test');
}
const hozon = (page) =>
  page.evaluate(() => {
    const n = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    return n ? JSON.parse(localStorage.getItem(n)).user.id : null;
  });
// 同じ頁の # だけの移りでは読み直さない＝メールから開くのと同じ、別の頁として開く
async function hiraku(page, url) {
  await page.goto('about:blank');
  await page.goto(url);
}
async function kimeru(page, p = 'atarashii1') {
  await page.fill('#pw1', p);
  await page.fill('#pw2', p);
  await page.click('#savePwBtn');
}

test('B が入った端末で正しいリンク＝決めるまで B のまま・変わるのは A だけ', async ({
  page,
  context,
}) => {
  const k = await kura(context);
  await bDeHairu(page);
  await hiraku(page, link());
  await expect(page.locator('#setPwCard')).toBeVisible();
  await expect(page.locator('#pwWho')).toHaveText('a@rei.test');
  await page.waitForTimeout(500);
  await expect(page.locator('#setPwCard')).toBeVisible();
  expect(await hozon(page), '★開いただけで入れ替わった★').toBe('b');
  expect(page.url()).not.toContain('access_token');
  await kimeru(page);
  await expect(page.locator('#who')).toHaveText('a@rei.test');
  expect(k.puts).toEqual([['a', 'atarashii1']]);
  expect(await hozon(page)).toBe('a');
});

test('誰も入っていない端末でも札が出て、A で入る', async ({ page, context }) => {
  const k = await kura(context);
  await page.goto(link());
  await page.waitForTimeout(500);
  await expect(page.locator('#setPwCard')).toBeVisible();
  await kimeru(page);
  await expect(page.locator('#who')).toHaveText('a@rei.test');
  expect(k.puts).toEqual([['a', 'atarashii1']]);
});

test('札を出した後に別のタブで B が入る＝B のパスワードは変わらない', async ({ page, context }) => {
  const k = await kura(context);
  await page.goto(link());
  await expect(page.locator('#setPwCard')).toBeVisible();
  await page.waitForTimeout(500);
  const p2 = await context.newPage();
  await p2.goto(URL_);
  // 直す前の木は、もう A で入っている＝B で入り直す
  await p2.evaluate(() => localStorage.clear());
  await bDeHairu(p2);
  await kimeru(page);
  await expect.poll(() => k.puts.length).toBe(1);
  expect(k.puts[0][0], '★別の人のパスワードが変わった★').toBe('a');
});

test('リンクの確かめが通信切れ＝B へは送らない', async ({ page, context }) => {
  const k = await kura(context);
  await bDeHairu(page);
  k.user = (sub) => (sub === 'a' ? 'kire' : 200);
  await hiraku(page, link());
  await expect(page.locator('#setPwCard')).toBeVisible();
  await page.waitForTimeout(500);
  await kimeru(page);
  await expect.poll(() => k.puts.length).toBe(1);
  expect(k.puts[0][0], '★別の人のパスワードが変わった★').toBe('a');
  // 決まったが入れなかった＝その事を言って、ログインの札へ
  await expect(page.locator('#loginCard')).toBeVisible();
  await expect(page.locator('#msg')).toHaveText('パスワードを決めました。ログインしてください。');
});

for (const [na, url] of [
  ['期限切れ', URL_ + '#error=access_denied&error_code=otp_expired&error_description=x'],
  ['壊れた券', link({ access_token: 'kowareta' })],
  ['種類の違う券', link({ type: 'magiclink' })],
  ['続きの券が無い', link({ refresh_token: '' })],
]) {
  test('使えないリンク（' + na + '）＝メールを送る札', async ({ page, context }) => {
    const k = await kura(context);
    await bDeHairu(page);
    await hiraku(page, url);
    await expect(page.locator('#sendCard')).toBeVisible();
    await expect(page.locator('#msg2')).toHaveText(KIGEN);
    await page.waitForTimeout(500);
    await expect(page.locator('#sendCard')).toBeVisible();
    expect(k.puts).toEqual([]);
    expect(await hozon(page)).toBe('b');
  });
}

for (const [na, kotae, fuda, ran, ji] of [
  [
    '前と同じ',
    [422, 'same_password'],
    '#setPwCard',
    '#msg3',
    '前と同じパスワードは使えません。別のパスワードを入れてください。',
  ],
  ['弱い', [422, 'weak_password'], '#setPwCard', '#msg3', 'パスワードは6文字以上にしてください'],
  ['401', [401, 'bad_jwt'], '#sendCard', '#msg2', KIGEN],
  ['403', [403, 'session_not_found'], '#sendCard', '#msg2', KIGEN],
  ['500', [500, 'unexpected_failure'], '#setPwCard', '#msg3', TSUNAGARAN],
  ['429', [429, 'over_request_rate_limit'], '#setPwCard', '#msg3', TSUNAGARAN],
  ['通信切れ', 'kire', '#setPwCard', '#msg3', TSUNAGARAN],
  [
    '字の答え',
    'moji',
    '#sendCard',
    '#msg2',
    '保存できませんでした。もう一度メールを送ってください。',
  ],
]) {
  test('送った答えが ' + na, async ({ page, context }) => {
    const k = await kura(context);
    k.put = [kotae];
    await page.goto(link());
    await kimeru(page);
    await expect(page.locator(ran)).toHaveText(ji);
    await expect(page.locator(fuda)).toBeVisible();
    if (fuda === '#setPwCard') await expect(page.locator('#savePwBtn')).toBeEnabled();
  });
}

test('答えが落ちた後：同じ字で「前と同じ」＝通っている／違う字なら通っていない', async ({
  page,
  context,
}) => {
  const k = await kura(context);
  k.put = ['kire', [422, 'same_password']];
  await page.goto(link());
  await kimeru(page, 'atarashii1');
  await expect(page.locator('#msg3')).toHaveText(TSUNAGARAN);
  await kimeru(page, 'betsunoji2');
  await expect(page.locator('#msg3')).toHaveText(/^前と同じパスワードは使えません/);
  await kimeru(page, 'atarashii1');
  await expect(page.locator('#who')).toHaveText('a@rei.test');
  expect(k.puts.map((x) => x[0])).toEqual(['a', 'a', 'a']);
});

test('通った後、入るまでの間に2度押しても送るのは1回', async ({ page, context }) => {
  const k = await kura(context);
  k.user = () => new Promise((r) => setTimeout(() => r(200), 1500));
  await page.goto(link());
  await kimeru(page);
  await expect.poll(() => k.puts.length).toBe(1);
  await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('savePwBtn').click());
  await expect(page.locator('#who')).toHaveText('a@rei.test');
  expect(k.puts.length).toBe(1);
});

test('部品が読めない時はリンクを消さない＝読み直すと札が出る', async ({ page, context }) => {
  const k = await kura(context);
  k.buhin = false;
  await page.goto(link());
  await expect(page.getByText('読み直す')).toBeVisible();
  expect(page.url()).toContain('access_token');
  k.buhin = true;
  await page.getByText('読み直す').click();
  await expect(page.locator('#setPwCard')).toBeVisible();
});
