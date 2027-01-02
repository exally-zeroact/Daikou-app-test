'use strict';
// ============================================================
// ★★紙 9種 ＝ ★実際に 組ませて 中身を 見る★★★ 2026-09-25
//
//   ★字を 読むだけの 見張りに しない★（2026-09-18 の 教訓）
//   ＝本物の 部品を 呼んで ★出来た 紙の 中の 字と 数★ を 数える。
//
//   ★★わざと壊して 赤に なる事を 見た（2026-09-25 実測 ＝ 下に 書く）★★
//     ①売上表に 回数の 列を 戻す ………………… ★赤★
//     ②月次集計から 請求書の 行を 消す ………… ★赤★
//     ③給料 日ごとを 1枚 20人に する ………… ★赤★
// ============================================================

// ★DOM が 要る（K.ita が document.createElement を 使う）★
//   ★jsdom は 入れない★＝この repo は environment:'node' で 揃っている（vitest.config.js:15）。
//   借り物を 1本 増やすより ★要る所だけ 自前で 用意する★（innerHTML から
//   textContent / querySelectorAll が 取れれば 足りる）。
const { parseHTML } = require('./_kami-dom.js');
global.document = {
  createElement() {
    const el = { className: '', _html: '' };
    Object.defineProperty(el, 'innerHTML', {
      get() {
        return el._html;
      },
      set(v) {
        el._html = String(v);
        Object.assign(el, parseHTML(el._html));
      },
    });
    return el;
  },
};
const K = require('../../js/kami-kumu.js');
global.KamiKumu = K;
const H = require('../../js/kami-hyou.js');

const KAISHA = {
  name: 'ZERO代行',
  year: 2026,
  month: 9,
  settings: { period_start_day: 1, period_days: 10, reserve_pool_rate: 0.05 },
  kinds: [
    { label: '高速代', hiku: true },
    { label: '橋代', hiku: true },
    { label: 'ガソリン', hiku: false },
  ],
  denshi: true,
};
const CARS = [
  {
    name: '4987',
    uriage: 315900,
    jippi: 0,
    genkin: 250500,
    seikyu: 65400,
    denshi: 0,
    kaisuu: 130,
    jissha: 712.7,
    sou: 1588.8,
  },
  {
    name: '1466',
    uriage: 282400,
    jippi: 0,
    genkin: 223900,
    seikyu: 58500,
    denshi: 0,
    kaisuu: 108,
    jissha: 675.6,
    sou: 1540.2,
  },
  {
    name: '1173',
    uriage: 45700,
    jippi: 0,
    genkin: 36300,
    seikyu: 9400,
    denshi: 0,
    kaisuu: 22,
    jissha: 90.6,
    sou: 219.3,
  },
];
const D = {
  uriage: 644000,
  keihi: 0,
  seikyu: 133500,
  denshi: 0,
  genkin: 510500,
  kyuryo: 0,
  tsumitate: 32200,
  nokori: 611800,
  cars: CARS,
  kaisuu: 260,
  jissha: 1478.9,
  sou: 3348.3,
  hi: {},
};

const ji = (mai) => mai.map((x) => x.el.textContent).join('\n');

describe('★①月次集計★', () => {
  const mai = H.getsuji(KAISHA, D);
  const s = ji(mai);
  it('★1枚・A4縦★', () => {
    expect(mai.length).toBe(1);
    expect(mai[0].muki).toBe('tate');
  });
  it('★★請求書の 行が 在る（司さん「請求書の列がないやないか」）★★', () => {
    expect(s).toContain('請求書');
    expect(s).toContain('133,500');
  });
  it('★電子決済の 行も 在る★', () => {
    expect(s).toContain('電子決済');
  });
  it('★積立の 率が 会社設定から 出る（5%）★', () => {
    expect(s).toContain('積立（5%）');
    expect(s).toContain('32,200');
  });
  it('★給料は 月の 合計 1行だけ★（締めの 回を 並べない・2027-01-01 J9f）', () => {
    const h = mai[0].el._html;
    const kyu = h.slice(h.indexOf('② 給料'), h.indexOf('③ 会社に残る分'));
    expect(kyu.match(/<tr/g).length).toBe(2); // 見出し＋合計
    expect(kyu).toContain('<td>合計</td>');
    expect(kyu).not.toMatch(/〜|払う回|毎日/);
  });
  // ★2026-12-24 KEIHI-GYOU★ 司さん「経費の欄も付け加えて計算して」。売上は もう 経費を 引いた 後＝二重引きに しない
  const san = (d) => {
    const t = [...H.getsuji(KAISHA, d)[0].el.querySelectorAll('table')][2];
    return [...t.querySelectorAll('tr')]
      .map((r) => [...r.querySelectorAll('td')].map((x) => x.textContent.trim()))
      .filter((r) => r.length === 2);
  };
  const kazu = (ji) => Number(ji.replace(/[^0-9-]/g, ''));
  it('★★③は メーターの合計 − 経費 ＝ 売上 − 給料 − 積立金 ＝ 残る分（司さんの 写真の 数）★★', () => {
    const r = san(
      Object.assign({}, D, {
        uriage: 996560,
        keihi: 18440,
        kyuryo: 451666,
        tsumitate: 49828,
        nokori: 495066,
      })
    );
    expect(r.map((x) => x[0])).toEqual([
      'メーターの合計',
      '− 経費',
      '売上',
      '− 給料',
      '− 積立（5%）',
      '会社に残る分',
    ]);
    expect(r.map((x) => kazu(x[1]))).toEqual([1015000, 18440, 996560, 451666, 49828, 495066]);
  });
  it('★経費が 0でも 行は 出る★', () => {
    const r = san(D);
    expect(r.map((x) => kazu(x[1]))).toEqual([644000, 0, 644000, 0, 32200, 611800]);
  });
  it('★1月の 実物を 通した 紙＝メーターは 業務の 生の 合計・残る分の ずれは 端数の 1円まで★', () => {
    const PD = require('../../js/payroll-daily.js');
    const G = require('../../js/getsuji-agg.js');
    const S = require('../../js/kami-shukei.js');
    const FIX = require('../fixtures/daiko-month-jan2026.json');
    const m = G.month(
      2026,
      1,
      PD.buildCtx(Object.assign({}, FIX, { expenseKinds: [] })),
      FIX.payments
    );
    const v = san(S.getsujiData(m, [])).map((x) => kazu(x[1]));
    const nama = FIX.shifts.reduce((a, x) => a + Number(x.fare_total_yen || 0), 0);
    expect(nama).toBe(1323000);
    expect(v[0]).toBe(nama);
    expect(v[0] - v[1]).toBe(v[2]);
    expect(Math.abs(v[2] - v[3] - v[4] - v[5])).toBeLessThanOrEqual(1);
  });
  it('★★車ごとに 回数・距離を 出さない（別の 紙）★★', () => {
    const kuruma = mai[0].el.querySelectorAll('h2');
    const midashi = [...kuruma].map((x) => x.textContent).join('|');
    expect(midashi).toContain('④ 車ごと');
    // 車ごとの 表の 見出しに 回数/km が 無い事
    const t = [...mai[0].el.querySelectorAll('table')].pop();
    const th = [...t.querySelectorAll('th')].map((x) => x.textContent).join(',');
    expect(th, '★車ごとに 回数・距離が 戻っています★').not.toContain('回数');
    expect(th).not.toContain('km');
  });
});

