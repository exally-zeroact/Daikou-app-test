// ============================================================
// ★★見張り：手当・控除は 1回 打てば 1行（2度押し・返事が 切れた 後の 押し直し）★★ 2027-01-01 J10t
//
//   前：「足す」を 2度 押す／返事が 切れて もう一度 押す ⇒ 2行 入り 給料が 二重に 動いた
//   今：打ちかけ 1件に 番号（adj_id）を 1つ 付け、同じ 番号は 同じ 中身で 送る ⇒ 倉庫は 1行
//
//   ★偽の 倉庫★ adj_id で 重ねるのは Prefer が merge-duplicates の 時だけ（無ければ 409・番号が 無ければ 新しい 行）
//     送りは 全部 溜めて 試験が 返す：ireru＝倉庫に 入れる／kaesu＝返事（ok・net＝切れた・500・400・401）
//   ★額は 手計算★ 太郎 8/1〜8/10＝保証 1,000円×（9＋9.5）＝18,500 円（kyuryo-hitori-gamen と 同じ 材料）
//
//   ★★わざと壊して 赤に なるのを 見た（2027-01-01 実測・chromium・js/kyuryo.js）★★
//     前の js/kyuryo.js の まま ⇒ 30本中 29本 赤
//     番号を 送らない／待つ 間の 止め（okuri）を 外す／種類・日付を 戻さない ⇒ ① 赤・釦を 押せる まま ⇒ ② 赤
//     Prefer を 送らない／押す 度に 新しい 番号／閉じない／訳を 出さない／描き直しで 閉じを 忘れる・開き直さない ⇒ ③ 赤
//     一覧に 出ても 捨てない・待つ 間は 捨てない／古い 失敗が 触る／鍵に 期が 無い ⇒ ④ 赤・切れた 後の 4xx で 開ける ⇒ ⑤ 赤
//     400 の 後も 同じ 番号 ⇒ ⑥ 赤・古い ok が 新しい 打ちかけを 消す ⇒ ⑧ 赤・期が 無い 時の 守りを 外す ⇒ ⑯ 赤
//     入った 後の 転びまで 捕まえる ⇒ ⑰ 赤・入った 後も 打ちかけを 残す ⇒ ⑲ 赤
// ============================================================
const { test, expect } = require('@playwright/test');
const { openKyuryo } = require('./kyuryo-harness');

