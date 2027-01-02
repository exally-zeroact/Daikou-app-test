// ============================================================
// ★★売上表の 紙（日ごと・A4縦）★★ 2026-12-20 U2b2（紙 reports/daikome_uriage_a4_u2b2_v3）
//   R10d 札＝画面の 合計（別の 作り＝UriageAgg）・合計の 行＝出した 行の 和
//   R8   保存の 後も 請求書・電子決済が 消えない（行が 在る 業務／行が 無い 業務）
//   R7   お金が 読めない 時は 紙を 出さず 訳ごとの 字（開き直して 直らない 時は「もう一度読む」を 出さない）
//   MIKIRE-ALL 280〜440幅＋横向きで 紙が 画面から はみ出さず 合計の 行まで 紙の 中（WebKit の 組にも 入れた）
//   わざと壊す 案：uriage.html の saveEdit を 返りだけに 戻す ⇒ R8 が 赤／kaneDameJi を 外す ⇒ R7 が 赤
//   ★赤が 画面と 紙の 食い違い（前からの 差）なら 守りを 足さず 司さんへ（紙 R10d）★
// ============================================================
const { test, expect } = require('@playwright/test');
const { deta, tomatta } = require('./_uriage-gamen.js');
const { hiraku } = require('./_kane-kura.js');

const CO = '11111111-2222-3333-4444-555555555555';
const co = { company_id: CO, name: '見張り用' };
test.use({ timezoneId: 'Asia/Tokyo' });

function shift(id, dev, hi, yen, meterDenshi, excluded) {
  return {
    shift_id: id,
    company_id: CO,
    device_id: dev,
    started_at: hi + 'T20:00:00+09:00',
    ended_at: hi + 'T23:00:00+09:00',
    elapsed_sec: 10800,
    fare_total_yen: yen,
    trip_count: 1,
    actual_total_m: 1000,
    total_distance_m: 2000,
    excluded: !!excluded,
    denshi_meter_yen: meterDenshi === undefined ? null : meterDenshi,
    denshi_uchi_ochi_at: null,
  };
}
function kura(mashi) {
  const T = {
    dk_shifts: [
      shift('s1', 'd1', '2026-12-21', 10000, 3000), // 1番目の 日・メーターの 電子決済
      shift('s2', 'd2', '2026-12-25', 8000, null), // 5番目・行 在り（請求書・電子決済を 打った）
      shift('s4', 'd2', '2027-01-03', 4000, null, true), // 14番目・除いた 業務
      shift('s3', 'd1', '2027-01-05', 9000, null), // 16番目・売上の 直し
      shift('s5', 'd2', '2027-01-10', 6000, 1000), // 21番目・行 無し・メーターの 電子決済
    ],
    dk_shift_edits: [
      {
        shift_id: 's2',
        company_id: CO,
        toll_yen: 500,
        seikyu_yen: 2000,
        denshi_uchi_yen: 1000,
        denshi_uchi_kieta: null,
        uriage_yen: null,
        uriage_at: null,
      },
      {
        shift_id: 's3',
        company_id: CO,
        toll_yen: 0,
        seikyu_yen: null,
        denshi_uchi_yen: null,
        denshi_uchi_kieta: null,
        uriage_yen: 7000,
        uriage_at: '2027-01-06T10:00:00+09:00',
      },
    ],
    dk_manual_days: [
      // メーターの 日に 手で 入れた 電子決済・請求書（売上も お金も 数えない＝足さない・2027-01-02 M1）
      {
        company_id: CO,
        device_id: 'd1',
        work_date: '2026-12-21',
        sales_yen: 4000,
        denshi_yen: 700,
        seikyu_hi_yen: 600,
        denshi_jun: 'make', // 乗車が 後＝手の 額は 使わない（M1c）
        seikyu_jun: 'make',
        seikyu_ato: 0,
        seikyu_ban: 7,
      },
      // 手で 入れた 日
      {
        company_id: CO,
        device_id: 'd3',
        work_date: '2027-01-08',
        sales_yen: 6000,
        toll_yen: 300,
        seikyu_hi_yen: null,
        seikyu_jun: null,
        seikyu_ato: 0,
        seikyu_ban: null,
      },
    ],
    dk_device_labels: [
      { company_id: CO, device_id: 'd1', label: '1号車', sort_order: 1 },
      { company_id: CO, device_id: 'd2', label: '2号車', sort_order: 2 },
      { company_id: CO, device_id: 'd3', label: '3号車', sort_order: 3 },
    ],
    dk_sales_settings: [{ company_id: CO, kaisha_shime_hi: 20 }],
    dk_payroll_settings: [
      {
        company_id: CO,
        period_end_mode: 'shime',
        period_shime: { kind: 'tsuki', hi: [20], nazuke: 'shime' },
      },
    ],
    dk_month_extras: [],
    dk_day_extras: [],
    dk_meisai_hi_goukei: [],
    dk_meisai_gyoumu_goukei: [],
  };
  if (mashi) mashi(T);
  return T;
}

