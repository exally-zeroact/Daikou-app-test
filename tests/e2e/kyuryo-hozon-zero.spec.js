// ============================================================
// ★★人の 欄の 保存（saveEmp）＝書けなかったら「保存しました」と 出さず、その 欄だけ 前の 値に 戻す★★ 2026-10-20
//   前は 返りの 行を 見ていなかった（Prefer: return=representation が 無い）＝
//   RLS や 会社の 食い違いで 0行でも 200/204 なら「保存しました」と 出し、画面の 値（RAW）だけ 変えていた。
//   書けなかった 時も 打った 字が 欄に 残り、保存済みに 見えた。
//   退職・復職（empTaishoku）と 記録（rirekiKaku）は 前から 行を 見ている＝同じ 形に 揃える。
//
//   ★物差し★（今いる 人の 欄を 打ち替える）
//     ①0行 ②別の 人の 行だけ ③403 ④500（訳は 遅れて 届く） ⑤通信が 切れた ⑥204 で 中身が 空
//       ⇒「保存しました」が 出ない・訳が 出る・その 欄が 前の 値・描き直しても 前の 値（RAW 不変）
//     ⑦その 人の 行が 返る ⇒「保存しました」・描き直すと 打った 値（RAW が 変わった）
//     ⑧名前が 書けず 並びが 書けた（続けて 打つ）⇒ 名前だけ 戻り、並びは 7 の まま・食い違わない
//     ⑨書けなかった 知らせが 来た 時に 別の 欄を 打ちかけ ⇒ 打ちかけの 字と フォーカスが 残る
//     ⑩明細に出す車の チェックが 書けない ⇒ チェックが 前に 戻る
//     ⑪「最初から」で 歩合を 送る 間に 日付を 今日へ 戻し、0行 ⇒ 欄は 今日の 値（記録の 0.9）に 戻る（対立役 3回目 指1）
//     ⑫役割・最低保証も「最初から」で 0行 ⇒ 戻る ⑬退職者ページの 欄も 0行 ⇒ 戻る
//   わざと壊す：返りの 行を 見ない ⇒ ①② 赤／RAW の 書き換えを 判じより 前へ ⇒ ①② 赤／
//              欄を 戻さない ⇒ ①〜⑥ ⑩ ⑫ ⑬ 赤／表 全体を 描き直す（renderEmp）⇒ ⑧⑨ 赤／
//              選んだ 日を 見ず 列の 値で 戻す ⇒ ⑪ 赤
//     ㉙〜㉞（J10h・2027-01-01）計算を 変える 保存（退職・人の 記録・人を 足す・並べ替え・車・役割の 記録）の
//        返事を 待つ 間も 明細を 止め、返ったら ひとりでに 新しい 額で 出る。わざと壊した 記録は ㉙ の 上
// ============================================================
const { test, expect } = require('@playwright/test');
const { openKyuryo } = require('./kyuryo-harness');

// 欄ごとの 返し方を 決めて 開く（{ name: ['zero', 400], sort_order: ['jibun', 0] } 等＝[返し方, 遅れms]）
async function hiraku(page, kime, naosu) {
  const err = [];
  page.on('pageerror', (x) => err.push(x.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await openKyuryo(page, naosu);
  await page.evaluate((km) => {
    window.__okutta = [];
    const S = window.DKSession;
    const moto = S.rest;
    S.rest = function (s, p, o) {
      // 記録（日付付き）の 送りを 返さない 形（km.__rireki＝'kotaenai'）
      // 記録の 送りを 書けた 形で 返す（km.__rireki＝'jibun'）＝読み直しの 遅れを 測る 為
      if (
        km.__rireki === 'jibun' &&
        o &&
        o.method === 'POST' &&
        String(p).indexOf('dk_hito_rireki') === 0
      ) {
        window.__okutta.push({ f: 'rireki', h: (o && o.headers) || {} });
        const b = o.body ? JSON.parse(o.body) : {};
        return Promise.resolve({
          ok: true,
          status: 201,
          json: () => Promise.resolve([Object.assign({ rireki_id: 'rk-new' }, b)]),
        });
      }
      if (
        km.__rireki === 'kotaenai' &&
        o &&
        o.method &&
        o.method !== 'GET' &&
        String(p).indexOf('dk_hito_rireki') === 0
      ) {
        window.__okutta.push({ f: 'rireki', h: (o && o.headers) || {} });
        return new Promise(() => {});
      }
      if (o && o.method === 'PATCH' && String(p).indexOf('dk_employees') === 0) {
        const b = o.body ? JSON.parse(o.body) : {};
        const f = Object.keys(b).filter((k) => k !== 'updated_at')[0];
        window.__okutta.push({ f: f, h: (o && o.headers) || {} });
        const id = decodeURIComponent(String(p).split('employee_id=eq.')[1] || '');
        // 欄ごとに [返し方, 遅れms]。同じ 欄の 何回目かで 変える 時は [[..],[..]]
        window.__kai = window.__kai || {};
        const kai = (window.__kai[f] = (window.__kai[f] || 0) + 1);
        const c = km[f] || ['jibun', 0];
        const [k, osoi] = Array.isArray(c[0]) ? c[Math.min(kai, c.length) - 1] : c;
        const kotae = () => {
          if (k === 'kireta') return Promise.reject(new Error('net'));
          if (k === 'kotaenai') return new Promise(() => {}); // 返事が 来ない（電波が 悪い）
          if (k === 'kotowaru' || k === 'kowareta') {
            const st = k === 'kotowaru' ? 403 : 500;
            return Promise.resolve({
              ok: false,
              status: st,
              text: () => new Promise((ok) => setTimeout(() => ok('boom' + st), 50)),
              json: () => Promise.resolve({ message: 'boom' + st }),
            });
          }
          if (k === 'kara')
            return Promise.resolve({
              ok: true,
              status: 204,
              json: () => Promise.reject(new SyntaxError('Unexpected end of JSON input')),
            });
          const rows =
            k === 'zero'
              ? []
              : k === 'tanin'
                ? [{ employee_id: 'betsu-no-hito' }]
                : [{ employee_id: id }];
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(rows) });
        };
        return new Promise((ok) => setTimeout(ok, osoi || 0)).then(kotae);
      }
      return moto.apply(this, arguments);
    };
  }, kime);
  await page.click('.tab[data-tab="emp"]');
  await page.waitForSelector('#empBody [data-f="sort_order"]', { state: 'visible' });
  const id = await page.locator('#empBody [data-f="sort_order"]').first().getAttribute('data-emp');
  const ran = (f) => '#empBody [data-emp="' + id + '"][data-f="' + f + '"]';
  const yomu = () =>
    page.evaluate(() => ({
      okutta: window.__okutta,
      saved: (document.getElementById('empSaved') || {}).textContent || '',
      err: ((document.getElementById('err') || {}).textContent || '').trim(),
    }));
  // 描き直す（退職者 ⇒ 従業員）＝欄は RAW の 値で 描かれる
  const kakinaosu = async () => {
    await page.locator('[data-kiri="yame"]').click();
    await page.locator('[data-kiri="ima"]').click();
    await page.waitForSelector(ran('sort_order'), { state: 'visible' });
  };
  return { err, id, ran, yomu, kakinaosu };
}

