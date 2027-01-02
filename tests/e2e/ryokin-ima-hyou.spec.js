// ★★「今の料金表」に 保存した 料金で 掛かる 物が 全部 出て、どの 幅でも 切れない★★ 2027-01-02（HYOU）
//   額が 計算と 合うかは tests/unit/ryokin-ima-hyou.test.js（総当たり）。ここは 本物の ブラウザで 見る 所だけ：
//   4/31・2/30 の 期間（WebKit は 字の Date を 読めない）・見切れ・掛からない 期間が 出ない
//   ★わざと壊して 赤を 見た（2027-01-02）★＝掛からない 期間も 出す・表の 幅を 600px に 固める の 2つ
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
test.use({ timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });

const kikan = (name, from, to, rate = 1.2) => ({ name, from, to, rate });
const CFG = {
  base_fare: 1300,
  base_distance_m: 2000,
  add_fare: 100,
  add_distance_m: 500,
  rounding: 10,
  tiersEnabled: true,
  tiers: [
    [2000, 5000],
    [5000, 10000],
    [10000, 20000],
    [20000, 100000],
    [100000, null],
  ].map(([from_m, to_m], i) => ({ from_m, to_m, add_distance_m: 1500, add_fare: 1100 + i })),
  minFare: 1500,
  maxFare: 123456,
  wait: { enabled: true, freeMins: 10, ratePerMin: 50 },
  surcharges: [
    { id: 'a', name: 'ワンボックスカーと大きい荷物を運ぶ時の割増', rate: 1.0825 },
    { id: 'b', name: 'SUPERLONGNAMEWITHOUTSPACE', rate: 0.9, active_default: true },
  ],
  autoSurcharges: {
    kasanari: 'ookii',
    night: { enabled: true, from: 22, to: 5, rate: 1.2 },
    weekend: { enabled: true, rate: 1.1 },
    winter: { enabled: true, from: '12/15', to: '03-15', rate: 1.1 },
    kikan: [
      kikan('ア', '04-31', '05-05'),
      kikan('イ', '02-30', '03-10'),
      kikan('ウ', '2027-02-29', '2027-03-05'),
      kikan('エ', '2027-02-30', '2027-03-01'),
      kikan('ゴールデンウィークとお盆の長い名前', '2027-04-29', '2027-05-05'),
      kikan('出ない1', '8/1', '8/31'),
      kikan('出ない2', '08-01', '08-31', 0.5),
    ],
  },
};

async function hiraku(page) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const co = JSON.stringify({ company_id: 'c1', name: '見張り用' });
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body:
        moto +
        `;(function(){var co=${co};var S=window.DKSession;
        S.ensure=function(){return Promise.resolve({token:"d",access_token:"t"});};
        S.goLogin=S.logout=function(){};
        S.rememberedCompanyId=function(){return co.company_id;};
        S.pickCompany=function(){return {mode:"one",company:co};};
        S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};
        S.rest=function(){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve([]);}});};
        S.softList=function(s,p,st){if(st)st.tried++;return Promise.resolve([]);};})();`,
    })
  );
  await page.route('**/rest/v1/**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        r.request().url().includes('dk_fare_config')
          ? [{ config: CFG, updated_at: '2027-01-02T10:00:00Z', updated_by: null }]
          : []
      ),
    })
  );
  await page.goto('/ryokinhyou.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#imaTbl tbody tr').first().waitFor({ state: 'visible', timeout: 25000 });
}

// 表の 字を 決めた 広さ（Windows の 字 ＋0.07em＝280幅で ＋0.8px）まで 広げる。返り＝足した px の 大きい 方
//   実際の 字の 大きさで 測る（Linux は 小さい 字の 幅を 整数に 丸める＝大きい 字で 測ると 差が 見えない）
const hiroku = (page) =>
  page.evaluate(() => {
    const st = document.getElementById('hiroiJi') || document.createElement('style');
    st.id = 'hiroiJi';
    st.textContent = '';
    document.head.appendChild(st);
    const tasu = (ji, em) => {
      const c = document.querySelector('#imaTbl tbody td');
      const e = document.createElement('span');
      e.style.cssText = 'position:absolute;white-space:nowrap';
      e.textContent = ji;
      c.appendChild(e);
      const w = e.getBoundingClientRect().width;
      const px = parseFloat(getComputedStyle(e).fontSize);
      e.remove();
      return Math.max(0, (em * px - w) / ji.length + 0.07 * px);
    };
    const kana = tasu('（さらにかける）', 8);
    const suu = tasu('123,456円', 4.865);
    st.textContent =
      `#imaTbl * { letter-spacing: ${kana}px }` +
      `#imaTbl tbody td:nth-child(2), #imaTbl tbody td:nth-child(2) * { letter-spacing: ${suu}px }`;
    return Math.max(kana, suu);
  });

