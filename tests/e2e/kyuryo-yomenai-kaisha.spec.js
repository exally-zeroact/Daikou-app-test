// ============================================================
// ★★見張り：読めなかった 物が 在る 時は「会社に残る分」と マイナスの 人の 額を 出さない★★ 2026-12-27 J100
//
//   前：手当・控除／勤務／売上が 読めないと、上の 合計と 1人の 額は 隠れるのに、同じ 画面の 下の
//       「会社に残る分」が 抜けた 額の まま 出て いた（画面で 測った：正しい 15,080 円 が
//       控除 読めず＝-9,920 円・勤務 読めず＝51,980 円・売上 読めず＝-11,900 円）。
//   司さんの 決め「お金の 出力は 1人でも 計算 できなければ 止めて 警告」
//
//   正解は 手で 計算（見張り用の 会社）：売上 28,400・積立 5%＝1,420・
//     給料 (18,500 − 控除 25,000) ＋ 7,000 ＋ 11,400 ＝ 11,900・残り 28,400 − 1,420 − 11,900 ＝ 15,080
//
//   ★★わざと壊して 赤に なるのを 見た（2026-12-27 実測・chromium・js/kyuryo.js）★★
//     会社に残る分の 門を 外す＝6本 赤／マイナスの 人の 門＝5本／板の 門＝2本／
//     ✕ の 門＝1本／足す の 門＝1本／名簿の 門＝1本／載らない 手当の 帯の 門＝1本
//     期の 無い 月の 門＝1本（tests/e2e/shime-aki.spec.js ⑥）
// ============================================================
const { test, expect } = require('@playwright/test');
const { openKyuryo } = require('./kyuryo-harness');

const YOMENAI = '読めない 記録が あるので 出せません。上の「もう一度読む」を 押してください。';

const koujo = (yomenai, osoi) => (f) => {
  const w = f.workHours[0];
  f.adjustments = [
    {
      adj_id: 'm1',
      employee_id: w.employee_id,
      work_date: w.work_date,
      kind: 'koujo',
      label: '前借り',
      yen: 25000,
    },
  ];
  f.__yomenai = yomenai || [];
  f.__osoi = osoi || [];
  return f;
};

// ★紙の 絵（.kami-mado）の 外の 字★（紙の 絵は この 紙の 末の「紙の 絵」で 見る J10g）
//   1人を 選んだ 時の 行（.ms・J10a）は 外さない＝額が 出れば ここで 赤
const miru = (page) =>
  page.evaluate(() => {
    const b = document.getElementById('slips').cloneNode(true);
    b.querySelectorAll('.kami-mado').forEach((x) => x.remove());
    const c = b.querySelector('.card.nokori');
    return {
      ji: b.textContent.replace(/\s+/g, ' '),
      gaku: b.textContent.match(/[¥￥][-−]?[0-9,]+|[0-9,]+ 円|[0-9.]+ 時間/g) || [],
      kaisha: c ? c.textContent.replace(/\s+/g, ' ').trim() : null,
    };
  });

const hitoErabu = (page) =>
  page.evaluate(() => {
    const s = document.getElementById('hitoSel');
    s.value = s.options[1].value;
    s.onchange();
    return s.value;
  });

// 読めた 時は 1人の 画面（.ms・J10a）に 手で 計算した 額（18,500 − 25,000）が 出る
const hitoriAru = async (page) => {
  await openKyuryo(page, koujo());
  await expect(page.locator('#haraiCard')).toBeVisible();
  await hitoErabu(page);
  await expect(page.locator('#slips .ms')).toHaveCount(1);
  await expect(page.locator('#slips .ms')).toContainText('-6,500 円');
};

test('読めた 時＝前と 同じ 数が 出る', async ({ page }) => {
  await openKyuryo(page, koujo());
  await expect(page.locator('#haraiCard')).toBeVisible();
  for (const hito of [false, true]) {
    if (hito) expect(await hitoErabu(page)).not.toBe('');
    await expect(page.locator('#slips .ms')).toHaveCount(hito ? 1 : 0);
    const g = await miru(page);
    expect(g.kaisha).toBe(
      '会社に残る分売上合計28,400 円積立− 1,420 円みんなの給料− 11,900 円会社に残る分15,080 円時数合計25.50 時間'
    );
    expect(g.ji).toContain('マイナスの 人：テスト太郎 ¥-6,500');
  }
});

