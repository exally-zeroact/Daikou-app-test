// ============================================================
// ★★入力の 画面：打った 字は 保存が 通るまで 消さない★★ 2027-01-02 Y1
//   紙 sadame_y1_nokosu_v8 の「出来事」を 1行ずつ。決めの 芯（比べ・番号）は tests/unit/mada-no-ji.test.js
//   倉庫は 作り物（nyuryoku-souko.js）。書き込みの 返事は 試験が 1本ずつ 返す（window.__kaesu）
// ============================================================
const { test, expect } = require('@playwright/test');
const K = require('./nyuryoku-souko.js');

const S3 = '00000000-0000-4000-a000-000000000003'; // 8/2・1号車（メーター）
const S4 = '00000000-0000-4000-a000-000000000004'; // 8/3・2号車（メーター）
const S5 = '00000000-0000-4000-a000-000000000005'; // 8/2・2号車（門の 試験で 後から 届く）
const JI = '保存していません';

const tebiki = (hi, o) =>
  Object.assign(
    { company_id: K.CO, work_date: hi, device_id: K.CAR2, sales_yen: 3000, toll_yen: 0 },
    o
  );
const shift = (id, dev, hi) => ({
  shift_id: id,
  company_id: K.CO,
  device_id: dev,
  started_at: hi + 'T10:00:00Z',
  ended_at: hi + 'T12:00:00Z',
  elapsed_sec: 7200,
  fare_total_yen: 8000,
  trip_count: 2,
});

// 8/2 を 開く（1号車＝メーター・2号車＝手入力）。tweak で 倉庫を 変える
async function hiraku(page, tweak, hi) {
  const F = K.zairyou((G) => {
    G.manualDays = [tebiki('2026-08-02')];
    if (tweak) tweak(G);
  });
  await K.nyuryokuWoHiraku(page, F, '2026-08-05');
  await page.evaluate(() => {
    const S = window.DKSession;
    const moto = S.rest;
    const henji = (ok, st, j) => ({
      ok: ok,
      status: st,
      text: () => Promise.resolve(JSON.stringify(j)),
      json: () => Promise.resolve(j),
    });
    window.__q = []; // 送った 物（順）。body・kaesu
    window.__tomeru = false; // true＝返事を 試験が 返す
    window.__yomiDame = false;
    const rpc = (p, b) => {
      const F = window.__F;
      // 倉庫の 関数と 同じ：読んだ 時の 額（控え）が 今の 額と 違えば 断る
      const ima =
        p === 'rpc/dk_meisai_naosu'
          ? F.meisai.filter((m) => m.id === b.p_meisai_id).map((m) => m.amount)[0]
          : F.trips
              .filter((t) => t.shift_id === b.p_shift_id && t.seq === b.p_seq)
              .map((t) => t.fare_yen)[0];
      if (ima !== b.p_hikae) return henji(true, 200, { ok: false, reason: 'chigau' });
      if (p === 'rpc/dk_meisai_naosu')
        F.meisai.forEach((m) => {
          if (m.id === b.p_meisai_id) m.amount = b.p_amount;
        });
      // 倉庫の 関数と 同じ：電子決済の 打った 額は 消える
      if (p === 'rpc/dk_jouha_naosu') {
        F.trips.forEach((t) => {
          if (t.shift_id === b.p_shift_id && t.seq === b.p_seq) t.fare_yen = b.p_amount;
        });
        F.edits.forEach((e) => {
          if (e.shift_id === b.p_shift_id) e.denshi_yen = 0;
        });
      }
      return henji(true, 200, { ok: true });
    };
    S.rest = (s, p, o) => {
      p = String(p);
      const m = (o && o.method) || 'GET';
      if (m === 'GET') {
        if (window.__yomiDame && p.indexOf('dk_shifts') === 0)
          return Promise.resolve(henji(false, 500, {}));
        if (p.indexOf('dk_meisai_gyou') === 0)
          return Promise.resolve(henji(true, 200, window.__F.meisai || []));
        return moto(s, p, o);
      }
      if (p === 'rpc/dk_ima') return moto(s, p, o); // 倉庫の 時計＝書く 物で ない
      const x = { p: p, m: m, body: o.body ? JSON.parse(o.body) : null };
      window.__q.push(x);
      return new Promise((ok) => {
        x.kaesu = (dou) => {
          if (dou === 'korobi') ok(henji(false, 500, {}));
          else if (dou) ok(henji(false, 400, { code: dou }));
          else
            ok(
              p.indexOf('rpc/') === 0 &&
                p !== 'rpc/dk_seikyu_hi' &&
                p.indexOf('rpc/dk_keihi_') !== 0
                ? rpc(p, x.body)
                : moto(s, p, o)
            );
        };
        if (!window.__tomeru) x.kaesu();
      });
    };
  });
  await hiErabu(page, hi || '2026-08-02');
}
async function yomiowari(page) {
  await page.waitForFunction(() => !document.getElementById('tomeJi'));
}
async function hiErabu(page, hi) {
  await page.fill('#hiSel', hi);
  await page.dispatchEvent('#hiSel', 'change');
  await yomiowari(page);
  await K.akeru(page, K.CAR1);
  await K.akeru(page, K.CAR2);
}
const tomeru = (page) =>
  page.evaluate(() => {
    window.__tomeru = true;
  });
