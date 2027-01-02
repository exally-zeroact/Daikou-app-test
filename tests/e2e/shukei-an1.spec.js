// ============================================================
// ★★見張り：月次集計の 札＝数字の 画面（案1）★★ 2026-12-27 J9b
//   司さんが 12-26 に 選んだ 絵。縮めた 紙の 代わりに、紙と 同じ 数字を 行で 出す（紙は PDF で 出る）。
//   ★額は 手で 書く★：3台・12月。画面の 行 ＝ PDF に 渡す 紙の マス を 両方 この 手の 額と 比べる。
//   倉庫は 偽物だけ（_kane-kura.js）。負・0・0.4 の 額は 倉庫の 行では 作れない＝紙に 渡す 数だけ 差し替える
//   ★わざと壊して 赤に なった 記録★（2026-12-27・chromium・この 12本の うち）
//     前の 数字を 消さずに 足す＝5本／引く 印を 0 にも 付ける＝2本／負の 名前に − を 付けない＝1本／車が 空でも 表を 出す＝1本
//     字を HTML で 書く＝1本／給料に 期間の 行を 足す＝1本（J9f）／車の 名前を 折らない＝3本／PC で 2列に しない＝1本
//     字と PDF の 行を 数字の 下へ＝1本／PDF を 数字の 箱の 中へ＝12本／紙の 印（span）を 外さない＝2本
//     赤字でも 帯を 出す＝1本／画面の 現金に 売上を 渡す＝1本
//   ★J9c（売上表・年の 2枚）の 壊し★（2026-12-27・chromium・この 26本の うち）
//     直す 前の 版（616cd3777）＝14本／280 でも 1行に する＝6本／境目を 440 に する＝1本／マスごとの 線を 戻す＝8本
//     1行の 形で 真ん中の 3列だけ 上へ ずれる＝3本／PC の 右の 列を 560 に しない＝2本／日付・額を 折れる 様に する＝2本
//     日曜の 色を 出さない＝1本／計の 行を 落とす＝3本／現金と 請求書の 見出しを 入れ替える＝2本／車が 空でも 表を 出す＝2本
//     shukei-joutai（42本）：前の 数字を 消さずに 足す＝7本／gamen が 無い 時に 止めない＝1本／描いた 後に 字を 空に しない＝36本・幅で 作り直す＝4本
//     kami-maki-zurenai（2本）：幅で 作り直す＝1本
//     単体 kami-hyou（72本）：日ごとの 現金に 売上を 渡す＝16本／計を 渡さない＝16本／印（span）を 外さない＝5本／年の 合計に 生の 数＝3本
//       現金と 請求書を 両方で 入れ替える＝2本／紙の HTML を 1字 変える＝1本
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
      window.__na = na;
      window.__mai = [].concat(itas).length;
      window.__kai = (window.__kai || 0) + 1;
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
    const ookii = document.querySelector('#kamiMado .g-ookii');
    o.ookii = ookii && ookii.textContent; // 回数・距離には 無い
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
    ['車', '売上', '経費'],
    ['A&B <b>号</b>', '94,000', '6,000'],
    ['2号車', '60,000', '0'],
    ['3号車', '40,000', '0'],
    ['合計', '194,000', '6,000'],
  ]);
  // 積立＝売上 194,000 の 5%＝9,700
  expect(g.会社に残る分[0]).toEqual(['メーターの合計', '200,000 円']);
  expect(g.会社に残る分[1]).toEqual(['経費', '− 6,000 円']);
  expect(g.会社に残る分[3]).toEqual(['積立（5%）', '− 9,700 円']);
  // ★給料は 月の 合計 1行だけ★ 2027-01-01 J9f（10日ごとの 締めでも 回を 並べない）
  expect(g.給料).toEqual([['合計', '26,790 円']]);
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
    ['積立', '9,700 円'],
  ]);
  expect(g.会社に残る分[2]).toEqual(['給料', '− ' + kyuryo + ' 円']);
  expect(g.会社に残る分[4]).toEqual(['会社に残る分', nokori + ' 円']);
  expect([masu('売上'), masu('経費'), masu('現金'), masu('請求書'), masu('電子決済')]).toEqual([
    '194,000',
    '6,000',
    '144,000',
    '20,000',
    '30,000',
  ]);
  expect([masu('メーターの合計'), masu('− 積立（5%）')]).toEqual(['200,000', '9,700']);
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
    ['積立（5%）', '0 円'],
  ]);
  await kazuKae(page, { keihi: -0.4, kyuryo: 0.6, tsumitate: -1200.7 });
  g = await gamen(page);
  expect(g.会社に残る分.slice(1, 4)).toEqual([
    ['経費', '0 円'],
    ['給料', '− 1 円'],
    ['− 積立（5%）', '-1,201 円'],
  ]);
  expect(g.ue[2]).toEqual(['積立', '-1,201 円']); // 上の 3行は 印を 足さない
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
    ['積立', '200 円'],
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
    '車ごと車ごとの数字を計算できませんでした'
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
    ['車', '売上', '経費'],
    ['合計', '0', '0'],
  ]);
  const ji = await page.locator('#kamiMado').textContent();
  expect(ji).not.toMatch(/[<>—]|NaN|undefined|null/);
  for (const x of [...g.売上, ...g.給料, ...g.会社に残る分, ...g.ue]) expect(x[1]).toBe('0 円');
});

