// @ts-check
/* eslint-disable no-undef -- page.evaluate() 内はブラウザ(page)コンテキストの app グローバルを参照する */
// ★SHIRASE（2026-12-18）★ 紙＝reports/daikome_modosenai_shirase_v1.md
//   開き直して 追加・値引き・割増を 戻せなかった 時の 知らせは、#toast（5秒で 消える）でなく
//   押すまで 消えない 箱 #modosenaiShirase に 出る。［閉じる］で 消える。
//   どの 幅（280・375・440・横向き）でも 箱と［閉じる］が 画面の 中に 在る。
const { test, expect } = require('@playwright/test');

const HABA = [
  { width: 280, height: 640 },
  { width: 375, height: 812 },
  { width: 440, height: 956 },
  { width: 812, height: 375 },
];

for (const vp of HABA) {
  test(`戻せない 控えで 開き直す → 知らせの 箱が 残る・閉じるで 消える（${vp.width}x${vp.height}）`, async ({
    page,
  }) => {
    await page.setViewportSize(vp);
    await page.addInitScript(() => {
      sessionStorage.setItem('sensor_permission_active', '1');
      sessionStorage.setItem('sensorGranted', '1');
      sessionStorage.setItem('dl_just_completed', '1');
      localStorage.setItem('daikome_training_consent', 'dismissed');
      localStorage.setItem('pwa_banner_dismissed', '1');
      localStorage.setItem('apk_banner_dismissed', '1');
      localStorage.setItem('tutorial_done', '1');
      // 開き直しの 時だけ 控えの 入力を 壊す（ok:false＝4a が 書けなかった 控え）
      if (sessionStorage.getItem('e2e_kowasu') === '1') {
        sessionStorage.removeItem('e2e_kowasu');
        const raw = localStorage.getItem('daikou_driving_state');
        if (raw) {
          const st = JSON.parse(raw);
          st.nyuuryoku = { v: 1, ok: false };
          localStorage.setItem('daikou_driving_state', JSON.stringify(st));
        }
      }
    });
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(
      () => typeof Business !== 'undefined' && typeof Meter !== 'undefined'
    );
    await page.evaluate(() => {
      Business.start();
      Business.onTripStart(35, 135, 10);
      appState = 'driving';
      extras = [];
      discounts = [];
      surchargeOn = false;
      Meter.start();
      Meter.setDistance(3000);
      if (typeof startUiTimer === 'function') startUiTimer();
      onSend(); // 確定（精算画面）
      _saveMeterSnapshot();
      Business.save();
    });
    await page.waitForTimeout(300); // 刻みが daikou_driving_state を 書く
    // 前は 出ていない
    await expect(page.locator('#modosenaiShirase')).toBeHidden();

    await page.evaluate(() => sessionStorage.setItem('e2e_kowasu', '1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof Meter !== 'undefined' && appState === 'fare', null, {
      timeout: 5000,
    });

    const hako = page.locator('#modosenaiShirase');
    await expect(hako).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#modosenaiShiraseJi')).toContainText(
      '追加料金・値引き・割増の一部を戻せませんでした'
    );
    // 6秒 待っても 消えない（#toast は 5秒で 消える）
    await page.waitForTimeout(6000);
    await expect(hako).toBeVisible();

    // 箱と［閉じる］が 画面の 中（見切れ 0）
    const tojiru = page.locator('#modosenaiShiraseTojiru');
    for (const loc of [hako, tojiru]) {
      const b = await loc.boundingBox();
      expect(b).not.toBeNull();
      if (!b) return;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 0.5);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 0.5);
    }
    const tb = await tojiru.boundingBox();
    expect(tb && tb.height).toBeGreaterThanOrEqual(36);

    await tojiru.click();
    await expect(page.locator('#modosenaiShiraseJi')).toBeHidden(); // 席は 次に 画面が 替わるまで 残る
  });
}

