/* global showScreen */
// ★警告の帯が、日時・料金・釦に被らない（METER-AN1 P5a・2026-12-26）★
//   前：帯が青バーの下に浮いて、代行中・精算の日時や料金、値引き・キャンセルに被った。
//   答えは _obiOku の返す値でなく、画面の矩形と elementFromPoint で確かめる。
const { test, expect } = require('@playwright/test');

async function hiraku(page) {
  await page.addInitScript(() => {
    localStorage.setItem('pwa_banner_dismissed', '1');
    localStorage.setItem('apk_banner_dismissed', '1');
    localStorage.setItem('tutorial_done', '1');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => typeof showScreen === 'function' && typeof window._updateCalibGate === 'function'
  );
  await page.evaluate(() => {
    for (const id of ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner']) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }
  });
}

// 帯を本物の道で出す：OBD＝つないでいる途中／赤＝K が乗っていない旗
async function dasu(page, { obd, aka, sensor }) {
  await page.evaluate(
    (o) => {
      window.OBDClient.isSupported = () => true;
      window.OBDClient.getStatus = () => (o.obd ? 'connecting' : 'disconnected');
      window._calibGateBlocked = () => o.aka;
      window._autoCalibKNotApplied = o.aka;
      window._updateCalibGate();
      document.getElementById('sensorRestoreBanner').style.display = o.sensor ? 'block' : 'none';
    },
    { obd, aka, sensor }
  );
  await page.waitForTimeout(700); // OBD の回し（500ms）を1回待つ
}

const kaburi = () => {
  const obi = ['obdReconnectBar', 'calibBanner', 'sensorRestoreBanner']
    .map((i) => document.getElementById(i))
    .filter((e) => e && e.getClientRects().length);
  const out = [];
  const mono = document.querySelectorAll(
    '.dateTimeLine,#driveFare,#fareTotalAmount,.btn-area button,#btnMain,#btnCancelTrip,#btnDrivingConfirm'
  );
  let mita = 0;
  for (const e of mono) {
    const r = e.getBoundingClientRect();
    if (r.height < 1 || r.top >= innerHeight) continue;
    mita++;
    for (const b of obi) {
      const q = b.getBoundingClientRect();
      const y = Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top);
      const x = Math.min(q.right, r.right) - Math.max(q.left, r.left);
      if (x > 1 && y > 1) out.push(`${b.id}×${e.id || e.className} ${Math.round(y)}px`);
    }
  }
  const soto = obi.filter((b) => {
    const q = b.getBoundingClientRect();
    return q.top < 0 || q.bottom > innerHeight || q.height < 10;
  }).length;
  return { out, mita, soto, obi: obi.length };
};

for (const [w, h] of [
  [360, 667],
  [390, 844],
  [667, 375],
  [844, 390],
]) {
  test(`代行中・精算で帯が日時・料金・釦に被らない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    for (const gamen of ['driving', 'fare']) {
      await page.evaluate((g) => showScreen(g), gamen);
      for (const [na, o, kazu] of [
        ['OBD', { obd: true, aka: false, sensor: false }, 1],
        ['赤', { obd: false, aka: true, sensor: false }, 1],
        ['OBD＋赤', { obd: true, aka: true, sensor: false }, 2],
        ['センサー', { obd: false, aka: false, sensor: true }, 1],
      ]) {
        await dasu(page, o);
        const r = await page.evaluate(kaburi);
        expect(r.obi, `${gamen} ${na}：帯が出ていない＝何も測れていない`).toBe(kazu);
        expect(r.mita, `${gamen} ${na}：見る物が無い`).toBeGreaterThan(2);
        expect(r.soto, `${gamen} ${na}：帯が画面の外`).toBe(0);
        expect(r.out, `${gamen} ${na}：被っている`).toEqual([]);
      }
    }
  });
}

for (const [w, h] of [
  [320, 568],
  [360, 568],
  [390, 844],
  [568, 320],
  [667, 375],
]) {
  test(`空車の赤・橙が履歴・業務終了・代行開始に被らない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    await page.evaluate(() => showScreen('idle'));
    for (const chu of [false, true]) {
      await dasu(page, { obd: false, aka: true, sensor: false });
      if (chu) {
        await page.evaluate(() => {
          window._autoCalibKNotApplied = false;
          window._updateCalibGate();
        });
      }
      const r = await page.evaluate(() => {
        const q = document.getElementById('calibBanner').getBoundingClientRect();
        const nama = [];
        const out = [];
        for (const e of document.querySelectorAll('button,#uriageFuda')) {
          const b = e.getBoundingClientRect();
          if (b.height < 1 || !/履歴|業務終了|代行開始|本日売上/.test(e.textContent)) continue;
          nama.push(e.textContent.trim());
          const y = Math.min(q.bottom, b.bottom) - Math.max(q.top, b.top);
          const x = Math.min(q.right, b.right) - Math.max(q.left, b.left);
          if (x > 0.5 && y > 0.5) out.push(`${e.textContent.trim()} ${Math.round(y)}px`);
        }
        return { nama, out, h: q.height, soto: q.bottom > innerHeight || q.top < 0 };
      });
      expect(r.h, '帯が出ていない').toBeGreaterThan(10);
      expect(r.nama.length, '見る釦が無い').toBeGreaterThan(2);
      expect(r.soto, '帯が画面の外').toBe(false);
      expect(r.out).toEqual([]);
    }
  });
}