test('★20日締め：期間は 題に 1回だけ（2行目を 出さない）・読み込み中は 空★', async ({ page }) => {
  await hiraku(page);
  await expect(page.locator('#kamiMado')).not.toContainText('締め）');
  await page.unroute('**/js/dk-session.js*');
  await hiraku(page, {
    te: (T) => (T.dk_sales_settings = [{ company_id: CO.company_id, kaisha_shime_hi: 20 }]),
  });
  const g = await gamen(page);
  expect(g.dai).toBe('2026年 12月（11/21 〜 12/20）');
  expect(g.ue.map((x) => x[0])).toEqual(['会社に残る分', '給料', '積立']);
  await expect(page.locator('#kamiMado')).not.toContainText('日締め');
  await page.locator('#kamiYear').click();
  await expect(page.locator('#kamiMado')).not.toContainText('日締め');
  await page.locator('#kamiMonth').click();
  await expect(page.locator('#kamiMado .gm h2').first()).toHaveText(
    '2026年 12月（11/21 〜 12/20）'
  );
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
  await expect(page.locator('#kamiMsg')).toHaveText('PDFを作っています…');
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

// ============================================================
// ★★売上表・回数距離（年）・売上表（年）の 札★★ 2026-12-27 J9c
//   数字は 紙と 同じ 字。6列の 表は 箱が 500px より 狭い 時 1日（1月）を 2行に する（横に すべらせない・司さん）
// ============================================================
const erabu = (page, shu) =>
  page.evaluate((s) => document.querySelector('#kamiSeg [data-shu="' + s + '"]').click(), shu);
const oya = '見張り用_';
// 売上表の 紙（日付が 列）⇒ 1日 1行
const kamiHi = (k) => {
  const o = [];
  k.forEach((r, i) => {
    if (r[0] !== '日') return;
    r.slice(1).forEach((na, j) => o.push([na, ...k.slice(i + 1, i + 6).map((x) => x[j + 1])]));
  });
  return o;
};
const kamiOsu = async (page) => {
  await page.locator('#kamiPdf').click();
  return page.evaluate(() => ({
    k: window.__kami,
    dai: window.__dai,
    na: window.__na,
    kai: window.__kai,
    mai: window.__mai,
  }));
};
const ZERO5 = ['0', '0', '0', '0', '0'];
const NASHI5 = ['—', '—', '—', '—', '—']; // 記録の 無い 日（紙は 0 の まま）

test('★売上表：手で 書いた 額 ＝ 画面 ＝ 渡す 紙の マス・日曜は 薄い 赤・計の 名前に 期間★', async ({
  page,
}) => {
  await hiraku(page);
  await erabu(page, 'uriM');
  const g = await gamen(page);
  expect(g.dai).toBe('2026年 12月');
  expect(g.ookii).toBe('194,000 円');
  expect(g.ue).toEqual([
    ['メーターの合計', '200,000 円'],
    ['経費', '− 6,000 円'],
    ['売上', '194,000 円'],
    ['現金', '144,000 円'],
    ['請求書', '20,000 円'],
    ['電子決済', '30,000 円'],
  ]);
  expect(g.車ごと).toEqual([
    ['車', '売上', '経費'],
    ['A&B <b>号</b>', '94,000', '6,000'],
    ['2号車', '60,000', '0'],
    ['3号車', '40,000', '0'],
    ['合計', '194,000', '6,000'],
  ]);
  const h = g.日ごと;
  expect(h).toHaveLength(34); // 見出し＋31日＋計 2つ（月の 合計は 出さない）
  expect(h[0]).toEqual(['日付', '売上', '現金', '請求書', '電子決済', '経費']);
  expect(h[1]).toEqual(['12/1（火）', ...NASHI5]);
  // 12/5：現金＝100,000−20,000−30,000−6,000＝44,000
  expect(h[5]).toEqual(['12/5（土）', '94,000', '44,000', '20,000', '30,000', '6,000']);
  expect(h[6]).toEqual(['12/6（日）', '60,000', '60,000', '0', '0', '0']);
  expect(h[15]).toEqual(['12/15（火）', '40,000', '40,000', '0', '0', '0']);
  expect(h[17]).toEqual([
    '前半の計（12/1 〜 12/16）',
    '194,000',
    '144,000',
    '20,000',
    '30,000',
    '6,000',
  ]);
  expect(h[18]).toEqual(['12/17（木）', ...NASHI5]);
  expect(h[33]).toEqual(['後半の計（12/17 〜 12/31）', ...ZERO5]);
  // 日曜＝行と 日付の マスが 紙の マスと 同じ 薄い 赤
  const aka = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.g-okane tbody tr'))
      .filter((r) =>
        [r, r.cells[0]].every((x) => getComputedStyle(x).backgroundColor === 'rgb(253, 234, 234)')
      )
      .map((r) => r.cells[0].textContent)
  );
  expect(aka).toEqual(['12/6（日）', '12/13（日）', '12/20（日）', '12/27（日）']);

  const k = await kamiOsu(page);
  expect([k.dai, k.na, k.mai, k.kai]).toEqual([g.dai, oya + '売上表_2026-12', 1, 1]);
  expect(k.k.slice(1, 5)).toEqual(g.車ごと.slice(1));
  // 紙は「5土」・計は「計」。数字は 1マスずつ 同じ
  const kh = kamiHi(k.k);
  expect(kh.map((r) => r.slice(1))).toEqual(
    h.slice(1).map((r) => r.slice(1).map((x) => (x === '—' ? '0' : x)))
  );
  expect(kh.map((r) => r[0])).toEqual(
    h.slice(1).map((r) => (/計/.test(r[0]) ? '計' : r[0].replace(/^12\/(\d+)（(.)）$/, '$1$2')))
  );
  expect(page.__err).toEqual([]);
});

test('★売上表（年）と 回数・距離（年）：手で 書いた 額 ＝ 画面 ＝ 渡す 紙の マス★', async ({
  page,
}) => {
  await hiraku(page);
  await erabu(page, 'uriY');
  let g = await gamen(page);
  expect(g.dai).toBe('2026年');
  expect(g.ookii).toBe('194,000 円');
  expect(g.ue).toEqual([
    ['メーターの合計', '200,000 円'],
    ['経費', '− 6,000 円'],
    ['売上', '194,000 円'],
    ['現金', '144,000 円'],
    ['請求書', '20,000 円'],
    ['電子決済', '30,000 円'],
  ]);
  expect(g.月ごと).toHaveLength(14);
  expect(g.月ごと[0]).toEqual(['月', '売上', '現金', '請求書', '電子決済', '経費']);
  expect(g.月ごと[1]).toEqual(['1月', '—', '—', '—', '—', '—']); // 記録の 無い 月
  const gaku = ['194,000', '144,000', '20,000', '30,000', '6,000'];
  expect(g.月ごと[12]).toEqual(['12月', ...gaku]);
  expect(g.月ごと[13]).toEqual(['合計', ...gaku]);
  let k = await kamiOsu(page);
  expect(k.k).toEqual(g.月ごと);
  expect([k.dai, k.na, k.mai, k.kai]).toEqual(['2026年', oya + '売上表_2026年', 1, 1]);

  await erabu(page, 'soukouN');
  g = await gamen(page);
  expect(g.dai).toBe('2026年');
  expect(g.ookii).toBe(null); // 大きい 字は お金だけ
  // 3回×3台・9.0km×3・20.0km×3
  expect(g.ue).toEqual([
    ['回数', '9'],
    ['実車距離', '27.0 km'],
    ['総走行距離', '60.0 km'],
  ]);
  expect(g.月ごと).toHaveLength(14);
  expect(g.月ごと[0]).toEqual(['月', '回数', '実車距離', '総走行距離']);
  expect(g.月ごと[1]).toEqual(['1月', '—', '—', '—']);
  expect(g.月ごと[12]).toEqual(['12月', '9', '27.0', '60.0']);
  expect(g.月ごと[13]).toEqual(['合計', '9', '27.0', '60.0']);
  k = await kamiOsu(page);
  expect(k.k).toEqual(g.月ごと);
  expect([k.dai, k.na, k.mai, k.kai]).toEqual(['2026年', oya + '回数距離_2026年', 1, 2]);
  expect(await page.locator('#kamiMado').textContent()).not.toMatch(/[<>]|NaN|undefined|null| 円/);
  expect(page.__err).toEqual([]);
});

test('★20日締めの 売上表：題・初めの 日・計の 名前★', async ({ page }) => {
  await hiraku(page, {
    te: (T) => (T.dk_sales_settings = [{ company_id: CO.company_id, kaisha_shime_hi: 20 }]),
  });
  await erabu(page, 'uriM');
  const g = await gamen(page);
  expect(g.dai).toBe('2026年 12月（11/21 〜 12/20）');
  expect(g.日ごと).toHaveLength(33);
  expect(g.日ごと[1][0]).toBe('11/21（土）');
  expect(g.日ごと[16]).toEqual([
    '前半の計（11/21 〜 12/5）',
    '94,000',
    '44,000',
    '20,000',
    '30,000',
    '6,000',
  ]);
  expect(g.日ごと[32].slice(0, 2)).toEqual(['後半の計（12/6 〜 12/20）', '100,000']);
  await page.locator('#kamiTsuki').selectOption('10');
  await expect(page.locator('.g-okane tbody tr').first().locator('td').first()).toHaveText(
    '9/21（月）'
  );
});

test('★売上表：負・1円・0.4円・「—」は 紙の 字の まま・− を 足さない★', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    window.KamiShukei.uriageTsukiData = () => ({
      uriage: -1201,
      genkin: 1,
      seikyu: 0.4,
      denshi: null,
      keihi: 6660,
      cars: [{ name: '甲', uriage: -1201, jippi: 6660 }],
      hi: { 1: { uriage: -1200.6, genkin: 1, seikyu: 0.4, denshi: 0, keihi: 6660 } },
    });
  });
  await erabu(page, 'uriM');
  const g = await gamen(page);
  expect(g.ookii).toBe('-1,201 円');
  expect(g.ue).toEqual([
    ['メーターの合計', '5,459 円'],
    ['経費', '− 6,660 円'],
    ['売上', '-1,201 円'],
    ['現金', '1 円'],
    ['請求書', '0 円'],
    ['電子決済', '— 円'],
  ]);
  expect(g.日ごと[1]).toEqual(['12/1（火）', '-1,201', '1', '0', '0', '6,660']);
  expect(g.車ごと[1]).toEqual(['甲', '-1,201', '6,660']);
});

