// ============================================================
// ★★見張り：給料の 明細＝1人を 選んだ 時は 紙では なく 行で 見せる★★ 2027-01-01 J10a（司さん 12-26 の 絵）
//
//   名前を 選ぶと、紙の 絵の 代わりに「働いた分・手当・控除・差引支給・時間」と 日ごとの 行（.ms）が 出る。
//   全員は 今まで 通り 紙（tests/e2e/kyuryo-kami-miseru.spec.js）。紙と PDF の 中身は 変えない。
//
//   ★正解は 手で 計算★（画面・計算から 写さない）。会社の 決まり＝みんなの 車の 売上から 積立 5% を 引き 時間で 割り、
//   甲は 30%・最低保証 1,000円／時 の 高い 方。太郎（甲）：
//     8/1 9時間 売上 9,800＋7,400＝17,200 ÷ 16時間 … 30% は 2,757.375 ⇒ 保証 9,000（赤）
//     8/2 9.5時間 売上 11,200 ÷ 9.5時間 … 30% は 3,192 ⇒ 保証 9,500（赤・日曜）
//     8/3 10時間 売上 60,000＋40,000＝100,000 ÷ 20時間 ＝ 1時間 4,750 の 30% × 10 ＝ 14,250（保証 10,000 より 上＝黒）
//     8/4 休み（3号車だけ 走った 日）。計 32,750 円・28.50 時間・全台 16＋9.5＋20 ＝ 45.50
//     手当 3,000＋500・控除 10,000＋200 ⇒ 差引支給 32,750＋3,500−10,200 ＝ 26,050
//
//   ★★わざと壊して 赤に なるのを 見た（2027-01-01 実測・chromium・js/kyuryo.js）★★
//     額の 門（if (gakuDasu)）を 外す ⇒ ⑩ 赤（kyuryo-yomenai-kaisha は 14本 赤）／日の 赤（payByFloor）を 外す ⇒ ① 赤
//     hamiNuru を 呼ばない ⇒ ⑪⑫⑭ 赤／data-haba を 残さない ⇒ ⑬ 赤（打った 字が 消えた）
//     作っている 印（PDF_OSHI）を 釦の disabled だけに する ⇒ ⑮ 赤（描き直したら 押せた）
//     css の「円」（.ms-car > b::after）を 消す ⇒ ⑧ 車の 在る 6本 赤／広い 形の content: none を 消す ⇒ ⑧ 1台・6台 赤
//     「円」を 折れる 形（white-space: normal・幅 3em）に する ⇒ ⑧ 赤
// ============================================================
const { test, expect } = require('@playwright/test');
const { openKyuryo } = require('./kyuryo-harness');

test.use({ timezoneId: 'Asia/Tokyo' });

const IMA = new Date('2026-08-05T12:00:00+09:00');
const TARO = 'ec8d275b-38c0-4d9f-b471-eeb10226a6a9';
const JIRO = '46a60d53-02b7-47ef-829e-6fd03cee1a31';
const SHIRO = '68a78ad3-922c-4caa-88a6-699af99d821f';
const AKA = 'rgb(179, 38, 30)'; // 事務所の 赤 #b3261e
const KURUMA = (n) => '00000000-0000-4000-9000-00000000000' + n;
const DOUGU = 'PDFを作れませんでした。通信を確認して、もう一度押してください';
const KUMENAI = '明細の大きさを確かめられませんでした。読み込み直してください';
const HAIRANAI = '手当・控除が多すぎて明細に入りません。まとめてください';

// ── 見本の データ ──
function hashiru(f, n, hi, jikan, yen) {
  const t = Date.parse(hi + 'T09:00:00Z');
  const s = {
    shift_id: 'ms-' + n + '-' + hi,
    device_id: KURUMA(n),
    started_at: new Date(t).toISOString(),
    ended_at: new Date(t + jikan * 3600000).toISOString(),
    elapsed_sec: jikan * 3600,
    fare_total_yen: yen,
    trip_count: 1,
  };
  f.shifts.push(s);
  return s;
}
function noru(f, hito, n, hi, jikan) {
  f.workHours.push({
    company_id: f.settings[0].company_id,
    work_date: hi,
    employee_id: hito,
    device_id: KURUMA(n),
    hours: jikan,
  });
}
function kuruma(f, n, label) {
  f.labels.push({
    company_id: f.settings[0].company_id,
    device_id: KURUMA(n),
    label: label || n + '号車',
    sort_order: n,
    show_in_slip: true,
  });
}
const adj = (i, kind, label, yen) => ({
  adj_id: 'a' + i,
  employee_id: TARO,
  work_date: '2026-08-02',
  kind,
  label,
  yen,
});
function kihon(f) {
  f.labels = f.labels.filter((l) => l.company_id === f.settings[0].company_id);
  kuruma(f, 3);
  hashiru(f, 1, '2026-08-03', 10, 60000);
  hashiru(f, 2, '2026-08-03', 10, 40000);
  noru(f, TARO, 1, '2026-08-03', 10);
  hashiru(f, 3, '2026-08-04', 5, 5000); // 太郎の 休みの 日だけ 走る 車
  noru(f, JIRO, 3, '2026-08-04', 5);
  f.adjustments = [
    adj(1, 'koujo', '前借り', 10000),
    adj(2, 'teate', 'ガソリン', 3000),
    adj(3, 'koujo', '', 200),
    adj(4, 'teate', '', 500),
  ];
  return f;
}
const ookuAdj = (f, n) => {
  f.adjustments = Array.from({ length: n }, (_, i) =>
    adj(
      i,
      i % 2 ? 'koujo' : 'teate',
      '長い 名前の 手当 その' + (i + 1) + '（ガソリン・駐車場 等）',
      100
    )
  );
  return f;
};

