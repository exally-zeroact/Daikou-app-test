// ============================================================
// ★★見張り：月次集計の 札＝数字の 画面（案1）★★ 2026-12-27 J9b
//   司さんが 12-26 に 選んだ 絵。縮めた 紙の 代わりに、紙と 同じ 数字を 行で 出す（紙は PDF で 出る）。
//   ★額は 手で 書く★：3台・12月。画面の 行 ＝ PDF に 渡す 紙の マス を 両方 この 手の 額と 比べる。
//   倉庫は 偽物だけ（_kane-kura.js）。負・0・0.4 の 額は 倉庫の 行では 作れない＝紙に 渡す 数だけ 差し替える
//   ★わざと壊して 赤に なった 記録★（2026-12-27・chromium・この 12本の うち）
//     前の 数字を 消さずに 足す＝5本／引く 印を 0 にも 付ける＝2本／負の 名前に − を 付けない＝1本／車が 空でも 表を 出す＝1本
//     字を HTML で 書く＝1本／期間の 行を 出さない＝1本／車の 名前を 折らない＝3本／PC で 2列に しない＝1本
//     字と PDF の 行を 数字の 下へ＝1本／PDF を 数字の 箱の 中へ＝12本／紙の 印（span）を 外さない＝2本
//     赤字でも 帯を 出す＝1本／画面の 現金に 売上を 渡す＝1本
// ============================================================
const { test, expect } = require('@playwright/test');
const { kuraJi } = require('./_kane-kura.js');

test.use({ timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });

const CO = { company_id: '00000000-0000-4000-8000-000000000001', name: '見張り用' };
const shift = (id, dev, hi, yen, o) => ({
  company_id: CO.company_id,
  shift_id: id,
  device_id: dev,
  started_at: hi + 'T20:00:00+09:00',
  ended_at: hi + 'T23:00:00+09:00',
  elapsed_sec: 10800,
  excluded: false,
  fare_total_yen: yen,
  trip_count: 3,
  actual_total_m: 9000,
  total_distance_m: 20000,
  denshi_meter_yen: 0,
  denshi_uchi_ochi_at: null,
  ...o,
});
const edit = (id, o) => ({
  company_id: CO.company_id,
  shift_id: id,
  toll_yen: 0,
  bridge_yen: 0,
  other_yen: 0,
  expenses: {},
  seikyu_yen: null,
  denshi_uchi_yen: null,
  denshi_uchi_kieta: null,
  uriage_yen: null,
  uriage_at: null,
  ...o,
});
const fuda = (dev, label, i) => ({
  company_id: CO.company_id,
  device_id: dev,
  label,
  sort_order: i,
});
// 12月：メーター 100,000＋60,000＋40,000＝200,000・高速 6,000（その場で現金）＝売上 194,000
//   請求書 20,000・電子 30,000 ⇒ 現金 200,000−20,000−30,000−6,000＝144,000
//   給料は 1人 3時間・時給の 下 1,000円＝3,000 より 多い 方＝割合の 額（下の 表は 紙と 比べる）
const kura = () => ({
  dk_companies: [{ ...CO, status: 'active' }],
  dk_shifts: [
    shift('s1', 'd1', '2026-12-05', 100000, { denshi_meter_yen: 30000 }),
    shift('s2', 'd2', '2026-12-06', 60000),
    shift('s3', 'd3', '2026-12-15', 40000),
    shift('s4', 'd1', '2025-12-07', 41000),
  ],
  dk_shift_edits: [edit('s1', { toll_yen: 6000, seikyu_yen: 20000 })],
  dk_device_labels: [
    fuda('d1', 'A&B <b>号</b>', 1),
    fuda('d2', '2号車', 2),
    fuda('d3', '3号車', 3),
  ],
  dk_employees: [
    {
      company_id: CO.company_id,
      employee_id: 'e1',
      name: '甲',
      role: '2種',
      active: true,
      sort_order: 1,
      pay_rate: null,
      pay_floor: null,
      created_at: '2024-01-01T00:00:00Z',
    },
  ],
  dk_work_hours: ['2025-12-07', '2026-12-05'].map((d) => ({
    company_id: CO.company_id,
    work_date: d,
    employee_id: 'e1',
    device_id: 'd1',
    hours: 3,
  })),
  dk_payroll_settings: [
    {
      company_id: CO.company_id,
      pool_mode: 'others_total',
      deduct_reserve_before_rate: true,
      reserve_pool_rate: 0.05,
      reserve_owner_rate: 0.05,
      period_end_mode: 'thirds',
      roles: { '2種': { rate: 0.3, floor: 1000 } },
      updated_at: '2024-01-01T00:00:00Z',
    },
  ],
  dk_expense_kinds: [
    {
      company_id: CO.company_id,
      kind_id: 'toll',
      label: '高速代',
      sort_order: 1,
      active: true,
      pay_how: 'genkin',
    },
  ],
});