test('★売上表：車ごとが 作れない 時は 訳だけ・日ごとは 出る・PDF も 押せる★', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    window.CarName.nameMap = () => {
      throw new Error('boom x');
    };
  });
  await erabu(page, 'uriM');
  await expect(page.locator('#kamiMado .g-kuruma')).toHaveText(
    '車ごと車ごとの数字を計算できませんでした'
  );
  await expect(page.locator('#kamiMado .g-kuruma table')).toHaveCount(0);
  await expect(page.locator('#kamiMado .g-okane tr')).toHaveCount(34);
  await expect(page.locator('#kamiPdf')).toBeEnabled();
});

test('★前の 年・別の 会社で 開き直す ⇒ 3つの 札とも 前の 数字が 残らない★', async ({ page }) => {
  await hiraku(page);
  for (const [shu, ji] of [
    ['uriM', '41,000'],
    ['uriY', '41,000'],
    ['soukouN', '20.0'],
  ]) {
    await erabu(page, shu);
    await expect(page.locator('#kamiMado .gm')).toContainText(
      shu === 'soukouN' ? '60.0' : '194,000'
    );
    const sugu = await page.evaluate(() => {
      document.getElementById('prevY').click();
      return document.getElementById('kamiMado').textContent;
    });
    expect(sugu, shu).toBe('');
    await expect(page.locator('#kamiMado .gm h2').first()).toContainText('2025年');
    await expect(page.locator('#kamiMado .gm'), shu).toContainText(ji);
    await expect(page.locator('#kamiMado .gm'), shu).not.toContainText(/194,000|60\.0/);
    await page.locator('#nextY').click();
    await expect(page.locator('#kamiMado .gm h2').first()).toContainText('2026年');
  }
  await page.unroute('**/js/dk-session.js*');
  await hiraku(page, {
    te: (T) => {
      T.dk_shifts = [shift('z1', 'd1', '2026-12-03', 7000)];
      T.dk_shift_edits = [];
    },
  });
  for (const shu of ['uriM', 'uriY']) {
    await erabu(page, shu);
    await expect(page.locator('#kamiMado .g-ookii')).toHaveText('7,000 円');
    await expect(page.locator('#kamiMado .gm')).not.toContainText('194,000');
  }
});