// ── 開く・読む ──
async function hiraku(page, naosu, haba, hito, taka) {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await page.setViewportSize({ width: haba || 1280, height: taka || 900 });
  await openKyuryo(page, naosu || kihon, { ima: IMA });
  await expect(page.locator('#haraiCard')).toBeVisible();
  await page.selectOption('#hitoSel', hito || TARO);
  await expect(page.locator('#slips .ms'), '★1人の 画面が 無い＝何も 見ていない★').toHaveCount(1);
  return err;
}
function yomu(page) {
  return page.evaluate(() => {
    const ms = document.querySelector('#slips .ms');
    const ji = (e) => e.textContent.replace(/\s+/g, ' ').trim();
    const hi = Array.from(ms.querySelectorAll('.ms-hi'));
    return {
      gyou: Array.from(ms.querySelectorAll('.ms-gyou')).map((g) =>
        Array.from(g.children).map(ji).join('|')
      ),
      kikan: ji(ms.querySelector('.ms-ue > span')),
      mida: Array.from(hi[0].children).map(ji),
      // 日付・金額・時間・時間（全台）・車ごと
      hi: hi.slice(1).map((h) =>
        Array.from(h.children)
          .map((c) => ji(c.querySelector('b') || c))
          .join('|')
      ),
      na: hi.slice(1).map((h) => Array.from(h.querySelectorAll('.ms-car > i')).map(ji).join('|')),
      aka: hi.slice(1).map((h) => getComputedStyle(h.querySelector('.ms-pay')).color),
      nichi: hi
        .slice(1)
        .filter((h) => getComputedStyle(h).backgroundColor === 'rgb(253, 240, 239)')
        .map((h) => ji(h.firstElementChild)),
      kami: document.querySelectorAll('#slips .kami-mado, #slips .hn-kami-waku').length,
      gaku: ji(document.querySelector('#slips .kami-ue-gaku')),
    };
  });
}
// ★切れ・重なり★ 見えている 字の 四角が ①親の 箱の 中 ②画面の 中 ③同じ 行の 隣の 字と 重ならない
function kire(page) {
  return page.evaluate(() => {
    const out = [];
    const d = document.documentElement;
    if (d.scrollWidth > d.clientWidth) out.push('横に 動く ' + (d.scrollWidth - d.clientWidth));
    const slip = document.querySelector('#slips .slip');
    const w = document.createTreeWalker(slip, NodeFilter.SHOW_TEXT);
    const kumi = new Map();
    let n = 0;
    while (w.nextNode()) {
      const t = w.currentNode;
      if (!t.textContent.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(t);
      const b = r.getBoundingClientRect();
      if (!b.width) continue; // 出して いない 字
      n++;
      const na = t.textContent.trim().slice(0, 20);
      for (let e = t.parentElement; e && e !== slip; e = e.parentElement) {
        const c = e.getBoundingClientRect();
        if (b.left < c.left - 1 || b.right > c.right + 1 || b.bottom > c.bottom + 2)
          out.push('はみ出し ' + na + ' / ' + e.className);
      }
      if (b.left < -0.5 || b.right > d.clientWidth + 0.5) out.push('画面の 外 ' + na);
      const gyou = t.parentElement.closest('.ms-hi, .ms-gyou, .ms-ue, .kami-ue-gyou');
      if (gyou) {
        if (!kumi.has(gyou)) kumi.set(gyou, []);
        kumi.get(gyou).push({ b, na });
      }
    }
    kumi.forEach((l) => {
      for (let i = 0; i < l.length; i++)
        for (let j = i + 1; j < l.length; j++) {
          const a = l[i].b;
          const c = l[j].b;
          if (
            Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0.5 &&
            Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 2
          )
            out.push('重なり ' + l[i].na + ' と ' + l[j].na);
        }
    });
    if (slip.textContent.includes('…')) out.push('…で 切った 字');
    if (n < 20) out.push('字が 少なすぎる（' + n + '）＝何も 見ていない');
    return Array.from(new Set(out));
  });
}
// 車の 額の「円」（::after）＝kire は 字の 点しか 見ないので 箱（b）ごと 測る
const enTani = (page) =>
  page.evaluate(() => {
    const masu = Array.from(
      document.querySelectorAll('#slips .ms-hi:not(.ms-mida) > .ms-car:not(.ms-kara)')
    );
    const dame = [];
    masu.forEach((m) => {
      const b = m.querySelector('b');
      b.style.alignSelf = 'flex-start'; // 長い 名前が 2行でも 額の 箱を 縦に 伸ばさず 測る
      const r = b.getBoundingClientRect();
      b.style.alignSelf = '';
      const o = m.getBoundingClientRect();
      const na = m.querySelector('i').getBoundingClientRect();
      if (r.left < o.left - 1 || r.right > o.right + 1) dame.push('はみ出し ' + b.textContent);
      if (r.height > parseFloat(getComputedStyle(b).fontSize) * 2)
        dame.push('折れ ' + b.textContent);
      if (na.width && na.right > r.left + 0.5) dame.push('重なり ' + b.textContent);
    });
    return {
      kazu: masu.length,
      tani: Array.from(
        new Set(masu.map((m) => getComputedStyle(m.querySelector('b'), '::after').content))
      ),
      na: Array.from(
        new Set(masu.map((m) => getComputedStyle(m.querySelector('b'), '::before').content))
      ),
      dame,
    };
  });
// 1日 1行か（車の 名前が 見出しに 在る）／車を 下に 名前つきで 並べるか
const ichigyou = (page) =>
  page.evaluate(() => {
    const hako = document.querySelector('.ms-hibako');
    const h = document.querySelectorAll('.ms-hi')[1];
    const car = h.querySelector('.ms-car:not(.ms-kara)');
    return {
      haba: hako.clientWidth,
      ichi:
        Math.abs(
          car.getBoundingClientRect().top - h.querySelector('.ms-pay').getBoundingClientRect().top
        ) < 3,
      shitaNa: getComputedStyle(car.querySelector('i')).display !== 'none',
      midaNa: getComputedStyle(document.querySelector('.ms-mida > .ms-car')).display !== 'none',
    };
  });

// ============================================================
// 字と 額
// ============================================================
test('① 手当・控除 あり＝行と 日ごとの 全部の ますが 手で 計算した 額', async ({ page }) => {
  const err = await hiraku(page);
  const g = await yomu(page);
  expect(g.kami, '★1人の 画面に 紙が 残っている★').toBe(0);
  expect(g.gaku).toBe('26,050 円');
  expect(g.kikan).toBe('8/1 〜 8/10');
  expect(g.gyou).toEqual([
    '働いた分|32,750 円',
    'ガソリン|＋ 3,000 円',
    '手当|＋ 500 円',
    '前借り|− 10,000 円',
    '控除|− 200 円',
    '差引支給額|26,050 円',
    '時間|28.50 時間',
  ]);
  expect(g.mida).toEqual(['日付', '金額', '時間', '全部の車の時間', '1号車', '2号車', '3号車']);
  expect(g.hi).toEqual([
    '8/1(土)|9,000|9.00|16.00|9,800|7,400|—',
    '8/2(日)|9,500|9.50|9.50|11,200|—|—',
    '8/3(月)|14,250|10.00|20.00|60,000|40,000|—',
    '8/4(火)|—|—|—|—|—|—',
    '8/5(水)|—|—|—|—|—|—',
    '8/6(木)|—|—|—|—|—|—',
    '8/7(金)|—|—|—|—|—|—',
    '8/8(土)|—|—|—|—|—|—',
    '8/9(日)|—|—|—|—|—|—',
    '8/10(月)|—|—|—|—|—|—',
    // ★3号車は 太郎の 休みの 日だけ 走った＝0 でなく「—」★
    '合計|32,750|28.50|45.50|81,000|47,400|—',
  ]);
  expect(g.aka.map((c) => c === AKA)).toEqual([true, true].concat(Array(9).fill(false)));
  expect(g.nichi).toEqual(['8/2(日)', '8/9(日)']);
  expect(err).toEqual([]);
});

test('② 手当・控除 なし＝差引支給と 時間だけ', async ({ page }) => {
  await hiraku(page, (f) => {
    kihon(f).adjustments = [];
    return f;
  });
  const g = await yomu(page);
  expect(g.gyou).toEqual(['差引支給額|32,750 円', '時間|28.50 時間']);
  expect(g.gaku).toBe('32,750 円');
});

for (const [na, yen, gaku] of [
  ['マイナス', 40000, '-7,250 円'],
  ['ちょうど 0円', 32750, '0 円'],
])
  test('③ 控除で ' + na + ' ⇒ 差引支給は そのまま 出す', async ({ page }) => {
    await hiraku(page, (f) => {
      kihon(f).adjustments = [adj(1, 'koujo', '前借り', yen)];
      return f;
    });
    const g = await yomu(page);
    expect(g.gyou).toEqual([
      '働いた分|32,750 円',
      '前借り|− ' + yen.toLocaleString('en-US') + ' 円',
      '差引支給額|' + gaku,
      '時間|28.50 時間',
    ]);
    expect(g.gaku).toBe(gaku);
  });

// 保証 0円の 人：8/1 は 17,200×0.95÷16×0.3×9 ＝ 2,757.375／8/2 は 売上 0 ⇒ 0円（赤に しない）
test('④ 働いたが 0円の 日は「0」・休みは「—」', async ({ page }) => {
  await hiraku(page, (f) => {
    daisuu(2, false)(f);
    f.emps[0].pay_floor = 0;
    f.shifts[2].fare_total_yen = 0;
    return f;
  });
  const g = await yomu(page);
  expect(g.hi[0]).toBe('8/1(土)|2,757|9.00|16.00|9,800|7,400');
  expect(g.hi[1]).toBe('8/2(日)|0|9.50|9.50|—|—');
  expect(g.hi[2]).toBe('8/3(月)|—|—|—|—|—');
  expect(g.hi[10]).toBe('合計|2,757|18.50|25.50|9,800|7,400');
  expect(g.aka.includes(AKA), '★保証で 出て いない 日が 赤い★').toBe(false);
});

// 経費が 売上より 多い 車：1,000 − 3,000 ＝ -2,000
test('⑤ 車の 売上が マイナスの 日も そのまま・合計にも 入る', async ({ page }) => {
  await hiraku(page, (f) => {
    daisuu(2, false)(f);
    f.shifts[2].fare_total_yen = 1000;
    f.edits = [
      { shift_id: f.shifts[2].shift_id, company_id: f.settings[0].company_id, toll_yen: 3000 },
    ];
    return f;
  });
  const g = await yomu(page);
  expect(g.hi[1]).toBe('8/2(日)|9,500|9.50|9.50|-2,000|—');
  expect(g.hi[10]).toBe('合計|18,500|18.50|25.50|7,800|7,400');
});

// 四郎（乙・保証 900・退職）8/1 2号車 7時間：17,200×0.95÷16×0.25×7 ＝ 1,787 ＜ 6,300
// 新人（甲）8/3 に 入った 日だけ 2号車 10時間：太郎と 同じ 14,250
test('⑥ 辞めた 人・途中で 入った 人＝働いた 日だけ 出る', async ({ page }) => {
  const naosu = (f) => {
    kihon(f);
    noru(f, SHIRO, 2, '2026-08-01', 7);
    f.emps[3].retired_on = '2026-08-01';
    f.emps.push(
      Object.assign({}, f.emps[0], {
        employee_id: 'shin',
        name: '新人',
        sort_order: 9,
        created_at: '2026-08-03 00:00:00+00',
      })
    );
    noru(f, 'shin', 2, '2026-08-03', 10);
    return f;
  };
  await hiraku(page, naosu, 1280, SHIRO);
  const s = await yomu(page);
  expect(s.gyou).toEqual(['差引支給額|6,300 円', '時間|7.00 時間']);
  expect(s.hi[0]).toBe('8/1(土)|6,300|7.00|16.00|9,800|7,400|—');
  expect(s.hi[2]).toBe('8/3(月)|—|—|—|—|—|—');
  expect(s.hi[10]).toBe('合計|6,300|7.00|16.00|9,800|7,400|—');
  await page.selectOption('#hitoSel', 'shin');
  const n = await yomu(page);
  expect(n.gyou).toEqual(['差引支給額|14,250 円', '時間|10.00 時間']);
  expect(n.hi[0]).toBe('8/1(土)|—|—|—|—|—|—');
  expect(n.hi[2]).toBe('8/3(月)|14,250|10.00|20.00|60,000|40,000|—');
  expect(n.hi[10]).toBe('合計|14,250|10.00|20.00|60,000|40,000|—');
});

// 日給・1回いくら の 内わけ（紙の「うち …」と 同じ 1行）。甲 日給 12,000（代わり）＝2日で 24,000
test('⑦ 日給を 使った 人は「うち 日給 2日」が 出る', async ({ page }) => {
  await hiraku(page, (f) => {
    f.settings[0].pay_extra = { roles: { 甲: { nikkyu: 12000 } } };
    return f;
  });
  const g = await yomu(page);
  expect(g.gyou).toEqual(['差引支給額|24,000 円', '時間|18.50 時間']);
  await expect(page.locator('.ms-uchi')).toContainText('うち 日給 2日');
});

// ============================================================
// 車の 数と 幅
// ============================================================
// 8/1 に n 台（3台目から 7時間ずつ・売上 n×1,000）。太郎は 保証 9,000 の まま
const NAGAI = 'とても長い名前の車両（愛媛500あ12-34・夜だけ）';
const daisuu = (n, nagai) => (f) => {
  f.labels = f.labels.filter((l) => l.company_id === f.settings[0].company_id);
  f.emps[0].name = nagai ? 'とても長い名前の従業員・山田太郎左衛門の介' : f.emps[0].name;
  if (n === 0) f.settings[0].show_car_sales = false;
  if (n === 1) f.labels[1].show_in_slip = false;
  for (let i = 3; i <= n; i++) {
    kuruma(f, i);
    hashiru(f, i, '2026-08-01', 7, i * 1000);
  }
  if (nagai) f.labels.forEach((l) => (l.label = l.label + NAGAI));
  f.adjustments = nagai
    ? [adj(1, 'teate', '長い名前の手当（ガソリン・駐車場・携帯・高速の立替え分など）', 1234567)]
    : [];
  return f;
};
for (const [n, hi1, kei] of [
  [0, '8/1(土)|9,000|9.00|16.00', '合計|18,500|18.50|25.50'],
  [1, '8/1(土)|9,000|9.00|16.00|9,800', '合計|18,500|18.50|25.50|21,000'],
  [
    6,
    '8/1(土)|9,000|9.00|44.00|9,800|7,400|3,000|4,000|5,000|6,000',
    '合計|18,500|18.50|53.50|21,000|7,400|3,000|4,000|5,000|6,000',
  ],
  [
    9,
    '8/1(土)|9,000|9.00|65.00|9,800|7,400|3,000|4,000|5,000|6,000|7,000|8,000|9,000',
    '合計|18,500|18.50|74.50|21,000|7,400|3,000|4,000|5,000|6,000|7,000|8,000|9,000',
  ],
])
  for (const nagai of [false, true])
    test(
      '⑧ 車 ' + n + '台' + (nagai ? '・長い 名前' : '') + '＝どの 幅でも 切れない・重ならない',
      async ({ page }) => {
        await hiraku(page, daisuu(n, nagai), 1280);
        const g = await yomu(page);
        expect(g.hi[0]).toBe(hi1);
        expect(g.hi[10]).toBe(kei);
        expect(g.na[0].split('|').filter(Boolean).length, '★車の 名前が 足りない★').toBe(n);
        if (nagai && n) expect(g.na[0], '★車の 名前を 切った★').toContain('1号車' + NAGAI);
        const mita = {};
        for (const w of [280, 320, 390, 440, 844, 900, 1024, 1280]) {
          await page.setViewportSize({ width: w, height: 900 });
          await expect
            .poll(() => page.evaluate(() => document.documentElement.clientWidth))
            .toBeLessThanOrEqual(w);
          await page.waitForTimeout(350); // 描き直し（150ms）を 待つ
          expect(await kire(page), w + 'px').toEqual([]);
          if (!n) continue;
          const k = await ichigyou(page);
          mita[w] = k;
          // ★1日 1行は 日ごとの 箱が 266＋80×台 以上の 時だけ・8台 からは いつも 下に 並べる★
          const ichi = n < 8 && k.haba >= 266 + 80 * n;
          expect(k.ichi, w + 'px ' + JSON.stringify(k)).toBe(ichi);
          expect(k.midaNa, w + 'px 見出しの 車の 名前').toBe(ichi);
          expect(k.shitaNa, w + 'px 行の 車の 名前').toBe(!ichi);
          // ★下に 並べる 時だけ 額に「円」★（時間（全台）の 真下で 時間に 見えない・合計の 行も）
          const en = await enTani(page);
          expect(en.kazu, '★車の 額が 無い＝何も 見ていない★').toBeGreaterThan(n);
          expect(en.tani, w + 'px 額の 単位').toEqual([ichi ? 'none' : '" 円"']);
          expect(en.na, w + 'px 額の 名（時間の 列に 入る 時だけ）').toEqual([
            ichi ? 'none' : '"売上 "',
          ]);
          expect(en.dame, w + 'px 「円」の はみ出し・折れ').toEqual([]);
        }
        // 両方の 形を 見た（1台は 390 で 1行・6台は 280 で 下に 並ぶ）
        if (n === 1) expect(mita[390].ichi).toBe(true);
        if (n === 6) expect(mita[280].ichi).toBe(false);
      }
    );

// 1か月 31日・9台が 毎日 24時間：全台 9×24×31 ＝ 6,696 時間（4けた＋小数）・売上 1台 31×990,000 ＝ 30,690,000
test('⑨ 月1回 払い・9台・大きい 数でも 切れない・重ならない', async ({ page }) => {
  await hiraku(
    page,
    (f) => {
      daisuu(9, false)(f);
      f.settings[0].period_shime = { kind: 'tsuki', hi: [0], nazuke: 'shime' };
      f.settings[0].period_end_mode = 'shime';
      f.shifts = [];
      f.workHours = [];
      f.manualDays = [];
      for (let d = 1; d <= 31; d++) {
        const hi = '2026-08-' + String(d).padStart(2, '0');
        for (let n = 1; n <= 9; n++) hashiru(f, n, hi, 24, 990000);
        noru(f, TARO, 1, hi, 24);
      }
      return f;
    },
    1280
  );
  const g = await yomu(page);
  // 990,000×9×0.95 ÷ 216時間 × 0.3 × 24時間 ＝ 282,150／日・31日で 8,746,650
  expect(g.hi.length).toBe(32);
  expect(g.hi[0].split('|').slice(0, 5)).toEqual([
    '8/1(土)',
    '282,150',
    '24.00',
    '216.00',
    '990,000',
  ]);
  expect(g.hi[31].split('|').slice(0, 5)).toEqual([
    '合計',
    '8,746,650',
    '744.00',
    '6696.00',
    '30,690,000',
  ]);
  // ★字の 広い 字体でも★ 2027-01-01（CI の 字体で 280px の 月の 合計 744.00・6696.00 が 列から 出た）
  for (const ji of ['', 'Verdana, "DejaVu Sans"']) {
    if (ji)
      await page.addStyleTag({
        content: '#slips .ms-hi, #slips .ms-hi * { font-family: ' + ji + ' !important; }',
      });
    for (const w of [280, 320, 390, 440, 844, 900, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(350);
      expect(await kire(page), w + 'px ' + ji).toEqual([]);
    }
  }
});

// ============================================================
// 出さない 門（額を 出せない 間は .ms を 1つも 出さない・名前は 残る）
// ============================================================
const nashi = async (page) => {
  await expect(page.locator('#slips .ms'), '★額を 出せないのに 1人の 画面が 出た★').toHaveCount(0);
  await expect(page.locator('#slips .kami-ue-na')).toHaveText('テスト太郎');
  await expect(page.locator('#slips .kami-mado')).toHaveCount(0);
};
test('⑩ 読み込み中・読めない ⇒ .ms は 0・名前は 残る・読めたら 戻る', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    const S = window.DKSession;
    const moto = S.softList;
    window.__mode = '';
    window.__hanasu = [];
    S.softList = function (s, p, st) {
      if (!window.__mode || String(p).indexOf('dk_work_hours') !== 0)
        return moto.apply(this, arguments);
      if (st) st.tried++;
      return new Promise((ok) => window.__hanasu.push(ok)).then(() => {
        if (st) st.failed++;
        return [];
      });
    };
  });
  await page.evaluate(() => (window.__mode = 'tome'));
  await page.click('[data-pidx="1"]');
  await expect.poll(() => page.evaluate(() => window.__hanasu.length)).toBe(1);
  await page.evaluate(() => document.getElementById('hitoSel').onchange()); // 読み込み中の 描き直し
  await expect(page.locator('#slips .card.nokori')).toContainText('読み込み中');
  await nashi(page);
  await page.evaluate(() => window.__hanasu[0]());
  await expect(page.locator('#dkUnknownBar')).toBeVisible();
  await expect(page.locator('#slips .card.nokori')).toContainText('読めない記録がある');
  await nashi(page);
  await page.evaluate(() => (window.__mode = ''));
  await page.click('[data-pidx="0"]');
  await expect(page.locator('#slips .ms')).toHaveCount(1);
  expect((await yomu(page)).gaku).toBe('26,050 円');
});