test.use({ timezoneId: 'Asia/Tokyo' });
const IMA = new Date('2026-08-05T12:00:00+09:00');
const TARO = 'ec8d275b-38c0-4d9f-b471-eeb10226a6a9';
const JIRO = '46a60d53-02b7-47ef-829e-6fd03cee1a31';
const FUMEI = '保存できたか分かりません。もう一度「足す」を押してください（2回分にはなりません）';
const SHIPPAI = '手当・控除を保存できませんでした。';
const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// ── 開く・押す ──
async function hiraku(page, o) {
  const err = [];
  page.on('pageerror', (e) => err.push(String(e.message || e)));
  if (o && o.uuidNashi)
    await page.addInitScript(() => {
      Object.defineProperty(window.crypto, 'randomUUID', { value: undefined, configurable: true });
    });
  await page.setViewportSize({ width: 1280, height: 900 });
  await openKyuryo(page, null, { ima: IMA });
  await page.evaluate(() => {
    const S = window.DKSession;
    const rest = S.rest;
    const soft = S.softList;
    const K = (window.__K = { rows: [], okuri: [], yomenai: false, tomeru: false, matte: [] });
    const atta = (p) => String(p).startsWith('dk_pay_adjustments');
    const q = (p, k) =>
      new URLSearchParams(String(p).split('?')[1] || '').getAll(k).map(decodeURIComponent);
    S.rest = function (s, p, o) {
      if (!atta(p) || !o || !o.method) return rest.apply(this, arguments);
      if (o.method === 'DELETE') {
        const id = q(p, 'adj_id')[0].replace('eq.', '');
        K.rows = K.rows.filter((r) => r.adj_id !== id);
        return Promise.resolve({ ok: true, status: 204, text: () => Promise.resolve('') });
      }
      return new Promise((ok, ng) => {
        K.okuri.push({
          body: o.body,
          kasane:
            q(p, 'on_conflict')[0] === 'adj_id' &&
            /merge-duplicates/.test((o.headers || {}).Prefer || ''),
          ok,
          ng,
          ireta: 0,
        });
      });
    };
    K.ireru = (i) => {
      const x = K.okuri[i];
      if (x.ireta) return x.ireta;
      const b = JSON.parse(x.body);
      const aru = b.adj_id && K.rows.findIndex((r) => r.adj_id === b.adj_id);
      if (b.adj_id && aru >= 0) {
        if (!x.kasane) return (x.ireta = 409);
        K.rows[aru] = b;
      } else K.rows.push(Object.assign({ adj_id: 'nashi-' + i }, b));
      return (x.ireta = 201);
    };
    K.kaesu = (i, dou) => {
      const x = K.okuri[i];
      if (dou === 'net') return x.ng(new TypeError('Failed to fetch'));
      const st = dou === 'ok' ? K.ireru(i) : dou;
      x.ok({
        ok: st < 300,
        status: st,
        text: () => Promise.resolve(''),
        json: () => Promise.resolve([]),
      });
    };
    S.softList = function (s, p, st) {
      if (!atta(p)) return soft.apply(this, arguments);
      if (st) st.tried++;
      const han = q(p, 'work_date');
      const yomu = () => {
        if (K.yomenai) {
          if (st) st.failed++;
          return [];
        }
        return K.rows.filter((r) =>
          han.every((h) =>
            h.startsWith('gte.') ? r.work_date >= h.slice(4) : r.work_date <= h.slice(4)
          )
        );
      };
      if (!K.tomeru) return Promise.resolve(yomu());
      return new Promise((ok) => K.matte.push(() => ok(yomu())));
    };
  });
  return err;
}
const ita = (page, eid) => page.locator('[data-adj-panel="' + (eid || TARO) + '"]');
const ran = (page, k, eid) => ita(page, eid).locator('[data-adj-f="' + k + '"]');
const akeru = (page, eid) => page.click('[data-meisai-adj="' + (eid || TARO) + '"]');
const osu = (page, eid) => page.click('[data-adj-add="' + (eid || TARO) + '"]');
const KARI = { date: '2026-08-02', kind: 'koujo', label: '前借り', yen: '3000' };
async function utsu(page, o, eid) {
  const v = Object.assign({}, KARI, o);
  await ran(page, 'date', eid).fill(v.date);
  await ran(page, 'kind', eid).selectOption(v.kind);
  await ran(page, 'label', eid).fill(v.label);
  await ran(page, 'yen', eid).fill(v.yen);
}
const atai = (page, eid) =>
  ita(page, eid).evaluate((p) =>
    ['date', 'kind', 'label', 'yen'].map((k) => p.querySelector('[data-adj-f="' + k + '"]').value)
  );