// 8桁×5列＝1日で：メーター 99,999,999・請求書 30,000,000・電子 20,000,000・高速 10,000,000
//   ⇒ 売上 89,999,999・現金 39,999,999。7桁の 日・5桁の 日（元の 3台）も 混ぜる
const keta8 = (T) => {
  T.dk_shifts.push(
    shift('k8', 'd2', '2026-12-08', 99999999, { denshi_meter_yen: 20000000 }),
    shift('k7', 'd4', '2026-12-27', 1234567),
    shift('k6', 'd5', '2026-12-28', 12345678)
  );
  T.dk_shift_edits.push(edit('k8', { toll_yen: 10000000, seikyu_yen: 30000000 }));
  T.dk_device_labels.push(fuda('d4', NAGAI[0], 4), fuda('d5', NAGAI[1], 5));
};
const GYOU8 = ['12/8（火）', '89,999,999', '39,999,999', '30,000,000', '20,000,000', '10,000,000'];
// 1つの 札の 形を 測る＝悪い 所の 一覧と 6列の 表の 形
const hakaru = (page) =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const o = [];
    if (document.documentElement.scrollWidth > vw)
      o.push('頁 ' + document.documentElement.scrollWidth);
    const box = (e) => e.getBoundingClientRect();
    document.querySelectorAll('#kamiMado .gm table').forEach((t) => {
      if (box(t).width > t.parentElement.clientWidth + 0.5) o.push('表が 箱より 広い');
      t.querySelectorAll('th, td').forEach((c) => {
        if (!c.textContent) return;
        const r = document.createRange();
        r.selectNodeContents(c);
        const b = box(r);
        if (b.left < 0 || b.right > vw || b.width > box(c).width + 0.5)
          o.push('はみ出し ' + c.textContent);
        // 折れて よいのは 車の 名前と 計の 名前だけ
        const na = c.cellIndex === 0 && (c.closest('.g-han') || c.closest('.g-kuruma'));
        if (!na && new Set(Array.from(r.getClientRects(), (x) => Math.round(x.top))).size > 1)
          o.push('折れ ' + c.textContent);
      });
    });
    const h = document.querySelector('#kamiMado .g-okane');
    if (!h) return { o };
    const px = (v) => Math.round(parseFloat(v) || 0);
    const dan = new Set();
    h.querySelectorAll('tr').forEach((r) => {
      const c = Array.from(r.cells, (x) => {
        const g = document.createRange();
        g.selectNodeContents(x);
        return Math.round(box(g).top);
      });
      const ji = r.cells[0].textContent;
      // 1行の 形＝6つとも 同じ 高さ／2行の 形＝日付・売上・経費 と 現金・請求書・電子決済
      // 前半・後半の 計（2026-12-31 J9e）＝広い 時は 1行（名前は 包みの 丸めで 1px まで）／
      //   狭い 時は 名前だけで 1行 → 売上・経費 → 現金・請求書・電子決済
      const kei = r.className.includes('g-han');
      const su1 = new Set(c.slice(1)).size === 1;
      const naUe = c[1] - c[0]; // 名前の 行の 高さ（1行＝20〜35px・折れると 40 を 超える）
      if (new Set(c).size === 1 || (kei && su1 && Math.abs(naUe) <= 1)) dan.add(1);
      else if (kei) {
        const ue = c[1] === c[5] && naUe >= 20 && naUe <= 35;
        if (ue && c[2] === c[3] && c[3] === c[4] && c[2] > c[1]) dan.add(2);
        else o.push('段が ずれた ' + ji + ' ' + c);
      } else if (c[0] === c[1] && c[1] === c[5] && c[2] === c[3] && c[3] === c[4] && c[2] > c[1])
        dan.add(2);
      else o.push('段が ずれた ' + ji + ' ' + c);
      const s = getComputedStyle(r);
      if (px(s.borderBottomWidth) !== 1) o.push('行の 下の 線 ' + ji);
      if (px(s.borderTopWidth) !== (r.className.includes('g-goukei') ? 2 : 0))
        o.push('行の 上の 線 ' + ji);
      Array.from(r.cells).forEach((x) => {
        const t = getComputedStyle(x);
        if (px(t.borderTopWidth) + px(t.borderBottomWidth))
          o.push('1日の 中の 線 ' + x.textContent);
      });
    });
    return { o, dan: [...dan], haba: h.clientWidth };
  });