// ============================================================
// 紙に 入らない 知らせ（.ms-hami）と 打ちかけの 手当
// ============================================================
const jitaiGaHairu = (page) =>
  page.evaluate(async () => {
    const ff = new FontFace('DKKami', 'url(vendor/fonts/BIZUDPGothic-Regular.ttf)', {
      sizeAdjust: '140%',
    });
    await ff.load();
    document.fonts.add(ff);
    window.dispatchEvent(new Event('dkkami-yonda'));
  });
const utsu = async (page) => {
  await page.click('#slips [data-meisai-adj]');
  await page.fill('#slips [data-adj-f="label"]', '打ちかけ');
  await page.fill('#slips [data-adj-f="yen"]', '1234');
};
const nokoru = async (page) => {
  await expect(page.locator('#slips [data-adj-f="label"]'), '★打った 字が 消えた★').toHaveValue(
    '打ちかけ'
  );
  await expect(page.locator('#slips [data-adj-f="yen"]')).toHaveValue('1234');
};

test('⑪ 手当・控除 120件 ⇒ [PDF] の 上に 赤い 知らせ・押しても 作らない', async ({ page }) => {
  await kazoeru(page);
  await hiraku(page, (f) => ookuAdj(f, 120), 390);
  const hami = page.locator('#slips .ms-hami');
  await expect(hami).toBeVisible();
  await expect(hami).toHaveText(HAIRANAI);
  const [h, b] = await Promise.all([hami.boundingBox(), PDF(page).boundingBox()]);
  expect(h.y + h.height, '★知らせが [PDF] の 下に 在る★').toBeLessThanOrEqual(b.y);
  expect(await kire(page)).toEqual([]);
  await PDF(page).click();
  await expect(page.locator('#err')).toContainText('多すぎて、明細に入りません');
  await expect(PDF(page), '★止めた 後も 押せない★').toBeEnabled();
  expect(await kazu(page)).toEqual({ h: 0, s: 0, p: 0, d: 0 });
});