describe('★②売上表（月ごと）＝お金の 欄だけ★', () => {
  const mai = H.uriageTsuki(KAISHA, D);
  const el = mai[0].el;
  it('★A4横★', () => expect(mai[0].muki).toBe('yoko'));
  it('★★回数・距離・1回あたりを 出さない★★', () => {
    const th = [...el.querySelectorAll('th')].map((x) => x.textContent).join(',');
    expect(th, '★回数が 戻っています★').not.toContain('回数');
    expect(th, '★距離が 戻っています★').not.toContain('km');
    expect(th).not.toContain('1回あたり');
  });
  it('★現金／請求書／電子決済／経費 が 揃っている★', () => {
    // ★10-06 司さん「項目が左・日付が上」★＝日ごとの 表は 項目が 行の 頭（左の 列）
    const hidari = [];
    [...el.querySelectorAll('.hiyoko')].forEach((t) =>
      [...t.querySelectorAll('tr')].forEach((tr) => {
        const td = tr.querySelectorAll('td')[0];
        if (td) hidari.push(td.textContent);
      })
    );
    ['売上', '現金', '請求書', '電子決済', '経費'].forEach((w) =>
      expect(hidari, '★日ごとの 表の 左に ' + w + ' が 無い★').toContain(w)
    );
    // ★日付は 上（見出しの 行）★＝前半の 表の 見出しに 1日 から 並ぶ
    const ue = [...el.querySelectorAll('.hiyoko')][0].querySelectorAll('tr')[0].textContent;
    expect(ue, '★日付が 上に 並んでいない★').toMatch(/^日1/);
    expect(el.querySelectorAll('.hiyoko').length, '★前半／後半の 2段に なっていない★').toBe(2);
  });
  it('★日曜の 升目だけ 塗る（9/6 は 日曜）★', () => {
    expect(el.querySelectorAll('.nichi').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('.doyo').length, '★土曜に 色が 付いています★').toBe(0);
  });
  it('★曜日が 出る★', () => {
    expect(el.querySelectorAll('.yb').length).toBeGreaterThan(0);
  });
  it('★★金額は 円のまま（千円に しない）★★', () => {
    expect(el.textContent).toContain('644,000');
    expect(el.textContent).toContain('133,500');
  });
});

describe('★③売上表（年ごと）★', () => {
  const mai = H.uriageNen(KAISHA, {
    tsuki: {
      8: { uriage: 766300, genkin: 613200, seikyu: 153100, denshi: 0, keihi: 0 },
      9: { uriage: 644000, genkin: 510500, seikyu: 133500, denshi: 0, keihi: 0 },
    },
    total: { uriage: 1410300, genkin: 1123700, seikyu: 286600, denshi: 0, keihi: 0 },
  });
  const s = ji(mai);
  it('★12か月 全部 行が 在る★', () => {
    for (let i = 1; i <= 12; i++) expect(s).toContain(i + '月');
  });
  it('★入っていない 月は 横棒★', () => expect(s).toContain('—'));
  it('★請求書の 列が 在る★', () => {
    expect(s).toContain('請求書');
    expect(s).toContain('286,600');
  });
});

describe('★④⑤回数・距離（別の 紙）★', () => {
  it('★月ごと＝回数・実車・総走行（迎え・戻りの 列は 無い・12-21 司さん）★', () => {
    const s = ji(H.soukouTsuki(KAISHA, D));
    ['回数', '実車距離', '総走行距離'].forEach((w) => expect(s).toContain(w));
    expect(s, '★迎え・戻りが 残っています★').not.toContain('迎え・戻り');
    expect(s, '★お金が 混ざっています★').not.toContain('請求書');
  });
  it('★総走行距離の 札は 回数・実車と 同じ 色（青の aka を 付けない・月も 年も・12-21 司さん）★', () => {
    const y = H.soukouNen(KAISHA, {
      tsuki: { 9: { kaisuu: 260, jissha: 1478.9, sou: 3348.3 } },
      total: { kaisuu: 260, jissha: 1478.9, sou: 3348.3 },
    });
    [H.soukouTsuki(KAISHA, D), y].forEach((mai) => {
      const h = mai.map((x) => x.el.innerHTML).join('\n');
      expect(h).toContain('総走行距離');
      expect(h, '★総走行の 札だけ 青です★').not.toMatch(/class="aka"><div class="k">総走行距離/);
      expect(h).not.toContain('class="aka"');
    });
  });
  it('★迎え・戻りの 数（総走行 − 実車）を 出さない・月も 年も★', () => {
    const s = ji(H.soukouTsuki(KAISHA, D));
    expect(s).not.toContain('1,869.4'); // 3348.3 − 1478.9
    expect(s).toContain('3,348.3');
    const y = ji(
      H.soukouNen(KAISHA, {
        tsuki: { 9: { kaisuu: 260, jissha: 1478.9, sou: 3348.3 } },
        total: { kaisuu: 260, jissha: 1478.9, sou: 3348.3 },
      })
    );
    expect(y, '★年の 表に 迎え・戻りが 残っています★').not.toContain('迎え・戻り');
    expect(y).not.toContain('1,869.4');
    expect(y).toContain('3,348.3');
  });
  it('★年ごとも 出る★', () => {
    const s = ji(
      H.soukouNen(KAISHA, {
        tsuki: { 9: { kaisuu: 260, jissha: 1478.9, sou: 3348.3 } },
        total: { kaisuu: 260, jissha: 1478.9, sou: 3348.3 },
      })
    );
    expect(s).toContain('回数・距離（年ごと）');
  });
});