for (const [hyou, na] of [
  ['dk_pay_adjustments', '手当・控除'],
  ['dk_work_hours', '勤務'],
  ['dk_shifts', '売上'],
  ['dk_shift_edits', '売上の 直し'],
  ['dk_manual_days', '手入力の 日'],
])
  test(na + 'が 読めない ⇒ 額を 1つも 出さず 訳を 出す（全員・1人）', async ({ page }) => {
    await hitoriAru(page); // ★1人の 画面に 額が 出る 事を 先に 見る★（空の 緑に しない・J10a）
    await openKyuryo(page, koujo([hyou]));
    await expect(page.locator('#slips .card.nokori')).toHaveCount(1);
    for (const hito of [false, true]) {
      if (hito) expect(await hitoErabu(page)).not.toBe('');
      const g = await miru(page);
      expect(g.kaisha).toBe('会社に残る分' + YOMENAI);
      expect(g.gaku).toEqual([]);
      await expect(page.locator('#slips .ms')).toHaveCount(0);
      expect(g.ji).not.toContain('マイナス');
    }
  });

test('次の 期を 読み込み中に 名前を 選ぶ ⇒ 前の 期の 額を 出さない・読めたら 額が 出る', async ({
  page,
}) => {
  await openKyuryo(page, koujo([], ['dk_shifts']));
  await expect(page.locator('#haraiCard')).toBeVisible();
  await page.evaluate(() => document.getElementById('prevM').click());
  await expect(page.locator('#haraiCard')).toBeHidden();
  expect(await hitoErabu(page)).not.toBe('');
  const g = await miru(page);
  expect(g.kaisha).toBe('会社に残る分読み込み中…');
  expect(g.gaku).toEqual([]);
  await expect(page.locator('#haraiCard')).toBeVisible({ timeout: 15000 });
  const ato = await miru(page);
  expect(ato.kaisha).toMatch(/^会社に残る分売上合計[0-9,]+ 円.*会社に残る分-?[0-9,]+ 円/);
  expect(ato.kaisha).not.toContain('読み込み中');
});

// ── 手当・控除の 板（前：読めないのに「まだ ありません。」＝入れ直すと 二重に 引く） ──
const itaHiraku = (page) =>
  page.evaluate(() => {
    const b = document.querySelector('#slips [data-meisai-adj]');
    b.click();
    return document.querySelector('#slips [data-adj-panel]').textContent.trim();
  });
// 送った 書き込み（GET で ない 物）を 数える
const kakiKazoeru = (page) =>
  page.evaluate(() => {
    window.__kaki = [];
    const moto = window.DKSession.rest;
    window.DKSession.rest = function (s, p, o) {
      if (o && o.method && o.method !== 'GET') window.__kaki.push(o.method + ' ' + p);
      return moto.apply(this, arguments);
    };
  });

test('手当・控除が 読めない ⇒ 板は「ありません」と 言わず 足す 欄も 出さない', async ({ page }) => {
  await openKyuryo(page, koujo(['dk_pay_adjustments']));
  await expect(page.locator('#slips .card.nokori')).toHaveCount(1);
  expect(await itaHiraku(page)).toBe(YOMENAI);
  await expect(page.locator('#slips .adj-form')).toHaveCount(0);
});

test('読めた 時の 板＝前と 同じ（行・✕・足す 欄）', async ({ page }) => {
  await openKyuryo(page, koujo());
  await expect(page.locator('#haraiCard')).toBeVisible();
  expect(await itaHiraku(page)).toContain('控除　前借り　¥25,000');
  await expect(page.locator('#slips [data-adj-del]')).toHaveCount(1);
  await kakiKazoeru(page);
  await page.evaluate(() => document.querySelector('#slips [data-adj-del]').click());
  expect(await page.evaluate(() => window.__kaki)).toEqual([
    'DELETE dk_pay_adjustments?adj_id=eq.m1',
  ]);
});