for (const [na, k, ji] of [
  ['① 返りが 0行', 'zero', '開き直してください'],
  ['② 返りに 別の 人の 行しか 無い', 'tanin', '開き直してください'],
  ['③ 倉庫が 断った（403）', 'kotowaru', '保存できませんでした'],
  // 訳は その場で 作る（後から 読みに 行かない・対立役 6回目 中1）
  // ★ERRSTR 12-04★ 状態番号［500］は 画面に 出さない（console だけ・定め §3）＝次の 手の 日本語で 縛る
  ['④ 倉庫が 落ちた（500）', 'kowareta', '保存できませんでした。少し待ってもう一度押してください'],
  ['⑤ 通信が 切れた', 'kireta', '保存できませんでした'],
  ['⑥ 204 で 中身が 空', 'kara', '保存できませんでした'],
]) {
  test(
    na + ' ⇒「保存しました」と 出さず、訳を 出し、その 欄を 前の 値に 戻す',
    async ({ page }) => {
      const h = await hiraku(page, { sort_order: [k, 0] });
      const moto = await page.locator(h.ran('sort_order')).inputValue();
      await page.locator(h.ran('sort_order')).fill('7');
      await page.locator(h.ran('sort_order')).press('Tab');
      await page.waitForTimeout(400);
      const r = await h.yomu();
      r.moto = moto;
      r.ran = await page.locator(h.ran('sort_order')).inputValue();
      await h.kakinaosu();
      r.raw = await page.locator(h.ran('sort_order')).inputValue();
      // eslint-disable-next-line no-console
      console.log('★' + k + '★ ' + JSON.stringify(r));
      expect(r.okutta.length, '★人の 列に 書きに 行っていない★').toBe(1);
      expect(r.okutta[0].h.Prefer, '★返りの 行を 頼んでいない★').toContain('return=representation');
      expect(r.saved, '★書けなかったのに「保存しました」と 出した★').not.toContain('保存しました');
      expect(r.err, '★書けなかった 事を 黙っている★').toContain(ji);
      expect(r.err, '★状態番号を 画面に 出した（ERRSTR）★').not.toMatch(/\[\d{3}\]/);
      expect(r.moto, '★材料の 並びが 7 だった（試験が 空振り）★').not.toBe('7');
      expect(r.ran, '★書けなかったのに 欄に 打った 字が 残っている★').toBe(r.moto);
      expect(r.raw, '★書けなかったのに 画面の 値（RAW）が 変わった★').toBe(r.moto);
      expect(h.err).toEqual([]);
    }
  );
}

test('⑦ 返りに その 人の 行が 在る ⇒「保存しました」・描き直すと 打った 値', async ({ page }) => {
  const h = await hiraku(page, {});
  await page.locator(h.ran('sort_order')).fill('7');
  await page.locator(h.ran('sort_order')).press('Tab');
  await page.waitForTimeout(400);
  const r = await h.yomu();
  await h.kakinaosu();
  r.raw = await page.locator(h.ran('sort_order')).inputValue();
  // eslint-disable-next-line no-console
  console.log('★jibun★ ' + JSON.stringify(r));
  expect(r.saved, '★書けたのに「保存しました」が 出ない★').toContain('保存しました');
  expect(r.err, '★書けたのに 赤い 字が 出た★').toBe('');
  expect(r.raw, '★書けたのに 画面の 値（RAW）が 変わっていない★').toBe('7');
  expect(h.err).toEqual([]);
});

test('⑧ 名前が 書けず（遅れて）並びが 書けた ⇒ 名前だけ 戻り、並びは 7 の まま', async ({
  page,
}) => {
  const h = await hiraku(page, { name: ['zero', 400], sort_order: ['jibun', 900] });
  const motoNa = await page.locator(h.ran('name')).inputValue();
  await page.locator(h.ran('name')).fill('かえた名前');
  await page.locator(h.ran('name')).press('Tab');
  await page.locator(h.ran('sort_order')).fill('7');
  await page.locator(h.ran('sort_order')).press('Tab');
  await page.waitForTimeout(1300);
  const r = {
    na: await page.locator(h.ran('name')).inputValue(),
    narabi: await page.locator(h.ran('sort_order')).inputValue(),
  };
  await h.kakinaosu();
  r.rawNa = await page.locator(h.ran('name')).inputValue();
  r.rawNarabi = await page.locator(h.ran('sort_order')).inputValue();
  // eslint-disable-next-line no-console
  console.log('★⑧★ ' + JSON.stringify(r));
  expect(r.na, '★書けなかった 名前が 欄に 残っている★').toBe(motoNa);
  expect(r.narabi, '★書けた 並びが 欄から 消えた（画面と 倉庫が 食い違う）★').toBe('7');
  // ★名前の 失敗の 訳は 並びの 成功で 消さない★（黙って 戻した 事に しない・対立役 4回目 指2）
  expect(
    ((await page.locator('#err').textContent()) || '').trim(),
    '★名前の 失敗の 訳が 並びの 成功で 消えた★'
  ).toContain('開き直してください');
  expect(r.rawNa).toBe(motoNa);
  expect(r.rawNarabi).toBe('7');
  expect(h.err).toEqual([]);
});

test('⑨ 書けなかった 知らせが 来た 時に 別の 欄を 打ちかけ ⇒ 打ちかけと フォーカスが 残る', async ({
  page,
}) => {
  const h = await hiraku(page, { name: ['zero', 400] });
  await page.locator(h.ran('name')).fill('かえた名前');
  await page.locator(h.ran('name')).press('Tab');
  await page.locator(h.ran('sort_order')).focus();
  await page.locator(h.ran('sort_order')).fill('99');
  await page.waitForTimeout(800);
  const r = await page.evaluate(
    (s) => ({
      uchikake: document.querySelector(s).value,
      focus: document.activeElement === document.querySelector(s),
      okutta: window.__okutta.map((x) => x.f),
    }),
    h.ran('sort_order')
  );
  // eslint-disable-next-line no-console
  console.log('★⑨★ ' + JSON.stringify(r));
  expect(r.uchikake, '★打ちかけの 字が 消えた★').toBe('99');
  expect(r.focus, '★打っている 欄から フォーカスが 飛んだ★').toBe(true);
  expect(r.okutta, '★打ちかけが 勝手に 保存に 行った★').toEqual(['name']);
  expect(h.err).toEqual([]);
});

test('⑩ 明細に出す車の チェックが 書けない ⇒ チェックが 前に 戻る', async ({ page }) => {
  const h = await hiraku(page, { slip_cars: ['zero', 0] });
  const cb = h.ran('slip_cars');
  const kazu = await page.locator(cb).count();
  expect(kazu, '★材料に 車が 無い（試験が 空振り）★').toBeGreaterThan(0);
  const moto = await page.locator(cb).first().isChecked();
  await page.locator(cb).first().click();
  await page.waitForTimeout(400);
  const r = await h.yomu();
  r.moto = moto;
  r.ima = await page.locator(cb).first().isChecked();
  // eslint-disable-next-line no-console
  console.log('★⑩★ ' + JSON.stringify(r));
  expect(r.okutta.map((x) => x.f)).toEqual(['slip_cars']);
  expect(r.saved).not.toContain('保存しました');
  expect(r.ima, '★書けなかった チェックが 残っている★').toBe(moto);
  expect(h.err).toEqual([]);
});

// 日付の 欄を 空（最初から）か 決めた 日に する
async function hiWoKaeru(page, id, v) {
  const hi = '#empBody [data-hi="' + id + '"]';
  await page.locator(hi).fill(v);
  await page.locator(hi).dispatchEvent('change');
  await page.waitForTimeout(100);
}

test('⑪「最初から」で 歩合を 送る 間に 日付を 今日へ 戻し 0行 ⇒ 欄は 今日の 値に 戻る', async ({
  page,
}) => {
  const h = await hiraku(page, { pay_rate: ['zero', 800] }, (f) => {
    // 一番 上の 人（並び 1）に 2000-01-01 から 歩合 0.9 の 記録
    const e = f.emps.slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))[0];
    f.rireki = [
      {
        rireki_id: 'x',
        company_id: e.company_id,
        employee_id: e.employee_id,
        key: 'pay_rate',
        from_date: '2000-01-01',
        value: 0.9,
      },
    ];
    return f;
  });
  const kyou = await page.locator('#empBody [data-hi="' + h.id + '"]').inputValue();
  const kyouNo = await page.locator(h.ran('pay_rate')).inputValue();
  await hiWoKaeru(page, h.id, '');
  const saisho = await page.locator(h.ran('pay_rate')).inputValue();
  await page.locator(h.ran('pay_rate')).fill('0.5');
  await page.locator(h.ran('pay_rate')).press('Tab');
  await hiWoKaeru(page, h.id, kyou);
  await page.waitForTimeout(1200);
  const r = await h.yomu();
  r.kyou = kyou;
  r.kyouNo = kyouNo;
  r.saisho = saisho;
  r.ato = await page.locator(h.ran('pay_rate')).inputValue();
  r.hi = await page.locator('#empBody [data-hi="' + h.id + '"]').inputValue();
  // eslint-disable-next-line no-console
  console.log('★⑪★ ' + JSON.stringify(r));
  expect(
    r.okutta.map((x) => x.f),
    '★「最初から」の 歩合を 列に 送っていない★'
  ).toEqual(['pay_rate']);
  expect(r.kyouNo, '★材料の 今日の 歩合が 0.9 で ない（試験が 空振り）★').toBe('0.9');
  expect(r.saisho, '★最初からの 歩合が 0.9（試験が 空振り）★').not.toBe('0.9');
  expect(r.hi).toBe(kyou);
  expect(r.err).toContain('開き直してください');
  expect(r.ato, '★今日の 欄に 別の 日の 値が 出た★').toBe('0.9');
  expect(h.err).toEqual([]);
});

