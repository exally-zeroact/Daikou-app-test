// ============================================================
// ★★売上表＝打った 経費は 保存が 通るまで 消さない・同じ 欄は 順に 送る・出口を 付ける★★ 2027-01-02 T3
//   紙 reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v8_T3a.md・T3b.md「試験」。額・送った 数・行の 字は 手で 書いた
//   ★本物の キーで 打つ★（click→全部 選ぶ→打つ→Tab）。倉庫は 着いた 順に・送った 物だけ 書く（_uriage-mada-kura.js）
//   同じ 場面は 単体 tests/integration/uriage-mada.test.js でも 動かす。ここは 本物の 焦点・窓・見切れ
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./_uriage-mada-kura.js');
const { deta } = require('./_uriage-gamen.js');

const DAME = '保存できませんでした。通信を確認してください。';
const KIRE = '保存できたか分かりません。画面を読み込み直して、入っているか確かめてください';
const PDF = '保存できていない経費があります';
const gyo = (na) => '12/3 1号車 ' + na + '：' + DAME;

const ran = (page, sid, f) =>
  page.locator('#list .yen[data-sid="' + sid + '"][data-f="' + f + '"]');
const rmore = (page, k) => page.locator('#list .rmore[data-key="' + k + '"]');
const hako = (page) => page.locator('#madaErr .mada-ji');
const okuri = async (page) =>
  (await page.evaluate(() => window.__okuri.map((x) => ({ b: x.b })))).map(K.mijikaku);
const okuriKazu = (page, n) =>
  expect.poll(() => page.evaluate(() => window.__okuri.length)).toBe(n);
const kaesu = (page, n, dou) =>
  page.evaluate((a) => window.__okuri[a.n].kaesu(a.dou), { n, dou: dou || 'ok' });
const jidou = (page, v) => page.evaluate((x) => (window.__jidou = x), v);
const souko = (page, sid) =>
  page.evaluate((id) => {
    const g = window.__T.dk_shift_edits.find((x) => x.shift_id === id);
    return g && [g.toll_yen, g.expenses];
  }, sid);
// 一覧の 数字（行ごと：額・経費・棒の 幅）
const suuji = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#list .row')).map((r) => {
      const t = (s) => (r.querySelector(s) ? r.querySelector(s).textContent : '');
      const b = r.querySelector('.rbou');
      return [t('.ramt'), t('.rhiku'), b ? b.style.width : ''];
    })
  );
const keihi = async (page) => (await suuji(page)).map((x) => x[1]);
const akai = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#list .yen'))
      .filter((i) => getComputedStyle(i).borderTopColor === 'rgb(179, 38, 30)')
      .map((i) => i.getAttribute('data-sid') + ' ' + i.getAttribute('data-f'))
  );

async function hiraku(page, o) {
  page.mado = [];
  page.on('dialog', (d) => {
    page.mado.push(d.type());
    d.accept().catch(() => {});
  });
  await page.clock.setFixedTime(new Date(K.IMA));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: K.js(o),
    })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/uriage.html', { waitUntil: 'domcontentloaded' });
  await deta(expect, page);
  await page.click('#motoHyou > summary');
  await rmore(page, 'd1').click();
  await expect(ran(page, 's1', 'toll')).toBeVisible();
}
// 本物の キーで 打つ（離れない）
async function utsu(page, sid, f, v) {
  await ran(page, sid, f).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(v);
}
async function ireru(page, sid, f, v) {
  await utsu(page, sid, f, v);
  await page.keyboard.press('Tab');
}

// ── T3a ──
test('洗車 500 失敗→高速 800 成功＝500・赤い 枠・経費 −800／打ち直すと 送られ −1,300', async ({
  page,
}) => {
  await hiraku(page, { jidou: 'ng' });
  await ireru(page, 's1', 'kwash', '500');
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await jidou(page, 'ok');
  await ireru(page, 's1', 'toll', '800');
  await expect.poll(() => keihi(page)).toEqual(['経費 −800 円', '経費 −300 円', '経費 −1,100 円']);
  await expect(ran(page, 's1', 'kwash')).toHaveValue('500');
  expect(await akai(page)).toEqual(['s1 kwash']);
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await expect(page.locator('#err')).toBeHidden();
  await ireru(page, 's1', 'kwash', '500');
  await expect
    .poll(() => keihi(page))
    .toEqual(['経費 −1,300 円', '経費 −300 円', '経費 −1,600 円']);
  await expect(page.locator('#madaErr')).toBeHidden();
  expect(await akai(page)).toEqual([]);
  expect(await okuri(page)).toEqual([
    ['s1', 'kwash', 500],
    ['s1', 'toll', 800],
    ['s1', 'kwash', 500],
  ]);
});