const ATAI = ['2026-08-02', 'koujo', '前借り', '3000'];
const KARA = ['2026-08-01', 'teate', '', ''];
const ireru = (page, i) => page.evaluate((n) => void window.__K.ireru(n), i);
const kaesu = async (page, i, dou) => {
  await page.evaluate(([n, d]) => window.__K.kaesu(n, d), [i, dou]);
  await page.waitForTimeout(60);
};
const okuri = (page) => page.evaluate(() => window.__K.okuri.map((x) => JSON.parse(x.body)));
const kenmei = (page) => page.evaluate(() => window.__K.rows.length);
const err1 = (page) => page.evaluate(() => document.getElementById('err').textContent || '');
// 一覧の 読み直しが 終わるまで
const ochitsuku = (page) => page.waitForTimeout(250);
async function hito(page, eid) {
  await page.selectOption('#hitoSel', eid);
  await ochitsuku(page);
}
async function tsuki(page, b) {
  await page.click(b);
  await ochitsuku(page);
}
// ほかの 人の 行を ✕ で 消す（＝一覧を 読み直す）
async function hokaKesu(page) {
  await page.evaluate(
    ([e]) =>
      window.__K.rows.push({
        adj_id: 'hoka',
        employee_id: e,
        work_date: '2026-08-02',
        kind: 'teate',
        label: 'ほか',
        yen: 100,
      }),
    [JIRO]
  );
  // 釦は 一覧を 読むまで 無い ⇒ 同じ 形の 釦を 置いて 押す（adjKesu は 本物）
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.setAttribute('data-adj-del', 'hoka');
    document.body.appendChild(b);
    b.click();
    b.remove();
  });
  await ochitsuku(page);
}
async function kagi(page, tojita, eid) {
  for (const k of ['date', 'kind', 'label', 'yen'])
    await expect(ran(page, k, eid), k + ' の 欄')[tojita ? 'toBeDisabled' : 'toBeEnabled']();
}
// 終わりの 数え：行の 数・太郎の 額・同じ 番号は 同じ 中身・落ちて いない
//   額は「全員に 渡す 給料」で 見る＝太郎＋次郎 7,000（7時間）＋三郎 11,400（9.5時間×本人の 保証 1,200）＋次郎の 手当（hoka）
//   太郎だけの 額（.kami-ue-gaku）は 1人の 画面が 在る 木だけ（本番には まだ 無い・2027-01-01）
async function owari(page, err, gyou, gaku, hoka) {
  await ochitsuku(page);
  expect(await kenmei(page), '★倉庫の 行の 数★').toBe(gyou);
  const kazu = (s) => Number(String(s).replace(/[^0-9-]/g, ''));
  const zen = await page.locator('#haraiGaku').textContent();
  expect(kazu(zen), '★全員に 渡す 額★').toBe(kazu(gaku) + 7000 + 11400 + (hoka || 0));
  const g = await ita(page).evaluate((p) => {
    const e = p.closest('.slip').querySelector('.kami-ue-gaku');
    return e && e.textContent.replace(/\s+/g, ' ').trim();
  });
  if (g !== null) expect(g, '★太郎の 額★').toBe(gaku);
  const na = {};
  (await okuri(page)).forEach((b) => {
    expect(b.adj_id, '★番号を 送っていない★').toMatch(V4);
    const ji = JSON.stringify(b);
    expect(na[b.adj_id] || ji, '★同じ 番号で 違う 中身★').toBe(ji);
    na[b.adj_id] = ji;
  });
  expect(err, '★画面が 落ちた★').toEqual([]);
}
async function hajime(page, o) {
  const err = await hiraku(page, o);
  await akeru(page);
  await utsu(page);
  await osu(page);
  return err;
}

// ── 1行 ──
test('① 続けて 2度 押しても 送りは 1つ・待つ 間は 閉じて 字は 見える', async ({ page }) => {
  const err = await hiraku(page);
  await akeru(page);
  await utsu(page);
  await page.evaluate((e) => {
    const b = () => document.querySelector('[data-adj-add="' + e + '"]');
    b().click();
    b().disabled = false; // 釦の 止めを 外しても 動きの 側で 止まる
    b().click();
  }, TARO);
  expect((await okuri(page)).length).toBe(1);
  expect((await okuri(page))[0]).toMatchObject({
    employee_id: TARO,
    work_date: '2026-08-02',
    kind: 'koujo',
    label: '前借り',
    yen: 3000,
  });
  await kagi(page, true);
  expect(await atai(page)).toEqual(ATAI);
  await kaesu(page, 0, 'ok');
  await ochitsuku(page);
  await expect(ita(page)).toBeHidden();
  await akeru(page);
  await kagi(page, false);
  expect(await atai(page)).toEqual(KARA);
  await owari(page, err, 1, '15,500 円');
});