for (const [f, ate] of [
  ['role', '書けない役割'],
  ['pay_floor', '4321'],
]) {
  test('⑫「最初から」の ' + f + ' が 0行 ⇒ 欄が 前の 値に 戻る', async ({ page }) => {
    const h = await hiraku(page, { [f]: ['zero', 0] });
    await hiWoKaeru(page, h.id, '');
    const moto = await page.locator(h.ran(f)).inputValue();
    await page.locator(h.ran(f)).fill(ate);
    await page.locator(h.ran(f)).press('Tab');
    await page.waitForTimeout(400);
    const r = await h.yomu();
    r.moto = moto;
    r.ato = await page.locator(h.ran(f)).inputValue();
    // eslint-disable-next-line no-console
    console.log('★⑫' + f + '★ ' + JSON.stringify(r));
    expect(r.okutta.map((x) => x.f)).toEqual([f]);
    expect(r.moto).not.toBe(ate);
    expect(r.err).toContain('開き直してください');
    expect(r.ato, '★書けなかった 字が 欄に 残っている★').toBe(r.moto);
    expect(h.err).toEqual([]);
  });
}

test('⑬ 退職者ページの 最低保証が 0行 ⇒ 欄が 前の 値に 戻る', async ({ page }) => {
  let yameId = '';
  const h = await hiraku(page, { pay_floor: ['zero', 0] }, (f) => {
    f.emps = f.emps.map((e, i) => {
      if (i !== 0) return e;
      yameId = e.employee_id;
      return Object.assign({}, e, { active: false, retired_on: '2026-09-30' });
    });
    return f;
  });
  await page.locator('[data-kiri="yame"]').click();
  await page.click('#empBody [data-yame-naosu]');
  const yid = await page.$eval('#empBody [data-yame-naosu]', (b) =>
    b.getAttribute('data-yame-naosu')
  );
  await hiWoKaeru(page, yid, '');
  const ran = '#empBody .yame-naosu [data-emp="' + yid + '"][data-f="pay_floor"]';
  const moto = await page.locator(ran).inputValue();
  await page.locator(ran).fill('4321');
  await page.locator(ran).press('Tab');
  await page.waitForTimeout(400);
  const r = await h.yomu();
  r.moto = moto;
  r.ato = await page.locator(ran).inputValue();
  r.hiraita = await page.locator('#empBody .yame-naosu').count();
  // eslint-disable-next-line no-console
  console.log('★⑬★ ' + JSON.stringify(r));
  expect(yameId.length).toBeGreaterThan(0);
  expect(r.okutta.map((x) => x.f)).toEqual(['pay_floor']);
  expect(r.err).toContain('開き直してください');
  expect(r.ato, '★書けなかった 字が 欄に 残っている★').toBe(r.moto);
  expect(r.hiraita, '★直す 欄が 閉じた★').toBe(1);
  expect(h.err).toEqual([]);
});

// ★★同じ 欄を 続けて 2回 打つ（返りの 順が 入れ替わる）★★ 2026-10-20（対立役 4回目 指1）
//   欄と 描き直した 値（RAW＝計算）が 揃う 事・「保存しました」と 訳が 嘘を つかない 事
for (const [na, kime, kotae] of [
  [
    'C 1回目が 速く 失敗・2回目が 遅く 成功',
    [
      ['kotowaru', 300],
      ['jibun', 900],
    ],
    '0.6',
  ],
  [
    'B 1回目が 遅く 成功・2回目が 速く 失敗',
    [
      ['jibun', 900],
      ['kotowaru', 50],
    ],
    '0.5',
  ],
  // 2回とも 書けて 1回目が 遅い＝送りを 並べないと 倉庫も 計算も 古い 0.5 に なった（対立役 5回目 止1）
  [
    'A 2回とも 成功・1回目が 遅い',
    [
      ['jibun', 900],
      ['jibun', 50],
    ],
    '0.6',
  ],
]) {
  test('⑭ 歩合を 0.5→0.6 と 続けて 打つ（' + na + '）⇒ 欄と 計算が 揃う', async ({ page }) => {
    const h = await hiraku(page, { pay_rate: kime });
    await hiWoKaeru(page, h.id, '');
    const ran = page.locator(h.ran('pay_rate'));
    await ran.fill('0.5');
    await ran.press('Tab');
    await ran.fill('0.6');
    await ran.press('Tab');
    // 途中（1回目の 返りが 来て 2回目は まだ）＝古い 返りが 欄を 戻したり 訳を 出したり しない
    await page.waitForTimeout(550);
    const naka = {
      ran: await ran.inputValue(),
      err: ((await page.locator('#err').textContent()) || '').trim(),
    };
    if (kotae === '0.6') {
      expect(naka.ran, '★古い 失敗が 打った 欄を 戻した★').toBe('0.6');
      // 途中は「保存中＝明細・紙を 止めて います」が 出る（2回目が 列で 待つ）。古い 失敗の 訳は 出さない
      expect(naka.err, '★古い 失敗の 訳が 出た★').not.toContain('保存できませんでした');
    }
    await page.waitForTimeout(850);
    const r = await h.yomu();
    r.ran = await ran.inputValue();
    await h.kakinaosu();
    await hiWoKaeru(page, h.id, '');
    r.raw = await page.locator(h.ran('pay_rate')).inputValue();
    // eslint-disable-next-line no-console
    console.log(
      '★⑭' +
        na.slice(0, 1) +
        '★ ' +
        JSON.stringify({ ran: r.ran, raw: r.raw, err: r.err, saved: r.saved })
    );
    expect(r.raw, '★計算の 値が 違う★').toBe(kotae);
    expect(r.ran, '★欄と 計算の 値が 食い違う★').toBe(r.raw);
    if (kotae === '0.6') {
      expect(r.err, '★最後に 書けたのに 赤い 字が 残る★').toBe('');
    } else {
      expect(r.err, '★最後の 送りが 失敗したのに 黙っている★').toContain('保存できませんでした');
    }
    expect(h.err).toEqual([]);
  });
}

test('⑮ 成功の 返りを 待つ 間に 日付を 変えても 欄は 今の 日の 値', async ({ page }) => {
  const h = await hiraku(page, { pay_rate: ['jibun', 800] });
  const kyou = await page.locator('#empBody [data-hi="' + h.id + '"]').inputValue();
  await hiWoKaeru(page, h.id, '');
  const ran = page.locator(h.ran('pay_rate'));
  await ran.fill('0.5');
  await ran.press('Tab');
  await hiWoKaeru(page, h.id, kyou);
  await page.waitForTimeout(1200);
  const r = { ran: await page.locator(h.ran('pay_rate')).inputValue() };
  await h.kakinaosu();
  r.raw = await page.locator(h.ran('pay_rate')).inputValue();
  // eslint-disable-next-line no-console
  console.log('★⑮★ ' + JSON.stringify(r));
  expect(r.ran, '★欄が 描き直した 時の 値と 違う★').toBe(r.raw);
});

// ★⑯ 明細・紙を 止めている 警告は 保存の 成功で 消さない★（対立役 5回目 止2）
//   売上の 直しが 読めない 業務を 1件 置く ⇒ recalc が 止めの 警告を 出す。名前を 失敗 → 打ち直して 成功
test('⑯ 止めの 警告は 同じ 欄を 打ち直して 成功しても 残る', async ({ page }) => {
  const h = await hiraku(
    page,
    {
      name: [
        ['kotowaru', 0],
        ['jibun', 0],
      ],
    },
    (f) => {
      f.edits = (f.edits || []).concat([
        { shift_id: f.shifts[0].shift_id, uriage_yen: 'よめない' },
      ]);
      return f;
    }
  );
  const err0 = ((await page.locator('#err').textContent()) || '').trim();
  const ran = page.locator(h.ran('name'));
  await ran.fill('かえた1');
  await ran.press('Tab');
  await page.waitForTimeout(400);
  const err1 = ((await page.locator('#err').textContent()) || '').trim();
  await ran.fill('かえた2');
  await ran.press('Tab');
  await page.waitForTimeout(400);
  const err2 = ((await page.locator('#err').textContent()) || '').trim();
  // eslint-disable-next-line no-console
  console.log('★⑯★ ' + JSON.stringify({ err0, err1, err2 }));
  expect(err0, '★材料で 止めの 警告が 出ない（試験が 空振り）★').toContain(
    '売上の数が正しくない記録が1件ある'
  );
  expect(err1).toContain('保存できませんでした');
  expect(err2, '★止めの 警告が 保存の 成功で 消えた★').toContain(
    '売上の数が正しくない記録が1件ある'
  );
  expect(h.err).toEqual([]);
});

