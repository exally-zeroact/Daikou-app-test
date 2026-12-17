// ★請求書の 会社が 次の 代行に 出ない／読み直しで 消えない（2026-12-18 SEIKYU-CARRY）★
//   壊れていた 事（f8e4e9db3 で 測った）：
//     A3 次の 開始で メーターの［請求書］に 前の 会社の 印（記録は null）＝押した 様に 見えて 現金で 残る
//     C1 選んだ 代行の 途中で 読み直すと 記録は 901 なのに 印が 空＝現金で 取る 恐れ
//     D2 業務を 挟んでも A3 と 同じ
//   守る 事（R1）：印（#btnInvoice.is-selected）と 一覧（#invoiceList）は いつも Business.getTripCustomer() と 同じ。
//   R6：精算の 画面の 一番上に「請求書｜会社名」（掛け先が 在る 時だけ）。
//   答えは 場面から 決めた 固定値（1件目 invoice/901・次は cash/null・PayPay は denshi/null）。
//
//   組は 2つ：
//     新＝business.js の onKakesakiHenka（保存/読み直しの 出口から 知らせる）
//     古＝business.js が 古い まま 残る 日（onKakesakiHenka が 無い）＝画面側が Business の 関数を 包んで 描く
//   ★代行開始は 3640.js の 代行開始と 同じ 手を 順に 呼ぶ★（headless では onMainBtn が OBD・較正の 門で 入らない
//     ＝rireki-seikyusaki-kaku.spec.js と 同じ）。確定・精算終了・PayPay は 画面と 同じ 関数（onSend→onMainBtn／onPayPaySeisan）。
/* eslint-disable no-undef */
import { test, expect } from '@playwright/test';

const K = { customer_id: '901', name: '験模工業株式会社', active: true };
const NAME = K.name;
// 誰が 乗ったかを 聞く 会社（R6 の note）・名に [<>&] を 混ぜて R4 の 扱いも 見る
const N = { customer_id: '902', name: '験<模>&建設', active: true, note_groups: ['会長', '社長'] };