// 62件＝控えの 字体では 入り、大きい 字体では 入らない 数（2〜70件を 測った：大きい 字体は 58件から 入らない）
test('⑫ 後から 字体が 入って 入らなく なる ⇒ 知らせが 出る・打ちかけの 手当は 残る', async ({
  page,
}) => {
  await hiraku(page, (f) => ookuAdj(f, 62));
  await expect(page.locator('#slips .ms-hami'), '★初めから 入らない＝見ていない★').toBeHidden();
  await utsu(page);
  await jitaiGaHairu(page);
  expect(await page.evaluate(() => window.__paper.maisu(0).hamidasu)).toBe(true);
  await expect(page.locator('#slips .ms-hami')).toBeVisible();
  await expect(page.locator('#slips .ms-hami')).toHaveText(HAIRANAI);
  await nokoru(page);
});

test('⑬ 高さだけの 大きさ替え（iPhone の 帯）では 描き直さない・幅が 変われば 描き直す', async ({
  page,
}) => {
  await hiraku(page, null, 390, TARO, 844);
  await utsu(page);
  await page.setViewportSize({ width: 390, height: 744 });
  await page.waitForTimeout(500);
  await nokoru(page);
  await page.evaluate(() => (document.querySelector('#slips .ms').dataset.mae = '1'));
  await page.setViewportSize({ width: 360, height: 744 });
  await expect(page.locator('#slips .ms:not([data-mae])')).toHaveCount(1);
});

