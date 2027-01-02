// ============================================================
// ★★売上表の お金の 日ごと（window.__uriageKane）＝月次集計と 1円も 違わない★★ 2026-12-20 U2b1
//   紙 reports/daikome_uriage_a4_u2b1_v4.1_2026-12-20.md R10（b・c・d）
//   1つの 作り物の 倉庫（select の 列だけ 返す・窓は company_id で 400・日の gte/lt/lte を 守る）で 両方を 開く
//   月次集計の 値＝KaneHi.paysTsukuru の 入り口を 1枚 覗き、同じ uriageHi に 通した 物
//   場面：20日締めの 2027年1月（12/21〜1/20）・メーターの 電子決済・打った 電子決済・打った 請求書・実費・
//         月の 電子決済・日の 電子決済・明細・業務の 請求書・手で 入れた 日・メーターの 日に 手で 入れた 電子決済/請求書
//   c) 保存の 後も 同じ（S-a）／d) 会社 2つ（S-c）／b) わざと壊す 案＝shiftQ から denshi_meter_yen を 外す ⇒ c が 赤の 筈
//   ★手で 書いた 円★（式から 作らない）は 下の EXPECT
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const CO = '11111111-2222-3333-4444-555555555555';
const CO2 = '11111111-2222-3333-4444-666666666666';
test.use({ timezoneId: 'Asia/Tokyo' });