async function hiraku(page, furui) {
  page.on('dialog', (d) => d.accept());
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
  if (furui) {
    // 古い business.js の 日を 作る：公開から onKakesakiHenka を 外して 返す
    await page.route(/\/js\/business\.js(\?.*)?$/, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/\n[ \t]*onKakesakiHenka,[ \t]*\r?\n/, '\n');
      await route.fulfill({ response: res, body });
    });
  }
  await page.addInitScript(
    (k) => {
      sessionStorage.setItem('sensor_permission_active', '1');
      sessionStorage.setItem('sensorGranted', '1');
      sessionStorage.setItem('dl_just_completed', '1');
      localStorage.setItem('daikome_training_consent', 'dismissed');
      localStorage.setItem('pwa_banner_dismissed', '1');
      localStorage.setItem('apk_banner_dismissed', '1');
      localStorage.setItem('tutorial_done', '1');
      localStorage.setItem('dk_customers_cache', JSON.stringify(k));
    },
    [K, N]
  );
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await tsuita(page, furui);
}
async function tsuita(page, furui) {
  await page.waitForFunction(() => typeof Business !== 'undefined' && typeof Meter !== 'undefined');
  await page.evaluate(() => {
    ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner', 'sensorRestoreBanner'].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      }
    );
  });
  const aru = await page.evaluate(() => typeof Business.onKakesakiHenka);
  expect(aru, furui ? '古い組＝onKakesakiHenka が 無い' : '新しい組＝onKakesakiHenka が 在る').toBe(
    furui ? 'undefined' : 'function'
  );
}
// 3640.js の 代行開始と 同じ 手（業務開始が 要る 時は Business.start から）
async function kaishi(page, gyoumuMo) {
  await page.evaluate((g) => {
    if (g) Business.start();
    appState = 'driving';
    extras = [];
    discounts = [];
    surchargeOn = false;
    if (typeof showScreen === 'function') showScreen('driving');
    localStorage.setItem('daikou_last_start', Date.now().toString());
    Meter.start();
    Business.onTripStart(35, 135, 10);
    if (typeof updateWaypointCardUI === 'function') updateWaypointCardUI();
    if (typeof startUiTimer === 'function') startUiTimer();
    Meter.setDistance(3000);
  }, !!gyoumuMo);
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => appState)).toBe('driving');
}
async function erabu(page) {
  await page.evaluate(() => openInvoiceModal());
  await page.evaluate((id) => pickInvoiceCustomer(id), K.customer_id);
  await page.evaluate(() => typeof closeNoteGroupModal === 'function' && closeNoteGroupModal());
}
async function kakutei(page) {
  await page.evaluate(() => onSend());
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => appState)).toBe('fare');
}
async function seisan(page, pay) {
  const mae = await tripsKazu(page);
  if (pay === 'paypay') await page.evaluate(() => onPayPaySeisan());
  else await page.evaluate(() => onMainBtn());
  await page.waitForTimeout(300);
  return mae;
}
async function tripsKazu(page) {
  return page.evaluate(() => ((Business.getState() || {}).trips || []).length);
}
// 今の 姿：印・一覧・精算画面の 行・current_trip・記録
async function miru(page) {
  return page.evaluate(() => {
    const b = document.getElementById('btnInvoice');
    const l = document.getElementById('invoiceList');
    const c = Business.getTripCustomer && Business.getTripCustomer();
    const st = Business.getState() || {};
    let fareRow = null;
    document.querySelectorAll('#breakdown .breakdown-row').forEach((r) => {
      const lbl = r.querySelector('.lbl');
      if (lbl && lbl.textContent === '請求書')
        fareRow = (r.querySelector('.val').textContent || '').trim();
    });
    return {
      shirushi: !!(b && b.classList.contains('is-selected')),
      ichiran: l ? (l.textContent || '').replace('✕', '').replace(/\s+/g, ' ').trim() : null,
      tochuu: c ? c.customer_id : null,
      fareRow,
      kiroku: (st.trips || []).map((t) => (t.customer_id || 'null') + '/' + t.payment_type),
    };
  });
}
const ERANDA = { shirushi: true, ichiran: NAME, tochuu: '901' };
const NASHI = { shirushi: false, ichiran: '', tochuu: null };
async function kurabe(page, naze, kotae) {
  const r = await miru(page);
  const mini = {};
  Object.keys(kotae).forEach((k) => (mini[k] = r[k]));
  expect(mini, naze).toEqual(kotae);
}

