// ============================================================
// ★★見張り：読めなかった 物が 在る 時は 明細の PDF を 作らない★★ 2026-10-07
//
//   対立役 10-07：手当・控除（dk_pay_adjustments）が 読めないと ★控除の 無い 明細の PDF★ が 出た（帯だけ 出る）
//   司さんの 決め「お金の 出力は 1人でも 計算 できなければ 止めて 警告」
//   ★物差し★ 手当・控除が 読めない ⇒ 明細の PDF（printAll）で PDF の 道具を 呼ばず 文を 出す
//
//   ★★わざと壊して 赤に なるのを 見た（2026-10-07 実測）★★
//     printAll の loadFailed の 門を 外す ⇒ ★赤★（PDF の 道具を 呼んだ）
// ============================================================
const { test, expect } = require('@playwright/test');
const { openKyuryo } = require('./kyuryo-harness');

// ★★全員の 明細の PDF（printAll）を 呼ぶ★★ 2026-11-06
//   前は「明細を PDFで 見る」（#btnPrint）を 押していた＝司さん「赤丸のところがいらない」で 消した。
//   printAll は 1人ずつの 紙を 押した 時（printAll([id])）と 同じ 門を 通る＝門を 見る 為に 直に 呼ぶ
//   （止めた 時は 紙を 描かない＝押す 紙が 無い・設計前 対立役 注1）。紙を 押す 道は tests/e2e/kyuryo-harai-goukei.spec.js
function zeninPdf(page) {
  // ★返りを 待たない★（前の click と 同じ＝押した 直後に 期を 変える 試験が 在る）
  return page.evaluate(() => {
    window.printAll(null);
  });
}

// ★PDF を 作る 道具（KamiEgaku.dasu）が 呼ばれた 回数と 印刷の 回数を 数える★ 2026-10-08（文が 出ても PDF を 作ったら 赤に する）
//   nageru＝dasu を 投げる 物に する（道具を 読めた 後の 失敗を 作る）
async function kazoeru(page, nageru) {
  await page.addInitScript((n) => {
    window.__dasu = 0;
    window.__insatsu = 0;
    let v;
    Object.defineProperty(window, 'KamiEgaku', {
      configurable: true,
      get() {
        return v;
      },
      set(x) {
        if (x && x.dasu && !x.__kazoeru) {
          const d = x.dasu;
          x.dasu = function () {
            window.__dasu++;
            if (n) return Promise.reject(new Error('てすと PDF'));
            return d.apply(this, arguments);
          };
          x.__kazoeru = true;
        }
        v = x;
      },
    });
    window.print = function () {
      window.__insatsu++;
    };
  }, !!nageru);
}

test('★手当・控除が 読めない ⇒ 明細の PDF を 作らず 止める★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await openKyuryo(page, (f) => {
    f.__yomenai = ['dk_pay_adjustments'];
    return f;
  });
  await page.waitForTimeout(800);
  // ★PDF の 道具が 呼ばれたかを 数える★（呼ばれたら 止まっていない）
  await page.evaluate(() => {
    window.__yobareta = 0;
    const moto = window.loadPdfLibs;
    window.KamiEgaku = window.KamiEgaku || null;
    if (window.KamiPdf && window.KamiPdf.dasu) {
      const d = window.KamiPdf.dasu;
      window.KamiPdf.dasu = function () {
        window.__yobareta++;
        return d.apply(this, arguments);
      };
    }
    return !!moto;
  });
  await zeninPdf(page);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({
    err: document.getElementById('err').textContent,
    msg: (document.getElementById('msg') || {}).textContent || '',
    bar: !!document.getElementById('dkUnknownBar'),
  }));
  // eslint-disable-next-line no-console
  console.log('★止める★ ' + JSON.stringify(r));
  expect(r.bar, '★読めなかった 帯が 出ていない＝この 見張りは 何も 見ていない★').toBe(true);
  expect(r.err, '★読めないのに 明細の PDF に 進んだ★').toContain('明細の PDF は 作りません');
  expect(r.msg, '★PDF を 作り始めた★').not.toContain('PDFを作っています');
  expect(err).toEqual([]);
});