// n本目（0から）の 返事を 返す
async function kaesu(page, n, dou) {
  await page.waitForFunction((i) => window.__q.length > i, n);
  await page.evaluate(([i, d]) => window.__q[i].kaesu(d), [n, dou]);
  await page.waitForTimeout(150);
}
const okutta = (page) =>
  page.evaluate(() => window.__q.map((x) => ({ p: x.p.split('?')[0], m: x.m, b: x.body })));
const errJi = (page) =>
  page.evaluate(() => {
    const e = document.getElementById('err');
    return e.style.display === 'none' ? '' : e.textContent;
  });
const te = (page, f) =>
  page.locator('#shaList input[data-dev="' + K.CAR2 + '"][data-f="' + f + '"]');
const uriage = (page) => te(page, 'sales_yen');
// 打つ（消して 1字ずつ）→ 離れる／Enter
async function utsu(loc, ji, kii) {
  await loc.click();
  await loc.press('Control+A');
  await loc.press('Delete');
  if (ji) await loc.pressSequentially(ji);
  if (kii) await loc.press(kii);
}
// 触って 離れるだけ
async function sawaru(loc) {
  await loc.focus();
  await loc.blur();
}
// 欄の 下の「保存していません」
const ranNoJi = (loc) =>
  loc.evaluate((i) => {
    const d = i.closest('.frow').querySelector('[data-mada]');
    return d ? d.textContent : '';
  });
const souko = (page, hi) =>
  page.evaluate(
    ([h, d]) => window.__F.manualDays.find((x) => x.work_date === h && x.device_id === d),
    [hi || '2026-08-02', K.CAR2]
  );

for (const [na, f] of [
  ['金額', 'sales_yen'],
  ['時数', 'hours'],
  ['距離', 'actual_total_km'],
])
  test('1 41-0 Tab（' + na + '）→読み直し＝41-0 と 知らせ・保存0', async ({ page }) => {
    await hiraku(page);
    await utsu(te(page, f), '41-0', 'Tab');
    expect(await errJi(page)).toContain(JI);
    await hiErabu(page, '2026-08-02');
    await expect(te(page, f)).toHaveValue('41-0');
    expect(await errJi(page)).toContain(JI);
    expect(await okutta(page)).toEqual([]);
  });