// ★⑰ 前の 送りが 返らない ⇒ 時間切れで 知らせる（黙らない・対立役 6回目 止A）。打ち直しは 前の 返りを 待つ＝
//   送らずに 知らせを 残す（列を 進めると 前と 次が 同時に 飛び 倉庫だけ 古い 値に なった・7回目 止1〜3）
//   試験では 待つ 長さを 0.8秒に（window.__EMP_MATSU_MS）
test('⑰ 返事が 来ない 送りは 時間切れで 知らせ、打ち直しは 待って 知らせを 残す', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 800;
  });
  const h = await hiraku(page, {
    name: [
      ['kotaenai', 0],
      ['jibun', 0],
    ],
  });
  const ran = page.locator(h.ran('name'));
  await ran.fill('A1');
  await ran.press('Tab');
  await page.waitForTimeout(1200);
  const r1 = await h.yomu();
  await ran.fill('A2');
  await ran.press('Tab');
  await page.waitForTimeout(600);
  const r2 = await h.yomu();
  // eslint-disable-next-line no-console
  console.log(
    '★⑰★ ' +
      JSON.stringify({
        e1: r1.err,
        n1: r1.okutta.length,
        e2: r2.err,
        n2: r2.okutta.length,
        s2: r2.saved,
      })
  );
  expect(r1.err, '★返事が 来ないのに 黙っている★').toContain('保存できたか分かりません');
  expect(r2.okutta.length, '★前の 返りを 待たずに 次を 送った（倉庫の 順が 入れ替わる）★').toBe(1);
  expect(r2.err, '★返事が 来ない まま 知らせが 消えた★').toContain('保存できたか分かりません');
  expect(r2.saved).not.toContain('保存しました');
  expect(h.err).toEqual([]);
});

// ★⑲ 返りが 遅れて 着く（時間切れの 後に 書けた）⇒ 着いてから 次を 送る・倉庫の 順は 打った 順・知らせは 片付く★（7回目 止1・止2）
test('⑲ 遅れて 着いた 返りの 後に 打ち直しを 送る（倉庫も 画面も 最後に 打った 値）', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 800;
  });
  const h = await hiraku(page, {
    name: [
      ['jibun', 1600],
      ['jibun', 0],
    ],
  });
  const ran = page.locator(h.ran('name'));
  await ran.fill('A');
  await ran.press('Tab');
  await page.waitForTimeout(1000);
  const e1 = ((await page.locator('#err').textContent()) || '').trim();
  await ran.fill('B');
  await ran.press('Tab');
  await page.waitForTimeout(1500);
  const r = await h.yomu();
  r.ran = await ran.inputValue();
  r.okuri = await page.evaluate(() => window.__okutta.map((x) => x.f));
  await h.kakinaosu();
  r.raw = await page.locator(h.ran('name')).inputValue();
  // eslint-disable-next-line no-console
  console.log('★⑲★ ' + JSON.stringify({ e1, err: r.err, ran: r.ran, raw: r.raw, okuri: r.okuri }));
  expect(e1, '★返事が 遅いのに 黙っている★').toContain('保存できたか分かりません');
  expect(r.okuri).toEqual(['name', 'name']);
  expect(r.ran).toBe('B');
  expect(r.raw, '★計算の 値が 最後に 打った 値で ない★').toBe('B');
  expect(r.err, '★着いて 書けたのに 返事が 来ない 知らせが 残る★').toBe('');
  expect(h.err).toEqual([]);
});

// ★⑳ お金の 欄：遅れて 書けた 歩合は 計算にも 入る★（欄・計算・倉庫が 揃う・7回目 止3）
test('⑳ 遅れて 書けた 歩合は 計算（描き直し）にも 入る', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 800;
  });
  const h = await hiraku(page, { pay_rate: ['jibun', 1600] });
  await hiWoKaeru(page, h.id, '');
  const ran = page.locator(h.ran('pay_rate'));
  await ran.fill('0.61');
  await ran.press('Tab');
  await page.waitForTimeout(2200);
  const r = { ran: await ran.inputValue() };
  await h.kakinaosu();
  await hiWoKaeru(page, h.id, '');
  r.raw = await page.locator(h.ran('pay_rate')).inputValue();
  // eslint-disable-next-line no-console
  console.log('★⑳★ ' + JSON.stringify(r));
  expect(r.ran).toBe('0.61');
  expect(r.raw, '★遅れて 書けた 歩合が 計算に 入って いない★').toBe('0.61');
});

// ★⑱ 他の 操作（歩合の 記録）の 失敗の 訳は 名前の 成功で 消さない★（対立役 6回目 止B）
test('⑱ 記録の 失敗の 訳は 別の 欄（名前）の 成功で 消えない', async ({ page }) => {
  const h = await hiraku(page, {
    name: [
      ['kotowaru', 0],
      ['jibun', 0],
    ],
  });
  const na = page.locator(h.ran('name'));
  await na.fill('B1');
  await na.press('Tab');
  await page.waitForTimeout(400);
  // 今日の 日付の まま 歩合を 打つ ⇒ 記録（dk_hito_rireki）に 書く・作り物は 0行を 返す
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.77');
  await bu.press('Tab');
  await page.waitForTimeout(600);
  const e2 = ((await page.locator('#err').textContent()) || '').trim();
  await na.fill('B2');
  await na.press('Tab');
  await page.waitForTimeout(600);
  const e3 = ((await page.locator('#err').textContent()) || '').trim();
  // eslint-disable-next-line no-console
  console.log('★⑱★ ' + JSON.stringify({ e2, e3 }));
  expect(e2, '★記録の 失敗が 出ない（試験が 空振り）★').toContain('開き直してください');
  expect(e3, '★記録の 失敗の 訳が 名前の 成功で 消えた★').toBe(e2);
  expect(h.err).toEqual([]);
});

// ★㉑ 歩合の 送りが 返らない 間は、別の 欄（名前）の 成功でも 止めの 警告は 消えず、明細も 止まる★（対立役 8回目 止1）
test('㉑ 歩合の 返事が 来ない 間は 名前が 書けても 明細を 止めた まま', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 800;
  });
  const h = await hiraku(page, { pay_rate: ['kotaenai', 0], name: ['jibun', 1600] });
  await hiWoKaeru(page, h.id, '');
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.61');
  await bu.press('Tab');
  const na = page.locator(h.ran('name'));
  await na.fill('かえた');
  await na.press('Tab');
  await page.waitForTimeout(2200);
  const r = await h.yomu();
  await page.click('.tab[data-tab="slip"]');
  await page.waitForTimeout(500);
  const meisai = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  // eslint-disable-next-line no-console
  console.log(
    '★㉑★ ' + JSON.stringify({ err: r.err, saved: r.saved, meisai: meisai.slice(0, 120) })
  );
  expect(r.err, '★返らない 歩合の 止めが 名前の 成功で 消えた★').toContain(
    '保存できたか分かりません'
  );
  expect(meisai, '★返事待ちなのに 明細が 出た★').toContain('保存できたか分かりません');
  expect(h.err).toEqual([]);
});