test('OBD の回しが動いていても、帯が上と下を行き来しない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await hiraku(page);
  await page.evaluate(() => showScreen('driving'));
  await dasu(page, { obd: true, aka: false, sensor: false });
  const tops = await page.evaluate(
    () =>
      new Promise((ok) => {
        const s = new Set();
        const e = document.getElementById('obdReconnectBar');
        const kara = performance.now();
        const miru = () => {
          s.add(Math.round(e.getBoundingClientRect().top));
          if (performance.now() - kara > 2000) ok([...s]);
          else requestAnimationFrame(miru);
        };
        requestAnimationFrame(miru);
      })
  );
  expect(tops, '帯の位置が動いた').toHaveLength(1);
  expect(tops[0], '帯が日時の所に居る').toBeGreaterThan(300);
});

test('赤の字：狭い時だけ短くなり、戻り、較正中（橙）に赤の字が残らない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await hiraku(page);
  await page.evaluate(() => showScreen('driving'));
  const ji = () => page.evaluate(() => document.getElementById('calibBanner').textContent);
  await dasu(page, { obd: false, aka: true, sensor: false });
  expect(await ji()).toContain('更新/再起動してください');
  await dasu(page, { obd: true, aka: true, sensor: false });
  expect(await ji()).toBe('⚠ 距離が過小：アプリを再起動');
  // OBD の帯だけ消えた時（較正の口は呼ばれない）も、元の字へ戻る
  await page.evaluate(() => (window.OBDClient.getStatus = () => 'disconnected'));
  await page.waitForTimeout(1200);
  expect(await ji()).toContain('更新/再起動してください');
  await dasu(page, { obd: true, aka: true, sensor: false });
  await page.evaluate(() => {
    window._autoCalibKNotApplied = false; // 故障が直って、較正中に変わる
    window._updateCalibGate();
  });
  await page.waitForTimeout(1200);
  expect(await ji()).toContain('OBD較正中');
});

test('余白で、下まで送った位置が飛ばない・帯が消えたら余白も消える', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 440 });
  await hiraku(page);
  await page.evaluate(() => showScreen('fare'));
  await dasu(page, { obd: true, aka: true, sensor: false });
  const r = await page.evaluate(async () => {
    const f = document.getElementById('screenFare');
    f.scrollTop = 9999;
    const mae = f.scrollTop;
    await new Promise((k) => setTimeout(k, 1300));
    return { mae, ato: f.scrollTop, pad: f.style.marginBottom };
  });
  expect(r.pad, '余白が付いていない').not.toBe('');
  expect(r.mae, '送れていない＝何も測れていない').toBeGreaterThan(0);
  expect(r.ato).toBe(r.mae);
  await dasu(page, { obd: false, aka: false, sensor: false });
  expect(await page.evaluate(() => document.getElementById('screenFare').style.marginBottom)).toBe(
    ''
  );
});