const HITO = (nin) =>
  Array.from({ length: nin }, (_, i) => ({
    name: '従業員' + (i + 1),
    kikan: [90000, 85000, 95000],
    jikan: 240,
    hi: Array.from({ length: 30 }, () => 9300),
  }));

describe('★⑥⑦⑧⑨給料表★', () => {
  it('★月ごと（全体）＝期間は 会社設定から★', () => {
    const s = ji(H.kyuryoTsuki(KAISHA, { hito: HITO(4) }));
    expect(s).toContain('1〜10日');
    expect(s).toContain('21日〜末日');
    expect(s, '★1時間あたりを 出しています★').not.toContain('1時間あたり');
  });
  it('★7日ごとの 会社は 5期に なる★', () => {
    const k7 = Object.assign({}, KAISHA, {
      month: 1,
      settings: { period_start_day: 1, period_days: 7 },
    });
    const s = ji(H.kyuryoTsuki(k7, { hito: HITO(4) }));
    expect(s).toContain('29日〜末日');
  });
  // ★★2026-09-25 組み直し★★（司さん「上に日付持ってきて前半後半やなかったか？」）
  //   ★前の 形＝日付が 行★ を 司さんに 差し戻された。
  //   ⇒ 日付は ★列★・前半／後半の 2つの 表・金額と 時間は ★別の 紙★。
  it('★★日ごと＝日付が ★列★ で 前半／後半★★', () => {
    const mai = H.kyuryoHi(KAISHA, { hito: HITO(3) });
    // 金額の 紙 と 時間の 紙
    expect(mai.length, '★金額と 時間で 2枚★').toBe(2);
    const kin = mai[0].el.textContent;
    expect(kin).toContain('前半');
    expect(kin).toContain('後半');
    expect(kin).toContain('金額');
    expect(mai[1].el.textContent).toContain('時間');
    // ★左の 列は 従業員／上の 見出しが 日付＋曜日★
    const th = mai[0].el.querySelectorAll('th');
    const ji1 = th.map((x) => x.textContent.trim());
    expect(ji1[0], '★左上は 従業員★').toBe('従業員');
    expect(ji1.indexOf('1火') >= 0, '★上の 見出しに 日付＋曜日が ありません★').toBe(true);
  });

  it('★★1枚 9人まで／10人以上は 組が 増える（1組＝2枚）★★', () => {
    expect(H.kyuryoHi(KAISHA, { hito: HITO(9) }).length).toBe(2);
    expect(H.kyuryoHi(KAISHA, { hito: HITO(10) }).length).toBe(4);
    expect(H.kyuryoHi(KAISHA, { hito: HITO(20) }).length).toBe(6);
  });

  // ★★司さん 2026-09-25★★「なんで金額の列も自動調整にしとんど 勝手なことすんなぼけ
  //   ／前半後半で収まるように固定しとけや／★自動調整は名前しか言うてなかろが★」
  it('★★日の 列は 決め打ちで 同じ 幅／伸びるのは 名前だけ★★', () => {
    // ★表 1つ分ずつ★ 読む（前半／後半で colgroup が 2つ 在る）
    function haba(el) {
      return (el.innerHTML.match(/<colgroup>[\s\S]*?<\/colgroup>/g) || []).map((g) =>
        (g.match(/width:(\d+)px/g) || []).map((x) => Number(x.replace(/\D/g, '')))
      );
    }
    const mijika = haba(H.kyuryoHi(KAISHA, { hito: HITO(3) })[0].el);
    expect(mijika.length, '★前半／後半の 2つに なっていません★').toBe(2);

    mijika.forEach((w, i) => {
      const hi = w.slice(1, -1); // [名前, 日…, 計]
      expect(hi.length, '★日の 列が ありません★').toBeGreaterThan(10);
      expect(new Set(hi).size, '★' + (i ? '後半' : '前半') + 'の 日の 列が 揃っていません★').toBe(
        1
      );
    });
    // ★前半と 後半で 日の 列も 名前の 列も 同じ 幅★（縦に 並べて 見比べられる）
    expect(mijika[0][1], '★前半と 後半で 日の 列の 幅が 違います★').toBe(mijika[1][1]);
    expect(mijika[0][0], '★前半と 後半で 名前の 列の 幅が 違います★').toBe(mijika[1][0]);

    const naga = haba(
      H.kyuryoHi(KAISHA, {
        hito: [{ name: '東海林 けんいちろう', hi: [], hiJikan: [] }],
      })[0].el
    );
    // ★伸びるのは 名前の 列だけ★
    expect(naga[0][0] > mijika[0][0], '★名前が 長いのに 列が 広がっていません★').toBe(true);
  });
  it('★★枚が 分かれても 向きは 全部 同じ★★', () => {
    const mai = H.kyuryoHi(KAISHA, { hito: HITO(20) });
    const muki = mai.map((x) => x.muki);
    expect(new Set(muki).size, '★枚ごとに 向きが 違います★').toBe(1);
  });
  it('★組が 分かれたら 見出しに「1 / 3組」と 出す★', () => {
    // ★前は「小計」という 言い方だった★＝日付が 行の 頃の 名残。
    //   今は 頭に「（1 / 3組）」と 出すので どの 組か 分かる。
    const s20 = ji(H.kyuryoHi(KAISHA, { hito: HITO(20) }));
    expect(s20).toContain('組）');
    expect(ji(H.kyuryoHi(KAISHA, { hito: HITO(4) })), '★1組なら 組の 札は 出さない★').not.toContain(
      '組）'
    );
  });
  it('★年ごと＝12か月 × 人★', () => {
    const s = ji(
      H.kyuryoNen(KAISHA, { hito: HITO(3), tsuki: { 9: { 従業員1: 100000 } }, zen: 100000 })
    );
    expect(s).toContain('従業員1');
    expect(s).toContain('12月');
  });
  it('★個別＝1人の 1か月（日まで）★', () => {
    const s = ji(H.kyuryoKojin(KAISHA, { hito: HITO(1)[0] }));
    expect(s).toContain('従業員1');
    expect(s).toContain('払う回ごと');
    expect(s).toContain('日ごと');
  });
});