test('読み込み中 ⇒ 板は 訳だけ・✕ と 足す が 残って いても 送らない', async ({ page }) => {
  await openKyuryo(page, koujo([], ['dk_shifts']));
  await expect(page.locator('#haraiCard')).toBeVisible();
  await kakiKazoeru(page);
  await page.evaluate(() => document.getElementById('prevM').click());
  await hitoErabu(page);
  expect(await itaHiraku(page)).toBe('読み込み中…');
  // ★本当に 押す★（板には 釦が 無い＝読めた 時と 同じ 形の 欄と 釦を 板に 入れて 押す・門を 外すと 送る）
  const g = await page.evaluate(() => {
    const p = document.querySelector('#slips [data-adj-panel]');
    const hi = document.querySelector('#monthLabel').textContent.match(/([0-9]+)年 ([0-9]+)月/);
    p.innerHTML =
      '<button data-adj-del="m1"></button><input data-adj-f="date"><input data-adj-f="kind" value="koujo">' +
      '<input data-adj-f="label"><input data-adj-f="yen" value="1000"><i data-adj-msg></i>' +
      '<button data-adj-add="' +
      p.getAttribute('data-adj-panel') +
      '"></button>';
    p.querySelector('[data-adj-f="date"]').value = hi[1] + '-' + ('0' + hi[2]).slice(-2) + '-05';
    p.querySelector('[data-adj-del]').click();
    p.querySelector('[data-adj-add]').click();
    return {
      kaki: window.__kaki,
      msg: p.querySelector('[data-adj-msg]').textContent,
      err: document.getElementById('err').textContent,
    };
  });
  expect(g).toEqual({ kaki: [], msg: '読み込み中…', err: '読み込み中…' });
});

test('名簿が 読めない ⇒「人を登録して」と 言わず 訳を 出す・載らない 手当の 帯も 出さない', async ({
  page,
}) => {
  await openKyuryo(page, koujo(['dk_employees']), { matanai: true });
  await expect(page.locator('#slips .msg')).toHaveText(YOMENAI);
  await expect(page.locator('#slips')).not.toContainText('登録して');
  await expect(page.locator('#meisaiGaiObi')).toBeHidden();
});

// ============================================================
// ★★紙の 絵（.kami-mado）も 出さない★★ 2027-01-01 J10g
//   前：上の 額は 隠れても、紙の 絵は 読み込み中に 名前を 選ぶ・幅が 変わる・タブを 往復すると
//       前の 期の 額で、読めない 物が ある 時は 控除・勤務の 抜けた 額で 出て いた。
//   正解は 手で 計算：太郎 18,500 − 25,000 ＝ -6,500・次郎 7,000・三郎 11,400／
//     2つ目の 期（1日の 勤務を 12日へ 写した 分）太郎 9,000・次郎 7,000
//
//   ★★わざと壊して 赤に なるのを 見た（2027-01-01 実測・chromium・js/kyuryo.js）★★
//     紙の 門（if (gakuDasu)）を 外す＝8本 赤／読みを 共通の LOAD へ 直に 数える＝1本（捨てた 期）／
//     KI_YOMI.failed を 足さない＝8本／直す 前の 版＝9本
// ============================================================
const KATA = /[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+\.[0-9]{2}(?![0-9])/g; // 18,500／9.00

// 1日の 勤務・売上を 12日へ 写す（2つ目の 期にも お金が 在る）
const juniNichi = (f) => {
  const hi12 = (v) =>
    typeof v === 'string' && v.slice(8, 10) === '01' ? v.slice(0, 8) + '12' + v.slice(10) : null;
  f.shifts.slice().forEach((x, i) => {
    const a = hi12(x.started_at);
    if (a)
      f.shifts.push({
        ...x,
        shift_id: '00000000-0000-4000-a000-9999000000' + String(10 + i),
        started_at: a,
        ended_at: hi12(x.ended_at) || x.ended_at,
      });
  });
  f.workHours.slice().forEach((x) => {
    const a = hi12(x.work_date);
    if (a) f.workHours.push({ ...x, work_date: a });
  });
  return f;
};

const kamiMiru = (page) =>
  page.evaluate((kata) => {
    const b = document.getElementById('slips');
    return {
      mado: b.querySelectorAll('.kami-mado').length,
      waku: b.querySelectorAll('.hn-kami-waku').length,
      ms: Array.from(b.querySelectorAll('.ms')).map((x) => x.textContent), // 1人の 画面（J10a）
      kata: b.textContent.match(new RegExp(kata, 'g')) || [],
      kami: Array.from(b.querySelectorAll('.kami-mado')).map((x) => x.textContent),
      hito: b.querySelectorAll('.slip').length,
      botan: Array.from(b.querySelectorAll('.slip')).map(
        (x) => x.querySelectorAll('button').length
      ),
      nokori: (b.querySelector('.card.nokori') || {}).textContent || '',
      obi: (() => {
        const o = document.getElementById('dkUnknownBar');
        return !!o && o.style.display !== 'none' && o.offsetHeight > 0;
      })(),
    };
  }, KATA.source);

// 紙が 在って 手で 計算した 額が 載って いる（＝空の 緑で ない 事の 証し）
const kamiAru = async (page, gaku) => {
  await expect(page.locator('#haraiCard')).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await kamiMiru(page)).waku, { timeout: 15000 }).toBe(gaku.length);
  const g = await kamiMiru(page);
  expect(g.mado).toBe(gaku.length);
  gaku.forEach((x, i) => {
    expect(g.kami[i]).toContain(x);
    expect(g.kami[i].match(KATA)).not.toBeNull();
  });
};
// 1人を 選んだ 時＝紙の 代わりに 行（.ms）。見る 物は kamiAru と 同じ（1つ だけ・額・数の 字）J10a
const msAru = async (page, gaku) => {
  await expect(page.locator('#haraiCard')).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await kamiMiru(page)).ms.length, { timeout: 15000 }).toBe(1);
  const g = await kamiMiru(page);
  expect(g).toMatchObject({ mado: 0, waku: 0 });
  expect(g.ms[0]).toContain(gaku);
  expect(g.ms[0].match(KATA)).not.toBeNull();
};
const kamiNai = async (page, hito) => {
  const g = await kamiMiru(page);
  expect(g).toMatchObject({ mado: 0, waku: 0, ms: [], kata: [], hito });
  expect(g.botan.every((n) => n >= 3)).toBe(true);
  return g;
};