// P5e：代行中に帯が何本も出ても、釦に被らず、料金と走行距離が両方見えたまま
for (const [w, h] of [
  [280, 568],
  [360, 640],
  [390, 844],
  [568, 320],
  [667, 375],
  [844, 390],
]) {
  test(`代行中に帯が4本・5本でも釦に被らず料金と距離が見える ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    await page.evaluate(() => {
      sessionStorage.setItem('sensorGranted', '1');
      showScreen('driving');
      document.getElementById('tripLimitWarningBanner').style.display = 'block';
    });
    await dasu(page, { obd: true, aka: true, sensor: true });
    for (const modo of [false, true]) {
      await page.evaluate((m) => {
        document.getElementById('modosenaiShirase').classList.toggle('show', m);
        document.body.classList.toggle('modosenai-deru', m);
        window._obiOku();
      }, modo);
      const r = await page.evaluate(() => {
        const obi = [
          'obdReconnectBar',
          'calibBanner',
          'sensorRestoreBanner',
          'tripLimitWarningBanner',
        ].map((i) => document.getElementById(i).getBoundingClientRect());
        const hako = document.getElementById('screenDriving').getBoundingClientRect();
        const mieru = (id) => {
          const e = document.getElementById(id);
          const q = e.getBoundingClientRect();
          const t = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
          return !!t && (t === e || e.contains(t) || t.contains(e));
        };
        return {
          deta: obi.filter((q) => q.height > 0 && q.top >= 0 && q.bottom <= innerHeight).length,
          // 送れる箱の下端が一番上の帯より上＝中の釦（キャンセル・経由地）は帯の下に潜れない
          aki: Math.min(...obi.map((q) => q.top)) - hako.bottom,
          kieta: ['driveFare', 'driveDist', 'btnDrivingConfirm'].filter((i) => !mieru(i)),
        };
      });
      expect(r.deta, '帯が欠けた').toBe(4);
      expect(r.aki, '箱が帯の下に潜っている').toBeGreaterThanOrEqual(0);
      expect(r.kieta).toEqual([]);
    }
  });
}

test('センサーの帯は1つの釦で、押すと元と同じ手が動く', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await hiraku(page);
  await page.evaluate(() => {
    showScreen('driving');
    window.__osu = 0;
    window.onSensorRestoreTap = () => window.__osu++;
  });
  await dasu(page, { obd: false, aka: false, sensor: true });
  const b = page.locator('#sensorRestoreBanner');
  const r = await b.boundingBox();
  expect(Math.round(r.height)).toBe(44);
  await page.mouse.click(r.x + 6, r.y + 2); // 帯のふち＝::after で押せる所
  expect(await page.evaluate(() => window.__osu)).toBe(1);
});

// 窓を開いた瞬間、帯が窓の釦の上に残らない（500ms の回しを待たない）
for (const [w, h] of [
  [360, 667],
  [390, 844],
  [667, 375],
]) {
  test(`追加料金・値引きを開いた直後の押しを帯が取らない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    await page.evaluate(() => {
      window.blockIfSensorNotGranted = () => false; // 試験の機械にはセンサーが無い
      const mono = Array.from({ length: 8 }, (_, i) => ({ name: '品' + i, amount: 100 }));
      localStorage.setItem('daikou_extras', JSON.stringify(mono));
      localStorage.setItem('daikou_discounts', JSON.stringify(mono));
    });
    for (const hiraku2 of ['openExtraModal', 'openDiscountModal']) {
      await page.evaluate(() => showScreen('driving'));
      await dasu(page, { obd: true, aka: true, sensor: true });
      const r = await page.evaluate((na) => {
        const b = document.querySelector(`.btn-area [onclick="${na}()"]`);
        if (!b) return { nashi: na };
        b.click(); // 同じ拍で見る＝次の押しより必ず前
        const obi = ['obdReconnectBar', 'calibBanner', 'sensorRestoreBanner'].map((i) =>
          document.getElementById(i)
        );
        const mado = Array.from(document.querySelectorAll('.modal-overlay')).find(
          (e) => e.getClientRects().length
        );
        if (!mado) return { nashi: 'mado' };
        const mono = Array.from(mado.querySelectorAll('button,.modal-item,.modal-cancel,input'));
        let mita = 0;
        const torareta = [];
        for (const e of mono) {
          const q = e.getBoundingClientRect();
          const y = (q.top + q.bottom) / 2;
          if (q.height < 1 || y < 0 || y >= innerHeight) continue;
          mita++;
          const x = document.elementFromPoint((q.left + q.right) / 2, y);
          if (obi.some((o) => o && o.contains(x))) torareta.push(e.textContent.trim().slice(0, 12));
        }
        return { mita, torareta };
      }, hiraku2);
      expect(r.nashi, `${hiraku2} 開く釦と窓`).toBeUndefined();
      expect(r.mita, `${hiraku2} 見た釦`).toBeGreaterThan(1);
      expect(r.torareta, `${hiraku2} ${w}x${h}`).toEqual([]);
      await page.evaluate(() => {
        document.querySelectorAll('.modal-overlay').forEach((e) => e.classList.remove('show'));
      });
    }
  });
}

