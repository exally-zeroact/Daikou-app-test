// ============================================================
// ★★見張り：月次集計＝止めた 訳の 字が「本当に 直る 手順」と 合う★★ 2027-01-01 J9e4c
//   前：通信の 失敗に「もう一度 開いてください」、読み直しても 直らない 物にも 同じ 字が 出た。
//       通信の 失敗を メーターの 訳が 隠した。「。。」も 出た。
//   今：読みの 失敗（通信）＝「もう一度読む」と 書く／入って いる 値・列＝書かない。
//   ★出る 字は この 試験に 手で 書く★（shukei.html・helper の 関数から 作らない）。数字の 元だけ buhin-bamen.js の 作り物。
//   訳の 順の 組み合わせは 単体 tests/unit/tome-riyuu.test.js（jippiWake）が 見る
//   js/dk-session.js は 本物。倉庫は 偽物だけ（通信を 全部 ここで 返す・本物の 倉庫へは 1本も 行かない）
//   ★わざと壊して 赤に なった 記録★（2027-01-01・chromium・36本の うち。壊さない 時は 36本 緑）
//     直す 前の shukei.html（c802455d6）＝31本 赤
//     電子決済の 読めない を メーターの 後ろに 回す＝3本／メーターの 訳の 前に 他の 読みの 失敗を 見ない＝1本
//     列が 無い 線でも「入力で…打ってください」を 出す＝1本／訳の 末尾の「。」を 落とさない＝2本
//     締め日を いつも 読みの 失敗と 書く＝1本／人と 役割の 記録を いつも 読みの 失敗と 書く＝2本
//     帯が 無い 時の 釦（#yomiNaoshi）を 出さない＝9本／#err の 字を 折り返さない＝3本
// ============================================================
const { test, expect } = require('@playwright/test');
const { hyou, CO } = require('../helpers/buhin-bamen.js');

test.use({ timezoneId: 'Asia/Tokyo' });

const T = 'それまで 月次の 売上・給料・紙は 出しません。';
const E = '「もう一度読む」を 押してください。';
const K = '（「もう一度読む」を 押してください）';
const METER = 'メーターの 電子決済が 読めません（12月5日の 業務）';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const KAGI = JSON.stringify({
  access_token: b64({ alg: 'none' }) + '.' + b64({ sub: 'hito-a' }) + '.x',
  refresh_token: 'r',
  expires_at: 1900000000,
});

