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

// ★紙の 絵（.kami-mado）の 外の 字★（紙の 絵は 別の 件 J10）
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

test('読めた 時＝前と 同じ 数が 出る', async ({ page }) => {
  await openKyuryo(page, koujo());
  await expect(page.locator('#haraiCard')).toBeVisible();
  for (const hito of [false, true]) {
    if (hito) expect(await hitoErabu(page)).not.toBe('');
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
    await openKyuryo(page, koujo([hyou]));
    await expect(page.locator('#slips .card.nokori')).toHaveCount(1);
    for (const hito of [false, true]) {
      if (hito) expect(await hitoErabu(page)).not.toBe('');
      const g = await miru(page);
      expect(g.kaisha).toBe('会社に残る分' + YOMENAI);
      expect(g.gaku).toEqual([]);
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