// ★読みを 試験から 動かす★ mode：'tome'＝放すまで 返さない／'ato'＝放したら 失敗／'dame'＝すぐ 失敗
const yomiUgokasu = (page) =>
  page.evaluate(() => {
    const S = window.DKSession;
    const moto = S.softList;
    window.__yomi = { hyou: '', mode: '', hanasu: [] };
    S.softList = function (s, p, st) {
      const Y = window.__yomi;
      if (!Y.mode || String(p).indexOf(Y.hyou) !== 0) return moto.apply(this, arguments);
      const mode = Y.mode;
      const shippai = () => {
        if (st) st.failed++;
        return [];
      };
      if (mode === 'dame') {
        if (st) st.tried++;
        return Promise.resolve().then(shippai);
      }
      const args = arguments;
      if (mode === 'ato' && st) st.tried++;
      return new Promise((ok) => Y.hanasu.push(ok)).then(() =>
        mode === 'ato' ? shippai() : moto.apply(S, args)
      );
    };
  });
const yomiMode = (page, hyou, mode) =>
  page.evaluate(([h, m]) => Object.assign(window.__yomi, { hyou: h, mode: m }), [hyou, mode]);
const yomiHanasu = (page) =>
  page.evaluate(() => window.__yomi.hanasu.splice(0).forEach((ok) => ok()));
const yomiMatteru = (page) =>
  expect.poll(() => page.evaluate(() => window.__yomi.hanasu.length)).toBeGreaterThan(0);