for (const [w, h] of [
  [280, 653],
  [320, 640],
  [360, 740],
  [390, 844],
  [440, 956],
  [844, 390],
  [1024, 768],
])
  test('★' + w + '×' + h + '：4つの 札とも 横に はみ出さない・1日が 1組★', async ({ page }) => {
    await hiraku(page, { w, h, te: keta8 });
    for (const shu of ['uriM', 'uriY', 'soukouN', 'getsuji']) {
      await erabu(page, shu);
      const r = await hakaru(page);
      expect(r.o, shu).toEqual([]);
      if (/^uri/.test(shu)) expect(r.dan, shu + ' 箱 ' + r.haba).toEqual([r.haba < 560 ? 2 : 1]);
      if (shu === 'uriM')
        await expect(
          page.locator('.g-okane tr').filter({ hasText: '12/8（' }).locator('td')
        ).toHaveText(GYOU8);
      // 字の 大きさ＝6列の 表だけ 375px 以下で 11.5px
      const ji = await page.evaluate(() =>
        Array.from(document.querySelectorAll('#kamiMado .gm table'), (t) => [
          !!t.closest('.g-okane'),
          getComputedStyle(t.querySelector('td')).fontSize,
        ])
      );
      for (const [okane, px] of ji) expect(px, shu).toBe(okane && w <= 375 ? '11.5px' : '13px');
    }
  });