// ★㉒ 打って すぐ（返りの 前に）明細を 開いても 古い 値で 出さない★（対立役 9回目 止2＝送った 時から 止める）
test('㉒ 歩合を 打って 返りの 前に 明細を 開く ⇒ 止めて 保存中と 出す', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 5000;
  });
  const h = await hiraku(page, { pay_rate: ['jibun', 1500] });
  await hiWoKaeru(page, h.id, '');
  const bu = page.locator(h.ran('pay_rate'));
  // 額が 変わる 大きさ（0.61 では 明細の 額が 動かず 試験が 空振り した）
  await bu.fill('0.99');
  await bu.press('Tab');
  await page.click('.tab[data-tab="slip"]');
  await page.waitForTimeout(300);
  const naka = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  // 札を 押し直さずに 読む（返りが 着いたら 明細は ひとりでに 描き直る・対立役 10回目 止1）
  await page.waitForTimeout(2100);
  const ato = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  // eslint-disable-next-line no-console
  console.log('★㉒★ ' + JSON.stringify({ naka: naka.slice(0, 80), ato: ato.slice(0, 80) }));
  expect(naka, '★返りの 前に 明細が 出た（古い 歩合）★').toContain('保存中です');
  expect(ato, '★返りの 後も 止めた まま★').not.toContain('保存中です');
  expect(ato, '★返りの 後も 止めた まま★').not.toContain('止めています');
  // ひとりでに 描き直った 明細は 新しい 歩合の 額（札を 押し直した 明細と 同じ・対立役 11回目 止1）
  await page.click('.tab[data-tab="emp"]');
  await page.click('.tab[data-tab="slip"]');
  await page.waitForTimeout(300);
  const oshinaoshi = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  expect(ato, '★ひとりでに 描き直った 明細が 古い 額★').toBe(oshinaoshi);
});

// ★㉓ 今日の 日付（記録の 道・既定）で 歩合を 直して 返らない ⇒ 明細を 止める★（対立役 9回目 止1）
test('㉓ 日付付きで 歩合を 直して 記録の 送りが 返らない ⇒ 明細を 止める', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 800;
  });
  const h = await hiraku(page, { __rireki: 'kotaenai' });
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.61');
  await bu.press('Tab');
  await page.waitForTimeout(1200);
  const r = await h.yomu();
  await page.click('.tab[data-tab="slip"]');
  await page.waitForTimeout(300);
  const meisai = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  // eslint-disable-next-line no-console
  console.log(
    '★㉓★ ' +
      JSON.stringify({ okuri: r.okutta.map((x) => x.f), err: r.err, meisai: meisai.slice(0, 80) })
  );
  expect(
    r.okutta.map((x) => x.f),
    '★記録の 道を 通って いない（試験が 空振り）★'
  ).toEqual(['rireki']);
  expect(r.err).toContain('保存できたか分かりません');
  expect(meisai, '★記録の 返事待ちなのに 明細が 出た★').toContain('保存できたか分かりません');
});

// ★㉔ 名前の 保存が 飛んで いる 間に 記録（今日の 日付の 歩合）が 0行 ⇒ 失敗の 訳は 名前の 成功の 後も 残る★（対立役 10回目 止2）
test('㉔ 名前の 保存中に 記録が 失敗 ⇒ 訳は 消えない', async ({ page }) => {
  const h = await hiraku(page, { name: ['jibun', 1500] });
  const na = page.locator(h.ran('name'));
  await na.fill('かえた');
  await na.press('Tab');
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.77');
  await bu.press('Tab');
  await page.waitForTimeout(400);
  const e1 = ((await page.locator('#err').textContent()) || '').trim();
  await page.waitForTimeout(2400);
  const e2 = ((await page.locator('#err').textContent()) || '').trim();
  // eslint-disable-next-line no-console
  console.log('★㉔★ ' + JSON.stringify({ e1, e2 }));
  expect(e1, '★記録の 失敗の 訳が 保存中の 字に 隠れた★').toContain('開き直してください');
  expect(e2, '★記録の 失敗の 訳が 名前の 成功で 消えた★').toContain('開き直してください');
});

// ★㉕ 保存中に 明細の PDF（printAll・2026-11-06 に「明細を PDFで 見る」は 消した）を 呼ぶ ⇒ 止めて 知らせ、返りの 後は その 字を 残さない★（対立役 11回目 止2）
test('㉕ 保存中に PDF を 押しても 返りの 後に 保存中の 字が 残らない', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 5000;
  });
  const h = await hiraku(page, { pay_rate: ['jibun', 1200] });
  await hiWoKaeru(page, h.id, '');
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.61');
  await bu.press('Tab');
  await page.click('.tab[data-tab="slip"]');
  // ★保存中は 上の 合計（#haraiCard）も 出さない★ 2026-11-06（保存 前の 額を 出さない）
  await expect(page.locator('#haraiCard')).toHaveCount(1);
  const g1 = await page.locator('#haraiCard').isVisible();
  await page.evaluate(() => {
    window.printAll(null);
  });
  await page.waitForTimeout(200);
  const e1 = ((await page.locator('#err').textContent()) || '').trim();
  await page.waitForTimeout(1800);
  const e2 = ((await page.locator('#err').textContent()) || '').trim();
  expect(g1, '★保存中 なのに 合計を 出した★').toBe(false);
  // eslint-disable-next-line no-console
  console.log('★㉕★ ' + JSON.stringify({ e1, e2 }));
  expect(e1, '★保存中に PDF が 止まらない★').toContain('保存中です');
  expect(e2, '★保存が 終わった のに 保存中の 字が 残る★').not.toContain('保存中です');
  expect(h.err).toEqual([]);
});

// ★㉖ 返事待ちの 間に 別の 欄が 断られた 訳は、遅れた 返りの 後も 残る★（対立役 12回目 止1）
test('㉖ 返事待ちの 間に 名前が 断られた 訳は 遅れた 返りで 消えない', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 300;
  });
  const h = await hiraku(page, { pay_rate: ['jibun', 1500], name: ['kotowaru', 0] });
  await hiWoKaeru(page, h.id, '');
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.61');
  await bu.press('Tab');
  await page.waitForTimeout(500);
  const e0 = ((await page.locator('#err').textContent()) || '').trim();
  const na = page.locator(h.ran('name'));
  await na.fill('かえた');
  await na.press('Tab');
  await page.waitForTimeout(300);
  const e1 = ((await page.locator('#err').textContent()) || '').trim();
  await page.waitForTimeout(1200);
  const e2 = ((await page.locator('#err').textContent()) || '').trim();
  // eslint-disable-next-line no-console
  console.log('★㉖★ ' + JSON.stringify({ e0, e1, e2 }));
  expect(e0, '★返事待ちが 出ない（試験が 空振り）★').toContain('保存できたか分かりません');
  expect(e1).toContain('保存できません');
  expect(e2, '★断られた 訳が 遅れた 返りで 消えた★').toContain('保存できません');
  expect(h.err).toEqual([]);
});

// ★㉗ 売上の 直しが 読めない 時に 返事待ちが 挟まっても、返りの 後に 警告が 赤い 字に 戻る★（対立役 12回目 中1）
test('㉗ 返事待ちが 片付いた 後に 売上が 読めない 警告が 戻る', async ({ page }) => {
  await page.addInitScript(() => {
    window.__EMP_MATSU_MS = 300;
  });
  const h = await hiraku(page, { pay_rate: ['jibun', 1500] }, (f) => {
    f.edits = (f.edits || []).concat([{ shift_id: f.shifts[0].shift_id, uriage_yen: 'よめない' }]);
    return f;
  });
  await hiWoKaeru(page, h.id, '');
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.61');
  await bu.press('Tab');
  // 他の 操作が 赤い 字を 消した 形（時間切れの 時に 赤い 字が 空＝返事待ちの 字が 出る）
  await page.evaluate(() => {
    const e = document.getElementById('err');
    e.textContent = '';
    e.style.display = 'none';
  });
  await page.waitForTimeout(500);
  const e1 = ((await page.locator('#err').textContent()) || '').trim();
  await page.waitForTimeout(1700);
  const e2 = ((await page.locator('#err').textContent()) || '').trim();
  // eslint-disable-next-line no-console
  console.log('★㉗★ ' + JSON.stringify({ e1, e2 }));
  expect(e1, '★返事待ちの 字が 出ない（試験が 空振り）★').toContain('保存できたか分かりません');
  expect(e2, '★売上が 読めない 警告が 赤い 字から 消えた★').toContain(
    '売上の数が正しくない記録が1件ある'
  );
  expect(h.err).toEqual([]);
});