describe('★⑩どの 紙も 会社ごとに 変わる★', () => {
  it('★実費が 4本・電子決済なし・積立8.5%の 会社でも 出る★', () => {
    const k2 = {
      name: '株式会社 なんでも運転代行サービス 松山営業所',
      year: 2026,
      month: 1,
      settings: { period_start_day: 1, period_days: 7, reserve_pool_rate: 0.085 },
      kinds: [
        { label: '高速代', hiku: true },
        { label: '橋代', hiku: true },
        { label: '駐車場代', hiku: true },
        { label: 'ガソリン', hiku: false },
      ],
      denshi: false,
    };
    const s = ji(H.getsuji(k2, Object.assign({}, D, { tsumitate: 409700 })));
    expect(s).toContain('株式会社 なんでも運転代行サービス 松山営業所');
    expect(s).toContain('高速代・橋代・駐車場代');
    expect(s).toContain('積立（8.5%）');
    expect(s).toContain('電子決済0なし');
  });
  it('★車が 12台でも 落ちない（2列に 割る）★', () => {
    const cars12 = Array.from({ length: 12 }, (_, i) => ({
      name: '車' + (i + 1),
      uriage: 1,
      jippi: 0,
      kaisuu: 1,
      jissha: 1,
      sou: 2,
    }));
    const mai = H.getsuji(KAISHA, Object.assign({}, D, { cars: cars12 }));
    expect(mai[0].el.querySelectorAll('.nibun').length).toBeGreaterThan(0);
  });
});

// ============================================================
// ★★紙の 下に 要らない 物を 出さない★★ 2026-09-25（司さん）
//   「Castallyや代行請求書のようにPDFの下に要らんものは表示されんようにしろよ」
//   ★代行請求書の 実物を 読んだ★（Exally-test/invoice-pdf.js）
//     紙の 下に 在るのは ★自社の 情報だけ★。ページ番号も 説明書きも 無い。
//   ⇒ 私が 足していた ★説明書き・注記・1枚でも 出る ページ番号★ を 全部 やめた。
//   ★★わざと壊して 赤に なる事を 見た（2026-09-25）★★
//     ashi に 説明書きを 戻す … ★赤★
// ============================================================
describe('★★紙の 下に 要らん物を 出さない★★', () => {
  const zenbu = () => [
    ...H.getsuji(KAISHA, D),
    ...H.uriageTsuki(KAISHA, D),
    ...H.uriageNen(KAISHA, { tsuki: {}, total: {} }),
    ...H.soukouTsuki(KAISHA, D),
    ...H.soukouNen(KAISHA, { tsuki: {}, total: {} }),
    ...H.kyuryoTsuki(KAISHA, { hito: HITO(4) }),
    ...H.kyuryoNen(KAISHA, { hito: HITO(3), tsuki: {}, zen: 0 }),
    ...H.kyuryoHi(KAISHA, { hito: HITO(4) }),
    ...H.kyuryoKojin(KAISHA, { hito: HITO(1)[0] }),
  ];

  it('★★説明書き・注記を 紙に 載せない★★', () => {
    const s = ji(zenbu());
    [
      '日曜は 薄い赤',
      '点は 勤務なし',
      '空いている 日は 勤務なし',
      '売上＝メーターの合計',
      'オーナーの車も入ります',
      '迎え・戻り km ＝ 総走行 − 実車',
      '払う回の区切りは 会社設定',
    ].forEach((w) => {
      expect(s, '★紙の 下に「' + w + '」が 出ています★').not.toContain(w);
    });
  });

  it('★★1枚の 時は ページ番号を 出さない★★', () => {
    // ★日ごとは 金額＋時間で 必ず 2枚★なので ここでは 見ない（下の 試験で 見る）
    zenbu()
      .filter((x) => x.el.textContent.indexOf('日ごと・全員') < 0)
      .forEach((x) => {
        expect(x.el.querySelectorAll('.ft').length, '★1枚なのに 下の 帯が 出ています★').toBe(0);
      });
  });

  it('★何枚かに 分かれた 時だけ「2 / 6」を 出す★', () => {
    const mai = H.kyuryoHi(KAISHA, { hito: HITO(20) });
    expect(mai.length).toBe(6); // 3組 × （金額・時間）
    mai.forEach((x, i) => {
      const ft = x.el.querySelectorAll('.ft');
      expect(ft.length, '★分かれた 時は 何枚目かを 出す★').toBe(1);
      expect(ft[0].textContent).toContain(i + 1 + ' / 6');
    });
  });
});