async function kamiMade(page) {
  await page.waitForFunction(
    () =>
      document.querySelector('#kamiMado .g-hi tr.g-kei') &&
      window.__uriageKane &&
      !window.__uriageKane.dame,
    null,
    { timeout: 20000 }
  );
  await page.waitForTimeout(500);
}
function yen(s) {
  const m = String(s || '').match(/-?[\d,]+/);
  return m ? Number(m[0].replace(/,/g, '')) : null;
}
async function kamiYomu(page) {
  return page.evaluate(() => {
    const w = document.querySelector('#kamiMado');
    const v = Array.from(w.querySelectorAll('.g-ookii')).map((x) => x.textContent);
    const rows = Array.from(w.querySelectorAll('tbody tr')).map((tr) =>
      Array.from(tr.querySelectorAll('td')).map((td) => td.textContent)
    );
    const t = document.querySelector('.totalrow');
    return {
      v: v,
      rows: rows,
      gamen: t ? t.querySelector('.ramt').textContent : '',
      gamenSub: t ? t.querySelector('.rsub').textContent : '',
      kane: window.__uriageKane,
      msg: (document.getElementById('kamiMsg') || {}).textContent || '',
    };
  });
}

test('★R10d 札＝画面の 合計・合計の 行＝出した 行の 和・31行（12/21〜1/20）★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page, '/uriage.html', { T: kura(), co: co });
  await kamiMade(page);
  const r = await kamiYomu(page);
  // 31日＋合計
  expect(r.rows.length).toBe(32);
  expect(r.rows[0][0]).toBe('12/21（月）');
  expect(r.rows[30][0]).toBe('1/20（水）');
  // 札＝画面の 合計（別の 作り）
  // 札は 売上 1つ（引いた 実費の 札は 2026-12-20 司さんの 決めで 消した）・引いた 額は 画面の 行で 見る
  expect(r.v.length, '★紙の 札が 売上 1つで ない★').toBe(1);
  const uri = yen(r.v[0]);
  expect(uri, '★紙の 売上 ≠ 画面の 合計★').toBe(yen(r.gamen));
  const m = r.gamenSub.match(/経費 −\D*([\d,]+)/);
  const hiku = m ? yen(m[1]) : 0;
  // 手で 書いた 円：売上 10000＋7500＋7000＋5700＋6000（除いた 4000 は 入らない）
  expect(uri).toBe(36200);
  expect(hiku).toBe(800);
  // 合計の 行＝出した 行の 和（KANE の 和）
  const k = r.kane.hi;
  ['genkin', 'seikyu', 'denshi'].forEach((f, i) => {
    let s = 0;
    for (let d = 1; d <= 31; d++) s += Math.round((k[d] && k[d][f]) || 0);
    const kei = yen(r.rows[31][i + 1]);
    expect(kei === null ? 0 : kei, '★合計の 行 ' + f + '★').toBe(s);
  });
  // 日の 行：12/21 請求書＝0（手で 入れた 600 は 足さない・M1）・電子決済＝メーターの 3000 だけ（手の 700 は 足さない）／12/25 請求書 2000・電子決済 1000（手で 書いた 円）
  expect(r.rows[0][2]).toBe('0'); // 記録の 在る 日の 0円＝「0」（9359aea47・「—」は 記録の 無い 日だけ）
  expect(yen(r.rows[0][3])).toBe(k[1].denshi);
  expect(k[1].denshi).toBe(3000);
  expect(r.rows[4].slice(2)).toEqual(['2,000', '1,000']);
  expect(r.rows[13].slice(1)).toEqual(['—', '—', '—']); // 除いた 業務の 日＝「—」
  expect(r.msg).not.toContain('出せません');
  expect(err).toEqual([]);
});

async function hozon(page, sid, v) {
  // 開いて いない 時だけ 押す（2回目に 押すと 閉じる）
  await page.evaluate((sid) => {
    // 元の 表は 閉じた <details> の 中＝開いてから（閉じたままだと 欄が 見えない）
    const m = document.getElementById('motoHyou');
    if (m) m.open = true;
    if (document.querySelector('.yen[data-sid="' + sid + '"]')) return;
    const b = document.querySelector('.rmore[data-key="d2"]');
    if (b) b.click();
  }, sid);
  const i = page.locator('.yen[data-sid="' + sid + '"][data-f="toll"]');
  await expect(i).toHaveCount(1, { timeout: 10000 });
  await i.fill(String(v));
  await i.dispatchEvent('change');
}