// 2027-01-02 Y2：打っている 間は 塗らない（前は 灰色に して 塗り「保存していません」を 出した）
test('2 車Aの 明細を Enter→車Bに 4100→返事＝4100 の まま・保存0→離れると 1回 送る', async ({
  page,
}) => {
  await hiraku(page, (G) => {
    G.meisai = [{ id: 'm1', shift_id: S3, date: '2026-08-02', name: 'お客', amount: 2000, seq: 1 }];
  });
  await tomeru(page);
  await utsu(page.locator('[data-meisai-id="m1"]'), '2500', 'Enter');
  await utsu(uriage(page), '4100');
  await kaesu(page, 0);
  await expect(page.locator('[data-meisai-id="m1"]')).toHaveValue('2500');
  await expect(uriage(page)).toHaveValue('4100');
  await expect(uriage(page)).toBeFocused();
  expect(await ranNoJi(uriage(page)), '打っている 間は 知らせない').toBe('');
  expect((await okutta(page)).length, '★打ちかけを 送った★').toBe(1);
  await uriage(page).blur();
  await kaesu(page, 1);
  const o = await okutta(page);
  expect(o.length).toBe(2);
  expect(o[1].b.sales_yen).toBe(4100);
  expect(await ranNoJi(uriage(page))).toBe('');
});

for (const [na, suru, okuri] of [
  ['触って 離れるだけ＝送らない・知らせ 残る', (i) => sawaru(i), null],
  ['同じ 3500 を 打ち直す＝1回 送る', (i) => utsu(i, '3500', 'Tab'), 3500],
  ['元の 3000 に 戻す＝1回 送る', (i) => utsu(i, '3000', 'Tab'), 3000],
])
  test('3 3500 が 転ぶ→' + na, async ({ page }) => {
    await hiraku(page);
    await tomeru(page);
    await utsu(uriage(page), '3500', 'Tab');
    await kaesu(page, 0, 'korobi');
    expect(await errJi(page)).toContain('保存できませんでした');
    await suru(uriage(page));
    await page.waitForTimeout(150);
    const o = await okutta(page);
    if (okuri === null) {
      expect(o.length).toBe(1);
      expect(await errJi(page)).toContain('保存できませんでした');
      await expect(uriage(page)).toHaveValue('3500');
      return;
    }
    expect(o.length).toBe(2);
    expect(o[1].b.sales_yen).toBe(okuri);
    await kaesu(page, 1);
    expect(await errJi(page)).toBe('');
  });

test('4 3500 Enter→3600→3500 Tab→1本目が 転ぶ＝送るのは 1回・3500 と 知らせ', async ({ page }) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(uriage(page), '3500', 'Enter');
  await utsu(uriage(page), '3600');
  await utsu(uriage(page), '3500', 'Tab');
  await kaesu(page, 0, 'korobi');
  expect((await okutta(page)).length).toBe(1);
  await expect(uriage(page)).toHaveValue('3500');
  expect(await errJi(page)).toContain('保存できませんでした');
  // 読み直しても 3500（字を 守る 物が 在る）
  await hiErabu(page, '2026-08-02');
  await expect(uriage(page)).toHaveValue('3500');
  expect(await errJi(page)).toContain('保存できませんでした');
});

test('5 3000→41→3000 Tab＝保存0・知らせなし（他の 端末の 800 の まま）', async ({ page }) => {
  await hiraku(page);
  await page.evaluate(() => {
    window.__F.manualDays[0].sales_yen = 800;
  });
  await utsu(uriage(page), '41');
  await utsu(uriage(page), '3000', 'Tab');
  await page.waitForTimeout(150);
  expect(await okutta(page)).toEqual([]);
  expect(await errJi(page)).toBe('');
  expect((await souko(page)).sales_yen).toBe(800);
});
for (const [na, gyou] of [
  ['行なし', false],
  ['倉庫0', true],
])
  test(
    '5 空→5→空 Tab（' + na + '・読んだ 後に 他の 端末が 800）＝保存0・800の まま',
    async ({ page }) => {
      await hiraku(page, (G) => {
        if (!gyou) G.manualDays = [];
      });
      await page.evaluate(
        (x) => {
          window.__F.manualDays = [x];
        },
        tebiki('2026-08-02', { toll_yen: 800 })
      );
      const toll = te(page, 'toll');
      await expect(toll).toHaveValue('');
      await utsu(toll, '5');
      await utsu(toll, '', 'Tab');
      await page.waitForTimeout(150);
      expect(await okutta(page)).toEqual([]);
      expect(await errJi(page)).toBe('');
      expect((await souko(page)).toll_yen).toBe(800);
    }
  );