test('★形は 箱の 幅だけで 決まる：559＝2行・560＝1行（8桁×5列が 入る）・PC の 右の 列は 560 以上・回しても 戻る★', async ({
  page,
}) => {
  await hiraku(page, { w: 900, h: 900, te: keta8 });
  const hako = (w) =>
    page.evaluate((x) => (document.getElementById('kamiMado').style.width = x), w ? w + 'px' : '');
  for (const shu of ['uriM', 'uriY']) {
    await erabu(page, shu);
    for (const [w, dan] of [
      [559, 2],
      [560, 1],
      [559, 2],
    ]) {
      await hako(w);
      const r = await hakaru(page);
      expect([r.haba, r.dan, r.o], shu).toEqual([w, [dan], []]);
    }
    await hako(0);
  }
  await erabu(page, 'uriM');
  // 巻き棒の 分（17px）狭い 1024 も
  for (const [w, h, boh, dan] of [
    [1024, 768, 0, 1],
    [1024, 768, 17, 1],
    [390, 844, 0, 2],
    [844, 390, 0, 1],
    [390, 844, 0, 2],
    [1280, 900, 0, 1],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((b) => (document.body.style.marginRight = b + 'px'), boh);
    const r = await hakaru(page);
    expect([r.dan, r.o], w + '−' + boh).toEqual([[dan], []]);
    if (w >= 1024) {
      expect(r.haba).toBeGreaterThanOrEqual(560);
      // 左＝題と 車ごと・右＝日ごと
      const x = await page.evaluate(() =>
        Array.from(document.querySelectorAll('.gm section'), (s) => {
          const b = s.getBoundingClientRect();
          return [Math.round(b.left), Math.round(b.right)];
        })
      );
      expect(x).toHaveLength(3);
      expect(x[1]).toEqual(x[0]);
      expect(x[2][0]).toBeGreaterThan(x[0][1]);
    }
  }
});

test('★字が 広い 字体（Verdana＝要る 幅 538）でも はみ出さない：箱 560 と 1024 の PC★', async ({
  page,
}) => {
  await hiraku(page, { w: 900, h: 900, te: keta8 });
  await page.addStyleTag({
    content: '#kamiMado .gm * { font-family: Verdana, "DejaVu Sans" !important; }',
  });
  for (const shu of ['uriM', 'uriY']) {
    await page.setViewportSize({ width: 900, height: 900 });
    await erabu(page, shu);
    await page.evaluate(() => (document.getElementById('kamiMado').style.width = '560px'));
    let r = await hakaru(page);
    expect([r.haba, r.dan, r.o], shu).toEqual([560, [1], []]);
    await page.evaluate(() => (document.getElementById('kamiMado').style.width = ''));
    await page.setViewportSize({ width: 1024, height: 768 });
    r = await hakaru(page);
    expect([r.dan, r.o], shu + ' 1024').toEqual([[1], []]);
  }
});