async function hiraku(page, o = {}) {
  const T = kura();
  if (o.te) o.te(T);
  page.__err = [];
  page.on('pageerror', (e) => page.__err.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+09:00'));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: kuraJi(T, CO, [CO], []),
    })
  );
  await page.setViewportSize({ width: o.w || 390, height: o.h || 844 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#kamiPdf')).toBeEnabled({ timeout: 15000 });
  await expect(page.locator('#kamiMado .gm')).toBeVisible();
  await page.evaluate(() => {
    window.KamiPdf.dasu = (itas, na, opt) => {
      const el = [].concat(itas)[0].el;
      window.__kami = Array.from(el.querySelectorAll('tr')).map((r) =>
        Array.from(r.cells).map((c) => c.textContent)
      );
      window.__dai = el.querySelector('.ttl span').textContent;
      opt.dekita();
      return Promise.resolve({ mai: 1, missing: [] });
    };
  });
}
// 画面＝見出しごとの 行
const gamen = (page) =>
  page.evaluate(() => {
    const o = {};
    document.querySelectorAll('#kamiMado .gm section').forEach((s, i) => {
      const na = i ? s.querySelector('h2').textContent : 'ue';
      const gyou = Array.from(s.querySelectorAll('.g-gyou')).map((g) =>
        Array.from(g.children).map((x) => x.textContent)
      );
      const hyou = Array.from(s.querySelectorAll('tr')).map((r) =>
        Array.from(r.cells).map((c) => c.textContent)
      );
      o[na] = hyou.length ? hyou : gyou;
    });
    o.dai = document.querySelector('#kamiMado .gm h2').textContent;
    o.ookii = document.querySelector('#kamiMado .g-ookii').textContent;
    o.obi = document.querySelectorAll('#kamiMado .g-obi i').length;
    return o;
  });
// 紙に 渡す 数を 差し替えて 描き直す
const kazuKae = (page, o) =>
  page.evaluate((o) => {
    const moto = (window.__moto = window.__moto || window.KamiShukei.getsujiData);
    window.KamiShukei.getsujiData = function () {
      return Object.assign(moto.apply(this, arguments), o);
    };
    document.getElementById('kamiTsuki').dispatchEvent(new Event('change'));
  }, o);

test('★手で 書いた 額 ＝ 画面の 行 ＝ PDF に 渡す 紙の マス・車の 名前の 記号は そのまま★', async ({
  page,
}) => {
  await hiraku(page);
  const g = await gamen(page);
  expect(g.dai).toBe('2026年 12月');
  expect(g.ookii).toBe('194,000 円');
  expect(g.売上).toEqual([
    ['メーターの合計', '200,000 円'],
    ['経費', '− 6,000 円'],
    ['売上', '194,000 円'],
    ['現金', '144,000 円'],
    ['請求書', '20,000 円'],
    ['電子決済', '30,000 円'],
  ]);
  expect(g.車ごと).toEqual([
    ['', '売上', '経費'],
    ['A&B <b>号</b>', '94,000', '6,000'],
    ['2号車', '60,000', '0'],
    ['3号車', '40,000', '0'],
    ['合計', '194,000', '6,000'],
  ]);
  // 積立金＝売上 194,000 の 5%＝9,700
  expect(g.会社に残る分[0]).toEqual(['メーターの合計', '200,000 円']);
  expect(g.会社に残る分[1]).toEqual(['経費', '− 6,000 円']);
  expect(g.会社に残る分[3]).toEqual(['積立金（5%）', '− 9,700 円']);
  expect(g.給料.map((x) => x[0])).toEqual([
    '12/1 〜 12/10',
    '12/11 〜 12/20',
    '12/21 〜 12/31',
    '合計',
  ]);
  expect(g.給料[1][1]).toBe('0 円');
  expect(g.obi).toBe(3);

  // 紙の マスと 1つずつ 比べる（同じ 変数の 字）
  await page.locator('#kamiPdf').click();
  const [k, dai] = await page.evaluate(() => [window.__kami, window.__dai]);
  expect(g.dai).toBe(dai);
  const masu = (na, nan = 0) => k.filter((r) => r[0] === na)[nan][1];
  const kyuryo = masu('合計');
  const nokori = masu('会社に残る分');
  // ★手で 計算★ 12/5 の 売上 94,000 − 積立 5% ＝ 89,300 × 3割 ＝ 26,790（最低 1,000 × 3時間 より 上）
  //   残り ＝ 194,000 − 26,790 − 9,700 ＝ 157,510
  expect(kyuryo).toBe('26,790');
  expect(nokori).toBe('157,510');
  expect(g.給料.map((x) => x[1])).toEqual(g.給料.map((x) => masu(x[0]) + ' 円'));
  expect(g.ue).toEqual([
    ['会社に残る分', nokori + ' 円'],
    ['給料', kyuryo + ' 円'],
    ['積立金', '9,700 円'],
  ]);
  expect(g.会社に残る分[2]).toEqual(['給料', '− ' + kyuryo + ' 円']);
  expect(g.会社に残る分[4]).toEqual(['会社に残る分', nokori + ' 円']);
  expect([
    masu('売上'),
    masu('経費（実費）'),
    masu('現金'),
    masu('請求書'),
    masu('電子決済'),
  ]).toEqual(['194,000', '6,000', '144,000', '20,000', '30,000']);
  expect([masu('メーターの合計'), masu('− 積立金（5%）')]).toEqual(['200,000', '9,700']);
  expect(k.slice(-4)).toEqual(g.車ごと.slice(1));
  expect(page.__err).toEqual([]);
});

test('★引く 印は 丸めた 数で：0.4＝0 円・負＝名前に −・正＝額に −★', async ({ page }) => {
  await hiraku(page);
  await kazuKae(page, { keihi: 0.4, kyuryo: -500, tsumitate: 0 });
  let g = await gamen(page);
  expect(g.売上[1]).toEqual(['経費', '0 円']);
  expect(g.会社に残る分.slice(1, 4)).toEqual([
    ['経費', '0 円'],
    ['− 給料', '-500 円'],
    ['積立金（5%）', '0 円'],
  ]);
  await kazuKae(page, { keihi: -0.4, kyuryo: 0.6, tsumitate: -1200.7 });
  g = await gamen(page);
  expect(g.会社に残る分.slice(1, 4)).toEqual([
    ['経費', '0 円'],
    ['給料', '− 1 円'],
    ['− 積立金（5%）', '-1,201 円'],
  ]);
  expect(g.ue[2]).toEqual(['積立金', '-1,201 円']); // 上の 3行は 印を 足さない
});

test('★赤字の 月・売上 0 の 月は 帯を 出さない（3つの 行は 残る）★', async ({ page }) => {
  await hiraku(page);
  const obi = page.locator('#kamiMado .g-obi');
  await expect(obi).toHaveCount(1);
  // 帯の 幅＝生の 数の 割合
  await kazuKae(page, { uriage: 1000, nokori: 500, kyuryo: 300, tsumitate: 200 });
  const w = await page.evaluate(() => {
    const a = document.querySelector('.g-obi');
    return Array.from(a.children).map((x) =>
      Math.round((x.getBoundingClientRect().width / a.getBoundingClientRect().width) * 100)
    );
  });
  expect(w).toEqual([50, 30, 20]);
  await kazuKae(page, { uriage: 1000, nokori: -200, kyuryo: 1000, tsumitate: 200 });
  await expect(obi).toHaveCount(0);
  expect((await gamen(page)).ue).toEqual([
    ['会社に残る分', '-200 円'],
    ['給料', '1,000 円'],
    ['積立金', '200 円'],
  ]);
  await kazuKae(page, { uriage: 0, nokori: 0, kyuryo: 0, tsumitate: 0 });
  await expect(obi).toHaveCount(0);
});

test('★車ごとが 作れない 時は 訳だけ（合計だけの 表を 出さない）・残りは 出る・PDF も 押せる★', async ({
  page,
}) => {
  await hiraku(page);
  await page.evaluate(() => {
    window.CarName.nameMap = () => {
      throw new Error('boom x');
    };
    document.getElementById('kamiTsuki').dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#kamiMado .g-kuruma')).toHaveText(
    '車ごと車ごとの 数字を 出せませんでした'
  );
  await expect(page.locator('#kamiMado table')).toHaveCount(0);
  await expect(page.locator('#kamiMado .g-ookii')).toHaveText('194,000 円');
  await expect(page.locator('#kamiPdf')).toBeEnabled();
});

test('★記録 0 の 月＝字に「<」が 混ざらない・全部 0 円★', async ({ page }) => {
  await hiraku(page);
  await page.locator('#kamiTsuki').selectOption('3');
  const g = await gamen(page);
  expect(g.dai).toBe('2026年 3月');
  expect(g.ookii).toBe('0 円');
  expect(g.車ごと).toEqual([
    ['', '売上', '経費'],
    ['合計', '0', '0'],
  ]);
  const ji = await page.locator('#kamiMado').textContent();
  expect(ji).not.toMatch(/[<>—]|NaN|undefined|null/);
  for (const x of [...g.売上, ...g.給料, ...g.会社に残る分, ...g.ue]) expect(x[1]).toBe('0 円');
});

test('★20日締め：期間の 行が 出て 題と 同じ・末日の 会社と 年の 札と 読み込み中には 無い★', async ({
  page,
}) => {
  await hiraku(page);
  await expect(page.locator('#kamiMado')).not.toContainText('締め）');
  await page.unroute('**/js/dk-session.js*');
  await hiraku(page, {
    te: (T) => (T.dk_sales_settings = [{ company_id: CO.company_id, kaisha_shime_hi: 20 }]),
  });
  const g = await gamen(page);
  expect(g.dai).toBe('2026年 12月（11/21 〜 12/20）');
  expect(g.ue[0]).toEqual(['12月の期間（20日締め）', '11/21 〜 12/20']);
  await page.locator('#kamiYear').click();
  await expect(page.locator('#kamiMado')).not.toContainText('日締め');
  await page.locator('#kamiMonth').click();
  await expect(page.locator('#kamiMado')).toContainText('12月の期間（20日締め）');
  // ★PDF に 渡す 紙の 題にも 期間が 入る★（画面だけ 合って いて 紙が 違うのを 見逃さない）
  await page.locator('#kamiPdf').click();
  await expect.poll(() => page.evaluate(() => window.__dai)).toBe('2026年 12月（11/21 〜 12/20）');
  const sugu = await page.evaluate(() => {
    document.getElementById('prevY').click();
    return document.getElementById('kamiMado').textContent;
  });
  expect(sugu).toBe('');
});

test('★前の 年 ⇒ 題も 額も その 年・月を 替えても 巻いた 位置は 動かない★', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => window.scrollTo(0, 400));
  const y = await page.evaluate(() => {
    const s = document.getElementById('kamiTsuki');
    s.value = '11';
    s.dispatchEvent(new Event('change'));
    return window.scrollY;
  });
  expect(y).toBe(400);
  expect((await gamen(page)).dai).toBe('2026年 11月');
  await page.locator('#kamiTsuki').selectOption('12');
  await page.locator('#prevY').click();
  await expect(page.locator('#kamiMado .gm h2').first()).toHaveText('2025年 12月');
  expect((await gamen(page)).ookii).toBe('41,000 円');
});