test('② 待つ 間に 人を 替えて 戻っても 釦は 止まった まま＝1行', async ({ page }) => {
  const err = await hajime(page);
  await expect(page.locator('[data-adj-add="' + TARO + '"]')).toBeDisabled();
  await hito(page, JIRO);
  await hito(page, TARO);
  await akeru(page); // 閉じる
  await akeru(page); // 手で 開く
  await expect(page.locator('[data-adj-add="' + TARO + '"]')).toBeDisabled();
  await kagi(page, true);
  expect(await atai(page)).toEqual(ATAI);
  await kaesu(page, 0, 'ok');
  expect((await okuri(page)).length).toBe(1);
  await owari(page, err, 1, '15,500 円');
});

// 入った のに 返事が 切れた
for (const [na, suru] of [
  ['同じ 画面', async () => {}],
  [
    '人を 替えて 戻る',
    async (page) => {
      await hito(page, JIRO);
      await hito(page, TARO);
    },
  ],
])
  test('③ 入ったのに 切れた（' + na + '）⇒ 閉じて 訳を 出す・押し直して 1行', async ({ page }) => {
    const err = await hajime(page);
    await ireru(page, 0);
    await kaesu(page, 0, 'net');
    expect(await err1(page)).toContain(SHIPPAI);
    await suru(page);
    await kagi(page, true);
    await expect(ita(page)).toContainText(FUMEI);
    expect(await atai(page)).toEqual(ATAI);
    await osu(page);
    await expect(ita(page)).not.toContainText(FUMEI); // 送り直して いる 間は 出さない
    await kaesu(page, 1, 'ok');
    expect(await err1(page)).toBe('');
    await owari(page, err, 1, '15,500 円');
  });

const tsukiOufuku = async (page) => {
  await tsuki(page, '#prevM');
  await expect(ita(page)).toBeHidden(); // 別の 月に 打った 字は 出ない
  await tsuki(page, '#nextM');
};
for (const [na, yomu] of [
  ['ほかの 行の ✕', hokaKesu],
  ['月を 替えて 戻る', tsukiOufuku],
])
  for (const mae of [true, false])
    test(
      '④ 入ったのに 切れた・' +
        na +
        'が ' +
        (mae ? '前' : '後') +
        ' ⇒ 一覧に 出て 打ちかけは 消える',
      async ({ page }) => {
        const err = await hajime(page);
        await ireru(page, 0);
        if (!mae) await kaesu(page, 0, 'net');
        await yomu(page);
        if (mae) {
          await kaesu(page, 0, 'net');
          expect(await err1(page), '★入った 物を 失敗と 言った★').toBe('');
        }
        await expect(ita(page)).toBeHidden();
        await akeru(page);
        await expect(ita(page)).toContainText('前借り');
        await kagi(page, false);
        expect(await atai(page)).toEqual(KARA);
        expect((await okuri(page)).length).toBe(1);
        await owari(page, err, 1, '15,500 円');
      }
    );

// 入って いない のに 切れた・500・切れた 後の 401
for (const [na, dou] of [
  ['切れた', ['net']],
  ['500', [500]],
  ['切れた 後に 401', ['net', 401]],
])
  test('⑤ 入って いない・' + na + ' ⇒ 読み直しても 閉じた まま・押して 1行', async ({ page }) => {
    const err = await hajime(page);
    for (let i = 0; i < dou.length; i++) {
      if (i) await osu(page);
      await kaesu(page, i, dou[i]);
    }
    const miru = async () => {
      await kagi(page, true);
      await expect(ita(page)).toContainText(FUMEI);
      expect(await atai(page)).toEqual(ATAI);
    };
    await miru();
    await hito(page, JIRO);
    await hito(page, TARO);
    await miru();
    await hokaKesu(page);
    await miru();
    await tsukiOufuku(page);
    await miru();
    await osu(page);
    await kaesu(page, dou.length, 'ok');
    await owari(page, err, 1, '15,500 円');
  });