test.describe('紙の 絵', () => {
  test('読めた 時＝人数分の 紙に 手で 計算した 額（全員・1人）', async ({ page }) => {
    await openKyuryo(page, koujo());
    await kamiAru(page, ['6,500', '7,000', '11,400']);
    await hitoErabu(page);
    await msAru(page, '6,500');
  });

  for (const [hyou, na] of [
    ['dk_pay_adjustments', '手当・控除'],
    ['dk_work_hours', '勤務'],
    ['dk_shifts', '売上'],
    ['dk_shift_edits', '売上の 直し'],
    ['dk_manual_days', '手入力の 日'],
  ])
    test(na + 'が 読めない ⇒ 紙を 1枚も 出さない・名前と 釦と 帯は 残る', async ({ page }) => {
      await openKyuryo(page, koujo([hyou]));
      await expect(page.locator('#slips .card.nokori')).toHaveCount(1);
      expect((await kamiNai(page, 3)).obi).toBe(true);
      await hitoErabu(page);
      expect((await kamiNai(page, 1)).obi).toBe(true);
    });

  test('次の 期を 読み込み中に 名前を 選ぶ ⇒ 紙は 無い・読めたら その 期の 額の 紙', async ({
    page,
  }) => {
    await openKyuryo(page, (f) => juniNichi(koujo()(f)));
    await kamiAru(page, ['6,500', '7,000', '11,400']);
    await yomiUgokasu(page);
    await yomiMode(page, 'dk_shifts', 'tome');
    await page.click('[data-pidx="1"]');
    await yomiMatteru(page);
    await hitoErabu(page);
    await expect(page.locator('#slips .card.nokori')).toContainText('読み込み中…');
    await kamiNai(page, 1);
    await yomiMode(page, '', '');
    await yomiHanasu(page);
    await msAru(page, '9,000');
  });

  test('読み込み中に 幅が 変わる・字体が 入る・タブを 往復 ⇒ 紙は 無いまま', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openKyuryo(page, (f) => juniNichi(koujo()(f)));
    await kamiAru(page, ['6,500', '7,000', '11,400']);
    await yomiUgokasu(page);
    await yomiMode(page, 'dk_shifts', 'tome');
    await page.click('[data-pidx="1"]');
    await yomiMatteru(page);
    await expect(page.locator('#slips .card.nokori')).toHaveCount(0);
    await page.setViewportSize({ width: 360, height: 844 });
    await expect(page.locator('#slips .card.nokori')).toContainText('読み込み中…');
    await kamiNai(page, 3);
    await page.evaluate(() => window.dispatchEvent(new Event('dkkami-yonda')));
    await kamiNai(page, 3);
    await page.evaluate(() => (document.getElementById('slips').innerHTML = ''));
    await page.click('.tab[data-tab="emp"]');
    await page.click('.tab[data-tab="slip"]');
    await expect(page.locator('#slips .card.nokori')).toContainText('読み込み中…');
    await kamiNai(page, 3);
  });

  test('今の 期が 後から 読めなく なる ⇒ 帯だけ・「もう一度読む」で 読めたら 紙が 戻る', async ({
    page,
  }) => {
    await openKyuryo(page, (f) => juniNichi(koujo()(f)));
    await kamiAru(page, ['6,500', '7,000', '11,400']);
    await yomiUgokasu(page);
    await yomiMode(page, 'dk_pay_adjustments', 'ato');
    await page.click('[data-pidx="1"]');
    await yomiMatteru(page);
    await yomiHanasu(page);
    await expect(page.locator('#dkUnknownBar')).toBeVisible();
    expect((await kamiNai(page, 3)).nokori).toContain(YOMENAI);
    await yomiMode(page, '', '');
    await page.click('#dkUnknownBar button');
    await kamiAru(page, ['9,000', '7,000', '0']);
    await expect(page.locator('#dkUnknownBar')).toBeHidden();
  });

  test('捨てた 期の 読みが 後から 失敗 ⇒ 今の 期の 紙は 残り「読めない」と 言わない', async ({
    page,
  }) => {
    await openKyuryo(page, (f) => juniNichi(koujo()(f)));
    await kamiAru(page, ['6,500', '7,000', '11,400']);
    await yomiUgokasu(page);
    await yomiMode(page, 'dk_pay_adjustments', 'ato');
    await page.click('[data-pidx="1"]');
    await yomiMatteru(page);
    await yomiMode(page, '', '');
    await page.click('[data-pidx="0"]');
    await kamiAru(page, ['6,500', '7,000', '11,400']);
    await yomiHanasu(page); // ★捨てた 方が 今 失敗する★
    await hitoErabu(page);
    await msAru(page, '6,500');
    const g = await kamiMiru(page);
    expect(g.obi).toBe(false);
    expect(g.nokori).not.toContain('読めない');
  });
});