const NAGAI = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234',
  '空白の無い長い車の名前を三十字まで続けて書いた時の見え方の試し',
];
for (const w of [280, 320, 390, 1280]) {
  test(
    '★' + w + 'px：9台・30字の 名前・8桁の 額でも 横に はみ出さず 全部の 字が 見える★',
    async ({ page }) => {
      await hiraku(page, {
        w,
        te: (T) => {
          for (let i = 4; i <= 9; i++) {
            T.dk_shifts.push(shift('n' + i, 'd' + i, '2026-12-08', i < 6 ? 12345678 : 1000 * i));
            T.dk_device_labels.push(fuda('d' + i, NAGAI[i - 4] || i + '号車', i));
          }
        },
      });
      const g = await gamen(page);
      expect(g.車ごと).toHaveLength(11); // 見出し＋9台＋合計＝1つの 表
      expect(g.車ごと.map((x) => x[0])).toEqual(expect.arrayContaining(NAGAI));
      const warui = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const o = [];
        if (document.documentElement.scrollWidth > vw) o.push('頁');
        const wk = document.createTreeWalker(
          document.getElementById('kamiMado'),
          NodeFilter.SHOW_TEXT
        );
        let n;
        while ((n = wk.nextNode())) {
          const r = document.createRange();
          r.selectNodeContents(n);
          const hako = n.parentElement.closest('td,th,.g-gyou,section').getBoundingClientRect();
          for (const b of r.getClientRects())
            if (b.left < 0 || b.right > vw || b.right > hako.right + 1) o.push(n.data);
        }
        // 額は 折れない
        document.querySelectorAll('.gm td:not(:first-child), .gm .g-gyou > b').forEach((e) => {
          const r = document.createRange();
          r.selectNodeContents(e);
          if (new Set(Array.from(r.getClientRects(), (b) => Math.round(b.top))).size > 1)
            o.push('折れ ' + e.textContent);
        });
        return o;
      });
      expect(warui).toEqual([]);
      // PC＝左に 売上・給料、右に 会社に残る分・車ごと／スマホ＝1列
      const x = await page.evaluate(() =>
        Array.from(document.querySelectorAll('.gm section'), (s) =>
          Math.round(s.getBoundingClientRect().left)
        )
      );
      expect(x[1]).toBe(x[0]);
      expect(x[2]).toBe(x[0]);
      expect(x[4]).toBe(x[3]);
      if (w >= 1024) expect(x[3]).toBeGreaterThan(w / 2);
      else expect(x[3]).toBe(x[0]);
    }
  );
}

