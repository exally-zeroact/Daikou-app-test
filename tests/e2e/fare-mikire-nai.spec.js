// ★見張り：精算の 画面が どの大きさの スマホでも 切れない・全部 押せる★ 2026-12-18 FARE-FIT（SEIKYU-CARRY の 本番前に 見つけた）
//
//   測った（直す前・f8e4e9db3 系）：縦 280x600 / 320x568 / 360x640 / 375x667 で［走行に戻る］が 画面の 下で 切れて 押せない
//     （.content が overflow:hidden・縦の #screenFare に スクロールが 無い）。請求書の 行（R6）が 在ると もう1行 切れる。
//   ⇒ 縦 280〜440・横 568〜932 で、精算の 画面の 全部（日時・合計・距離・経路・内訳の 全行・［走行に戻る］）と
//     下の 釦（精算終了・PayPay）が、そのまま か 画面の 中の スクロールで 出て、真ん中を 押すと その物に 当たる、を 数える。
//     横スクロールは 出ない・内訳の 字が 行から はみ出ない。
//   場面＝一番 長い 形：割増＋追加2＋値引き1＋長い 経路＋長い 数字（¥1,234,567・1234.56km）を、請求書 無し／在り（誰？）で。
//   答え（正解）は「画面の 物が 押せる 所に 在るか」＝作り方（CSS の 数）から 作らない。
//   ★わざと壊して 赤に なった 記録（2026-12-18）★
//     ①直しの CSS（#screenFare の 縦スクロール・高さ700以下の 詰め）を 外した 木＝赤5（280x600・320x568・360x640・375x667・390x844）・横8は 緑
//     ②詰めを 入れる 前の 木で「ふだんの 形」＝赤3（+36・+39・+55）
//     ③始めの 形は overflow:hidden の 箱も scrollIntoView で 動かして 13 全部 緑（空回り）だった＝指で 動かせない 箱を 0 に 戻して 数える 形に 直して ①の 赤を 見た
/* eslint-disable no-undef */
import { test, expect } from '@playwright/test';

const SIZES = [
  [280, 600],
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 915],
  [440, 900],
  [568, 320],
  [640, 320],
  [667, 375],
  [740, 360],
  [844, 390],
  [932, 430],
];
const N = {
  customer_id: '902',
  name: '験模建設株式会社東日本支店',
  active: true,
  note_groups: ['会長', '社長'],
};

async function hiraku(page) {
  page.on('dialog', (d) => d.accept());
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.route(
    /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|browser\.sentry-cdn\.com|static\.openreplay\.com)\//,
    (r) => r.abort()
  );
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
      document.addEventListener('DOMContentLoaded', () => {
        const st = document.createElement('style');
        st.textContent = '#pwaBanner,#apkBanner{display:none!important}';
        document.head.appendChild(st);
      });
    },
    [N]
  );
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () =>
      typeof Business !== 'undefined' &&
      typeof Meter !== 'undefined' &&
      typeof showScreen === 'function'
  );
  await page.evaluate(() => {
    ['dlOverlay', 'trainingConsentBanner', 'pwaBanner', 'apkBanner', 'sensorRestoreBanner'].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      }
    );
  });
}

// 3640.js の 代行開始と 同じ 手（seikyu-tsugi.spec.js と 同じ）→ 一番 長い 内訳 → 確定
async function seisanGamen(page, seikyu, nagai = true) {
  await page.evaluate(
    ([seikyu, id, nagai]) => {
      if (!(Business.getState() || {}).active) Business.start();
      appState = 'driving';
      extras = [];
      discounts = [];
      surchargeOn = false;
      showScreen('driving');
      localStorage.setItem('daikou_last_start', Date.now().toString());
      Meter.start();
      Business.onTripStart(35, 135, 10);
      Meter.setDistance(3000);
      if (seikyu) {
        openInvoiceModal();
        pickInvoiceCustomer(id);
        if (typeof closeNoteGroupModal === 'function') closeNoteGroupModal();
      }
      if (!nagai) {
        onSend();
        return;
      }
      surchargeOn = true;
      extras = [
        { name: '高速代', amount: 1500 },
        { name: '駐車場代', amount: 800 },
      ];
      discounts = [{ name: '常連割', amount: 300 }];
      const t = Business.getCurrentTrip && Business.getCurrentTrip();
      if (t) {
        t.start_address = '北海道上川郡鷹栖町北野東3条4丁目12番地の5';
        t.end_address = '北海道旭川市神楽岡12条7丁目3番地の18 グランドハイツ神楽岡203号';
        t.waypoints = [{ address: '北海道旭川市宮下通8丁目3番1号' }];
      }
      onSend();
    },
    [seikyu, N.customer_id, nagai]
  );
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => appState)).toBe('fare');
  if (nagai)
    await page.evaluate(() => {
      document.getElementById('fareTotalAmount').textContent = '1,234,567';
      document.getElementById('fareDist').textContent = '1234.56';
    });
}