// ★★売上表（日ごと）A4縦★★ 2026-12-20 U2b2（紙 reports/daikome_uriage_a4_u2b2_v3）
//   わざと壊す 案：合計の 行を 札の 額で 出す・0 を「0」で 出す・日曜の 印を 外す ⇒ 下の どれかが 赤
describe('★売上表（日ごと・A4縦）＝uriageTate★', () => {
  const hi = {
    1: { uriage: 12000, keihi: 500, genkin: 7000, seikyu: 3000, denshi: 2000 },
    6: { uriage: 8000, keihi: 0, genkin: -1500, seikyu: 6000, denshi: 3500 }, // 9/6＝日曜・現金 マイナス
    30: { uriage: 0, keihi: 0, genkin: 0, seikyu: 0, denshi: 0 },
  };
  const mai = H.uriageTate(KAISHA, { hi: hi });
  const el = mai[0].el;
  const tr = [...el.querySelectorAll('tr')];
  const td = (r) => [...r.querySelectorAll('td')].map((x) => x.textContent);
  it('★1枚・A4縦★', () => {
    expect(mai.length).toBe(1);
    expect(mai[0].muki).toBe('tate');
  });
  it('★列は 日付｜現金｜請求書｜電子決済（経費・税・車ごとは 無い）★', () => {
    const th = [...el.querySelectorAll('th')].map((x) => x.textContent);
    expect(th).toEqual(['日付', '現金', '請求書', '電子決済']);
    expect(el.textContent).not.toContain('車ごと');
    expect(el.textContent).not.toContain('税');
  });
  it('★行＝期間の 日 全部（9月＝30日）＋合計★', () => {
    expect(tr.length).toBe(32); // 見出し 1 ＋ 30日 ＋ 合計 1
    expect(td(tr[1])[0]).toBe('9/1（火）');
    expect(td(tr[30])[0]).toBe('9/30（水）');
  });
  it('★0 は 空・マイナスは そのまま★', () => {
    expect(td(tr[1]).slice(1)).toEqual(['7,000', '3,000', '2,000']);
    expect(td(tr[6]).slice(1)).toEqual(['-1,500', '6,000', '3,500']);
    expect(td(tr[2]).slice(1)).toEqual(['', '', '']); // 何も 無い 日
    expect(td(tr[30]).slice(1)).toEqual(['', '', '']); // 0円の 日
  });
  it('★日曜の 行だけ 薄い 赤（9/6・13・20・27）★', () => {
    expect(el.querySelectorAll('.nichi').length).toBe(4);
    expect(td(tr[6])[0]).toBe('9/6（日）');
  });
  it('★★合計の 行・札＝出した 行の 和（手で 書いた 円）★★', () => {
    expect(td(tr[31])).toEqual(['合計', '5,500', '9,000', '5,500']);
    expect(el.textContent).toContain('20,000'); // 売上 12000＋8000
    // 2026-12-20 司さん（絵の 赤丸）＝「引いた 実費」の 札は 要らない・売上の 札だけ
    expect(el.textContent).not.toContain('引いた 実費');
    expect((el._html.match(/class="k"/g) || []).length).toBe(1);
  });
  it('★期間の 外の 番（31番目）は 出さない★', () => {
    const m2 = H.uriageTate(KAISHA, { hi: { 31: { uriage: 99999, genkin: 99999 } } });
    expect(m2[0].el.textContent).not.toContain('99,999');
  });
  // 2026-12-27 J8a 売上表の 画面は この 字を そのまま 出す
  // 2027-01-02 画面だけ：記録の 無い 日＝「—」・記録の 在る 日の 0円＝「0」（紙は どちらも 空の まま）
  it('★画面に 渡す 字（gamen）＝紙の マス・空は「—」か「0」・印は 入らない★', () => {
    const g = mai[0].gamen;
    expect(g.hi.map((x) => [x.hi + x.yb].concat(x.v))).toEqual(
      tr.slice(1, 31).map((r, i) => td(r).map((x) => x || ([1, 6, 30].includes(i + 1) ? '0' : '—')))
    );
    expect(g.hi[1].v).toEqual(['—', '—', '—']); // 何も 無い 日
    expect(g.hi[29].v).toEqual(['0', '0', '0']); // 0円の 日
    expect(g.meter.su).toBe(20000 + g.keihi.su);
    expect(g.meter.ji).toBe(g.meter.su.toLocaleString('ja-JP'));
    expect(['合計'].concat(g.kei)).toEqual(td(tr[31]));
    expect(g.big).toBe('20,000');
    expect(g.bou.length).toBe(30);
    expect([g.bou[0], g.bou[1], g.bou[5]]).toEqual([12000, 0, 8000]);
    expect(g.hi.filter((x) => x.nichi).map((x) => x.hi)).toEqual(['9/6', '9/13', '9/20', '9/27']);
    expect(JSON.stringify(g)).not.toContain('<');
  });
});