test('⑥ 400 だけ ⇒ 直せる・番号は 新しい・直した 中身で 1行', async ({ page }) => {
  const err = await hajime(page);
  await kaesu(page, 0, 400);
  expect(await err1(page)).toContain(SHIPPAI);
  await kagi(page, false);
  await expect(ita(page)).not.toContainText(FUMEI);
  expect(await atai(page)).toEqual(ATAI);
  await ran(page, 'yen').fill('4000');
  await osu(page);
  const b = await okuri(page);
  expect(b[1].yen).toBe(4000);
  expect(b[1].adj_id).not.toBe(b[0].adj_id);
  await kaesu(page, 1, 'ok');
  await owari(page, err, 1, '14,500 円');
});

// ── 消した 行が 戻らない（v6 の 止め）──
for (const mae of [true, false])
  test(
    '⑦ 待つ 間に 一覧に 出た 行を ✕（切れる ' +
      (mae ? '前' : '後') +
      '）⇒ 0行・閉じ も 赤字も 無い',
    async ({ page }) => {
      const err = await hajime(page);
      await ireru(page, 0);
      await hokaKesu(page);
      if (!mae) await kaesu(page, 0, 'net');
      await akeru(page);
      await ita(page).locator('[data-adj-del]').click();
      await ochitsuku(page);
      if (mae) await kaesu(page, 0, 'net');
      await akeru(page);
      await kagi(page, false);
      await expect(ita(page)).not.toContainText(FUMEI);
      expect(await err1(page)).toBe('');
      expect(await atai(page)).toEqual(KARA);
      await owari(page, err, 0, '18,500 円');
    }
  );

for (const dou of ['ok', 'net'])
  test(
    '⑧ 一覧に 出た 後 新しく 打つ → 前の 返事（' + dou + '）⇒ 新しい 字は 触らない',
    async ({ page }) => {
      const err = await hajime(page);
      await ireru(page, 0);
      await hokaKesu(page);
      await akeru(page);
      await utsu(page, { kind: 'teate', label: 'ガソリン代', yen: '500' });
      await kaesu(page, 0, dou);
      await ochitsuku(page);
      await kagi(page, false);
      expect(await atai(page)).toEqual(['2026-08-02', 'teate', 'ガソリン代', '500']);
      expect(await err1(page)).toBe('');
      await owari(page, err, 1, '15,500 円');
    }
  );

test('⑨ 前借り 10,000 が 切れて 一覧に 出た 後 ガソリン代 3,000 ⇒ 2行・どちらも 正しい', async ({
  page,
}) => {
  const err = await hiraku(page);
  await akeru(page);
  await utsu(page, { yen: '10000' });
  await osu(page);
  await ireru(page, 0);
  await kaesu(page, 0, 'net');
  await hokaKesu(page);
  await expect(ita(page)).toBeHidden();
  await akeru(page);
  expect(await atai(page)).toEqual(KARA);
  await utsu(page, { kind: 'teate', label: 'ガソリン代' });
  await osu(page);
  await kaesu(page, 1, 'ok');
  await ochitsuku(page);
  await akeru(page);
  await expect(ita(page)).toContainText('前借り　10,000 円');
  await expect(ita(page)).toContainText('ガソリン代　3,000 円');
  await owari(page, err, 2, '11,500 円');
});

test('⑩ わざと 同じ 物を 2つ ⇒ 2行・番号は 2つ', async ({ page }) => {
  const err = await hajime(page);
  await kaesu(page, 0, 'ok');
  await ochitsuku(page);
  await akeru(page);
  await utsu(page);
  await osu(page);
  await kaesu(page, 1, 'ok');
  const b = await okuri(page);
  expect(b[1].adj_id).not.toBe(b[0].adj_id);
  await owari(page, err, 2, '12,500 円');
});