// 割増を 戻せなかった 便は、控えの 金額（割増込み）と 計算し直した 欄の 金額が 違う。
// 控えの 金額は 知らせの 1行目に しか 無い＝どの 大きさでも 読めなければ ならない（距離は 小さい 画面で 出さない）
for (const [w, h, chiisai] of [
  [280, 653, true],
  [320, 568, true],
  [390, 844, false],
  [568, 320, true],
  [844, 390, true],
]) {
  test(`欄と 違う 控えの 金額が 知らせで 読める（${w}x${h}）`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => {
      for (const x of ['pwa_banner_dismissed', 'apk_banner_dismissed', 'tutorial_done'])
        localStorage.setItem(x, '1');
      localStorage.setItem('daikome_training_consent', 'dismissed');
      for (const x of ['sensor_permission_active', 'sensorGranted', 'dl_just_completed'])
        sessionStorage.setItem(x, '1');
      if (sessionStorage.getItem('e2e_kowasu') === '1') {
        sessionStorage.removeItem('e2e_kowasu');
        const st = JSON.parse(localStorage.getItem('daikou_driving_state'));
        st.nyuuryoku = { v: 1, ok: false };
        localStorage.setItem('daikou_driving_state', JSON.stringify(st));
      }
    });
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(
      () => typeof Business !== 'undefined' && typeof Meter !== 'undefined'
    );
    const hikae = await page.evaluate(() => {
      Business.start();
      Meter.setFareConfig({
        ...Meter.getFareConfig(),
        surcharges: [{ id: 'a', name: '深夜割増', rate: 1.2 }],
      });
      appState = 'driving';
      extras = [];
      discounts = [];
      surchargeOn = false;
      Business.onTripStart(35, 135, 10);
      Meter.start();
      Meter.setSurchargeActive('a', true);
      Meter.setDistance(9000);
      startUiTimer();
      onSend();
      _saveMeterSnapshot();
      Business.save();
      return document.getElementById('fareTotalAmount').textContent.replace(/[^\d,]/g, '');
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => sessionStorage.setItem('e2e_kowasu', '1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof Meter !== 'undefined' && appState === 'fare', null, {
      timeout: 5000,
    });
    await expect(page.locator('#modosenaiShirase')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(500); // 帯の席と 字を 縮める 処理が 落ち着くまで

    // 前提：欄は 計算し直した 別の 金額（同じなら この 試験は 何も 見ていない）
    const ran = await page.evaluate(() =>
      document.getElementById('fareTotalAmount').textContent.replace(/[^\d,]/g, '')
    );
    expect(ran).not.toBe(hikae);

    // 控えの 金額の 字が 全部 手前に 出ているか（12点）
    const yomeru = (kingaku) =>
      page.evaluate((en) => {
        const ji = document.getElementById('modosenaiShiraseJi');
        const tw = document.createTreeWalker(ji, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const i = n.textContent.indexOf(en);
          if (i < 0) continue;
          const g = document.createRange();
          g.setStart(n, i);
          g.setEnd(n, i + en.length);
          const rs = [...g.getClientRects()].filter((r) => r.width > 0);
          return (
            rs.length > 0 &&
            rs.every((r) =>
              Array.from({ length: 12 }, (_, k) => {
                const y = (r.top + r.bottom) / 2;
                const t = document.elementFromPoint(r.left + ((k + 0.5) * r.width) / 12, y);
                return !!t && ji.contains(t) && y >= 0 && y < innerHeight;
              }).every(Boolean)
            )
          );
        }
        return false;
      }, kingaku);
    expect(await yomeru(hikae + '円')).toBe(true);
    const kyori = page.locator('.modosenai-shirase-zenkai');
    await expect(kyori).toContainText('km');
    if (chiisai) await expect(kyori).toBeHidden();
    else await expect(kyori).toBeVisible();

    // 測り方の 確かめ：金額を 隠す 形なら 上の 測りは false に なる
    await page.evaluate((en) => {
      const ji = document.getElementById('modosenaiShiraseJi');
      const n = [...ji.childNodes].find((x) => x.nodeType === 3 && x.textContent.includes(en));
      const s = document.createElement('span');
      s.style.display = 'none';
      n.replaceWith(s);
      s.append(n);
    }, hikae + '円');
    expect(await yomeru(hikae + '円')).toBe(false);
  });
}