function shift(id, dev, hi, yen, meterDenshi) {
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
    excluded: false,
    denshi_meter_yen: meterDenshi === undefined ? null : meterDenshi,
    denshi_uchi_ochi_at: null,
  };
}
const T = {
  dk_shifts: [
    shift('s0', 'd1', '2026-12-20', 5555, null), // 前の 期間（出ない）
    shift('s1', 'd1', '2026-12-21', 10000, 3000),
    shift('s2', 'd2', '2026-12-25', 8000, null),
    shift('s3', 'd1', '2027-01-05', 9000, null),
  ],
  dk_shift_edits: [
    // ★倉庫の 行と 同じ 列★（空の 列も null で 在る＝無い 列は 月次集計が「読めない」で 止める）
    {
      shift_id: 's2',
      company_id: CO,
      toll_yen: 500,
      seikyu_yen: 1200,
      denshi_uchi_yen: 5000,
      denshi_uchi_kieta: null,
      uriage_yen: null,
      uriage_at: null,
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
  dk_month_extras: [{ company_id: CO, ym: '2027-01', denshi_yen: 2000 }],
  dk_day_extras: [{ company_id: CO, pay_date: '2027-01-05', denshi_yen: 1500 }],
  dk_meisai_hi_goukei: [
    { date: '2026-12-21', goukei: 2500 }, // 下の 業務の 請求書と 同じ 明細（本物の 窓は 両方に 出る）
    { date: '2027-01-05', goukei: 4000 },
  ],
  dk_meisai_gyoumu_goukei: [{ shift_id: 's1', date: '2026-12-21', goukei: 2500 }],
};

// ★作り物の 倉庫★（ページの 中で 動く 字）
function tsukuru(kaishaKazu) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = { company_id: CO, name: '見張り用' };
  const list = kaishaKazu > 1 ? [co, { company_id: CO2, name: '別' }] : [co];
  const body = function (T, co, list) {
    const S = window.DKSession;
    function rows(p) {
      const s = String(p);
      const na = s.split('?')[0];
      const q = new URLSearchParams(s.split('?')[1] || '');
      let a = (T[na] || []).slice();
      let sel = null;
      let bad = false;
      q.forEach(function (v, k) {
        if (k === 'select') {
          sel = v === '*' ? null : v.split(',');
          return;
        }
        if (k === 'order' || k === 'limit' || k === 'offset' || k === 'on_conflict') return;
        if (k === 'company_id' && /^dk_meisai_/.test(na)) bad = true; // 窓に company_id は 無い
        const i = v.indexOf('.');
        const op = v.slice(0, i);
        const val = v.slice(i + 1);
        function c(x) {
          if (x === undefined) return undefined;
          return /_at$/.test(k) ? new Date(x).getTime() : String(x);
        }
        a = a.filter(function (r) {
          if (k === 'company_id') return r.company_id === undefined || 'eq.' + r.company_id === v;
          if (v === 'not.is.null') return r[k] !== null && r[k] !== undefined;
          const x = c(r[k]);
          const y = /_at$/.test(k) ? new Date(val).getTime() : val;
          if (x === undefined) return false;
          if (op === 'gte') return x >= y;
          if (op === 'gt') return x > y;
          if (op === 'lt') return x < y;
          if (op === 'lte') return x <= y;
          if (op === 'eq') return String(r[k]) === val;
          return true;
        });
      });
      if (bad) return null;
      const off = Number(q.get('offset') || 0);
      const lim = q.get('limit') ? Number(q.get('limit')) : a.length;
      a = a.slice(off, off + lim);
      return a.map(function (r) {
        if (!sel) return r;
        const o = {};
        sel.forEach(function (k2) {
          if (k2 in r) o[k2] = r[k2];
        });
        return o;
      });
    }
    function res(x) {
      return Promise.resolve(
        x === null
          ? {
              ok: false,
              status: 400,
              json: function () {
                return Promise.resolve({ code: 'x' });
              },
            }
          : {
              ok: true,
              status: 200,
              json: function () {
                return Promise.resolve(x);
              },
            }
      );
    }
    S.ensure = function () {
      return Promise.resolve({ token: 'd' });
    };
    S.goLogin = function () {};
    S.logout = function () {};
    S.rememberedCompanyId = function () {
      return co.company_id;
    };
    S.pickCompany = function () {
      return { mode: 'one', company: co, list: list };
    };
    S.myCompanies = function () {
      return res(list);
    };
    S.rest = function (s, p, opts) {
      if (opts && opts.method === 'POST') return res([]);
      return res(rows(p));
    };
    S.softList = function (s, p, st) {
      if (st) st.tried++;
      const x = rows(p);
      if (x === null) {
        if (st) st.failed++;
        return Promise.resolve([]);
      }
      return Promise.resolve(x);
    };
  };
  return (
    moto +
    ';(' +
    body.toString() +
    ')(' +
    JSON.stringify(T) +
    ',' +
    JSON.stringify(co) +
    ',' +
    JSON.stringify(list) +
    ');'
  );
}

// 月次集計の paysTsukuru を 覗く（KaneHi が 置かれた 時に 包む）
function nozoku() {
  let k;
  Object.defineProperty(window, 'KaneHi', {
    configurable: true,
    get: function () {
      return k;
    },
    set: function (v) {
      const f = v.paysTsukuru;
      v.paysTsukuru = function (o) {
        const r = f(o);
        window.__sk = { o: o, r: r };
        return r;
      };
      k = v;
    },
  });
}

async function hiraku(page, url, kaishaKazu) {
  await page.clock.setFixedTime(new Date('2027-01-10T12:00:00+09:00'));
  await page.addInitScript(nozoku);
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(kaishaKazu),
    })
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
}

async function shukeiNo(page, kaishaKazu) {
  await hiraku(page, '/shukei.html', kaishaKazu);
  await page.waitForFunction(() => window.__sk && window.__sk.o.year === 2027, null, {
    timeout: 20000,
  });
  await page.waitForTimeout(800);
  return page.evaluate(() =>
    window.KaneHi.uriageHi({
      pays: window.__sk.r.pays,
      kikanDates: window.KaishaKikan.kikan(2027, 1, 20).dates,
      byDate: window.__sk.o.ctxByDate,
      genkinDame: false,
    })
  );
}
async function uriageNo(page, kaishaKazu) {
  await hiraku(page, '/uriage.html', kaishaKazu);
  await page.waitForFunction(
    () => window.__uriageKane && Object.keys(window.__uriageKane.hi).length > 0,
    null,
    {
      timeout: 20000,
    }
  );
  await page.waitForTimeout(800);
  return page.evaluate(() => window.__uriageKane);
}