// ★★手当・控除が 長く 多く 内わけの 紙にも 入らない ⇒ 明細の PDF を 作らず 知らせる★★ 2026-10-07
//   （対立役：66件 で 差引支給が 紙の 外へ。司さんの 決め「計算できなければ 止めて 警告」の 向き）
//   ★わざと壊して 赤（2026-10-07 実測）★ printAll の hamidasu の 門を 外す ⇒ ★赤★
test('★手当・控除 90件（長い 名前）⇒ 明細の PDF を 作らず 名前つきで 知らせる★', async ({
  page,
}) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await openKyuryo(page, (f) => {
    const w = f.workHours[0];
    f.adjustments = Array.from({ length: 90 }, (_, i) => ({
      adj_id: 'n' + i,
      employee_id: w.employee_id,
      work_date: w.work_date,
      kind: i % 2 ? 'koujo' : 'teate',
      label: '長い 名前の 手当 その' + (i + 1) + '（ガソリン・駐車場・携帯 等）',
      yen: 100 + i,
    }));
    return f;
  });
  await page.waitForTimeout(800);
  await zeninPdf(page);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({
    err: document.getElementById('err').textContent,
    msg: (document.getElementById('msg') || {}).textContent || '',
    hami: window.__paper.maisu(0).hamidasu,
    gamen: (document.querySelector('#slips .kami-mado[data-ei="0"]') || {}).textContent || '',
  }));
  // eslint-disable-next-line no-console
  console.log('★はみ出す★ ' + JSON.stringify(r));
  expect(r.hami, '★はみ出すと 分かっていない＝この 見張りは 何も 見ていない★').toBe(true);
  expect(r.err, '★はみ出すのに 明細の PDF に 進んだ★').toContain('多すぎて 明細の 紙に 入りません');
  expect(r.gamen, '★画面に 知らせていない★').toContain('多すぎて 明細の 紙に 入りません');
  expect(r.msg).not.toContain('PDFを作っています');
  expect(err).toEqual([]);
});

// ★★PDF の 道具が 読めず 印刷の 保険へ 落ちる 時も はみ出す 人が 居れば 印刷しない★★ 2026-10-07（対立役 4回目）
//   ★わざと壊して 赤（2026-10-07 実測）★ printAll の catch を _pdfShippai に 戻す ⇒ ★赤★（印刷された）
test('★字体が 読めない（404）＋ 手当・控除 90件 ⇒ 印刷の 保険にも 落とさない★', async ({
  page,
}) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await page.route('**/vendor/fonts/**', (r) => r.fulfill({ status: 404, body: '' }));
  await openKyuryo(page, (f) => {
    const w = f.workHours[0];
    f.adjustments = Array.from({ length: 90 }, (_, i) => ({
      adj_id: 'n' + i,
      employee_id: w.employee_id,
      work_date: w.work_date,
      kind: i % 2 ? 'koujo' : 'teate',
      label: '長い 名前の 手当 その' + (i + 1) + '（ガソリン・駐車場・携帯 等）',
      yen: 100 + i,
    }));
    return f;
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.__insatsu = 0;
    window.print = function () {
      window.__insatsu++;
    };
  });
  await zeninPdf(page);
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({
    insatsu: window.__insatsu,
    err: document.getElementById('err').textContent,
  }));
  // eslint-disable-next-line no-console
  console.log('★404★ ' + JSON.stringify(r));
  expect(r.insatsu, '★切れた 明細を 印刷に 出した★').toBe(0);
  expect(r.err).toContain('多すぎて 明細の 紙に 入りません');
  expect(err).toEqual([]);
});