describe('★月次集計の 画面に 渡す 字（gamen）★ 2026-12-27 J9b', () => {
  const D = {
    uriage: 1000.4,
    keihi: 0.4,
    seikyu: 0,
    denshi: 300,
    genkin: -200,
    kyuryo: 600.5,
    tsumitate: 50,
    nokori: 349.9,
    cars: [{ name: 'A&B<1>', uriage: 1000.4, jippi: 0.4 }],
  };
  const kumu = (o, k) => H.getsuji({ ...KAISHA, ...k }, { ...D, ...o })[0];
  it('字は 紙と 同じ・su は 丸めた 数・印は 入らない・名前は 生の 字', () => {
    const g = kumu().gamen;
    expect(g).toEqual({
      dai: '2026年 9月',
      uriage: { ji: '1,000', su: 1000 },
      keihi: { ji: '0', su: 0 },
      meter: { ji: '1,001', su: 1001 },
      genkin: { ji: '-200', su: -200 },
      seikyu: { ji: '0', su: 0 },
      denshi: { ji: '300', su: 300 },
      kyuryo: { ji: '601', su: 601 },
      tsumitate: { ji: '50', su: 50 },
      nokori: { ji: '350', su: 350 },
      ritsuJi: '（5%）',
      cars: [{ na: 'A&B<1>', uriage: '1,000', keihi: '0' }],
      bou: [349.9, 600.5, 50],
    });
  });
  it('締めの 期間は 題に・積立 0% は 字 無し', () => {
    const g = kumu({}, { kikanJi: '8/21 〜 9/20', settings: { reserve_pool_rate: 0 } }).gamen;
    expect(g.dai).toBe('2026年 9月（8/21 〜 9/20）');
    expect(g.ritsuJi).toBe('');
  });
  it('帯は 売上が 正・3つとも 0以上の 時だけ', () => {
    for (const o of [
      { uriage: 0 },
      { uriage: -1 },
      { nokori: -0.1 },
      { kyuryo: -1 },
      { tsumitate: -1 },
    ])
      expect(kumu(o).gamen.bou, JSON.stringify(o)).toBeNull();
    expect(kumu({ nokori: 0 }).gamen.bou).toEqual([0, 600.5, 50]);
  });
  // ★紙の HTML は 知らずに 変えない★＝2027-01-01 J9f（給料を 合計 1行に）で 測り直した 指紋・同日 KOTOBA（字だけ 替えた）で もう一度 測り直した
  //   2027-01-02 積立金→積立。字を 戻すと 前の 指紋（c8952ce9…・8afadcf6…）に なる 事を 確かめて 測り直した
  it('紙の HTML の 指紋が J9f と 同じ（1台・9台）', () => {
    const sha = (x) =>
      require('crypto').createHash('sha256').update(x.el._html).digest('hex').slice(0, 16);
    const kyu = Array.from({ length: 9 }, (_, i) => ({ name: i + '号', uriage: i, jippi: 0 }));
    expect([sha(kumu()), sha(kumu({ cars: kyu }))]).toEqual([
      '30031c5c43f55bdf',
      '42fc17b510e53bc4',
    ]);
  });
});