test('6 乗車の 直しで 電子決済が 消えた→同じ 字＝1回 送る', async ({ page }) => {
  await hiraku(page, (G) => {
    G.edits = [{ shift_id: S3, company_id: K.CO, denshi_yen: 5000 }];
    G.trips = [
      {
        shift_id: S3,
        seq: 1,
        fare_yen: 1800,
        payment_type: 'cash',
        started_at: '2026-08-02T10:10:00+00:00',
      },
    ];
  });
  const den = page.locator('#shaList input[data-sid="' + S3 + '"][data-f="denshi_yen"]');
  await expect(den).toHaveValue('5000');
  await page.locator('details.jouha-rireki summary').click();
  await utsu(page.locator('[data-jouha-sid="' + S3 + '"]'), '2000', 'Tab');
  await yomiowari(page);
  await expect(den).toHaveValue('');
  await utsu(den, '5000', 'Tab');
  await page.waitForTimeout(150);
  const o = (await okutta(page)).filter((x) => x.p === 'dk_shift_edits');
  expect(o.map((x) => x.b.denshi_yen)).toEqual([5000]);
});

test('7 3000 Enter→41-0 Tab→3000 が 通る→塗り＝41-0 と 知らせ・倉庫 3,000', async ({ page }) => {
  await hiraku(page, (G) => {
    G.manualDays = [tebiki('2026-08-02', { sales_yen: 1000 })];
  });
  await tomeru(page);
  await utsu(uriage(page), '3000', 'Enter');
  await utsu(uriage(page), '41-0', 'Tab');
  await kaesu(page, 0);
  await hiErabu(page, '2026-08-02');
  await expect(uriage(page)).toHaveValue('41-0');
  expect(await errJi(page)).toContain(JI);
  expect((await okutta(page)).length).toBe(1);
  expect((await souko(page)).sales_yen).toBe(3000);
});

for (const [na, ichi, ni] of [
  ['1本目だけ', 'korobi', undefined],
  ['2本目だけ', undefined, 'korobi'],
])
  test('8 3000 Enter→3500 Enter→' + na + ' 転ぶ', async ({ page }) => {
    await hiraku(page, (G) => {
      G.manualDays = [tebiki('2026-08-02', { sales_yen: 1000 })];
    });
    await tomeru(page);
    await utsu(uriage(page), '3000', 'Enter');
    await utsu(uriage(page), '3500', 'Enter');
    await kaesu(page, 0, ichi);
    expect(await errJi(page), '★古い 返事で 知らせた★').toBe('');
    await kaesu(page, 1, ni);
    await expect(uriage(page)).toHaveValue('3500');
    expect((await souko(page)).sales_yen).toBe(ni ? 3000 : 3500);
    if (ni) expect(await errJi(page)).toContain('保存できませんでした');
    else expect(await errJi(page)).toBe('');
    // 塗り直しても 3500
    await hiErabu(page, '2026-08-02');
    await expect(uriage(page)).toHaveValue('3500');
  });