test('⑭ 紙の 大きさを 測れない ⇒ その 訳を 出す', async ({ page }) => {
  await hiraku(page);
  await expect(page.locator('#slips .ms-hami')).toBeHidden();
  await page.evaluate(() => {
    window.__paper.maisu = () => {
      throw new Error('てすと');
    };
    window.dispatchEvent(new Event('dkkami-yonda'));
  });
  await expect(page.locator('#slips .ms-hami')).toBeVisible();
  await expect(page.locator('#slips .ms-hami')).toHaveText(KUMENAI);
});

// ============================================================
// [PDF]
// ============================================================
const PDF = (page) => page.locator('#slips [data-ms-pdf]');
const kazu = (page) =>
  page.evaluate(() => ({
    h: window.__hiraita,
    s: window.__hozon,
    p: window.__insatsu,
    d: window.__kami.length,
  }));
// 開いた・保存・印刷・作り始めた 数（作る 所は 放すまで 待たせられる）
async function kazoeru(page) {
  await page.addInitScript(() => {
    window.__hiraita = 0;
    window.__hozon = 0;
    window.__insatsu = 0;
    window.__kami = [];
    window.__mon = Promise.resolve();
    window.open = () => {
      window.__hiraita++;
      return { closed: false, focus() {}, close() {} };
    };
    window.print = () => window.__insatsu++;
    const c = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) window.__hozon++;
      else c.call(this);
    };
    let v;
    Object.defineProperty(window, 'KamiEgaku', {
      configurable: true,
      get: () => v,
      set(x) {
        if (x && x.dasu && !x.__mita) {
          x.__mita = true;
          const d = x.dasu;
          x.dasu = function (itas) {
            window.__kami.push(itas.map((t) => (t.el || t).textContent).join(' '));
            const a = arguments;
            return window.__mon.then(() => d.apply(this, a));
          };
        }
        v = x;
      },
    });
  });
}
const tomeru = (page) =>
  page.evaluate(() => {
    window.__mon = new Promise((r) => (window.__hanase = r)); // ★約束を 返さない★（返すと evaluate が 待つ）
  });