// ── ほかの 人・描き直し ──
test('⑪ 次郎に 打ちかけ → 太郎の 足す・✕ でも 次郎の 字は 残る・待つ 間も 次郎は 足せる', async ({
  page,
}) => {
  const err = await hiraku(page);
  const JI = ['2026-08-01', 'teate', '待機', '700'];
  await akeru(page, JIRO);
  await utsu(page, { date: JI[0], kind: JI[1], label: JI[2], yen: JI[3] }, JIRO);
  await akeru(page);
  await utsu(page);
  await expect(ita(page, JIRO)).toBeVisible();
  await osu(page);
  expect(await atai(page, JIRO)).toEqual(JI);
  await kaesu(page, 0, 'ok');
  await ochitsuku(page);
  await expect(ita(page, JIRO)).toBeVisible();
  expect(await atai(page, JIRO)).toEqual(JI);
  await akeru(page);
  await ita(page).locator('[data-adj-del]').click();
  await ochitsuku(page);
  expect(await atai(page, JIRO)).toEqual(JI);
  expect((await okuri(page)).length, '★打ちかけを 送った★').toBe(1);
  await owari(page, err, 0, '18,500 円');
  await akeru(page);
  await utsu(page);
  await osu(page);
  await osu(page, JIRO);
  await kaesu(page, 2, 'ok');
  await kagi(page, true);
  await kaesu(page, 1, 'ok');
  const b = await okuri(page);
  expect(b[2]).toMatchObject({ employee_id: JIRO, label: '待機', yen: 700 });
  await owari(page, err, 2, '15,500 円', 700);
});

test('⑫ 人・札・幅を 替えても 4つの 字が 戻る・閉じて 開いても 残る・額には 入らない', async ({
  page,
}) => {
  const err = await hiraku(page);
  await akeru(page);
  await utsu(page);
  await hito(page, JIRO);
  await hito(page, TARO);
  expect(await atai(page)).toEqual(ATAI);
  await page.click('[data-tab="emp"]');
  await page.click('[data-tab="slip"]');
  await ochitsuku(page);
  expect(await atai(page)).toEqual(ATAI);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await expect(ita(page)).toBeVisible();
  expect(await atai(page)).toEqual(ATAI);
  await akeru(page);
  await expect(ita(page)).toBeHidden();
  await akeru(page);
  expect(await atai(page)).toEqual(ATAI);
  await kagi(page, false);
  expect((await okuri(page)).length).toBe(0);
  await owari(page, err, 0, '18,500 円');
});

test('⑬ 打つ 間は 描き直さない（同じ 欄の まま・字の 位置も）', async ({ page }) => {
  const err = await hiraku(page);
  await akeru(page);
  await ran(page, 'label').evaluate((e) => (e.__onaji = 1));
  await ran(page, 'label').click();
  await page.keyboard.type('あいう');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('え');
  expect(
    await ran(page, 'label').evaluate((e) => [
      e.__onaji,
      e === document.activeElement,
      e.value,
      e.selectionStart,
    ])
  ).toEqual([1, true, 'あいえう', 3]);
  await owari(page, err, 0, '18,500 円');
});

test('⑭ 読み込み中・読めない ⇒ 欄を 出さない・読めたら 字が 戻る', async ({ page }) => {
  const err = await hiraku(page);
  await akeru(page);
  await utsu(page);
  await page.evaluate(() => (window.__K.tomeru = true));
  await hokaKesu(page);
  await page.click('[data-tab="emp"]');
  await page.click('[data-tab="slip"]');
  await expect(ita(page)).toHaveText('読み込み中…');
  await page.evaluate(() => {
    const K = window.__K;
    K.tomeru = false;
    K.yomenai = true;
    K.matte.splice(0).forEach((f) => f());
  });
  await ochitsuku(page);
  await expect(ita(page)).toContainText('読めない記録がある');
  await expect(ita(page).locator('[data-adj-f]')).toHaveCount(0);
  await page.evaluate(() => (window.__K.yomenai = false));
  await tsukiOufuku(page);
  expect(await atai(page)).toEqual(ATAI);
  await owari(page, err, 0, '18,500 円');
});