// ★㉘ 記録（日付付き）が 書けても、読み直して 計算に 入るまで 明細は 止めた まま★（対立役 13回目 中1・9回目 止1 を 守る 網）
//   読み直し（softList dk_hito_rireki）を harness の F.__osoi で 3秒 遅らせる
test('㉘ 記録が 書けた 後も 読み直しが 終わるまで 明細を 止める', async ({ page }) => {
  const h = await hiraku(page, { __rireki: 'jibun' }, (f) => {
    f.__osoi = ['dk_hito_rireki'];
    return f;
  });
  const bu = page.locator(h.ran('pay_rate'));
  await bu.fill('0.61');
  await bu.press('Tab');
  await page.click('.tab[data-tab="slip"]');
  await page.waitForTimeout(1000);
  const naka = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  await page.waitForTimeout(3000);
  const ato = ((await page.locator('#slips').textContent()) || '').replace(/\s+/g, ' ');
  // eslint-disable-next-line no-console
  console.log(
    '★㉘★ ' +
      JSON.stringify({
        okuri: h && (await page.evaluate(() => window.__okutta.map((x) => x.f))),
        naka: naka.slice(0, 60),
        ato: ato.slice(0, 60),
      })
  );
  expect(naka, '★記録の 読み直しの 前に 明細が 出た（古い 歩合）★').toContain('保存中です');
  expect(ato, '★読み直しの 後も 止めた まま★').not.toContain('止めています');
});

// ============================================================
// ★★J10h：計算を 変える 保存の 返事を 待つ 間は 明細を 止める★★ 2027-01-01
//   前は 従業員・設定の 札で 保存を 押し、返事の 前に 明細を 開くと 古い 額の まま 残った
//   （合計・名前の 行・会社に 残る 分・紙）。返事の 後の 計算は 開いて いる 明細を 描き直さない。
//   額は 手で 計算した 期待値（日付は 2026-08-05 に 止める・1〜10日の 締め）。
//   ★わざと壊した 記録（2027-01-01・chromium）★
//     止めを 全部 外す（matsu が fn を 呼ぶだけ）⇒ ㉙ 13本・㉜ 2本・㉞ 赤
//     車の 名前で 返事が 来たら 計算の 前に 止めを 解く ⇒ ㉙ e 赤（ひとりでに 出た 明細が 古い）
//     見本の 描き直しを 外す ⇒ ㉞ 赤／読み直しの 関数にも 止めを 入れる ⇒ ㉝ 赤（打った 字が 消えた）
// ============================================================
const TARO = 'ec8d275b-38c0-4d9f-b471-eeb10226a6a9';
const HITO_KIROKU = (cid, o) =>
  Object.assign(
    {
      rireki_id: 'r1',
      company_id: cid,
      employee_id: TARO,
      key: 'pay_rate',
      from_date: '2026-08-01',
      value: 0.99,
    },
    o || {}
  );
const YAKU_KIROKU = (cid, o) =>
  Object.assign(
    {
      rireki_id: 'y2',
      company_id: cid,
      yaku: '甲',
      key: 'floor',
      from_date: '2026-08-01',
      value: 1500,
    },
    o || {}
  );
// 書く 送りを 全部 溜めて、試験が 1つずつ 返す
async function tameteHiraku(page, naosu, ms) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript((m) => {
    window.__EMP_MATSU_MS = m;
  }, ms || 20000);
  const err = [];
  page.on('pageerror', (e) => err.push(String(e.message || e)));
  page.on('dialog', (d) => d.accept());
  let cid = '';
  await openKyuryo(
    page,
    (F) => {
      cid = F.settings[0].company_id;
      F.emps.forEach((e) => {
        e.company_id = cid;
      });
      if (naosu) naosu(F, cid);
      return F;
    },
    { ima: new Date('2026-08-05T12:00:00+09:00') }
  );
  await page.evaluate(() => {
    const S = window.DKSession;
    const rest = S.rest;
    const soft = S.softList;
    window.__q = [];
    window.__soft = {};
    S.rest = (s, pa, o) =>
      o && o.method && o.method !== 'GET'
        ? new Promise((ok, ng) => {
            window.__q.push({ pa: String(pa), o, ok, ng });
          })
        : rest(s, pa, o);
    S.softList = (s, pa, st) => {
      for (const k in window.__soft) {
        if (String(pa).indexOf(k) === 0) {
          if (st) st.tried++;
          return Promise.resolve(window.__soft[k]);
        }
      }
      return soft(s, pa, st);
    };
  });
  return { err, cid };
}
// 溜めた 送りの うち 宛先が ate で 始まる 1つを 返す（how＝'ok'・500・'net'）
async function kaesu(page, ate, how, json, soft) {
  await expect
    .poll(() => page.evaluate((a) => window.__q.some((x) => x.pa.indexOf(a) === 0), ate))
    .toBe(true);
  await page.evaluate(
    ([a, h, j, so]) => {
      Object.assign(window.__soft, so || {});
      const x = window.__q.splice(
        window.__q.findIndex((y) => y.pa.indexOf(a) === 0),
        1
      )[0];
      if (h === 'net') {
        x.ng(new TypeError('net'));
        return;
      }
      const naka = h === 'ok' ? j : { message: 'boom' };
      x.ok({
        ok: h === 'ok',
        status: h === 'ok' ? 200 : h,
        json: () => Promise.resolve(naka),
        text: () => Promise.resolve(JSON.stringify(naka)),
      });
    },
    [ate, how, json === undefined ? null : json, soft || null]
  );
  await page.waitForTimeout(400);
}
async function fuda(page, t) {
  await page.click('.tab[data-tab="' + t + '"]');
  await page.waitForTimeout(250);
}
const osuJs = (page, sel) =>
  page
    .locator(sel)
    .first()
    .evaluate((e) => {
      e.click();
    });
// 畳んだ 行の 中の 日付（見えて いない）は 値だけ 入れる（押した 時に 読む 欄）
const hiIreru = (page, v) =>
  page
    .locator('.taishoku-hi')
    .first()
    .evaluate((e, x) => {
      e.value = x;
    }, v);