// ★打ちかけの 字が 読み直しで 残る 間に 他の 端末が 直した★ 2027-01-02
//   新しい 控えで 送ると 8,000 を 黙って 4,100 に 上書きする＝打ち始めた 時の 額（3,000）で 送って 倉庫に 断らせる
for (const [na, sel] of [
  ['明細', '[data-meisai-id="m1"]'],
  ['乗車', '[data-jouha-sid="' + S3 + '"][data-jouha-seq="1"]'],
]) {
  test(
    '8b ' + na + ' 3000 に 4100 を 打ちかけ→読み直し（他で 8000）→離れる＝8000 を 上書きしない',
    async ({ page }) => {
      await hiraku(page, (G) => {
        if (na === '明細')
          G.meisai = [
            { id: 'm1', shift_id: S3, date: '2026-08-02', name: 'お客', amount: 3000, seq: 1 },
          ];
        else
          G.trips = [
            {
              shift_id: S3,
              seq: 1,
              fare_yen: 3000,
              payment_type: 'cash',
              started_at: '2026-08-02T10:10:00+00:00',
            },
          ];
      });
      // 乗車の 履歴は 畳んで 出る（12-22 の 決め）＝開いてから 打つ
      if (na === '乗車') await page.locator('details.jouha-rireki summary').click();
      await tomeru(page);
      await utsu(uriage(page), '4500', 'Enter');
      await utsu(page.locator(sel), '4100');
      await page.evaluate((m) => {
        if (m) window.__F.meisai[0].amount = 8000;
        else window.__F.trips[0].fare_yen = 8000;
      }, na === '明細');
      await kaesu(page, 0);
      await yomiowari(page);
      await expect(page.locator(sel)).toHaveValue('4100');
      await sawaru(page.locator(sel));
      await kaesu(page, 1);
      await yomiowari(page);
      const o = await okutta(page);
      expect(o.length).toBe(2);
      expect(o[1].b.p_amount).toBe(4100);
      expect(o[1].b.p_hikae, '★読み直した 額で 送って います★').toBe(3000);
      expect(
        await page.evaluate(
          (m) => (m ? window.__F.meisai[0].amount : window.__F.trips[0].fare_yen),
          na === '明細'
        ),
        '★他の 端末の 直しを 上書き★'
      ).toBe(8000);
      await expect(page.locator(sel)).toHaveValue('8000');
    }
  );
}
test('9 乗った人の 時数 8-5→別の 人が 通る＝8-5 と 知らせ→外す＝消える', async ({ page }) => {
  await hiraku(page, (G) => {
    G.workHours = [K.TARO, K.JIRO].map((e) => ({
      company_id: K.CO,
      work_date: '2026-08-02',
      employee_id: e,
      device_id: K.CAR2,
      hours: 0,
    }));
  });
  const hito = (e) => page.locator('[data-wh-emp="' + e + '"]');
  await utsu(hito(K.TARO), '8-5', 'Tab');
  await utsu(hito(K.JIRO), '6');
  await hito(K.JIRO).blur();
  await page.waitForTimeout(200);
  expect((await okutta(page)).map((x) => x.b.hours)).toEqual([6]);
  await expect(hito(K.TARO)).toHaveValue('8-5');
  expect(await errJi(page)).toContain(JI);
  await page.locator('[data-del-emp="' + K.TARO + '"]').click();
  await expect(hito(K.TARO)).toHaveCount(0);
  expect(await errJi(page)).toBe('');
  // 足し直しても 出て こない
  await page.locator('[data-chip-emp="' + K.TARO + '"][data-chip-dev="' + K.CAR2 + '"]').click();
  await expect(hito(K.TARO)).toHaveValue('');
});