test('★390px：PDF を 押した 後の 字と 知らせは 巻かなくても 見える・PDF の 釦は 消えない★', async ({
  page,
}) => {
  await hiraku(page, { h: 664 });
  await page.evaluate(() => {
    window.KamiPdf.dasu = () => new Promise(() => {});
    for (const id of ['err', 'meisaiGaiObi', 'seikyuShirase']) {
      const e = document.getElementById(id);
      e.textContent = '見本の 知らせの 字';
      e.style.display = '';
    }
  });
  await page.locator('#kamiPdf').click();
  await expect(page.locator('#kamiMsg')).toHaveText('紙を 作っています…');
  const r = await page.evaluate(() => {
    const t = (id) => document.getElementById(id).getBoundingClientRect();
    return {
      maki: window.scrollY,
      jun: ['kamiSeg', 'err', 'meisaiGaiObi', 'seikyuShirase', 'kamiMsg', 'kamiMado'].map(
        (id) => t(id).top
      ),
      soko: t('kamiMsg').bottom,
      yoko: Math.abs(
        (t('kamiMsg').top + t('kamiMsg').bottom - t('kamiPdf').top - t('kamiPdf').bottom) / 2
      ),
      naka: document.getElementById('kamiMado').contains(document.getElementById('kamiPdf')),
      moto: document.getElementById('kamiCard').contains(document.getElementById('motoHyou')),
      // 知らせの すぐ 後ろに #msg（会社の 訳）
      msg: document.getElementById('meisaiGaiObi').nextElementSibling.id,
    };
  });
  expect(r.maki).toBe(0);
  expect(r.jun).toEqual([...r.jun].sort((a, b) => a - b));
  expect(r.soko).toBeLessThan(664 - 60); // 下の 帯より 上
  expect(r.yoko, 'PDF と 同じ 行').toBeLessThanOrEqual(1);
  expect([r.naka, r.moto, r.msg]).toEqual([false, false, 'msg']);
});