// ★手で 書いた 円★（日の 番：12/21＝1・12/25＝5・1/5＝16・1/8＝19）
const EXPECT = {
  1: { uriage: 10000, keihi: 0, seikyu: 2500, denshi: 3000 }, // メーターだけ（手で 入れた 600・700 は 足さない・M1）
  5: { uriage: 7500, keihi: 500, seikyu: 1200 }, // 打った 請求書
  16: { uriage: 9000, keihi: 0, seikyu: 4000 }, // 明細の 日
  19: { uriage: 5700, keihi: 300, seikyu: 0 }, // 手で 入れた 日
};

test('★c) 売上表の お金の 日ごと＝月次集計（1円も）・保存の 後も★', async ({ browser }) => {
  const err = [];
  const p1 = await browser.newPage();
  const sk = await shukeiNo(p1, 1);
  await p1.close();
  const p2 = await browser.newPage();
  p2.on('pageerror', (e) => err.push(e.message));
  const u = await uriageNo(p2, 1);
  expect(u.dame).toBe('');
  expect(u.hi).toEqual(sk);
  Object.keys(EXPECT).forEach((d) => {
    Object.keys(EXPECT[d]).forEach((f) => expect(u.hi[d][f], d + '日目 ' + f).toBe(EXPECT[d][f]));
  });
  expect(u.hi[1].denshi, '★メーターの 電子決済が 入っていない★').toBeGreaterThan(0);
  expect(Object.keys(u.hi).every((d) => Number(d) >= 1 && Number(d) <= 31)).toBe(true);

  // ★保存の 後（S-a）★ 2号車の 高速代を 800 に ⇒ 5日目だけ 変わる・他の 日は 月次集計の まま
  await p2.evaluate(() => {
    // 元の 表は 閉じた <details> の 中＝開いてから 押す（閉じたままだと 欄が 見えない）
    const m = document.getElementById('motoHyou');
    if (m) m.open = true;
    const b = document.querySelector('.rmore[data-key="d2"]');
    if (b) b.click();
  });
  const yen = p2.locator('.yen[data-sid="s2"][data-f="toll"]');
  await expect(yen).toHaveCount(1, { timeout: 10000 });
  await yen.fill('800');
  await yen.dispatchEvent('change');
  await p2.waitForFunction(
    () => window.__uriageKane.hi[5] && window.__uriageKane.hi[5].keihi === 800,
    null,
    {
      timeout: 10000,
    }
  );
  const u2 = await p2.evaluate(() => window.__uriageKane);
  expect(u2.dame).toBe('');
  expect(u2.hi[5].uriage).toBe(7200);
  Object.keys(sk)
    .filter((d) => d !== '5')
    .forEach((d) => expect(u2.hi[d], d + '日目').toEqual(sk[d]));
  expect(err).toEqual([]);
});

test('★d) 会社 2つ＝明細の 日を 使わない・車ごとの 額だけ（月次集計と 同じ）★', async ({
  browser,
}) => {
  const p1 = await browser.newPage();
  const sk = await shukeiNo(p1, 2);
  await p1.close();
  const p2 = await browser.newPage();
  const u = await uriageNo(p2, 2);
  expect(u.dame).toBe('');
  expect(u.hi).toEqual(sk);
  expect(u.hi[1].seikyu).toBe(2500); // 手で 入れた 600 は 足さない（M1）
  expect(u.hi[1].denshi).toBe(3000);
  expect(u.hi[5].seikyu).toBe(1200);
  expect(u.hi[16].seikyu).toBe(0); // 明細 4000 は 使わない
});