test('800→900（1本目が 遅い）＝2本目は 後に 出て 倉庫・欄が 900', async ({ page }) => {
  await hiraku(page, { jidou: '' });
  await ireru(page, 's1', 'toll', '800');
  await ireru(page, 's1', 'toll', '900');
  await page.waitForTimeout(300);
  expect(await okuri(page)).toEqual([['s1', 'toll', 800]]);
  await kaesu(page, 0);
  await okuriKazu(page, 2);
  await expect(ran(page, 's1', 'toll')).toHaveValue('900');
  await kaesu(page, 1);
  await expect.poll(async () => (await keihi(page))[0]).toBe('経費 −900 円');
  expect((await souko(page, 's1'))[0]).toBe(900);
  await expect(ran(page, 's1', 'toll')).toHaveValue('900');
});

test('900 が 失敗→800＝送られて 800／800→900→800＝3本とも 送られて 800', async ({ page }) => {
  await hiraku(page, { jidou: '' });
  await ireru(page, 's1', 'toll', '800');
  await kaesu(page, 0);
  await ireru(page, 's1', 'toll', '900');
  await okuriKazu(page, 2);
  await kaesu(page, 1, 'ng');
  await ireru(page, 's1', 'toll', '800');
  await okuriKazu(page, 3);
  await kaesu(page, 2);
  await expect(page.locator('#madaErr')).toBeHidden();
  expect((await souko(page, 's1'))[0]).toBe(800);
  for (const v of ['800', '900', '800']) await ireru(page, 's2', 'toll', v);
  for (const n of [3, 4, 5]) {
    await okuriKazu(page, n + 1);
    await kaesu(page, n);
  }
  expect((await okuri(page)).slice(3)).toEqual([
    ['s2', 'toll', 800],
    ['s2', 'toll', 900],
    ['s2', 'toll', 800],
  ]);
  await expect.poll(async () => (await souko(page, 's2'))[0]).toBe(800);
  await expect(ran(page, 's2', 'toll')).toHaveValue('800');
});