for (const kumi of ['atarashii', 'furui']) {
  const furui = kumi === 'furui';
  test.describe(`請求先の 印は 次の 代行に 持ち越さない（${kumi}）`, () => {
    if (furui) test.use({ serviceWorkers: 'block' });

    test('A 選ぶ→精算→次の 開始→選ばず 精算', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await kurabe(page, 'A0 開始', NASHI);
      await erabu(page);
      await kurabe(page, 'A1 選んだ', ERANDA);
      await kakutei(page);
      await kurabe(page, 'A1b 精算の 画面', { fareRow: NAME });
      const mae = await seisan(page);
      expect(await tripsKazu(page), '精算で 記録が 1件 増える').toBe(mae + 1);
      await kurabe(page, 'A2 精算の 後', { ...NASHI, kiroku: ['901/invoice'] });
      await kaishi(page, false);
      await kurabe(page, 'A3 次の 開始', NASHI);
      await kakutei(page);
      await kurabe(page, 'A3b 精算の 画面に 行は 無い', { fareRow: null });
      await seisan(page);
      await kurabe(page, 'A4 2件目は 現金', { ...NASHI, kiroku: ['901/invoice', 'null/cash'] });
    });

    test('B 次の 開始の 後に 読み直し', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await erabu(page);
      await kakutei(page);
      await seisan(page);
      await kaishi(page, false);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await tsuita(page, furui);
      await page.waitForTimeout(500);
      await kurabe(page, 'B1 読み直し', { ...NASHI, kiroku: ['901/invoice'] });
    });

    test('C 選んだ 代行の 途中で 読み直し', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await erabu(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await tsuita(page, furui);
      await page.waitForTimeout(500);
      await kurabe(page, 'C1 読み直し', { ...ERANDA, kiroku: [] });
    });

    test('D 業務終了を 挟んで 次の 業務', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await erabu(page);
      await kakutei(page);
      await seisan(page);
      await page.evaluate(() => onBusinessEnd());
      await page.waitForTimeout(300);
      await kurabe(page, 'D1 業務終了', NASHI);
      await kaishi(page, true);
      await kurabe(page, 'D2 次の 業務の 開始', { ...NASHI, kiroku: [] });
      await kakutei(page);
      await seisan(page);
      await kurabe(page, 'D3 現金', { ...NASHI, kiroku: ['null/cash'] });
    });

    test('E 2台目の 端末', async ({ browser }) => {
      const opt = furui ? { serviceWorkers: 'block' } : {};
      const a = await browser.newContext(opt);
      const b = await browser.newContext(opt);
      const pa = await a.newPage();
      const pb = await b.newPage();
      await hiraku(pa, furui);
      await hiraku(pb, furui);
      await kaishi(pa, true);
      await erabu(pa);
      await kakutei(pa);
      await seisan(pa);
      await kaishi(pb, true);
      await kurabe(pb, 'E1 2台目の 開始', { ...NASHI, kiroku: [] });
      await a.close();
      await b.close();
    });

    test('F 選んで 代行取消→次の 開始', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await erabu(page);
      await page.evaluate(() => onCancelTrip());
      await page.waitForTimeout(300);
      // 取消は 記録に 掛け先を 残す＝印も 残る（R1・次の 開始で 消える）
      await kurabe(page, 'F1 取消の 後', { ...ERANDA, kiroku: [] });
      await kaishi(page, false);
      await kurabe(page, 'F2 次の 開始', NASHI);
      await kakutei(page);
      await seisan(page);
      await kurabe(page, 'F3 現金', { ...NASHI, kiroku: ['null/cash'] });
    });

    test('G 距離0で 精算（KYORI0＝記録1件・請求書払い）→次の 開始', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await erabu(page);
      await page.evaluate(() => Meter.setDistance(0));
      await kakutei(page);
      await kurabe(page, 'G1 精算の 画面', { fareRow: NAME });
      const mae = await seisan(page);
      expect(await tripsKazu(page), '★KYORI0 距離0 でも 精算したら 記録1件★').toBe(mae + 1);
      await kurabe(page, 'G1b 精算の 後', { ...NASHI, kiroku: ['901/invoice'] });
      await kaishi(page, false);
      await kurabe(page, 'G2 次の 開始', { ...NASHI, kiroku: ['901/invoice'] });
      await kakutei(page);
      await seisan(page);
      await kurabe(page, 'G3 現金', { ...NASHI, kiroku: ['901/invoice', 'null/cash'] });
    });

    test('P 選んで PayPay で 精算→次の 開始', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await erabu(page);
      await kakutei(page);
      await kurabe(page, 'P1 精算の 画面', { fareRow: NAME });
      const mae = await seisan(page, 'paypay');
      expect(await tripsKazu(page)).toBe(mae + 1);
      await kurabe(page, 'P2 PayPay は 請求先を 外す', { ...NASHI, kiroku: ['null/denshi'] });
      await kaishi(page, false);
      await kurabe(page, 'P3 次の 開始', NASHI);
    });

    test('N 誰を 聞く 会社＝精算の 画面に 名＋誰（空なら 誰？）', async ({ page }) => {
      await hiraku(page, furui);
      await kaishi(page, true);
      await page.evaluate(() => openInvoiceModal());
      await page.evaluate((id) => pickInvoiceCustomer(id), N.customer_id);
      await page.evaluate(() => closeNoteGroupModal());
      await kurabe(page, 'N1 一覧', { shirushi: true, ichiran: '験模建設誰？', tochuu: '902' });
      await kakutei(page);
      await kurabe(page, 'N2 精算の 画面（誰？）', { fareRow: '験模建設 誰？' });
      await page.evaluate(() => cancelFare());
      await page.waitForTimeout(200);
      await page.evaluate(() => Business.setTripCustomerNote('社長'));
      await kurabe(page, 'N3 誰を 選んだ', {
        shirushi: true,
        ichiran: '験模建設社長',
        tochuu: '902',
      });
      await kakutei(page);
      await kurabe(page, 'N4 精算の 画面（社長）', { fareRow: '験模建設 社長' });
    });
  });
}