// ★売上表・回数距離（年）・売上表（年）の 画面に 渡す 字★ 2026-12-27 J9c
//   画面の 字 ＝ 紙の マスの 字（どちらから 見ても 過不足 無し）。額は 手で 書く
//   ★わざと壊して 赤に なった 記録★＝tests/e2e/shukei-an1.spec.js の 頭
describe('★画面に 渡す 字（gamen）＝売上表・年の 2枚★ 2026-12-27 J9c', () => {
  // 紙の 表 ⇒ 行ごとの マスの 字（印を 外す）
  const hyou = (x) =>
    (x.el._html.match(/<table[\s\S]*?<\/table>/g) || []).map((t) =>
      t.match(/<tr[\s\S]*?<\/tr>/g).map((r) =>
        r.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/g).map((c) =>
          c
            .replace(/<[^>]*>/g, '')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
        )
      )
    );
  const daiOf = (x) => x.el._html.match(/<div class="ttl"><b>[^<]*<\/b><span>([^<]*)<\/span>/)[1];
  const fudaOf = (x) =>
    [
      ...x.el._html.matchAll(/<div class="k">([\s\S]*?)<\/div><div class="v">([\s\S]*?)<\/div>/g),
    ].map((m) => m[2].replace(/<[^>]*>/g, ''));
  const hibi20 = [];
  for (let i = 0; i < 30; i++)
    hibi20.push(new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10));
  const KAI = {
    末日の12月: { year: 2026, month: 12 },
    '20日締めの12月': { year: 2026, month: 12, hibi: hibi20, kikanJi: '11/21 〜 12/20' },
    '28日の2月': { year: 2026, month: 2 },
  };
  const kurumaN = (n) =>
    Array.from({ length: n }, (_, i) => ({
      name: 'A&B<' + i + '>',
      uriage: i === 1 ? -500 : 10000 * i + 0.4,
      jippi: i,
    }));
  // 1日目＝1円・2日目＝負・3日目＝0.4・4日目＝8桁・残りは 記録 無し
  const HI = {
    1: { uriage: 1, genkin: 0, seikyu: 1, denshi: 0, keihi: 0 },
    2: { uriage: -1200, genkin: -200, seikyu: 0, denshi: -1000, keihi: 300 },
    3: { uriage: 0.4, genkin: 0.4, seikyu: 0, denshi: 0, keihi: -0.4 },
    4: { uriage: 12345678, genkin: 12345670, seikyu: 3, denshi: 5, keihi: 22222222 },
  };
  const uriM = (k, n) =>
    H.uriageTsuki(
      { ...KAISHA, ...KAI[k] },
      {
        uriage: 12344479.4,
        genkin: null,
        seikyu: 0,
        denshi: -995,
        keihi: 22222521.6,
        cars: kurumaN(n),
        hi: HI,
      }
    )[0];

  for (const k of Object.keys(KAI))
    for (const n of [0, 1, 6, 7, 12])
      it('売上表＝紙と 1マスずつ 同じ（' + k + '・' + n + '台）', () => {
        const x = uriM(k, n);
        const g = x.gamen;
        expect(g.dai).toBe(daiOf(x));
        expect([g.uriage, g.genkin, g.seikyu, g.denshi, g.keihi].map((v) => v.ji)).toEqual(
          fudaOf(x)
        );
        const t = hyou(x);
        const zen = t.slice(-2); // 前半・後半
        // 車ごと（紙は 7台から 2つに 割る）＝画面は 1つの 並び
        const kuruma = t.slice(0, -2).flatMap((h) => h.slice(1));
        expect([
          ...g.cars.map((c) => [c.na, c.uriage, c.keihi]),
          ['合計', g.uriage.ji, g.keihi.ji],
        ]).toEqual(kuruma);
        // 日ごと＝紙は 日付が 列。列を 行に して 比べる（曜日も）
        const gyou = zen.flatMap((h) =>
          h[0].slice(1, -1).map((na, i) => [na, ...h.slice(1).map((r) => r[i + 1])])
        );
        expect(g.hi).toHaveLength(gyou.length);
        g.hi.forEach((d, i) => {
          const yobi = gyou[i][0].slice(-1);
          expect(d.yb).toBe('（' + yobi + '）');
          expect(d.nichi).toBe(yobi === '日');
          expect('/' + d.hi).toMatch(new RegExp('/' + gyou[i][0].slice(0, -1) + '$'));
          // 記録の 無い 日は 画面だけ「—」（紙は 0）
          expect(d.v, d.hi).toEqual(HI[i + 1] ? gyou[i].slice(1) : ['—', '—', '—', '—', '—']);
          if (!HI[i + 1]) expect(gyou[i].slice(1)).toEqual(['0', '0', '0', '0', '0']);
        });
        expect(g.kei.map((z) => z.v)).toEqual(zen.map((h) => h.slice(1).map((r) => r.at(-1))));
        expect(JSON.stringify(g)).not.toMatch(/span|undefined|NaN/);
      });
  it('売上表＝手で 書いた 字（1円・負・0.4・8桁・記録 無し・計の 名前）', () => {
    const g = uriM('20日締めの12月', 1).gamen;
    expect(g.dai).toBe('2026年 12月（11/21 〜 12/20）');
    expect(g.genkin).toEqual({ ji: '—', su: 0 });
    expect(g.denshi.ji).toBe('-995');
    expect(g.keihi.ji).toBe('22,222,522');
    // メーターの合計＝売上＋経費（画面だけ・紙には 出ない）
    expect(g.meter.su).toBe(g.uriage.su + g.keihi.su);
    expect(g.meter.ji).toBe(g.meter.su.toLocaleString('ja-JP'));
    expect(g.hi).toHaveLength(30);
    expect(g.hi.slice(0, 5)).toEqual([
      { hi: '11/21', yb: '（土）', nichi: false, v: ['1', '0', '1', '0', '0'] },
      { hi: '11/22', yb: '（日）', nichi: true, v: ['-1,200', '-200', '0', '-1,000', '300'] },
      { hi: '11/23', yb: '（月）', nichi: false, v: ['0', '0', '0', '0', '0'] },
      {
        hi: '11/24',
        yb: '（火）',
        nichi: false,
        v: ['12,345,678', '12,345,670', '3', '5', '22,222,222'],
      },
      { hi: '11/25', yb: '（水）', nichi: false, v: ['—', '—', '—', '—', '—'] },
    ]);
    expect(g.kei).toEqual([
      {
        na: '前半の計（11/21 〜 12/5）',
        made: 15,
        v: ['12,344,479', '12,345,470', '4', '-995', '22,222,522'],
      },
      { na: '後半の計（12/6 〜 12/20）', made: 30, v: ['0', '0', '0', '0', '0'] },
    ]);
    expect(uriM('28日の2月', 0).gamen.kei.map((x) => [x.na, x.made])).toEqual([
      ['前半の計（2/1 〜 2/14）', 14],
      ['後半の計（2/15 〜 2/28）', 28],
    ]);
  });

  const NEN = {
    tsuki: {
      2: { uriage: 1, genkin: -5000, seikyu: 0, denshi: 0.4, keihi: 12345678 },
      12: { uriage: 194000, genkin: 144000, seikyu: 20000, denshi: 30000, keihi: 6000 },
    },
    total: { uriage: 194001, genkin: 139000, seikyu: 20000, denshi: null, keihi: 12351678 },
  };
  const KYORI = {
    tsuki: {
      2: { kaisuu: 0, jissha: 0, sou: 1234.56 },
      12: { kaisuu: 9, jissha: 27, sou: 60 },
    },
    total: { kaisuu: 9, jissha: 27, sou: 1294.56 },
  };
  for (const [na, x, retsu] of [
    ['売上表（年）', () => H.uriageNen(KAISHA, NEN)[0], 3],
    ['回数・距離（年）', () => H.soukouNen(KAISHA, KYORI)[0], 3],
    ['売上表（年）記録 無し', () => H.uriageNen(KAISHA, {})[0], 3],
    ['回数・距離（年）記録 無し', () => H.soukouNen(KAISHA, {})[0], 3],
  ])
    it(na + '＝紙と 1マスずつ 同じ', () => {
      const p = x();
      const g = p.gamen;
      expect(g.dai).toBe('2026年');
      expect(g.dai).toBe(daiOf(p));
      expect(g.kei.slice(0, retsu)).toEqual(fudaOf(p).map((v) => v.replace(/ km$/, ''))); // 札の 距離だけ 単位が 付く
      const t = hyou(p);
      expect(t).toHaveLength(1);
      expect([...g.tsuki.map((r) => [r.na, ...r.v]), ['合計', ...g.kei]]).toEqual(t[0].slice(1));
      expect(g.tsuki).toHaveLength(12);
      expect(JSON.stringify(g)).not.toMatch(/span|undefined|NaN/);
    });
  it('年の 2枚＝手で 書いた 字（無い 月は —・距離の 0 は 0.0・回数の 0 は —）', () => {
    const u = H.uriageNen(KAISHA, NEN)[0].gamen;
    expect(u.tsuki[0]).toEqual({ na: '1月', v: ['—', '—', '—', '—', '—'] });
    expect(u.tsuki[1]).toEqual({ na: '2月', v: ['1', '-5,000', '0', '0', '12,345,678'] });
    expect(u.tsuki[11].v).toEqual(['194,000', '144,000', '20,000', '30,000', '6,000']);
    expect(u.kei).toEqual(['194,001', '139,000', '20,000', '—', '12,351,678']);
    // メーターの合計＝194,001＋12,351,678（手で 足した）
    expect(u.meter).toEqual({ ji: '12,545,679', su: 12545679 });
    expect(u.keihi).toEqual({ ji: '12,351,678', su: 12351678 });
    const s = H.soukouNen(KAISHA, KYORI)[0].gamen;
    expect(s.tsuki[0].v).toEqual(['—', '—', '—']);
    expect(s.tsuki[1].v).toEqual(['—', '0.0', '1,234.6']);
    expect(s.tsuki[11].v).toEqual(['9', '27.0', '60.0']);
    expect(s.kei).toEqual(['9', '27.0', '1,294.6']);
  });
  it('回数は 1,000 から コンマ（画面も 紙も 同じ 字・J9e）', () => {
    const k = structuredClone(KYORI);
    k.total.kaisuu = 8900;
    const s = H.soukouNen(KAISHA, k)[0];
    const kami = s.el._html;
    expect(s.gamen.kei[0]).toBe('8,900');
    expect(kami).toContain('8,900');
    expect(kami).not.toContain('8900');
  });
  // ★紙の HTML は 1バイトも 変えない★＝J9c の 前（616cd3777）の kami-hyou.js で 測った 指紋（回数・距離の 月の 紙だけ 2027-01-01 KOTOBA＝「年間の 合計（… 年 」の 空白 2つを 詰めて 測り直した）
  //   2027-01-02 回数・距離の 2枚だけ「実車 km→実車距離」＋上の 札に km。字を 戻すと 前の 指紋（6202d9ff…・e639d726…）に なる 事を 確かめた
  //   2027-01-02 回数月だけ：見出し「年間の合計（2026年1月〜12月）」→「2026年1月〜12月の合計」（ほかの 6枚は 同じ 指紋の まま）
  it('紙の HTML の 指紋が J9c の 前と 同じ（売上表・日ごと・回数距離・年の 2枚）', () => {
    const sha = (x) =>
      require('crypto').createHash('sha256').update(x.el._html).digest('hex').slice(0, 16);
    const k = { ...KAISHA, ...KAI['20日締めの12月'] };
    const nen = { year: 2026, made: 12, kaisuu: 9, jissha: 27, sou: 60 };
    expect({
      月1台: sha(uriM('末日の12月', 1)),
      月12台: sha(uriM('20日締めの12月', 12)),
      月2月: sha(uriM('28日の2月', 7)),
      日ごと: sha(H.uriageTate(k, { hi: HI })[0]),
      回数月: sha(H.soukouTsuki(k, { nen, kaisuu: 9, jissha: 27, sou: 60, hi: HI, cars: [] })[0]),
      年: sha(H.uriageNen(KAISHA, NEN)[0]),
      回数年: sha(H.soukouNen(KAISHA, KYORI)[0]),
    }).toEqual({
      月1台: '0bdfefa547e9e079',
      月12台: '3ce3397dd930f0ad',
      月2月: '5aadac7de05c5cb9',
      日ごと: 'f0ac256336218d88',
      回数月: '5f0a120f0115e4e6',
      年: '877d887d0fc7834e',
      回数年: 'd14813c78d735380',
    });
  });
});

