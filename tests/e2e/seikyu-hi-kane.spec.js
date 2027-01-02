// ============================================================
// ★★請求書の 額は 車×日に 1つ（月次・売上表の 画面）★★ 2027-01-02 B5・B12
//   紙 reports/daikome_kotoba_2027-01-01/sadame_b5_v7.md の 2 と「出来上がり」。計算の 全部の 行は tests/unit/seikyu-hi-kane.test.js
//   売上は 1回 30,000。期待の 額は 紙の 表（手計算）。知らせは 月次だけ（売上表には 出さない）
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.use({ timezoneId: 'Asia/Tokyo' });
const CO = '11111111-2222-3333-4444-555555555555';
const H = '2026-10-03';

const gyo = (id, ji) => ({
  shift_id: id,
  device_id: 'd1',
  started_at: H + 'T' + ji + ':00:00+09:00',
  ended_at: H + 'T' + ji + ':50:00+09:00',
  elapsed_sec: 3000,
  fare_total_yen: 30000,
  trip_count: 1,
  actual_total_m: 1000,
  total_distance_m: 2000,
  excluded: false,
  denshi_meter_yen: null,
});
const ed = (id, seikyu) => ({ shift_id: id, seikyu_yen: seikyu }); // 回の 古い 額（引っ越しの 前）
const mado = (id, goukei) => ({ shift_id: id, date: H, goukei });
// 手の 行（窓の 形）。jun＝最後の 事・ato＝後の 乗車の 和
const te = (yen, jun, ato) => ({
  ...{ company_id: CO, device_id: 'd1', work_date: H, sales_yen: 0, denshi_yen: 0 },
  ...{ seikyu_hi_yen: yen, seikyu_jun: jun, seikyu_ato: ato, seikyu_ban: jun ? 7 : null },
});
const YOMENAI = '請求書の額を読めません（10月3日 4987）';
const IPPON = [gyo('s1', 20)];
const NIHON = [gyo('s1', 20), gyo('s2', 22)];
const M5 = [mado('s1', 5000)];
const M8 = [mado('s1', 5000), mado('s2', 3000)];

// [場面, 回, 回の 行, 窓, 手の 行, 請求書（null＝止める）, 現金, 使わなかった 額（空＝知らせ 無し）]
const HYOU = [
  ['手の 行なし＝メーター', NIHON, [], M8, [], 8000, 52000, ''],
  ['7,500 と 打った', NIHON, [], M8, [te(7500, 'gaku', 0)], 7500, 52500, ''],
  ['7,000 の 後の 仕事 3,000', NIHON, [], M8, [te(7000, 'gaku', 3000)], 10000, 50000, ''],
  ['0 と 打った', IPPON, [], M5, [te(0, 'gaku', 0)], 0, 30000, ''],
  ['空に した', IPPON, [], M5, [te(null, 'keshi', 0)], 5000, 25000, ''],
  ['後で メーターを 直した', IPPON, [], M5, [te(4000, 'make', 0)], 5000, 25000, '4,000'],
  ['回の 古い 額', NIHON, [ed('s1', 4000), ed('s2', 1000)], M8, [], 5000, 55000, ''],
  ['事の 分からない 額', IPPON, [], M5, [te(4000, null, 0)], null, null, ''],
  ['順が 落ちた', IPPON, [], M5, [te(4000, 'ochi', 0)], null, null, ''],
];

function tsukuru(T) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const nakami = function (T, CO) {
    const S = window.DKSession;
    const co = { company_id: CO, name: '見本' };
    const kotae = (v, st) => ({
      ok: !st,
      status: st || 200,
      text: () => Promise.resolve(''),
      json: () => Promise.resolve(v),
    });
    const rows = (p) => T[String(p).split('?')[0]] || [];
    S.ensure = () => Promise.resolve({ token: 'd' });
    S.goLogin = () => {};
    S.logout = () => {};
    S.rememberedCompanyId = () => CO;
    S.pickCompany = () => ({ mode: 'one', company: co, list: [co] });
    S.myCompanies = () => Promise.resolve(kotae([co]));
    S.rest = (s, p) =>
      // DENSHI1：電子決済の 列は 無い 線（400＋42703）
      String(p).indexOf('select=denshi_uchi_yen&limit=1') >= 0
        ? Promise.resolve(kotae({ code: '42703' }, 400))
        : Promise.resolve(kotae(rows(p)));
    S.softList = (s, p, st) => {
      if (st) st.tried++;
      return Promise.resolve(rows(p));
    };
  };
  return (
    moto + ';(' + nakami.toString() + ')(' + JSON.stringify(T) + ',' + JSON.stringify(CO) + ');'
  );
}

async function hiraku(page, url, [, shifts, edits, mados, tes]) {
  const T = {
    dk_shifts: shifts,
    dk_shift_edits: edits,
    dk_manual_days: tes,
    dk_device_labels: [{ device_id: 'd1', label: '4987', sort_order: 1 }],
    dk_meisai_gyoumu_goukei: mados,
    dk_meisai_hi_goukei: [{ date: H, goukei: mados.reduce((a, m) => a + m.goukei, 0) }],
  };
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00+09:00'));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: tsukuru(T),
    })
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
}
const en = (n) => n.toLocaleString('ja-JP');

for (const b of HYOU) {
  const [na, , , , , seikyu, genkin, X] = b;
  const kitai = seikyu === null ? '止める' : '請求書 ' + en(seikyu);
  test('★月次 ' + na + '＝' + kitai + '★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await hiraku(page, '/shukei.html', b);
    if (seikyu === null) {
      await expect(page.locator('#err')).toContainText(YOMENAI, { timeout: 15000 });
      await expect(page.locator('#kamiMado .gm')).toHaveCount(0);
      return expect(err).toEqual([]);
    }
    await expect(page.locator('#kamiMado .gm')).toBeVisible({ timeout: 15000 });
    await page.selectOption('#kamiTsuki', '10');
    await page.locator('#kamiUriM').click();
    await expect(page.locator('#kamiMado')).toContainText(en(genkin));
    if (seikyu) await expect(page.locator('#kamiMado')).toContainText(en(seikyu));
    const shirase = page.locator('#seikyuShirase');
    if (X)
      await expect(shirase).toContainText(
        '10月3日 4987 メーターが変わったので、打った請求書（' + X + '円）は使っていません'
      );
    else await expect(shirase).not.toContainText('使っていません');
    expect(err).toEqual([]);
  });
  test('★売上表 ' + na + '＝' + kitai + '★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await hiraku(page, '/uriage.html', b);
    if (seikyu === null) {
      await expect
        .poll(() => page.evaluate(() => (window.__uriageKane || { dame: '' }).dame), {
          timeout: 20000,
        })
        .toContain(YOMENAI);
      return expect(err).toEqual([]);
    }
    await page.waitForFunction(() => window.__uriageKane && window.__uriageKane.hi[3], null, {
      timeout: 20000,
    });
    const k = await page.evaluate(() => window.__uriageKane);
    expect(k.dame).toBe('');
    expect({ seikyu: k.hi[3].seikyu, genkin: k.hi[3].genkin }).toEqual({ seikyu, genkin });
    expect(err).toEqual([]);
  });
}