test('★R8 保存の 後も 請求書・電子決済が 消えない（行 在り／行 無し）★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page, '/uriage.html', { T: kura(), co: co });
  await kamiMade(page);
  // (1) 行が 在る 業務（請求書 2000・電子決済 1000）の 高速代を 800 に
  await hozon(page, 's2', 800);
  await page.waitForFunction(
    () => window.__uriageKane.hi[5] && window.__uriageKane.hi[5].keihi === 800
  );
  let r = await kamiYomu(page);
  expect(r.kane.dame).toBe('');
  expect(r.kane.hi[5].seikyu).toBe(2000);
  expect(r.kane.hi[5].denshi).toBe(1000);
  await page.waitForTimeout(400);
  r = await kamiYomu(page);
  expect(r.rows[4].slice(2), '★紙の 12/25 の 請求書・電子決済が 消えた★').toEqual([
    '2,000',
    '1,000',
  ]);
  // (2) 行が 無い 業務の 高速代を 200 に ⇒ 止めない・電子決済＝メーターの 1000
  await hozon(page, 's5', 200);
  await page.waitForFunction(
    () =>
      !window.__uriageKane.dame &&
      window.__uriageKane.hi[21] &&
      window.__uriageKane.hi[21].keihi === 200,
    null,
    { timeout: 10000 }
  );
  await page.waitForTimeout(400);
  r = await kamiYomu(page);
  expect(r.kane.hi[21].denshi).toBe(1000);
  expect(r.msg).not.toContain('読めない');
  expect(r.rows[20][3], '★紙の 1/10 の 電子決済★').toBe('1,000');
  expect(err).toEqual([]);
});

// ★先に 読める 倉庫で 表が 出る 事を 見る★（止まった 印だけ 数えると いつも 緑に なる）
async function yoiTsuki(page) {
  await hiraku(page, '/uriage.html', { T: kura(), co: co });
  await deta(expect, page);
}
async function tomeMade(page) {
  await page.waitForFunction(
    () =>
      window.__uriageKane &&
      window.__uriageKane.dame &&
      /出せません/.test((document.getElementById('kamiMsg') || {}).textContent || ''),
    null,
    { timeout: 20000 }
  );
  return page.evaluate(() => ({
    msg: document.getElementById('kamiMsg').textContent,
    hyou: !!document.querySelector('.totalrow'),
  }));
}

test('★R7 メーターの 電子決済が 壊れた 日＝その 日の 字・紙は 出さない・表は 出す★', async ({
  page,
}) => {
  await yoiTsuki(page);
  await hiraku(page, '/uriage.html', {
    T: kura((T) => T.dk_shifts.push(shift('s9', 'd1', '2026-12-23', 1000, 2000))),
    co: co,
  });
  const r = await tomeMade(page);
  expect(r.msg).toBe('メーターの電子決済を読めません（12月23日）。PDFを出せません');
  expect(r.msg).not.toContain('もう一度読む');
  await tomatta(expect, page);
  expect(r.hyou, '★画面の 表まで 止めた★').toBe(true);
});

test('★R7 お金の 記録が 読めない＝「もう一度読む」の 字・紙は 出さない★', async ({ page }) => {
  await yoiTsuki(page);
  await hiraku(page, '/uriage.html', { T: kura(), co: co, bad: ['dk_day_extras'] });
  const r = await tomeMade(page);
  expect(r.msg).toBe(
    '請求書・電子決済を読めないので、PDFを出せません。「もう一度読む」を押してください'
  );
  await tomatta(expect, page);
  expect(r.hyou).toBe(true);
});

// ★MIKIRE-ALL★ 280〜440幅＋横向き：画面が 横に はみ出さず 紙の 合計の 行が 紙の 窓の 中
for (const size of [
  { width: 280, height: 640 },
  { width: 320, height: 640 },
  { width: 375, height: 740 },
  { width: 440, height: 900 },
  { width: 740, height: 360 },
]) {
  test('★見切れない ' + size.width + '×' + size.height + '★', async ({ page }) => {
    await hiraku(page, '/uriage.html', { T: kura(), co: co, size: size });
    await kamiMade(page);
    const r = await page.evaluate(() => {
      const w = document.querySelector('#kamiMado');
      const wr = w.getBoundingClientRect();
      const s = w.querySelector('tr.g-kei').getBoundingClientRect();
      return {
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
        wRight: wr.right,
        sumBottom: s.bottom,
        wBottom: wr.bottom,
        rows: w.querySelectorAll('tbody tr').length,
      };
    });
    expect(r.sw, '★画面が 横に はみ出す★').toBeLessThanOrEqual(r.iw);
    expect(r.wRight).toBeLessThanOrEqual(r.iw + 1);
    expect(r.rows).toBe(32);
    expect(r.sumBottom, '★合計の 行が 紙の 窓から 切れる★').toBeLessThanOrEqual(r.wBottom + 1);
  });
}