test('★今の料金表＝全部の 行・どの 幅でも 切れない★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await hiraku(page);
  const gyou = await page
    .locator('#imaTbl tbody tr')
    .evaluateAll((li) => li.map((tr) => [...tr.children].map((c) => c.textContent).join('|')));
  expect(gyou).toEqual([
    '基本料金|1,300円|2kmまで',
    '上がる料金|1,100円|2km〜5km 1,500mごと',
    '上がる料金|1,101円|5km〜10km 1,500mごと',
    '上がる料金|1,102円|10km〜20km 1,500mごと',
    '上がる料金|1,103円|20km〜100km 1,500mごと',
    '上がる料金|1,104円|100km〜 1,500mごと',
    '待ち時間の料金|50円|10分を過ぎて1分あたり',
    '一番安い料金|1,500円|—',
    '一番高い料金|123,456円|—',
    '料金の単位（四捨五入）|10円|—',
    '深夜割増|20%増|22時〜5時',
    '土日割増|10%増|土・日',
    '冬の割増|10%増|日付を直してください',
    'アの割増|20%増|4/31〜5/5',
    'イの割増|20%増|2/30〜3/10',
    'ウの割増|20%増|2027/2/29〜2027/3/5',
    'エの割増|20%増|2027/2/30〜2027/3/1',
    'ゴールデンウィークとお盆の長い名前の割増|20%増|2027/4/29〜2027/5/5',
    '割増の日の決め方|仕事を始めた日|—',
    '割増が重なった時|一番高い割増だけ|—',
    'ワンボックスカーと大きい荷物を運ぶ時の割増|8.25%増|運転手が押した時（さらにかける）',
    'SUPERLONGNAMEWITHOUTSPACE|10%引き|最初から付く（さらにかける）',
  ]);
  const warui = [];
  // '広' は 字の 幅が 広い 機械の 代わり。280 の「123,456円」が CI の 機械だけで 2行に なった（2027-01-03）
  //   ★今の 字に 足さず 決めた 広さに 揃える★＝足すと 元から 広い CI では 二重に 広がり 実際に 無い 幅で 赤に なる
  for (const haba of [
    280,
    320,
    344,
    360,
    375,
    390,
    412,
    430,
    440,
    820,
    1280,
    '280広',
    '320広',
    '390広',
  ]) {
    await page.setViewportSize({ width: parseInt(haba, 10), height: 900 });
    if (String(haba).endsWith('広')) expect(await hiroku(page)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const li = [];
      document.querySelectorAll('#imaTbl :is(td,th)').forEach((c) => {
        const ran = document.createRange();
        ran.selectNodeContents(c);
        const a = ran.getBoundingClientRect();
        const b = c.getBoundingClientRect();
        if (c.scrollWidth > c.clientWidth + 1 || a.right > b.right + 1 || a.bottom > b.bottom + 1)
          li.push(c.textContent);
      });
      const d = document.documentElement;
      if (d.scrollWidth > d.clientWidth) li.push('画面の 横 ' + d.scrollWidth);
      // 数の 途中で 折れない（1,1/00円）＝「いくら」の 円の 字は 1行
      document.querySelectorAll('#imaTbl tbody td:nth-child(2)').forEach((c) => {
        if (!/円$|%/.test(c.textContent)) return;
        const ran = document.createRange();
        ran.selectNodeContents(c);
        const ue = new Set([...ran.getClientRects()].map((x) => Math.round(x.top)));
        if (ue.size > 1) li.push('折れ ' + c.textContent);
      });
      // ひとまとまりの 字（1,500mごと・（四捨五入））も 1行
      const span = [...document.querySelectorAll('#imaTbl span')];
      if (!span.length) li.push('まとまりが 無い');
      span.forEach((x) => x.getClientRects().length > 1 && li.push('折れ ' + x.textContent));
      return li;
    });
    r.forEach((x) => warui.push(haba + ' ' + x));
    if (process.env.SATSU_OUT)
      await page
        .locator('#imaTbl')
        .screenshot({ path: path.join(process.env.SATSU_OUT, 'hyou-' + haba + '.png') });
  }
  expect(warui).toEqual([]);
  expect(err).toEqual([]);
});