test('⑮ 別の 月は 空・そこで 足せる・戻ると 前の 月の 字', async ({ page }) => {
  const err = await hiraku(page);
  await akeru(page);
  await utsu(page);
  await tsuki(page, '#prevM');
  await expect(ita(page)).toBeHidden();
  await akeru(page);
  expect(await atai(page)).toEqual(['2026-07-01', 'teate', '', '']);
  await utsu(page, { date: '2026-07-03', label: '制服代', yen: '800' });
  await osu(page);
  expect((await okuri(page))[0]).toMatchObject({ work_date: '2026-07-03', yen: 800 });
  await kaesu(page, 0, 'ok');
  await tsuki(page, '#nextM');
  expect(await atai(page)).toEqual(ATAI);
  await owari(page, err, 1, '18,500 円');
});

// ── 返事が 別の 画面で 着く ──
for (const ki of ['別の 月', '期が 無い 月'])
  for (const dou of ['ok', 'net'])
    test(
      '⑯ ' + ki + 'を 見ている 間に 返事（' + dou + '）⇒ 落ちない・戻って 正しい',
      async ({ page }) => {
        const err = await hajime(page);
        if (ki !== '別の 月')
          await page.evaluate(() => {
            const P = window.PayrollPeriod;
            const moto = P.periodsOf;
            P.periodsOf = function (y, m) {
              return m === 7 ? [] : moto.apply(this, arguments);
            };
          });
        await tsuki(page, '#prevM');
        if (ki !== '別の 月') {
          await expect(page.locator('[data-adj-panel]')).toHaveCount(0);
          // 期が 無い まま 描き直す
          await page.evaluate(() =>
            document.getElementById('hitoSel').dispatchEvent(new Event('change'))
          );
        }
        await kaesu(page, 0, dou);
        if (dou === 'ok')
          expect(await err1(page), '★入ったのに 失敗と 言った★').not.toContain(SHIPPAI);
        await tsuki(page, '#nextM');
        if (dou === 'ok') {
          await expect(ita(page)).toBeHidden();
          return owari(page, err, 1, '15,500 円');
        }
        await expect(ita(page)).toContainText(FUMEI);
        await osu(page);
        await kaesu(page, 1, 'ok');
        await owari(page, err, 1, '15,500 円');
      }
    );

test('⑰ 入った 後の 読み直しが 転んでも「保存できませんでした」と 言わない', async ({ page }) => {
  await hajime(page);
  await page.evaluate(() => {
    window.PayrollPeriod.periodsOf = () => {
      throw new Error('わざと');
    };
  });
  await kaesu(page, 0, 'ok');
  expect(await kenmei(page)).toBe(1);
  expect(await err1(page)).not.toContain(SHIPPAI);
});

test('⑱ randomUUID の 無い 端末でも 正しい 番号・1行', async ({ page }) => {
  const err = await hajime(page, { uuidNashi: true });
  expect(await page.evaluate(() => typeof window.crypto.randomUUID)).toBe('undefined');
  await kaesu(page, 0, 'net');
  await osu(page);
  await kaesu(page, 1, 'ok');
  await owari(page, err, 1, '15,500 円');
});

test('⑲ 入ったら 一覧を 読み終わる 前でも 打ちかけは もう 無い', async ({ page }) => {
  const err = await hajime(page);
  await page.evaluate(() => (window.__K.tomeru = true));
  await kaesu(page, 0, 'ok');
  await page.click('[data-tab="emp"]');
  await page.click('[data-tab="slip"]');
  await expect(ita(page)).toBeHidden();
  await page.evaluate(() => {
    window.__K.tomeru = false;
    window.__K.matte.splice(0).forEach((f) => f());
  });
  await owari(page, err, 1, '15,500 円');
});