async function utsu(page, sel, v) {
  const i = page.locator(sel).first();
  await i.fill(v);
  await i.press('Tab');
}
// 明細の 4か所（合計・名前の 行・会社に 残る 分・紙）と 全部の 字
function meisai(page) {
  return page.evaluate(() => {
    const ji = (e) => (e ? String(e.textContent).replace(/\s+/g, '') : '');
    const kado = document.getElementById('haraiCard');
    const gyou = Array.from(document.querySelectorAll('.kami-ue-gyou'));
    return {
      goukei: kado && kado.offsetParent ? ji(document.getElementById('haraiGaku')) : null,
      ninzu: ji(document.getElementById('haraiKi')),
      gyou: gyou.map(ji),
      nokoru: ji(document.querySelector('#slips .card.nokori .nokori-gyou.kei b')),
      kami: document.querySelectorAll('#slips .kami-mado').length,
      kamiTaro: ji(document.querySelector('#slips .kami-mado')), // 1枚目＝太郎
      zenbu: ji(document.getElementById('slips')),
      err: ji(document.getElementById('err')),
    };
  });
}
// 止まって いる：字・紙 0・合計 無し・PDF も 断る
async function tomatteIru(page, na) {
  const m = await meisai(page);
  expect(m.zenbu, na + '★返事の 前に 明細が 出た★').toContain('保存中です。終わるまで');
  expect(m.zenbu).not.toContain('従業員の欄');
  expect(m.kami, na + '★返事の 前に 紙が 出た★').toBe(0);
  expect(m.goukei, na + '★返事の 前に 合計が 出た★').toBe(null);
  await page.evaluate(() => {
    window.printAll(null);
  });
  await page.waitForTimeout(150);
  expect((await meisai(page)).err, na + '★PDF が 止まらない★').toContain('保存中です');
}
// 札を 押し直した 明細と 同じ（＝ひとりでに 出た 物が 新しい）
async function oshinaoshiToOnaji(page, na) {
  const ato = await meisai(page);
  expect(ato.zenbu, na + '★返事の 後も 止めた まま★').not.toContain('止めています');
  expect(ato.kami, na + '★返事の 後に 紙が 出ない★').toBeGreaterThan(0);
  await fuda(page, 'emp');
  await fuda(page, 'slip');
  expect(ato.zenbu, na + '★ひとりでに 出た 明細が 古い★').toBe((await meisai(page)).zenbu);
  return ato;
}
const KURUMA = 'dk_device_labels';
const HITO_HIRAKU = (page) => osuJs(page, '[data-rireki="' + TARO + '"]');
const YAKU_HIRAKU = (page) => osuJs(page, '[data-yrk="甲"]');
const HITO_ARU = (o) => (F, cid) => {
  F.rireki = [HITO_KIROKU(cid, o)];
};
const YAKU_ARU = (F, cid) => {
  F.yakuRireki = [YAKU_KIROKU(cid)];
};
// mae・ato＝[合計, 太郎の 額, 会社に 残る 分]（手で 計算した 額）
const MOTO = ['36,900', '18,500', '-9,920'];
const HOZON = [
  {
    na: 'a 退職（働いて いない 人）',
    fuda: 'emp',
    naosu: (F) => {
      F.emps.push(
        Object.assign({}, F.emps[0], { employee_id: 'nw', name: '休みの人', sort_order: 9 })
      );
    },
    osu: async (page) => {
      await osuJs(page, '[data-taishoku="nw"]');
      await hiIreru(page, '2026-07-31');
      await osuJs(page, '[data-kakutei]');
    },
    ate: 'dk_employees',
    json: () => [{ employee_id: 'nw', active: false }],
    mae: MOTO,
    ato: MOTO,
    miru: (m, a) => {
      expect(m.zenbu).toContain('休みの人');
      expect(a.zenbu, '★退職した 人が 残った★').not.toContain('休みの人');
      expect(a.gyou.length).toBe(m.gyou.length - 1);
    },
    shippai: '退職にできませんでした',
  },
  {
    na: 'a 退職（働いた 人は 額ごと 残る）',
    fuda: 'emp',
    osu: async (page) => {
      await osuJs(page, '[data-taishoku="' + TARO + '"]');
      await hiIreru(page, '2026-08-05');
      await osuJs(page, '[data-kakutei]');
    },
    ate: 'dk_employees',
    json: () => [{ employee_id: TARO, active: false }],
    mae: MOTO,
    ato: MOTO,
    miru: (m, a) => expect(a.gyou.length).toBe(m.gyou.length),
  },
  {
    na: 'b 人の 記録の 日付',
    fuda: 'emp',
    naosu: HITO_ARU(),
    osu: async (page) => {
      await HITO_HIRAKU(page);
      await utsu(page, '[data-rk-hi="r1"]', '2026-08-20');
    },
    ate: 'dk_hito_rireki',
    json: (cid) => [HITO_KIROKU(cid, { from_date: '2026-08-20' })],
    soft: true,
    mae: ['38,033', '19,633', '-11,053'],
    ato: MOTO,
    shippai: '日付を直せませんでした',
  },
  {
    na: 'b 人の 記録の 値',
    fuda: 'emp',
    naosu: HITO_ARU({ from_date: '2026-08-02', value: 0.2 }),
    osu: async (page) => {
      await HITO_HIRAKU(page);
      await utsu(page, '[data-rk-v="r1"]', '0.9');
    },
    ate: 'dk_hito_rireki',
    json: (cid) => [HITO_KIROKU(cid, { from_date: '2026-08-02', value: 0.9 })],
    soft: true,
    mae: MOTO,
    ato: ['36,976', '18,576', '-9,996'],
    shippai: '直せませんでした',
  },
  {
    na: 'b 人の 記録を 消す',
    fuda: 'emp',
    naosu: HITO_ARU(),
    osu: async (page) => {
      await HITO_HIRAKU(page);
      await osuJs(page, '[data-rk-del="r1"]');
    },
    ate: 'dk_hito_rireki',
    json: (cid) => [HITO_KIROKU(cid)],
    soft: [],
    mae: ['38,033', '19,633', '-11,053'],
    ato: MOTO,
    shippai: '履歴を消せませんでした',
  },
  {
    na: 'c 人を 足す',
    fuda: 'emp',
    osu: (page) => osuJs(page, '#btnAddEmp'),
    ate: 'dk_employees',
    json: (cid) => [
      {
        employee_id: 'nn',
        company_id: cid,
        name: '足した人',
        role: '甲',
        active: true,
        sort_order: 5,
        pay_rate: null,
        pay_floor: null,
        slip_cars: null,
      },
    ],
    mae: MOTO,
    ato: MOTO,
    miru: (m, a) => {
      expect(m.zenbu).not.toContain('足した人');
      expect(a.zenbu, '★足した 人が 出ない★').toContain('足した人');
      expect(a.gyou.length).toBe(m.gyou.length + 1);
    },
    shippai: '従業員を足せませんでした',
  },
  {
    na: 'd 車の 並べ替え',
    fuda: 'set',
    osu: (page) => utsu(page, '#carBody input[data-f="sort_order"]', '2'),
    ate: KURUMA,
    json: () => [],
    mae: MOTO,
    ato: MOTO,
    miru: (m, a) => expect(a.zenbu, '★並びが 変わらない★').not.toBe(m.zenbu),
    shippai: '順番を保存できたか確かめられませんでした',
  },
  {
    na: 'e 車の 名前',
    fuda: 'set',
    osu: (page) => utsu(page, '#carBody input[data-f="label"]', '新しい車名'),
    ate: KURUMA,
    json: () => [],
    mae: MOTO,
    ato: MOTO,
    miru: (m, a) => {
      expect(m.zenbu).not.toContain('新しい車名');
      expect(a.zenbu, '★車の 名前が 古い★').toContain('新しい車名');
    },
    shippai: '車の名前を保存できませんでした',
  },
  {
    na: 'f 役割の 額（日付から）',
    fuda: 'set',
    osu: async (page) => {
      await utsu(page, '#roleBody [data-yh="甲"]', '2026-08-01');
      await utsu(page, '#roleBody [data-role="甲"][data-f="floor"]', '1500');
    },
    ate: 'dk_yaku_rireki',
    json: (cid) => [YAKU_KIROKU(cid)],
    soft: true,
    mae: MOTO,
    ato: ['49,650', '27,750', '-22,670'],
    shippai: '保存できませんでした',
  },
  {
    na: 'f 役割の 記録の 日付',
    fuda: 'set',
    naosu: YAKU_ARU,
    osu: async (page) => {
      await YAKU_HIRAKU(page);
      await utsu(page, '[data-yk-hi="y2"]', '2026-08-20');
    },
    ate: 'dk_yaku_rireki',
    json: (cid) => [YAKU_KIROKU(cid, { from_date: '2026-08-20' })],
    soft: true,
    mae: ['49,650', '27,750', '-22,670'],
    ato: MOTO,
    shippai: '日付を直せませんでした',
  },
  {
    na: 'f 役割の 記録の 値',
    fuda: 'set',
    naosu: YAKU_ARU,
    osu: async (page) => {
      await YAKU_HIRAKU(page);
      await utsu(page, '[data-yk-v="y2"]', '2500');
    },
    ate: 'dk_yaku_rireki',
    json: (cid) => [YAKU_KIROKU(cid, { value: 2500 })],
    soft: true,
    mae: ['49,650', '27,750', '-22,670'],
    ato: ['75,150', '46,250', '-48,170'],
    shippai: '直せませんでした',
  },
  {
    na: 'f 役割の 記録を 消す',
    fuda: 'set',
    naosu: YAKU_ARU,
    osu: async (page) => {
      await YAKU_HIRAKU(page);
      await osuJs(page, '[data-yk-del="y2"]');
    },
    ate: 'dk_yaku_rireki',
    json: (cid) => [YAKU_KIROKU(cid)],
    soft: [],
    mae: ['49,650', '27,750', '-22,670'],
    ato: MOTO,
    shippai: '履歴を消せませんでした',
  },
  {
    // この 見本では 車を 消しても 額・名前は 変わらない＝止めと その 終わりだけ 見る
    na: 'g 車を 消す',
    fuda: 'set',
    osu: (page) => page.locator('[data-kuruma-kesu]').first().click(),
    ate: 'rpc/dk_kuruma_kesu',
    json: () => ({ ok: true }),
    mae: MOTO,
    ato: MOTO,
    shippai: 'うまくいきませんでした',
    shippaiRan: '#carKesuJi',
  },
];
function gakuGaAu(m, k, na) {
  expect(m.goukei, na + ' 合計').toContain(k[0]);
  expect(
    m.gyou.some((g) => g.includes(k[1])),
    na + ' 名前の 行に ' + k[1] + '：' + m.gyou.join('/')
  ).toBe(true);
  expect(m.nokoru.replace(/[−▲ー]/g, '-'), na + ' 会社に 残る 分').toContain(k[2]);
  expect(m.kamiTaro, na + ' 紙').toContain(k[1]);
}
async function osuMade(page, x) {
  const h = await tameteHiraku(page, x.naosu);
  await fuda(page, 'slip');
  const mae = await meisai(page);
  gakuGaAu(mae, x.mae, x.na + '（前）');
  await fuda(page, x.fuda);
  await x.osu(page);
  await expect
    .poll(() => page.evaluate((a) => window.__q.some((y) => y.pa.indexOf(a) === 0), x.ate))
    .toBe(true);
  await fuda(page, 'slip');
  await tomatteIru(page, x.na);
  return { h, mae };
}
for (const x of HOZON) {
  test('㉙ ' + x.na + '：返事の 前は 明細を 止め、返ったら ひとりでに 新しい', async ({ page }) => {
    const { h, mae } = await osuMade(page, x);
    const j = x.json(h.cid);
    await kaesu(page, x.ate, 'ok', j, x.soft ? { [x.ate]: x.soft === true ? j : x.soft } : null);
    const ato = await oshinaoshiToOnaji(page, x.na);
    gakuGaAu(ato, x.ato, x.na + '（後）');
    if (x.miru) x.miru(mae, ato);
    expect(ato.err, '★赤い 字が 残った★').toBe('');
    expect(h.err).toEqual([]);
  });
  if (!x.shippai) continue;
  for (const how of [500, 'net']) {
    test(
      '㉚ ' + x.na + '：失敗（' + how + '）⇒ 止めが 解け 前の 額・訳は 残る',
      async ({ page }) => {
        const { h, mae } = await osuMade(page, x);
        await kaesu(page, x.ate, how);
        const wake = await page.locator(x.shippaiRan || '#err').textContent();
        expect(wake, '★失敗の 訳が 無い★').toContain(x.shippai);
        const ato = await oshinaoshiToOnaji(page, x.na);
        expect(ato.zenbu, '★失敗したのに 明細が 変わった★').toBe(mae.zenbu);
        expect(ato.goukei).toBe(mae.goukei);
        expect(h.err).toEqual([]);
      }
    );
  }
}
// ★㉙・㉚ の 1人の 双子★ J10a（1人を 選ぶと 紙では なく 行 .ms）：太郎の 額で 見る
const hitoriMs = async (page, gaku, na) => {
  const ms = page.locator('#slips .ms');
  await expect(ms, na + '★1人の 画面が 無い★').toHaveCount(1);
  await expect(ms.locator('.ms-gyou.ms-tot'), na).toHaveText('差引支給額' + gaku + ' 円');
  return ms.textContent();
};
for (const x of HOZON) {
  for (const how of x.shippai ? ['ok', 500] : ['ok']) {
    test('㉙b 1人 ' + x.na + '（返事 ' + how + '）：返事の 前は 出さない', async ({ page }) => {
      const h = await tameteHiraku(page, x.naosu);
      await fuda(page, 'slip');
      await page.selectOption('#hitoSel', TARO);
      const mae = await hitoriMs(page, x.mae[1], '前');
      await fuda(page, x.fuda);
      await x.osu(page);
      await expect
        .poll(() => page.evaluate((a) => window.__q.some((y) => y.pa.indexOf(a) === 0), x.ate))
        .toBe(true);
      await fuda(page, 'slip');
      await expect(page.locator('#slips .ms'), '★返事の 前に 1人の 明細が 出た★').toHaveCount(0);
      await tomatteIru(page, x.na);
      const j = x.json(h.cid);
      if (how === 'ok')
        await kaesu(
          page,
          x.ate,
          'ok',
          j,
          x.soft ? { [x.ate]: x.soft === true ? j : x.soft } : null
        );
      else await kaesu(page, x.ate, how);
      const ato = await hitoriMs(page, how === 'ok' ? x.ato[1] : x.mae[1], '後');
      if (how !== 'ok') expect(ato, '★失敗したのに 明細が 変わった★').toBe(mae);
      expect(h.err).toEqual([]);
    });
  }
}
const NAMAE = HOZON.find((x) => x.na.startsWith('e '));
const HITO_ATAI = HOZON.find((x) => x.na === 'b 人の 記録の 値');
test('㉛ 返事が 来ない ⇒ 訳を 出して 止めた まま・遅れて 来たら 戻る', async ({ page }) => {
  const h = await tameteHiraku(page, HITO_ATAI.naosu, 500);
  await fuda(page, 'emp');
  await HITO_ATAI.osu(page);
  await fuda(page, 'slip');
  await page.waitForTimeout(700);
  const m = await meisai(page);
  expect(m.zenbu).toContain('保存できたか分かりません（1件）');
  expect(m.zenbu).not.toContain('従業員の欄');
  expect(m.err).toContain('保存できたか分かりません（1件）');
  expect(m.kami).toBe(0);
  const j = HITO_ATAI.json(h.cid);
  await kaesu(page, 'dk_hito_rireki', 'ok', j, { dk_hito_rireki: j });
  const ato = await oshinaoshiToOnaji(page, '㉛');
  gakuGaAu(ato, HITO_ATAI.ato, '㉛');
  expect(ato.err, '★返事待ちの 字が 残った★').toBe('');
});
for (const jun of [
  ['dk_hito_rireki', KURUMA],
  [KURUMA, 'dk_hito_rireki'],
]) {
  test('㉜ 2つ 同時（先に 返る＝' + jun[0] + '）⇒ 最後の 返事まで 止める', async ({ page }) => {
    const h = await tameteHiraku(page, HITO_ATAI.naosu);
    await fuda(page, 'emp');
    await HITO_ATAI.osu(page);
    await fuda(page, 'set');
    await NAMAE.osu(page);
    await fuda(page, 'slip');
    const j = HITO_ATAI.json(h.cid);
    for (const ate of jun) {
      await tomatteIru(page, '㉜ ' + ate + ' の 前');
      await kaesu(page, ate, 'ok', ate === KURUMA ? [] : j, { dk_hito_rireki: j });
    }
    const ato = await oshinaoshiToOnaji(page, '㉜');
    gakuGaAu(ato, HITO_ATAI.ato, '㉜');
    expect(ato.zenbu).toContain('新しい車名');
  });
}
test('㉝ 役割の 名前替えの 途中で 明細に 打った 手当の 字は 消えない', async ({ page }) => {
  const h = await tameteHiraku(page, (F) => {
    F.settings[0].roles['丙'] = { rate: 0.2, floor: 800 };
  });
  await fuda(page, 'set');
  await utsu(page, '#paneSet input[data-role="丙"][data-f="name"]', '丙2');
  await page.waitForTimeout(200);
  await osuJs(page, '#btnSaveSet');
  await expect.poll(() => page.evaluate(() => window.__q.length)).toBe(1);
  await fuda(page, 'slip');
  await osuJs(page, '[data-meisai-adj]');
  const ran = page.locator('[data-adj-f="label"]').first();
  await ran.fill('ガソリン代');
  await kaesu(page, 'rpc/dk_yaku_namae_naoshi', 'ok', {
    ok: true,
    updated_at: '2026-08-06T00:00:00Z',
  });
  await kaesu(page, 'dk_payroll_settings', 500);
  await expect(ran, '★打った 字が 消えた★').toHaveValue('ガソリン代');
  expect(h.err).toEqual([]);
});
test('㉞ テンプレの 札で 待って いても 見本が ひとりでに 戻る', async ({ page }) => {
  await tameteHiraku(page);
  await fuda(page, 'set');
  await NAMAE.osu(page);
  await fuda(page, 'tpl');
  const yomu = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-tpl-thumb]'))
        .map((e) => String(e.textContent).replace(/\s+/g, ''))
        .join('|')
    );
  expect(await yomu()).toContain('見本を出せません');
  await kaesu(page, KURUMA, 'ok', []);
  const ato = await yomu();
  expect(ato, '★見本が 戻らない★').not.toContain('見本を出せません');
  expect(ato).toContain('新しい車名');
});
