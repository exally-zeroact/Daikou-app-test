// ============================================================
// ★★打った 請求書より 後に メーターが 変わって いたら メーターを 使う（月次・売上表の 画面）★★ 2027-01-02 M2b1
//   紙 reports/daikome_kotoba_2027-01-01/sadame_m2b1_v2.md「状態」の 表。計算の 細かい 場面は tests/unit/seikyu-mita.test.js
//   売上は 1回 30,000。回1＝5,000を 見て 4,000 と 打った 控え。期待の 額は 手で 書いた（式から 作らない）
//   知らせは 月次だけ（売上表・入力の 画面には 出さない）
// ============================================================
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.use({ timezoneId: 'Asia/Tokyo' });
const CO = '11111111-2222-3333-4444-555555555555';
const H = '2026-10-03';
const T1 = '2026-10-03T12:00:00.5+00:00';
const T2 = '2026-10-03T15:00:00+00:00';
const M1 = Date.parse('2026-10-03T12:00:00.500Z');
const M2 = Date.parse('2026-10-03T15:00:00.000Z');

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
const ed = (id, seikyu, mita) => ({ shift_id: id, seikyu_yen: seikyu, seikyu_mita: mita });
const mado = (id, goukei, saigo) => ({ shift_id: id, date: H, goukei, saigo });
const KAI1 = ed('s1', 4000, '5000@' + M1 + '@4000@' + M1);
const IPPON = [gyo('s1', 20)];
const NIHON = [gyo('s1', 20), gyo('s2', 22)];
const NIHON_MADO = [mado('s1', 5000, T1), mado('s2', 3000, T2)];

// [場面, 回, 打った 行, 窓, 請求書, 現金, 使わなかった 額（空＝知らせ 無し）]
const HYOU = [
  ['5,000・同じ saigo', IPPON, [KAI1], [mado('s1', 5000, T1)], 4000, 26000, ''],
  ['6,000', IPPON, [KAI1], [mado('s1', 6000, T2)], 6000, 24000, '4,000'],
  ['5,000に 戻った', IPPON, [KAI1], [mado('s1', 5000, T2)], 5000, 25000, '4,000'],
  ['回2 3,000が 届いた', NIHON, [KAI1], NIHON_MADO, 8000, 52000, '4,000'],
  [
    '回2に 合う 控え 3,000・回1 古い',
    NIHON,
    [KAI1, ed('s2', 3000, '8000@' + M2 + '@3000@' + M2)],
    NIHON_MADO,
    3000,
    57000,
    '4,000',
  ],
  [
    '回2に 控えなし 3,000・回1 古い',
    NIHON,
    [KAI1, ed('s2', 3000, null)],
    NIHON_MADO,
    8000,
    52000,
    '7,000',
  ],
  [
    '打った 額 0の 控えが 合う',
    IPPON,
    [ed('s1', 0, '5000@' + M1 + '@0@' + M1)],
    [mado('s1', 5000, T1)],
    0,
    30000,
    '',
  ],
  ['全部 控えなし', IPPON, [ed('s1', 4000, null)], [mado('s1', 6000, T2)], 4000, 26000, ''],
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

async function hiraku(page, url, [, shifts, edits, mados]) {
  const T = {
    dk_shifts: shifts,
    dk_shift_edits: edits,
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
  const [na, , , , seikyu, genkin, X] = b;
  test('★月次 ' + na + '＝請求書 ' + en(seikyu) + '★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await hiraku(page, '/shukei.html', b);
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
  test('★売上表 ' + na + '＝請求書 ' + en(seikyu) + '★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await hiraku(page, '/uriage.html', b);
    await page.waitForFunction(() => window.__uriageKane && window.__uriageKane.hi[3], null, {
      timeout: 20000,
    });
    const k = await page.evaluate(() => window.__uriageKane);
    expect(k.dame).toBe('');
    expect({ seikyu: k.hi[3].seikyu, genkin: k.hi[3].genkin }).toEqual({ seikyu, genkin });
    expect(err).toEqual([]);
  });
}