const tsukuriHajime = (page, n) =>
  expect.poll(() => page.evaluate(() => window.__kami.length)).toBe(n);

test('⑮ 2度 押しても 開くのは 1つ・作る 間は 描き直しても 押せない・他の 人は 押せる', async ({
  page,
}) => {
  await kazoeru(page);
  const err = await hiraku(page);
  await tomeru(page);
  await expect(PDF(page)).toHaveText('PDF');
  await PDF(page).evaluate((b) => {
    b.click();
    b.click();
  });
  await expect(PDF(page)).toBeDisabled();
  await tsukuriHajime(page, 1);
  // 描き直し（人を 替えて 戻る・幅）
  await page.selectOption('#hitoSel', JIRO);
  await expect(PDF(page), '★別の 人の [PDF] まで 止めた★').toBeEnabled();
  await page.selectOption('#hitoSel', TARO);
  await expect(PDF(page), '★描き直したら 作る 間でも 押せた★').toBeDisabled();
  await page.evaluate(() => (document.querySelector('#slips .ms').dataset.mae = '1'));
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(page.locator('#slips .ms:not([data-mae])')).toHaveCount(1);
  await expect(PDF(page)).toBeDisabled();
  await PDF(page).evaluate((b) => b.click());
  await page.evaluate(() => window.__hanase());
  await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0, d: 1 });
  await expect(PDF(page), '★作り終えても 押せない★').toBeEnabled();
  // 渡した 紙は その人の 紙（手で 計算した 額）
  const kami = await page.evaluate(() => window.__kami[0]);
  for (const x of ['テスト太郎', '26,050', '14,250']) expect(kami).toContain(x);
  expect(kami).not.toContain('テスト次郎');
  // もう一度 押せば もう1つ
  await PDF(page).click();
  await expect.poll(() => kazu(page)).toEqual({ h: 2, s: 0, p: 0, d: 2 });
  expect(err).toEqual([]);
});