// 物ごとに：見える所へ 寄せて（中の スクロール）、真ん中を 押すと その物に 当たるか
async function kazoeru(page) {
  return page.evaluate(
    () =>
      new Promise((res) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const out = [];
            const items = [];
            const sc = document.getElementById('screenFare');
            items.push(['日時', sc.querySelector('.dateTimeLine')]);
            sc.querySelectorAll('.fare-total').forEach((el, i) =>
              items.push([i ? '距離' : '合計', el])
            );
            const rc = document.getElementById('routeCard');
            if (rc && rc.style.display !== 'none') items.push(['経路', rc]);
            sc.querySelectorAll('#breakdown .breakdown-row').forEach((el) =>
              items.push(['行:' + (el.querySelector('.lbl') || el).textContent.trim(), el])
            );
            const land = innerWidth > innerHeight;
            items.push([
              '走行に戻る',
              document.getElementById(land ? 'btnBackLandscape' : 'btnBackPortrait'),
            ]);
            items.push(['精算終了', document.getElementById('btnMain')]);
            items.push(['PayPay', document.getElementById('btnPayPay')]);
            for (const [nm, el] of items) {
              if (!el || !el.offsetParent) {
                out.push(nm + ' 見えない');
                continue;
              }
              // ★指で 動かせない 箱（overflow:hidden/clip）も scrollIntoView は 動かす＝それでは 空回り（12-18 直す前の 木で 13 全部 緑 だった）。
              //   寄せた 後、指で 動かせない 箱の 位置を 0 に 戻し、動かせる 箱（auto/scroll）だけの 寄せで 数える。
              el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              for (let a = el.parentElement; a; a = a.parentElement) {
                const cs = getComputedStyle(a);
                if (!/auto|scroll/.test(cs.overflowY)) a.scrollTop = 0;
                if (!/auto|scroll/.test(cs.overflowX)) a.scrollLeft = 0;
              }
              const q = el.getBoundingClientRect();
              if (q.height < 1 || q.width < 1) {
                out.push(nm + ' 大きさ0');
                continue;
              }
              const x = Math.min(Math.max(q.left + q.width / 2, 0), innerWidth - 1);
              const y = Math.min(Math.max(q.top + q.height / 2, 0), innerHeight - 1);
              const hit = document.elementFromPoint(x, y);
              if (!hit || !(hit === el || el.contains(hit))) {
                out.push(
                  `${nm} 押せない（${hit ? hit.id || hit.className || hit.tagName : 'なし'}）`
                );
                continue;
              }
              // 上下が 切れていない（親の 見える 枠の 中）
              let p = el.parentElement;
              while (p && p !== document.body) {
                const cs = getComputedStyle(p);
                if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') {
                  const r = p.getBoundingClientRect();
                  if (q.bottom > r.bottom + 0.5)
                    out.push(`${nm} 下 +${Math.round(q.bottom - r.bottom)}`);
                  if (q.top < r.top - 0.5) out.push(`${nm} 上 +${Math.round(r.top - q.top)}`);
                  if (q.right > r.right + 0.5)
                    out.push(`${nm} 右 +${Math.round(q.right - r.right)}`);
                }
                p = p.parentElement;
              }
              if (q.bottom > innerHeight + 0.5)
                out.push(`${nm} 画面の下 +${Math.round(q.bottom - innerHeight)}`);
            }
            sc.querySelectorAll('#breakdown .breakdown-row, .fare-total').forEach((row) => {
              const r = row.getBoundingClientRect();
              row.querySelectorAll('.lbl,.val,.fare-total-amount').forEach((v) => {
                const q = v.getBoundingClientRect();
                if (q.left < r.left - 0.5 || q.right > r.right + 0.5)
                  out.push('字が 横に はみ出る: ' + v.textContent.trim());
              });
            });
            if (document.documentElement.scrollWidth > innerWidth) out.push('横スクロール');
            res(out);
          })
        )
      )
  );
}

for (const [w, h] of SIZES) {
  test(`精算の 画面が 切れない ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await hiraku(page);
    const bad = [];
    for (const seikyu of [false, true]) {
      await seisanGamen(page, seikyu);
      // 1つ前の 代行を 精算した 短い知らせ（2〜5秒で 消える）が 退いてから 測る＝ここで 見るのは 画面の 切れ
      // 印（show）が 外れても 薄れ切る 0.2秒は 押しを 受ける（下の［✕］へ 通さない）＝見えなく なるまで 待つ
      await expect(page.locator('#toast')).toBeHidden({ timeout: 8000 });
      const r = await kazoeru(page);
      if (seikyu) {
        const ari = await page.evaluate(() => !!document.querySelector('#breakdown .seikyu-saki'));
        expect(ari).toBe(true);
      }
      for (const x of r) bad.push(`${seikyu ? '請求書 在り' : '請求書 無し'}: ${x}`);
      // 精算して 次の 場面へ（画面と 同じ 関数）
      await page.evaluate(() => onMainBtn());
      await page.waitForTimeout(300);
    }
    // ふだんの 形（請求書 在り・追加 無し）は 動かさずに［走行に戻る］まで 見える（縦だけ・横は 右の 釦の 列に 在る）
    if (h > w) {
      await seisanGamen(page, true, false);
      const r = await page.evaluate(() => {
        const sc = document.getElementById('screenFare');
        sc.scrollTop = 0;
        const b = document.getElementById('btnBackPortrait').getBoundingClientRect();
        return Math.round(b.bottom - Math.min(sc.getBoundingClientRect().bottom, innerHeight));
      });
      if (r > 0) bad.push(`ふだんの 形: 走行に戻る が 動かさないと 見えない +${r}`);
    }
    expect(bad, `${w}x${h}`).toEqual([]);
  });
}