test('返事が 次の 欄に 入って 1字も 打たない 間に 着く→続けて 500＝入って 送られる', async ({
  page,
}) => {
  await hiraku(page, { jidou: '' });
  await utsu(page, 's1', 'kwash', '300');
  await ran(page, 's1', 'kpark').click();
  await okuriKazu(page, 1);
  await kaesu(page, 0);
  await expect.poll(async () => (await keihi(page))[0]).toBe('経費 −300 円');
  await expect(ran(page, 's1', 'kpark')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('500');
  await page.keyboard.press('Enter');
  await okuriKazu(page, 2);
  expect((await okuri(page))[1]).toEqual(['s1', 'kpark', 500]);
});

test('「閉じる」を 押して いる 間に 返事＝閉じる／車の 名前を 打つ 間に 返事＝字が 残る', async ({
  page,
}) => {
  await hiraku(page);
  // 経費の 行が もう 在る 形（0→正 は 行が 1つ 増えて 釦が 下へ 動く）
  await ireru(page, 's1', 'kpark', '100');
  await expect.poll(async () => (await keihi(page))[0]).toBe('経費 −100 円');
  await jidou(page, '');
  await utsu(page, 's1', 'kwash', '300');
  const b = await rmore(page, 'd1').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.evaluate(() => document.activeElement.blur());
  await okuriKazu(page, 2);
  await kaesu(page, 1);
  await expect.poll(async () => (await keihi(page))[0]).toBe('経費 −400 円');
  await page.mouse.up();
  await expect(ran(page, 's1', 'kwash')).toHaveCount(0);
  await rmore(page, 'd1').click();
  await ireru(page, 's1', 'toll', '800');
  const na = page.locator('#list .carname[data-dev="d2"]');
  await na.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('新2号');
  await okuriKazu(page, 3);
  await kaesu(page, 2);
  await expect.poll(async () => (await keihi(page))[0]).toBe('経費 −1,200 円');
  await expect(na).toHaveValue('新2号');
  await expect(na).toBeFocused();
});

test('打ちかけで 月を 替える＝倉庫に 在る・戻ると 500', async ({ page }) => {
  await hiraku(page);
  await utsu(page, 's1', 'kwash', '500');
  await page.click('#prevM');
  await expect(page.locator('#list .totalrow .ramt')).toHaveText('5,000 円');
  expect(await souko(page, 's1')).toEqual([0, { kwash: 500 }]);
  await page.click('#nextM');
  await expect(ran(page, 's1', 'kwash')).toHaveValue('500');
});

test('打ちかけで「もう一度読む」（焦点を 動かさずに 押す）＝倉庫に 在る・欄も 500', async ({
  page,
}) => {
  await hiraku(page);
  // 読めない 物が 在る 帯を 出す（押すと load を 直に 呼ぶ）
  await page.evaluate(() => {
    const moto = window.DKSession.softList;
    window.DKSession.softList = (s, p, st) => {
      if (String(p).indexOf('dk_device_labels') !== 0) return moto(s, p, st);
      window.DKSession.softList = moto;
      st.tried++;
      st.failed++;
      return Promise.resolve([]);
    };
  });
  await page.click('#prevM');
  await expect(page.locator('#dkUnknownBarBtn')).toBeVisible();
  await expect(ran(page, 'n1', 'kwash')).toBeVisible(); // 開いた 札は 月を 替えても 開いた まま
  await utsu(page, 'n1', 'kwash', '500');
  await page.evaluate(() => document.getElementById('dkUnknownBarBtn').click());
  await expect.poll(() => souko(page, 'n1')).toEqual([0, { kwash: 500 }]);
  await expect(ran(page, 'n1', 'kwash')).toHaveValue('500');
});

test('返事が 20秒 来ない＝字と 釦・押すと 頁が 読み直り 倉庫の 額・確かめの 窓は 出ない', async ({
  page,
}) => {
  await hiraku(page, { jidou: '' });
  await page.evaluate(() => (window.__DK_HOZON_MATSU_MS = 1000));
  await ireru(page, 's1', 'kwash', '500');
  await page.click('#prevM'); // 一覧は 読み込み中の まま
  await expect(hako(page)).toHaveText([KIRE]);
  await expect(page.locator('#msg')).toHaveText('読み込み中…');
  await page.evaluate(() => (window.__mae = 1));
  await page.locator('#madaErr .mada-kire button').click();
  await page.waitForFunction(() => !window.__mae);
  await deta(expect, page);
  expect(page.mado).toEqual([]);
  await page.click('#motoHyou > summary');
  await rmore(page, 'd1').click();
  await expect(ran(page, 's1', 'kwash')).toHaveValue('0'); // 倉庫には 入って いない
});

test('返事なし＋別の 欄の 失敗＝1回目は「ほかの…1件も消えます」・2回目で 読み直る', async ({
  page,
}) => {
  await hiraku(page, { jidou: '' });
  await page.evaluate(() => {
    window.__DK_HOZON_MATSU_MS = 1000;
    window.__mae = 1;
  });
  await ireru(page, 's1', 'kwash', '500');
  await ireru(page, 's1', 'toll', '800');
  await okuriKazu(page, 2);
  await kaesu(page, 1, 'ng');
  await expect(hako(page)).toHaveText([KIRE, gyo('高速')]);
  const b = page.locator('#madaErr .mada-kire button');
  await b.click();
  await expect(hako(page).first()).toHaveText('ほかの保存していない1件も消えます');
  expect(await page.evaluate(() => window.__mae)).toBe(1);
  await expect(b).toBeEnabled();
  await b.click();
  await page.waitForFunction(() => !window.__mae);
  await deta(expect, page);
  expect(page.mado).toEqual([]);
});

test('返事なし→遅れて 返事＝字が 消え 待って いた 読みが 終わる', async ({ page }) => {
  await hiraku(page, { jidou: '' });
  await page.evaluate(() => (window.__DK_HOZON_MATSU_MS = 1000));
  await ireru(page, 's1', 'kwash', '500');
  await page.click('#prevM');
  await expect(hako(page)).toHaveText([KIRE]);
  await kaesu(page, 0);
  await expect(page.locator('#madaErr')).toBeHidden();
  await expect(page.locator('#list .totalrow .ramt')).toHaveText('5,000 円');
});

test('差し替えた 数字＝読み直して 描いた 数字（全部の 行・棒・合計・0↔正）', async ({ page }) => {
  await hiraku(page);
  for (const [v, k] of [
    ['1200', ['経費 −1,200 円', '経費 −300 円', '経費 −1,500 円']],
    ['0', ['', '経費 −300 円', '経費 −300 円']],
  ]) {
    await ireru(page, 's2', 'toll', v);
    await expect.poll(() => keihi(page)).toEqual(k);
    const a = await suuji(page);
    await page.click('#prevM');
    await expect(page.locator('#list .totalrow .ramt')).toHaveText('5,000 円');
    await page.click('#nextM');
    await expect(ran(page, 's2', 'toll')).toHaveValue(v);
    expect(await suuji(page)).toEqual(a);
  }
});

// ── T3b ──
test('倉庫には 届いて 返事だけ 失敗→✕＝欄は 倉庫の 額 500', async ({ page }) => {
  await hiraku(page, { jidou: 'todoita' });
  await ireru(page, 's1', 'kwash', '500');
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await page.locator('#madaErr .mada-kesu').click();
  await expect(page.locator('#madaErr')).toBeHidden();
  await expect(ran(page, 's1', 'kwash')).toHaveValue('500');
  await expect.poll(async () => (await keihi(page))[0]).toBe('経費 −500 円');
});

test('✕＝元の 額・行と 枠が 消える・送った 数は 増えない・PDF が 作れる・帯で 移れる', async ({
  page,
}) => {
  await hiraku(page, { jidou: 'ng' });
  await ireru(page, 's1', 'toll', '900');
  await page.locator('#madaErr .mada-kesu').click();
  await expect(page.locator('#madaErr')).toBeHidden();
  await expect(ran(page, 's1', 'toll')).toHaveValue('0');
  expect(await akai(page)).toEqual([]);
  await okuriKazu(page, 1);
  await page.evaluate(() => {
    window.KamiPdf.dasu = () => {
      window.__dashita = 1;
      return Promise.resolve({ mai: 1, missing: [] });
    };
  });
  await page.click('#kamiPdf');
  await page.waitForFunction(() => window.__dashita === 1);
  await page.locator('[data-dkgo="shukei.html"]').click();
  await page.waitForURL(/shukei\.html/);
  expect(page.mado).toEqual([]);
});

test('止めた 会社（何度でも 失敗）＝「保存せずに移る」で 出られ 確かめの 窓は 出ない', async ({
  page,
}) => {
  await hiraku(page, { jidou: 'ng' });
  await ireru(page, 's1', 'toll', '900');
  await ireru(page, 's1', 'toll', '900');
  await okuriKazu(page, 2);
  await page.locator('[data-dkgo="shukei.html"]').click();
  await expect(page.locator('#dkUtsuruMsg')).toContainText('画面を 移りませんでした');
  await expect(hako(page)).toHaveText([gyo('高速')]);
  await page.locator('.dk-suteru').click();
  await page.waitForURL(/shukei\.html/);
  expect(page.mado).toEqual([]);
});

test('失敗 4つ＝3行と「ほか1件」・1つ ✕ で 4つ目が 出る', async ({ page }) => {
  await hiraku(page, { jidou: 'ng' });
  for (const [f, v] of [
    ['toll', '100'],
    ['bridge', '200'],
    ['kwash', '300'],
    ['kpark', '400'],
  ])
    await ireru(page, 's1', f, v);
  await expect(hako(page)).toHaveText([gyo('高速'), gyo('橋'), gyo('洗車'), 'ほか1件']);
  await page.locator('#madaErr .mada-kesu').first().click();
  await expect(hako(page)).toHaveText([gyo('橋'), gyo('洗車'), gyo('駐車')]);
  await expect(ran(page, 's1', 'kpark')).toHaveValue('400');
});

test('畳んだまま［PDF］＝作らず 両方の 字・返事の 後に 押すと 出来た 紙に 500 が 在る', async ({
  page,
}) => {
  await hiraku(page, { jidou: 'ng' });
  await ireru(page, 's1', 'kwash', '500');
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await page.click('#motoHyou > summary'); // 畳む
  await expect(page.locator('#list')).toBeHidden();
  await page.evaluate(() => {
    window.__dashita = [];
    window.KamiPdf.dasu = () => {
      window.__dashita.push(window.__uriageKane.hi[3].keihi);
      return Promise.resolve({ mai: 1, missing: [] });
    };
  });
  await page.click('#kamiPdf');
  await expect(page.locator('#kamiMsg')).toHaveText(PDF);
  await expect(page.locator('#madaErr')).toBeVisible();
  expect(await page.evaluate(() => window.__dashita)).toEqual([]);
  await page.click('#motoHyou > summary');
  await jidou(page, 'ok');
  await ireru(page, 's1', 'kwash', '500');
  await expect(page.locator('#kamiMsg')).toHaveText('');
  await page.click('#kamiPdf');
  await expect.poll(() => page.evaluate(() => window.__dashita)).toEqual([500]);
});

test('返事が 来ないまま 帯で 移る＝10秒より 前に 字と「保存せずに移る」・押すと 移る', async ({
  page,
}) => {
  await hiraku(page, { jidou: '' });
  await ireru(page, 's1', 'kwash', '500');
  const t = Date.now();
  await page.locator('[data-dkgo="shukei.html"]').click();
  await expect(page.locator('.dk-suteru')).toBeVisible({ timeout: 9900 });
  expect(Date.now() - t).toBeLessThan(10000);
  await expect(page.locator('#dkUtsuruMsg')).toContainText(KIRE);
  await page.locator('.dk-suteru').click();
  await page.waitForURL(/shukei\.html/);
  expect(page.mado).toEqual([]);
});

test('帯を 押して 待つ 間に 別の 欄へ 800→前の 返事＝移らず 800 が 残る', async ({ page }) => {
  await hiraku(page, { jidou: '' });
  await ireru(page, 's1', 'kwash', '500');
  await page.locator('[data-dkgo="shukei.html"]').click();
  await utsu(page, 's1', 'toll', '800');
  await kaesu(page, 0);
  await expect(page.locator('.dk-suteru')).toBeVisible();
  expect(page.url()).toContain('uriage.html');
  await expect(ran(page, 's1', 'toll')).toHaveValue('800');
});

test('帯を 押して 待つ 間に 前の 保存が 失敗＝移らず 行が 出る', async ({ page }) => {
  await hiraku(page, { jidou: '' });
  await ireru(page, 's1', 'kwash', '500');
  await page.locator('[data-dkgo="shukei.html"]').click();
  await page.waitForTimeout(200);
  await kaesu(page, 0, 'ng');
  await expect(page.locator('.dk-suteru')).toBeVisible();
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  expect(page.url()).toContain('uriage.html');
});

test('打って すぐ 帯で 移る＝500 が 倉庫に 在る', async ({ page }) => {
  await hiraku(page);
  await utsu(page, 's1', 'kwash', '500');
  await page.locator('[data-dkgo="shukei.html"]').click();
  await page.waitForURL(/shukei\.html/);
  const g = await page.evaluate(() => JSON.parse(window.sessionStorage.getItem('__kuraEdits')));
  expect(g.find((x) => x.shift_id === 's1').expenses).toEqual({ kwash: 500 });
  expect(page.mado).toEqual([]);
});

// 戻って 来る（新しい 版＝HEAD の ETag が 違う）
async function atarashiiHan(page) {
  let han = '"a"';
  await page.route('**/uriage.html', (r) =>
    r.request().method() === 'HEAD'
      ? r.fulfill({ status: 200, headers: { ETag: han } })
      : r.fallback()
  );
  return async () => {
    han = '"b"';
    await page.evaluate(() => {
      document.activeElement.blur();
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(700);
  };
}
test('失敗が 残るまま 新しい 版で 戻る＝読み直さず 字と 行が 残る→通った 後に 戻ると 読み直る', async ({
  page,
}) => {
  const modoru = await atarashiiHan(page);
  await hiraku(page, { jidou: 'ng' });
  await ireru(page, 's1', 'kwash', '500');
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await page.evaluate(() => (window.__mae = 1));
  await modoru();
  expect(await page.evaluate(() => window.__mae)).toBe(1);
  await expect(ran(page, 's1', 'kwash')).toHaveValue('500');
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await jidou(page, 'ok');
  await ireru(page, 's1', 'kwash', '500');
  await expect(page.locator('#madaErr')).toBeHidden();
  await modoru();
  await page.waitForFunction(() => !window.__mae);
  expect(page.mado).toEqual([]);
});
test('口（DKMadaAru）の 無い 画面＝今まで 通り 読み直る', async ({ page }) => {
  const modoru = await atarashiiHan(page);
  await hiraku(page);
  await page.evaluate(() => {
    window.DKMadaAru = undefined;
    window.__mae = 1;
  });
  await modoru();
  await page.waitForFunction(() => !window.__mae);
});

test('ブラウザで 閉じる・戻る＝まだの字が 在れば 確かめの 窓', async ({ page }) => {
  await hiraku(page, { jidou: 'ng' });
  await ireru(page, 's1', 'kwash', '500');
  await expect(hako(page)).toHaveText([gyo('洗車')]);
  await page.reload();
  expect(page.mado).toEqual(['beforeunload']);
});

// 箱・✕・欄が 重ならない・切れない
for (const [w, h] of [
  [280, 653],
  [320, 568],
  [360, 740],
  [375, 667],
  [390, 844],
  [412, 915],
  [440, 956],
  [844, 390],
  [568, 320],
])
  test(`${w}×${h}：箱・✕・打って いる 欄が 重ならない・切れない`, async ({ page }) => {
    await hiraku(page, { jidou: '' });
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => (window.__DK_HOZON_MATSU_MS = 1000));
    // 高速＝返事なし・洗車＝失敗・駐車＝読めない 字
    await ireru(page, 's1', 'toll', '100');
    await ireru(page, 's1', 'kwash', '300');
    await okuriKazu(page, 2);
    await kaesu(page, 1, 'ng');
    await ireru(page, 's1', 'kpark', '1-2');
    await expect(page.locator('#madaErr .mada-kire')).toBeVisible();
    await expect(hako(page)).toHaveCount(3);
    await ran(page, 's2', 'kpark').focus();
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => {
      const cw = document.documentElement.clientWidth;
      const b = (e) => e.getBoundingClientRect();
      const hako = document.getElementById('madaErr');
      const H = b(hako);
      const warui = [];
      const kasanaru = (x, y) =>
        x.left < y.right - 0.5 &&
        y.left < x.right - 0.5 &&
        x.top < y.bottom - 0.5 &&
        y.top < x.bottom - 0.5;
      if (document.documentElement.scrollWidth > cw) warui.push('横に 出た');
      const naka = Array.from(hako.querySelectorAll('.mada-ji, button'));
      naka.forEach((e, n) => {
        const x = b(e);
        if (x.left < H.left || x.right > H.right + 0.5 || x.bottom > H.bottom + 0.5)
          warui.push('箱の 外 ' + e.textContent);
        // ✕ は 押す 所を 横へ 5px 広げて いる（::after）＝字だけ 見る
        if (e.className === 'mada-ji' && e.scrollWidth > e.clientWidth + 1)
          warui.push('字が 切れた ' + e.textContent);
        naka.slice(n + 1).forEach((f) => {
          if (kasanaru(x, b(f))) warui.push('重なり ' + e.textContent + '｜' + f.textContent);
        });
      });
      const foot = document.querySelector('.dk-foot');
      if (foot && foot.offsetHeight && kasanaru(H, b(foot))) warui.push('下の 帯と 重なり');
      if (kasanaru(H, b(document.activeElement))) warui.push('打って いる 欄を 覆った');
      return { warui, ran: document.activeElement.getAttribute('data-f') };
    });
    expect(r).toEqual({ warui: [], ran: 'kpark' });
  });