test('⑯ 渡した 先が 返らない（iPhone の 共有）⇒ 渡す 時に もう 押せる', async ({ page }) => {
  await kazoeru(page);
  await hiraku(page);
  await PDF(page).click();
  await expect.poll(() => kazu(page)).toEqual({ h: 1, s: 0, p: 0, d: 1 });
  await expect(PDF(page)).toBeEnabled();
  await page.evaluate(() => {
    window.KamiEgaku.dasu = (i, n, k, o) => {
      window.__kami.push('kyouyuu');
      return window.__mon.then(() => {
        o.dekita();
        return new Promise(() => {});
      });
    };
  });
  await tomeru(page);
  await PDF(page).click();
  await tsukuriHajime(page, 2);
  await expect(PDF(page)).toBeDisabled();
  await page.evaluate(() => window.__hanase());
  await expect(PDF(page), '★共有が 返るまで 押せない★').toBeEnabled();
});

test('⑰ 字体が 無い（404）⇒ 印刷 0・訳を 出す・また 押せる', async ({ page }) => {
  await kazoeru(page);
  await page.route('**/vendor/fonts/**', (r) => r.fulfill({ status: 404, body: '' }));
  const err = await hiraku(page);
  await PDF(page).click();
  await expect(page.locator('#err')).toHaveText(DOUGU);
  await expect(PDF(page)).toBeEnabled();
  await page.waitForTimeout(500);
  expect(await kazu(page), '★白紙を 印刷した★').toEqual({ h: 0, s: 0, p: 0, d: 0 });
  expect(err).toEqual([]);
});

for (const [na, kowasu] of [
  [
    '道具を 読む 所',
    () => {
      window.KamiEgaku.yomu = () => new Promise(() => {});
    },
  ],
  [
    '作る 所',
    () => {
      window.__mon = new Promise(() => {});
    },
  ],
])
  test('⑱ ' + na + 'が 返らない ⇒ 30秒で 止める・印刷 0・また 押せる', async ({ page }) => {
    await page.clock.install({ time: IMA });
    await kazoeru(page);
    await hiraku(page);
    await page.addScriptTag({ url: 'js/kami-egaku.js' });
    await page.evaluate(kowasu);
    await PDF(page).click();
    await expect(page.locator('#msg')).toContainText('PDFを作っています');
    await expect(PDF(page)).toBeDisabled();
    if (na === '作る 所') await tsukuriHajime(page, 1);
    await page.clock.runFor(31000);
    await expect(page.locator('#err')).toContainText(
      '時間がかかりすぎたため、PDFを作れませんでした'
    );
    await expect(PDF(page), '★30秒 過ぎても 押せない★').toBeEnabled();
    expect(await kazu(page)).toMatchObject({ h: 0, s: 0, p: 0 });
  });