// ★★PDF の 道具が 読めない（字体 404）＋ 手当・控除 0行 ⇒ 印刷せず 本当の 訳を 出す★★ 2026-10-08
//   2027-01-01 J10a：事務所は 印刷へ 落とさない（1人の 画面には 印刷に 出る 紙が 無い＝白紙）＝前は「印刷 1回」
//   （はみ出しの 門が いつも「止める」に 壊れると 訳の 字が 違う＝気づける）
test('★字体 404 ＋ 手当・控除 0行 ⇒ 印刷 0回・道具が 読めない 訳を 出す★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await page.route('**/vendor/fonts/**', (r) => r.fulfill({ status: 404, body: '' }));
  await openKyuryo(page, (f) => {
    f.adjustments = [];
    return f;
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.__insatsu = 0;
    window.print = function () {
      window.__insatsu++;
    };
  });
  await zeninPdf(page);
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({
    insatsu: window.__insatsu,
    err: document.getElementById('err').textContent,
  }));
  // eslint-disable-next-line no-console
  console.log('★404・0行★ ' + JSON.stringify(r));
  expect(r.insatsu, '★事務所なのに 印刷へ 落ちた★').toBe(0);
  expect(r.err).toBe('PDFの道具が読めませんでした。通信を確認してもう一度押してください。');
  expect(r.err).not.toContain('入りません');
  expect(err).toEqual([]);
});

// ★★はみ出しを 測る 所が 投げた 時も 止めて 知らせる（「PDFを作っています…」の まま 止まらない）★★ 2026-10-08
//   ★わざと壊して 赤（2026-10-08 実測）★ hamiTomeru の try を 外す ⇒ ★赤★
test('★紙を 組めない（測る 所が 投げる）⇒ 文を 出して 止める・印刷も しない★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await openKyuryo(page);
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.__insatsu = 0;
    window.print = function () {
      window.__insatsu++;
    };
    window.__paper.maisu = function () {
      throw new Error('てすと');
    };
  });
  await zeninPdf(page);
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({
    insatsu: window.__insatsu,
    err: document.getElementById('err').textContent,
    msg: (document.getElementById('msg') || {}).textContent || '',
  }));
  // eslint-disable-next-line no-console
  console.log('★組めない★ ' + JSON.stringify(r));
  expect(r.err, '★組めないのに 何も 知らせない★').toContain('組めませんでした');
  expect(r.msg, '★「作っています」の まま 止まった★').not.toContain('作っています');
  expect(r.insatsu, '★組めないのに 印刷へ 落ちた★').toBe(0);
});

// ★★画面から 呼ばれない 出し口（printOne）も はみ出す 人は 作らない★★ 2026-10-08
//   ★わざと壊して 赤（2026-10-08 実測）★ printOne の hamiTomeru を 外す ⇒ ★赤★
test('★printOne：手当・控除 90件 ⇒ 明細の PDF を 作らない★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await kazoeru(page, false);
  await openKyuryo(page, (f) => {
    const w = f.workHours[0];
    f.adjustments = Array.from({ length: 90 }, (_, i) => ({
      adj_id: 'n' + i,
      employee_id: w.employee_id,
      work_date: w.work_date,
      kind: i % 2 ? 'koujo' : 'teate',
      label: '長い 名前の 手当 その' + (i + 1) + '（ガソリン・駐車場・携帯 等）',
      yen: 100 + i,
    }));
    return f;
  });
  await page.waitForTimeout(800);
  const ei = await page.evaluate(() => {
    const P = window.__paper;
    for (let i = 0; i < P.ninzu(); i++) if (P.maisu(i).betsu) return i;
    return -1;
  });
  expect(ei, '★はみ出す 人が 居ない＝この 見張りは 何も 見ていない★').toBeGreaterThanOrEqual(0);
  await page.evaluate((i) => {
    window.__dasu = 0;
    window.printOne(i);
  }, ei);
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({
    err: document.getElementById('err').textContent,
    msg: (document.getElementById('msg') || {}).textContent || '',
  }));
  // eslint-disable-next-line no-console
  console.log('★printOne★ ' + JSON.stringify(r));
  expect(r.err, '★はみ出すのに printOne が PDF に 進んだ★').toContain(
    '多すぎて 明細の 紙に 入りません'
  );
  expect(await page.evaluate(() => window.__dasu), '★文を 出しながら PDF も 作った★').toBe(0);
  expect(await page.evaluate(() => window.__insatsu)).toBe(0);
  expect(r.msg).not.toContain('作っています');
  expect(err).toEqual([]);
});

// ★★PDF の 道具を 読めた 後の 失敗 ⇒ 印刷に 落とさず「作れませんでした」と 止める★★ 2026-10-08（対立役）
//   前は「PDFの道具が読めませんでした。印刷で出します。」と 嘘の 文で 画面の 写しを 印刷した
//   ★わざと壊して 赤（2026-10-08 実測）★ pdfAtoshimatsu の 道具の 印（dougu）を 見る 所を 外す ⇒ ★赤★（印刷 1回）
for (const [na, osu] of [
  ['全員の 明細（printAll）', (page) => zeninPdf(page)],
  ['printOne', (page) => page.evaluate(() => window.printOne(0))],
]) {
  test('★' + na + '：PDF を 作る 所で 失敗 ⇒ 印刷 0回・本当の 訳を 出す★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await kazoeru(page, true);
    await openKyuryo(page);
    await page.waitForTimeout(800);
    await osu(page);
    await page.waitForTimeout(3000);
    const r = await page.evaluate(() => ({
      dasu: window.__dasu,
      insatsu: window.__insatsu,
      err: document.getElementById('err').textContent,
      msg: (document.getElementById('msg') || {}).textContent || '',
    }));
    // eslint-disable-next-line no-console
    console.log('★作れない★ ' + JSON.stringify(r));
    expect(r.dasu, '★PDF を 作る 所まで 来ていない＝空回り★').toBe(1);
    expect(r.insatsu, '★作れなかった 紙を 印刷に 落とした★').toBe(0);
    expect(r.err).toContain('明細の 紙を 作れませんでした');
    expect(r.err).not.toContain('道具が読めませんでした');
    expect(r.msg).not.toContain('作っています');
  });
}

// ★★期を 変えた 読み込み中に 押す／押した 直後に 期を 変える ⇒ 明細の PDF を 作らない★★ 2026-10-08（対立役 A）
//   前は 新しい 期の 名前（10/11 〜 10/20）で 古い 期（10/1〜10/10）の 日付と 金額の PDF が 黙って 出た
//   ★わざと壊して 赤（2026-10-08 実測）★ yomikomichuTomeru と hamiTomeru の 期の 確かめを 外す ⇒ ★赤★（PDF 3人ぶん）
for (const [na, sousa, kitai] of [
  [
    '期を 変えた 読み込み中に 押す',
    async (page) => {
      await page.click('[data-pidx="1"]');
      await page.waitForTimeout(300);
      await zeninPdf(page);
    },
    '読み込み中',
  ],
  [
    '押した 直後に 期を 変える',
    async (page) => {
      // ★PDF の 字体を 2秒 遅らせる★（道具が 読み終わる 前に 期を 変える 順を 作る）
      await page.route('**/vendor/fonts/**', async (r) => {
        await new Promise((ok) => setTimeout(ok, 2000));
        await r.continue();
      });
      await zeninPdf(page);
      await page.click('[data-pidx="1"]');
    },
    '画面が 変わった',
  ],
]) {
  test('★' + na + ' ⇒ 明細の PDF を 作らない★', async ({ page }) => {
    const err = [];
    page.on('pageerror', (e) => err.push(e.message));
    await kazoeru(page, false);
    await openKyuryo(page, (f) => {
      f.__osoi = ['dk_shifts'];
      return f;
    });
    await page.waitForTimeout(500);
    await sousa(page);
    await page.waitForTimeout(6000);
    const r = await page.evaluate(() => ({
      dasu: window.__dasu,
      err: document.getElementById('err').textContent,
    }));
    // eslint-disable-next-line no-console
    console.log('★期★ ' + JSON.stringify(r));
    expect(r.dasu, '★期が 食い違った 明細の PDF を 作った★').toBe(0);
    expect(r.err).toContain(kitai);
    expect(err).toEqual([]);
  });
}

// ★★期を 変えて 読み終わった 後は 普段 通り 明細の PDF が 1回 出る（止めっぱなしに しない）★★ 2026-10-08（対立役）
//   ★わざと壊して 赤（2026-10-08 実測）★ 読み終わった 後に LP_YOMICHU を 下ろす 行を 消す ⇒ ★赤★（「読み込み中」の まま）
test('★期を 変えて 読み終わった 後に 押す ⇒ 明細の PDF が 1回 出る★', async ({ page }) => {
  const err = [];
  page.on('pageerror', (e) => err.push(e.message));
  await kazoeru(page, false);
  await openKyuryo(page);
  await page.click('[data-pidx="1"]');
  await page.waitForFunction(() => window.__paper && window.__paper.ninzu() > 0);
  await page.waitForTimeout(800);
  await zeninPdf(page);
  await page.waitForFunction(() => window.__dasu > 0, null, { timeout: 15000 }).catch(() => {});
  const r = await page.evaluate(() => ({
    dasu: window.__dasu,
    err: document.getElementById('err').textContent,
  }));
  // eslint-disable-next-line no-console
  console.log('★読み終わった 後★ ' + JSON.stringify(r));
  expect(r.dasu, '★読み終わった のに 明細の PDF が 出ない（止めっぱなし）★').toBe(1);
  expect(r.err).not.toContain('読み込み中');
  expect(err).toEqual([]);
});