describe('★回数・距離の 画面に 渡す 字（gamen）★ 2026-12-27 J8a', () => {
  const d = (nen) => ({
    nen: nen,
    cars: [
      { name: '<b>4987</b>', kaisuu: 12, jissha: 80.04, sou: 1500 },
      { name: '1466', kaisuu: 0, jissha: 0, sou: null },
    ],
    hi: { 1: { kaisuu: 12, jissha: 80.04, sou: 1500 } },
    kaisuu: 12,
    jissha: 80.04,
    sou: 1500,
  });
  it('手で 書いた 字・車の 名前は 打った まま（画面は textContent で 出す）', () => {
    const g = H.soukouTsuki(
      KAISHA,
      d({ year: 2026, made: 9, kaisuu: 100, jissha: 1234.56, sou: 0 })
    )[0].gamen;
    expect(g.nen).toEqual({ year: 2026, made: 9, kaisuu: '100', jissha: '1,234.6', sou: '0.0' });
    expect(g.tsuki).toEqual({ kaisuu: '12', jissha: '80.0', sou: '1,500.0' });
    expect(g.hi.length).toBe(30);
    expect(g.hi[0]).toEqual({
      hi: '9/1',
      yb: '（火）',
      nichi: false,
      v: ['12', '80.0', '1,500.0'],
    });
    expect(g.hi[29].v).toEqual(['—', '—', '—']); // 後半も 入る
    expect(g.kei).toEqual(['12', '80.0', '1,500.0']);
    expect(g.kuruma).toEqual([
      { na: '<b>4987</b>', v: ['12', '80.0', '1,500.0'] },
      { na: '1466', v: ['—', '—', '—'] }, // 走った 記録が 無い 車
    ]);
  });
  it('走った 記録が 0 の 月・年＝行は「—」・合計は 0（「— / 0.0」に しない）', () => {
    const nen = { year: 2026, made: 9, kaisuu: 0, jissha: 0, sou: 0 };
    const g = H.soukouTsuki(KAISHA, { nen, cars: [], hi: {}, kaisuu: 0, jissha: 0, sou: 0 })[0]
      .gamen;
    expect(g.kei).toEqual(['0', '0.0', '0.0']);
    expect(g.tsuki).toEqual({ kaisuu: '0', jissha: '0.0', sou: '0.0' });
    expect(g.nen).toEqual({ year: 2026, made: 9, kaisuu: '0', jissha: '0.0', sou: '0.0' });
    const y = H.soukouNen(KAISHA, {
      tsuki: { 2: { kaisuu: 0, jissha: 0, sou: 0 } },
      total: { kaisuu: 0, jissha: 0, sou: 0 },
    })[0].gamen;
    expect(y.tsuki[1].v).toEqual(['—', '—', '—']);
    expect(y.kei).toEqual(['0', '0.0', '0.0']);
  });
  it('年が 読めない＝dame の 印だけ（数を 渡さない）', () => {
    const g = H.soukouTsuki(KAISHA, d({ year: 2026, made: 9, dame: true }))[0].gamen;
    expect(g.nen).toEqual({ year: 2026, made: 9, dame: true });
    expect(g.tsuki.kaisuu).toBe('12');
  });
});