test('10 8/2 に 3500 ›→転ぶ→読みも 転ぶ→ ›→‹‹＝別の 日の 字・8/2 の 欄に 3500', async ({
  page,
}) => {
  await hiraku(page);
  await tomeru(page);
  await utsu(uriage(page), '3500');
  await page.evaluate(() => {
    window.__yomiDame = true;
  });
  await page.click('#nextD');
  await kaesu(page, 0, 'korobi');
  await expect(page.locator('#tomeJi')).toContainText('この日の記録を読めないので、入力できません');
  const NASHI = '8月2日 2号車 売上「3500」は保存していません';
  expect(await errJi(page)).toContain(NASHI);
  await page.evaluate(() => {
    window.__yomiDame = false;
  });
  await page.click('#nextD');
  await yomiowari(page);
  expect(await errJi(page)).toContain(NASHI);
  await page.click('#prevD');
  await page.click('#prevD');
  await yomiowari(page);
  await expect(uriage(page)).toHaveValue('3500');
  expect(await errJi(page)).toContain('保存できませんでした');
  expect((await okutta(page)).length).toBe(1);
});

test('11 手入力の 電子決済が 門で 断られる→翌日の 同じ 車の メーターで 通る＝残る→その日の メーターで 通る＝消える', async ({
  page,
}) => {
  await hiraku(page, (G) => G.shifts.push(shift(S4, K.CAR2, '2026-08-03')));
  const MON = '8月2日 2号車 電子決済 5,000円は保存していません。メーターの欄に打ち直してください';
  await tomeru(page);
  await utsu(te(page, 'denshi_yen'), '5000', 'Tab');
  await page.evaluate(
    (s) => {
      window.__F.shifts.push(s);
      window.__tomeru = false;
    },
    shift(S5, K.CAR2, '2026-08-02')
  );
  await kaesu(page, 0, 'DK001');
  await yomiowari(page);
  const meter = (sid) =>
    page.locator('#shaList input[data-sid="' + sid + '"][data-f="denshi_yen"]');
  await expect(meter(S5)).toHaveCount(1);
  expect((await errJi(page)).split(MON).length - 1).toBe(1);
  expect((await errJi(page)).split(JI).length - 1, '★知らせが 2つ★').toBe(1);
  await hiErabu(page, '2026-08-03');
  await utsu(meter(S4), '5000', 'Tab');
  await page.waitForTimeout(150);
  expect(await errJi(page)).toContain(MON);
  await hiErabu(page, '2026-08-02');
  await utsu(meter(S5), '5000', 'Tab');
  await page.waitForTimeout(150);
  expect(await errJi(page)).toBe('');
  expect((await okutta(page)).length).toBe(3);
});

test('決め4 ✕＝知らせが 消え、戻ると 倉庫の 字', async ({ page }) => {
  await hiraku(page);
  await utsu(uriage(page), '41-0', 'Tab');
  await hiErabu(page, '2026-08-03');
  expect(await errJi(page)).toContain('8月2日 2号車 売上「41-0」は保存していません');
  await page.locator('#err .xbtn').click();
  expect(await errJi(page)).toBe('');
  await hiErabu(page, '2026-08-02');
  await expect(uriage(page)).toHaveValue('3000');
  expect(await okutta(page)).toEqual([]);
});

test('決め3 打てない 合計の 欄には 表の 字を 書かない', async ({ page }) => {
  await hiraku(page, (G) => {
    G.shifts.push(shift(S5, K.CAR1, '2026-08-02'));
    G.edits = [
      { shift_id: S3, company_id: K.CO, toll_yen: 500 },
      { shift_id: S5, company_id: K.CO, toll_yen: 700 },
    ];
  });
  const ran = page.locator('.ran-ue[data-matome="1"] input[data-f="toll"]');
  await expect(ran).toHaveValue('1200');
  const kai = page.locator('.kai[data-kai-sid="' + S3 + '"] input[data-f="toll"]');
  const kai2 = page.locator('.kai[data-kai-sid="' + S5 + '"] input[data-f="toll"]');
  await utsu(kai, '5-0', 'Tab');
  await utsu(kai2, '7-0', 'Tab');
  await hiErabu(page, '2026-08-02');
  await expect(ran).toHaveValue('1200');
  await expect(kai).toHaveValue('5-0');
  await expect(kai2).toHaveValue('7-0');
});