// センサー未許可の業務開始＝日時の字と［センサーを許可する］の間に帯が入り、出ても釦は動かない（METER-AN1 P5d）
for (const [w, h] of [
  [280, 568],
  [360, 640],
  [440, 956],
  [568, 320],
  [844, 390],
]) {
  test(`センサー未許可で較正の帯が許可の釦に被らない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    await page.evaluate(() => {
      showScreen('businessStart');
      sessionStorage.removeItem('sensorGranted');
      window.updateStartButtonsGate();
    });
    await page.waitForFunction(() =>
      document.getElementById('screenBusinessStart').classList.contains('bs-mikyoka')
    );
    const kuraberu = () =>
      page.evaluate(() => {
        const hako = (e) => e.getBoundingClientRect();
        const c = document.getElementById('calibBanner');
        return {
          botan: hako(document.getElementById('btnSensorPermission')).top,
          deru: c.getClientRects().length > 0,
          shita: hako(c).bottom,
          takasa: hako(c).height,
        };
      });
    const mae = await kuraberu();
    expect(mae.deru, '帯が無い時').toBe(false);
    for (const aka of [true, false]) {
      await dasu(page, { obd: false, aka: true, sensor: false });
      if (!aka) {
        await page.evaluate(() => {
          window._autoCalibKNotApplied = false; // 橙（較正中）
          window._updateCalibGate();
          window._obiOku();
        });
      }
      const r = await kuraberu();
      expect(r.takasa, '帯が出ていない').toBeGreaterThan(10);
      expect(r.shita, '許可の釦に被る').toBeLessThanOrEqual(r.botan);
      // CI で 0.5px だけ揺れる事がある（丸め）。1px までは動いていないと数える
      expect(Math.abs(r.botan - mae.botan), '帯で釦が動く').toBeLessThanOrEqual(1);
    }
  });
}

// 業務開始の較正の帯は日時の字と案内の札の間＝日時の字・車・OBD・登録の釦に被らず、OBDの帯が出ても動かない
for (const [w, h] of [
  [320, 568],
  [360, 640],
  [390, 844],
  [667, 375],
]) {
  test(`業務開始で帯が業務開始の釦・日時に被らない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    // 許可の前は許可の釦だけの画面（bs-mikyoka）＝業務開始・車・OBD が出る「許可の後」で見る。
    //   起動の時に前の許可の印は消される（3520.js）＝開いた後に許可済みにする
    await page.evaluate(() => {
      showScreen('businessStart');
      sessionStorage.setItem('sensorGranted', '1');
      window.updateStartButtonsGate();
    });
    await page.waitForFunction(
      () => !document.getElementById('screenBusinessStart').classList.contains('bs-mikyoka')
    );
    const tops = [];
    for (const o of [
      { obd: false, aka: true, sensor: false },
      { obd: true, aka: true, sensor: false },
    ]) {
      await dasu(page, o);
      const r = await page.evaluate(() => {
        const c = document.getElementById('calibBanner').getBoundingClientRect();
        const kasa = [];
        let mita = 0;
        for (const e of document.querySelectorAll(
          '#screenBusinessStart .dateTimeLine *, #setupSteps, #bizCarSelect, #screenBusinessStart button'
        )) {
          const q = e.getBoundingClientRect();
          if (q.height < 1) continue;
          mita++;
          const y = Math.min(q.bottom, c.bottom) - Math.max(q.top, c.top);
          const x = Math.min(q.right, c.right) - Math.max(q.left, c.left);
          if (x > 1 && y > 1) kasa.push(`${e.id || e.className} ${Math.round(y)}px`);
        }
        return { top: c.top, h: c.height, soto: c.bottom > innerHeight, mita, kasa };
      });
      expect(r.mita).toBeGreaterThan(1);
      expect(r.h).toBeGreaterThan(10);
      expect(r.soto).toBe(false);
      tops.push(Math.round(r.top));
      expect(r.kasa, JSON.stringify(o)).toEqual([]);
    }
    expect(tops[0]).toBe(tops[1]);
    // 送っても帯は同じ所
    const ato = await page.evaluate(() => {
      let okutta = 0;
      for (let p = document.getElementById('screenBusinessStart'); p; p = p.parentElement) {
        p.scrollTop = 120;
        okutta += p.scrollTop;
      }
      window._obiOku();
      return { okutta, top: document.getElementById('calibBanner').getBoundingClientRect().top };
    });
    if (h < 600) expect(ato.okutta).toBeGreaterThan(20);
    expect(Math.round(ato.top)).toBe(tops[0]);
  });
}
