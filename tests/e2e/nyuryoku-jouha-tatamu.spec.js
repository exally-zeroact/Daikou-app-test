// ============================================================
// ★★入力の 乗車の 履歴は 基本 畳む・車の 一番下に ▲（押すと 畳む）★★ 2026-12-22
//
//   司さん「ここにも閉じるボタン欲しいのと乗車履歴は常に出すんやなくてプルダウンで基本は隠して」
//          「閉じるやなくて▲をつくって押したら閉じる方が統一感があってええ」
//   守る 事：
//     ①車を 開いても 乗車の 履歴は 畳んだ まま（見出し「乗車の 履歴（n件）▼」だけ・額の 欄は 見えない）
//     ②見出しを 押すと 開く・もう一度で 畳む
//     ③開いた 履歴は 打って 保存した 後の 描き直しでも 開いた まま
//     ④車の 一番下に ▲ だけの 釦（字は 出さない・読み上げは「閉じる」）＝押すと その 車が 畳む・見出しが 見える
//     ⑤読めない 日（欄を 全部 止める）でも ▲ は 押せる（開く・畳む は 止めない）
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');

const HI = '2026-08-01';

function zai(tweak) {
  return K.zairyou((F) => {
    F.trips = [
      {
        shift_id: K.S9,
        seq: 1,
        fare_yen: 600,
        payment_type: 'cash',
        customer_name: '',
        started_at: '2026-08-01T05:10:00+00:00',
        start_address: '駅前',
        end_address: '本町',
        company_id: K.CO,
      },
      {
        shift_id: K.S9,
        seq: 2,
        fare_yen: 400,
        payment_type: 'cash',
        customer_name: '',
        started_at: '2026-08-01T05:30:00+00:00',
        start_address: '本町',
        end_address: '港',
        company_id: K.CO,
      },
    ];
    F.jouhaNaoshi = [];
    if (tweak) tweak(F);
  });
}

test('★①② 乗車の 履歴は 畳んだ まま・見出しで 開く・もう一度で 畳む★', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, zai(), HI);
  const c1 = await K.akeru(page, K.CAR1);
  const d = c1.locator('details.jouha-rireki');
  await expect(d).toHaveCount(1);
  const mi = d.locator('summary.jouha-midashi');
  await expect(mi).toBeVisible();
  await expect(mi).toContainText('乗車の 履歴（2件）');
  await expect(mi).toContainText('▼');
  await expect(d).not.toHaveAttribute('open', '');
  await expect(d.locator('input[data-jouha-sid]').first()).toBeHidden();
  // 畳んだ 履歴の 矢印は 下向き（車が 開いて いても 回らない・12-22 絵で 見つけた）
  const muki = () => d.locator('.jouha-ya').evaluate((e) => getComputedStyle(e).transform);
  expect(await muki()).toBe('none');
  await mi.click();
  await expect(d.locator('input[data-jouha-sid]')).toHaveCount(2);
  // 開いた 途端に 上向き（▲＝180度）＝回る 途中の 横向きを 見せない（待たずに 1回で 読む）
  expect(await muki()).toBe('matrix(-1, 0, 0, -1, 0, 0)');
  expect(await d.locator('.jouha-ya').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe(
    '0s'
  );
  await expect(d.locator('input[data-jouha-sid]').first()).toBeVisible();
  await mi.click();
  await expect(d.locator('input[data-jouha-sid]').first()).toBeHidden();
});

test('★③ 打って 保存した 後も 履歴は 開いた まま★', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, zai(), HI);
  const c1 = await K.akeru(page, K.CAR1);
  await c1.locator('summary.jouha-midashi').click();
  const i = c1.locator('input[data-jouha-seq="1"]');
  await K.utsu(i, '700');
  await page.waitForFunction(() =>
    (window.__calls || []).some((c) => String(c.p).indexOf('rpc/dk_jouha_naosu') === 0)
  );
  await K.machi(page);
  await page.waitForTimeout(600);
  const d = K.kuruma(page, K.CAR1).locator('details.jouha-rireki');
  await expect(d).toHaveAttribute('open', '');
  await expect(d.locator('input[data-jouha-sid]').first()).toBeVisible();
});

test('★④ 車の 一番下の ▲ で 畳む・見出しが 見える★', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, zai(), HI);
  const c1 = await K.akeru(page, K.CAR1);
  const b = c1.locator('.sha-naka > .sha-tojiru-waku > button.sha-tojiru');
  await expect(b).toHaveCount(1);
  await expect(b).toHaveText('▲');
  await expect(b).toHaveAttribute('aria-label', '閉じる');
  // 一番下（乗った人の 欄より 後）
  const ato = await c1.evaluate((el) => {
    const n = el.querySelector('.nori');
    const t = el.querySelector('.sha-tojiru');
    return !!(n && t && n.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(ato).toBe(true);
  // ▲ は 見出しの ▼ と 同じ 見た目＝枠も 地も 無い・字の 大きさと 色が 同じ・右の 端が そろう・押せる 所は 44（12-22 司さん「なんで▲の周り囲ったんど 統一させろ」）
  const mi = await c1.evaluate((el) => {
    const t = el.querySelector('.sha-tojiru');
    const y = el.querySelector('.sha-atama .sha-ya');
    const ts = getComputedStyle(t);
    const ys = getComputedStyle(y);
    const af = getComputedStyle(t, '::after');
    return {
      waku: [ts.borderTopWidth, ts.borderRightWidth, ts.borderBottomWidth, ts.borderLeftWidth],
      ji: ts.backgroundColor,
      ookisa: [ts.fontSize, ys.fontSize],
      iro: [ts.color, ys.color],
      // 右の 端＝見出しの 箱（.sha-atama）の 右の 端と そろう（▼ の 字の 箱は 見出しの 札が 多いと はみ出し、字の 形で 幅が 変わる＝CI の Linux で 2.5px）
      migi: Math.abs(
        t.getBoundingClientRect().right -
          el.querySelector('.sha-atama').getBoundingClientRect().right
      ),
      osu: [parseFloat(af.width), parseFloat(af.height)],
    };
  });
  expect(mi.waku).toEqual(['0px', '0px', '0px', '0px']);
  expect(mi.ji).toBe('rgba(0, 0, 0, 0)');
  expect(mi.ookisa[0]).toBe(mi.ookisa[1]);
  expect(mi.iro[0]).toBe(mi.iro[1]);
  expect(mi.migi).toBeLessThanOrEqual(1);
  expect(mi.osu[0]).toBeGreaterThanOrEqual(44);
  expect(mi.osu[1]).toBeGreaterThanOrEqual(44);
  await b.scrollIntoViewIfNeeded();
  await b.click();
  await expect(c1).not.toHaveClass(/\baku\b/);
  await expect(c1.locator('.sha-atama')).toHaveAttribute('aria-expanded', 'false');
  await expect(c1.locator('.sha-atama')).toBeInViewport();
  // 見出しで また 開ける
  await c1.locator('.sha-atama').click();
  await expect(c1).toHaveClass(/\baku\b/);
});

test('★⑤ 読めない 日でも ▲ は 押せる★', async ({ page }) => {
  await K.nyuryokuWoHiraku(page, zai(), HI, { yomenai: ['dk_manual_days'], tomeOk: true });
  const c1 = await K.akeru(page, K.CAR1);
  const b = c1.locator('button.sha-tojiru');
  await expect(b).toBeEnabled();
  await b.scrollIntoViewIfNeeded();
  await b.click();
  await expect(c1).not.toHaveClass(/\baku\b/);
});