// S.t＝表の 行／S.ng＝500 を 返す 表／S.sen・S.ochi＝電子決済の 列の 測り・印の 読み（途中で 変えられる）
async function hiraku(page, b) {
  const S = { t: hyou({ yaku: true }), ng: new Set(b.ng), sen: b.sen, ochi: b.ochi, err: [] };
  if (b.te) b.te(S.t);
  page.on('pageerror', (e) => S.err.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+09:00'));
  await page.addInitScript((k) => localStorage.setItem('dk_dash_sess', k), KAGI);
  if (b.mae) await page.addInitScript(b.mae, b.hiki);
  await page.route(
    (u) => u.hostname.endsWith('.supabase.co'),
    (r) => {
      const u = new URL(r.request().url());
      const na = u.pathname.split('/').pop();
      const sel = u.searchParams.get('select') || '';
      let status = 200;
      let json = S.t[na] || [];
      if (sel === 'denshi_uchi_yen') {
        if (S.sen === 'nai') [status, json] = [400, { code: '42703' }];
        if (S.sen === 'yomenai') [status, json] = [500, {}];
      } else if (u.searchParams.has('denshi_uchi_ochi_at')) {
        json = S.ochi || [];
        if (S.ochi === 'yomenai') [status, json] = [500, {}];
      } else if (S.ng.has(na)) [status, json] = [500, {}];
      return r
        .fulfill({
          status,
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
          contentType: 'application/json',
          body: JSON.stringify(json),
        })
        .catch(() => {}); // 画面が もう 替わって いる
    }
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/shukei.html', { waitUntil: 'domcontentloaded' });
  return S;
}

const YOMU = (page) => page.getByRole('button', { name: 'もう一度読む' }); // 見える 釦だけ
const osu = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

// b.a＝読みの 失敗（「もう一度読む」と 書く）
async function tomari(page, b) {
  await expect(page.locator('#err')).toHaveText(b.err, { timeout: 15000 });
  await expect(page.locator('#err')).toBeVisible();
  await expect(page.locator('#kamiMsg')).toHaveText(b.kami);
  await osu(page, '[data-uri="year"]');
  if (b.hyou) await expect(page.locator('#uriBody')).toHaveText(b.hyou);
  // 隠れて いる 字も 数える（紙の 所は 上の 訳と 同じ 時 隠れる）
  const ji = await page.evaluate(() => {
    const w = document.querySelector('.wrap').cloneNode(true);
    w.querySelectorAll('script,style').forEach((x) => x.remove());
    const o = document.getElementById('dkUnknownBarMsg');
    return w.textContent + (o ? o.textContent : '');
  });
  expect(ji).toContain(b.err); // 空振りで ない
  expect(ji).not.toContain('。。');
  expect(ji).not.toMatch(/開いて\s*ください/);
  expect(ji.includes('「もう一度読む」')).toBe(!!b.a);
  if (b.a) await expect(YOMU(page)).toHaveCount(1);
}
// 数字が 出て いて 訳も 釦も 残って いない（29,000＋38,000＝67,000）
async function suuji(page) {
  await osu(page, '[data-uri="year"]');
  await expect(page.locator('#uriBody tr').last()).toHaveText('合計67,000');
  await expect(page.locator('#err')).toBeHidden();
  await expect(page.locator('#kamiMsg')).toHaveText('');
  await expect(page.locator('#kamiMado .gm')).toBeVisible();
  await expect(YOMU(page)).toHaveCount(0);
}

const kiroku = (na, hoka) => ({
  a: true,
  err: na + 'の 記録が 読めません。' + T + E,
  kami: na + 'の 記録が 読めないので 紙は 出せません' + K,
  hyou: na + 'の 記録が 読めません',
  ...hoka,
});
const DENSHI_A = {
  a: true,
  err: '電子決済の 打った 額を 読めません（通信）。' + T + E,
  kami: '電子決済の 打った 額を 読めません（通信）。紙は 出せません' + K,
  hyou: '電子決済の 打った 額を 読めません（通信）',
};
const meterDame = (t) => (t.dk_shifts[0].denshi_meter_yen = -1);
const kagiNai = (t) => delete t.dk_shift_edits[0].denshi_uchi_kieta;
// 列が 無い 線＝行にも 列が 無い
const retsuNai = (t) => {
  delete t.dk_shift_edits[0].denshi_uchi_yen;
  delete t.dk_shift_edits[0].denshi_uchi_kieta;
};
// 計算の 返りの 印だけ 差し替える（作り物の 行では 起こしにくい 止め）
const YEAR_NO = (tome) => ({
  mae: (o) => {
    let v;
    Object.defineProperty(window, 'GetsujiAgg', {
      configurable: true,
      get: () => v,
      set(x) {
        v = Object.assign({}, x, {
          year() {
            const r = x.year.apply(x, arguments);
            Object.assign(r.total, { dame: true }, o);
            return r;
          },
        });
      },
    });
  },
  hiki: tome,
});
const YOMENAI_MAE = () => {
  let v;
  Object.defineProperty(window, 'PayrollDaily', {
    configurable: true,
    get: () => v,
    set(x) {
      v = Object.assign({}, x, {
        buildCtx() {
          const c = x.buildCtx.apply(x, arguments);
          c.yakuDame = [{ employee_id: '', name: '', date: '', role: '', wake: 'yomenai' }];
          c.yakuDameRiyuu =
            '役割の 決まりを 確かめられませんでした。給料の 明細・紙は 止めています。もう一度 開いてください。';
          return c;
        },
      });
    },
  });
};

// ── 1節：止めの 種類ごと（A＝読みの 失敗・B＝入って いる 値）──
const BAMEN = {
  '締め日 A': {
    a: true,
    ng: ['dk_sales_settings'],
    err: '会社の 締め日を 読めませんでした（通信）。末日には 倒さず 止めています。' + T + E,
    kami: '会社の 締め日が 読めないので 紙は 出せません' + K,
  },
  '締め日 B': {
    te: (t) => (t.dk_sales_settings = [{ company_id: CO, kaisha_shime_hi: 99 }]),
    err: '会社の 締め日が おかしい: 99。末日には 倒さず 止めています。' + T,
    kami: '会社の 締め日が 読めないので 紙は 出せません',
  },
  '人の 記録 A': {
    a: true,
    ng: ['dk_hito_rireki'],
    err: '歩合・最低保証・役割の 変えた 記録を 読めませんでした。' + T + E,
    kami: '歩合・最低保証・役割の 変えた 記録を 読めなかったので 紙は 出せません' + K,
  },
  '人の 記録 B': {
    te: (t) => (t.dk_hito_rireki = [{ company_id: CO, employee_id: 'e1', from_date: 'x' }]),
    err: '歩合・最低保証・役割の 変えた 記録を 読めませんでした。' + T,
    kami: '歩合・最低保証・役割の 変えた 記録を 読めなかったので 紙は 出せません',
  },
  '役割の 記録 A': {
    a: true,
    ng: ['dk_yaku_rireki'],
    err: '役割の 決まりの 変えた 記録を 読めませんでした。' + T + E,
    kami: '役割の 決まりの 変えた 記録を 読めなかったので 紙は 出せません' + K,
  },
  '役割の 記録 B': {
    te: (t) => (t.dk_yaku_rireki = [{ company_id: CO, yaku: '2種', from_date: 'x' }]),
    err: '役割の 決まりの 変えた 記録を 読めませんでした。' + T,
    kami: '役割の 決まりの 変えた 記録を 読めなかったので 紙は 出せません',
  },
  '役割の 決まりを 確かめられない B': {
    mae: YOMENAI_MAE,
    err: '役割の 決まりを 確かめられませんでした。' + T,
    kami: '役割の 決まりを 確かめられなかったので 紙は 出せません',
  },
  '決まりに 無い 役割の 記録 B': {
    te: (t) =>
      (t.dk_yaku_rireki = [
        { company_id: CO, yaku: '丙', key: 'rate', from_date: '2026-01-01', value: 0.4 },
      ]),
    err:
      '設定に 無い 役割 「丙」 の 変えた 記録が 在ります。給料の 明細・紙は 止めています。' +
      '開き直しても 出る 時だけ、「給料の 設定」の 役割ごとの 決まりで その 記録を 消してください（名前を 直した 後なら「保存する」で 直ります）。' +
      T,
    kami: '設定に 無い 役割の 変えた 記録が 在るので 紙は 出せません',
  },
  '決まりに 無い 役割の 人 B': {
    te: (t) => (t.dk_employees[0].role = '丙'),
    err:
      '役割の 決まりが 無くて 給料を 計算できない 人が 居ます：甲（丙）（2日ぶん）。給料の 明細・紙は 止めています。' +
      '「給料の 設定 → 役割ごとの 決まり」で その 役割を 足すか、その 人の 歩合と 最低保証を 両方 打つか、' +
      '「従業員」で 役割を 決まりに 在る 物に 直してください。' +
      T,
    kami: '役割の 決まりが 無くて 給料を 計算できない 人が 居るので 紙は 出せません',
  },
  '入りきらない 回 B': {
    ...YEAR_NO({ haba: true, riyuu: '読んだ 日に 入りきらない 給料の 回が あります' }),
    err: '読んだ 日に 入りきらない 給料の 回が あります。' + T,
    kami: '読んだ 日に 入りきらない 給料の 回が 在るので 紙は 出せません',
  },
  '売上の 直し B': {
    te: (t) => (t.dk_shift_edits[0].uriage_yen = -1),
    err:
      '売上の 直しが 読めない 業務が 1件 あります。下の 帯の「入力」で その 日の 車を 開いて 直してください。' +
      T,
    kami: '売上の 直しが 読めない 業務が 在るので 紙は 出せません',
  },
  '給料の 設定 A': {
    a: true,
    ng: ['dk_payroll_settings'],
    err: '給料の 設定を 読めなかったので 止めました（通信）。' + E,
    kami: '給料の 設定を 読めなかったので 紙は 出せません' + K,
  },
  '締めの 記録 A': {
    a: true,
    ng: ['dk_shime_rireki'],
    err: '締めの 変えた 記録を 読めなかったので 止めました（通信）。' + E,
    kami: '締めの 変えた 記録を 読めなかったので 紙は 出せません' + K,
  },
  '給料の 無い 月（今まで通り）': {
    ...YEAR_NO({ aki: true, riyuu: '2026年6月分の 給料が 締めの 変え方で 無くなっています' }),
    err: '2026年6月分の 給料が 締めの 変え方で 無くなっています。給料の 画面の「給料の 設定」→ 明細の 期間の「記録」で 直してください。それまで 月次の 給料・紙は 出しません。',
    kami: '締めの 変え方で 給料の 無い 月が 在るので 紙は 出せません',
  },
  '払い方（今まで通り）': {
    ...YEAR_NO({ riyuu: '払い方の 設定が 読めません' }),
    err: '給料の 払い方の 設定が 読めないので 止めました（払い方の 設定が 読めません）。給料の 画面の「給料の 設定」で 払い方を 選び直してください。',
    kami: '払い方の 設定が 読めないので 紙は 出せません',
  },

  // ── 2節：もとの 記録（上から 順に 1つ）──
  '① 実費': kiroku('実費', { ng: ['dk_shift_edits'] }),
  '① 手で 入れた 日': kiroku('手で 入れた 日', { ng: ['dk_manual_days'] }),
  '① 勤務・売上・給料の もと': kiroku('勤務・売上・給料の もと', { ng: ['dk_work_hours'] }),
  '① 経費の 種類': kiroku('経費の 種類', { ng: ['dk_expense_kinds'] }),
  '② 列を 測れない': { ...DENSHI_A, sen: 'yomenai' },
  '② 列を 測れない・メーターも 変': { ...DENSHI_A, sen: 'yomenai', te: meterDame },
  '② 印を 読めない': { ...DENSHI_A, ochi: 'yomenai' },
  '② 行の 鍵が 無い': { ...DENSHI_A, te: kagiNai },
  '② 行の 鍵が 無い・メーターも 変': {
    ...DENSHI_A,
    te(t) {
      kagiNai(t);
      meterDame(t);
    },
  },
  '③ メーターが 変・他の 読みの 失敗': {
    a: true,
    te: meterDame,
    ng: ['dk_hito_rireki'],
    err: '読めなかった 記録が 在ります（通信）。' + T + E,
    kami: '読めなかった 記録が 在ります（通信）。紙は 出せません' + K,
    hyou: '読めなかった 記録が 在ります（通信）',
  },
  '④ メーターが 変（打つ 欄が 在る 線）': {
    te: meterDame,
    err: METER + '。入力で その 日の 車の 電子決済を 打ってください。' + T,
    kami: METER + '。紙は 出せません',
    hyou: METER,
  },
  '⑤ メーターが 変（打つ 欄が 無い 線）': {
    sen: 'nai',
    te(t) {
      retsuNai(t);
      meterDame(t);
    },
    err: METER + '。' + T,
    kami: METER + '。紙は 出せません',
    hyou: METER,
  },
  '⑥ 打った 値が 変': {
    te: (t) => (t.dk_shift_edits[0].denshi_uchi_yen = -1),
    err: '電子決済の 打った 額を 読めません（12月5日 1号車）。' + T,
    kami: '電子決済の 打った 額を 読めません（12月5日 1号車）。紙は 出せません',
    hyou: '電子決済の 打った 額を 読めません（12月5日 1号車）',
  },
  '⑥ 空に 戻せなかった': {
    te: (t) => (t.dk_shift_edits[0].denshi_uchi_yen = 700),
    ochi: [{ shift_id: 's1', denshi_uchi_ochi_at: '2026-12-06T00:00:00Z' }],
    err:
      'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（12月5日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください。' +
      T,
    kami: 'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（12月5日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください。紙は 出せません',
    hyou: 'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（12月5日 1号車）。入力で この 車の 電子決済を 空に するか 打ち直して ください',
  },
  '⑦ 経費の 払い方が 変': {
    te: (t) => (t.dk_expense_kinds[0].pay_how = 'x'),
    err: '経費の 種類の 記録が 読めません。' + T,
    kami: '経費の 種類の 記録が 読めないので 紙は 出せません',
    hyou: '経費の 種類の 記録が 読めません',
  },
};
for (const na of Object.keys(BAMEN)) {
  test('字：' + na, async ({ page }) => {
    const S = await hiraku(page, BAMEN[na]);
    await tomari(page, BAMEN[na]);
    expect(S.err).toEqual([]);
  });
}

// ── 書いて ある 手順を すると 数字に 戻る ──
for (const na of ['人の 記録 A', '② 列を 測れない・メーターも 変']) {
  test('直る：' + na + '→通信が 戻って 釦を 押すと 数字', async ({ page }) => {
    const b = BAMEN[na];
    const S = await hiraku(page, b);
    await tomari(page, b);
    await YOMU(page).click(); // まだ 直って いない＝同じ 訳
    await tomari(page, b);
    S.ng.clear();
    S.sen = 'aru';
    S.t.dk_shifts[0].denshi_meter_yen = 0;
    await YOMU(page).click();
    await suuji(page);
  });
}
test('直る：④→入力で 電子決済を 打つと 数字（打った 額が 電子決済に 出る）', async ({ page }) => {
  const b = BAMEN['④ メーターが 変（打つ 欄が 在る 線）'];
  const S = await hiraku(page, b);
  await tomari(page, b);
  S.t.dk_shift_edits[0].denshi_uchi_yen = 700; // メーターの 値は 変の まま
  await YOMU(page).click();
  await suuji(page);
  await osu(page, '#dkSegM');
  await expect(page.locator('#dkBody tr').last()).toContainText('700');
});

// ── 狭い 幅で 切れない（長い 字の 3つ）──
for (const na of ['締め日 A', '④ メーターが 変（打つ 欄が 在る 線）', '⑥ 空に 戻せなかった']) {
  test('切れない：' + na + '（280・390・440）', async ({ page }) => {
    const b = BAMEN[na];
    await hiraku(page, b);
    await tomari(page, b);
    await page.evaluate(() => (document.getElementById('motoHyou').open = true));
    for (const w of [280, 390, 440]) {
      await page.setViewportSize({ width: w, height: 900 });
      await expect(page.locator('#uriBody')).toBeVisible();
      await expect(YOMU(page)).toBeVisible();
      const r = await page.evaluate(() => {
        const haba = document.documentElement.clientWidth;
        const yoko = document.documentElement.scrollWidth - haba;
        const els = ['err', 'uriBody', 'yomiNaoshi', 'dkUnknownBarBtn', 'dkUnknownBarMsg'];
        const deru = [];
        for (const id of els) {
          const e = document.getElementById(id);
          if (!e || !e.getClientRects().length) continue;
          const g = document.createRange();
          g.selectNodeContents(e);
          for (const k of g.getClientRects())
            if (k.left < 0 || k.right > haba + 0.5) deru.push(id + ' ' + k.left + '〜' + k.right);
          if (
            id === 'err' &&
            (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1)
          )
            deru.push(id + ' の 中');
        }
        return { yoko, deru };
      });
      expect(r, String(w)).toEqual({ yoko: 0, deru: [] });
    }
  });
}
