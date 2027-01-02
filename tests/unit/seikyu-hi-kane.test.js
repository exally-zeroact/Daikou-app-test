'use strict';
// ============================================================
// ★★請求書＝車×日に 1額（月次と 売上表）★★ 2027-01-02 B5・B9・B12
//   紙 reports/daikome_kotoba_2027-01-01/sadame_b5_v7.md「出来上がり」の 全行・sadame_b12_v10.md の「新しい画面」の 列
//   月次（shukei.html の recalc）と 売上表（uriage.html の kaneInTsukuru・kaneKeisan）の 本物の 字を 切り出して 走らせる
//   ★期待の 額は 紙の 表（手計算）★：r1=5,000 r2=3,000 精算済み＝メーター 8,000・売上 30,000。画面 丸ごとは tests/e2e/seikyu-hi-kane.spec.js
//   判じの 細かい 場面（形違い・上限・電子決済との 組）は tests/unit/kane-hi.test.js の ⑧⑨
// ============================================================
const {
  yomu,
  sk,
  ur,
  kansuu,
  H,
  gyo,
  ed,
  mado,
  te,
  KARE,
  getsuji,
  uriage,
} = require('../helpers/kane-futatsu.js');

const S_E = { dame: '請求書の額を読めません（10月3日 4987）' };
const L = [{ device_id: 'd1', label: '4987' }];
// m＝メーターの 合計／t＝手の 行の 列（null＝行 無し）／o＝他
const ba = (m, t, o) =>
  Object.assign(
    {
      shifts: [gyo('s1')],
      edits: [],
      mado: m ? [mado('s1', m)] : [],
      meisai: m ? { [H]: m } : {},
      te: t ? [te(Object.assign({ seikyu_ban: 7 }, t))] : [],
      labels: L,
    },
    o
  );
const gaku = (yen, ato) => ({ seikyu_hi_yen: yen, seikyu_jun: 'gaku', seikyu_ato: ato });
const MAKE = (yen) => ({ seikyu_hi_yen: yen, seikyu_jun: 'make' });
const DEMASEN = { shifts: [], te: [te({ ...gaku(7500, 0), seikyu_ban: 7, sales_yen: 30000 })] };

// [場面, 入り, 請求書（字＝止まる）, 現金, 知らせの 額（null＝出ない）]
const HYOU = [
  ['B5-1 7,500', ba(8000, gaku(7500, 0)), 7500, 22500, null],
  ['B5-2 7,500→新しい 仕事 1,000', ba(9000, gaku(7500, 1000)), 8500, 21500, null],
  ['B5-3 走行中 2,000 に 7,500→後で 精算', ba(10000, gaku(7500, 2000)), 9500, 20500, null],
  ['B5-4 0→r1 を 6,000', ba(9000, MAKE(0)), 9000, 21000, '0'],
  ['B5-5 0', ba(8000, gaku(0, 0)), 0, 30000, null],
  ['B5-5 0→新しい 仕事 1,000', ba(9000, gaku(0, 1000)), 1000, 29000, null],
  ['B5-6 送り直しの 途中（乗車 0行）', ba(0, gaku(7500, null)), S_E],
  ['B5-6 入れ終わると 元の 額', ba(8000, gaku(7500, 0)), 7500, 22500, null],
  ['B5-7 手の 額が null・最後が ochi', ba(8000, { seikyu_jun: 'ochi' }), 8000, 22000, null],
  ['B5-8 7,500・最後が ochi', ba(8000, { seikyu_hi_yen: 7500, seikyu_jun: 'ochi' }), S_E],
  ['B5-9 7,500・事が 1つも 無い', ba(8000, { seikyu_hi_yen: 7500, seikyu_ban: null }), S_E],
  ['B5-10 前からの 0', ba(8000, { seikyu_hi_yen: 0, seikyu_ban: null }), 8000, 22000, null],
  [
    'B5-11 乗車の 無い 古い 明細 2,000 が 残る 日に 7,500',
    ba(10000, gaku(7500, 0)),
    7500,
    22500,
    null,
  ],
  ['B5-12 勤務なしの 日に 7,500', ba(0, null, DEMASEN), 7500, 22500, null],
  // B9 の 表で 数に なる 行
  ['B9-4 0 の 後に 空に する＝メーター', ba(8000, { seikyu_jun: 'keshi' }), 8000, 22000, null],
  // B12 の 表（新しい 画面の 列）＝古い 名 seikyu_yen の 式の 値（勤務あり＝null・なし＝額）を 足さない
  [
    'B12-1 勤務あり・7,500（古い 名は null）',
    ba(8000, { ...gaku(7500, 0), seikyu_yen: null }),
    7500,
    22500,
    null,
  ],
  [
    'B12-2 勤務なし・3,500（古い 名も 3,500）',
    ba(0, null, {
      shifts: [],
      te: [te({ ...gaku(3500, 0), seikyu_ban: 7, seikyu_yen: 3500, sales_yen: 30000 })],
    }),
    3500,
    26500,
    null,
  ],
  [
    'B12網f 外した 勤務だけの 日＝手の 額',
    ba(0, null, {
      shifts: [gyo('s1', H, { excluded: true })],
      te: [te({ ...gaku(3500, 0), seikyu_ban: 7, sales_yen: 30000 })],
    }),
    3500,
    26500,
    null,
  ],
  // 引っ越し（⑤）の 前だけ＝回の 古い 額が 勝つ（B5 の 2）
  [
    '回の 古い 額 2,000 の 日',
    ba(8000, gaku(7500, 0), { edits: [ed('s1', 2000)] }),
    2000,
    28000,
    null,
  ],
  // 直しで 負けた
  ['7,500 の 後に メーターが 9,000 に なった', ba(9000, MAKE(7500)), 9000, 21000, '7,500'],
  ['同じ 所・会社 2つ', ba(9000, MAKE(7500), { kaisha: 2 }), 9000, 21000, '7,500'],
  ['会社 2つ・7,500＋後 1,000', ba(9000, gaku(7500, 1000), { kaisha: 2 }), 8500, 21500, null],
  [
    '別の 車は 別に 判じる（d2 は メーター 100）',
    ba(8000, gaku(7500, 0), {
      shifts: [gyo('s1'), gyo('s9', H, { device_id: 'd2' })],
      mado: [mado('s1', 8000), mado('s9', 100)],
      meisai: { [H]: 8100 },
    }),
    7600,
    52400,
    null,
  ],
];

describe('車×日に 1額＝月次も 売上表も 紙の 表の 額', () => {
  for (const [na, x, seikyu, genkin, X] of HYOU) {
    it('月次：' + na, () => {
      const moto = JSON.stringify(x);
      const r = getsuji(x);
      if (seikyu === S_E) return expect(r).toEqual(S_E);
      expect({ seikyu: r.seikyu, genkin: r.genkin }).toEqual({ seikyu, genkin });
      expect(r.shirase).toEqual(X === null ? [] : [KARE + X + '円）は使っていません']);
      expect(JSON.stringify(x), '生の 行を 書き換えた').toBe(moto);
    });
    it('売上表：' + na, () => {
      const r = uriage(x);
      if (seikyu === S_E) return expect(r).toEqual(S_E);
      expect({ seikyu: r.seikyu, genkin: r.genkin }).toEqual({ seikyu, genkin });
    });
  }
  it('窓に 列が 無い（古い 倉庫）＝止まる', () => {
    const x = ba(8000, gaku(7500, 0));
    for (const k of ['seikyu_hi_yen', 'seikyu_jun', 'seikyu_ban']) {
      const t = { ...x.te[0], seikyu_yen: 7500 };
      delete t[k];
      expect(getsuji({ ...x, te: [t] }), k).toEqual(S_E);
      expect(uriage({ ...x, te: [t] }), k).toEqual(S_E);
    }
  });
  it('知らせ＝その 年の 期間の 日だけ', () => {
    const x = (nen, hi) => ({
      ...ba(0, null),
      nen,
      shifts: [gyo('s1', hi)],
      te: [te({ ...MAKE(4000), seikyu_ban: 7, work_date: hi })],
      mado: [mado('s1', 6000, hi)],
      meisai: { [hi]: 6000 },
    });
    expect(getsuji(x(2026, '2027-01-05')).shirase).toEqual([]);
    expect(getsuji(x(2027, '2026-12-10')).shirase).toEqual([]);
    const r = getsuji(x(2027, '2027-01-05'));
    expect(r.ki('2027-01-05')).toBe(6000);
    expect(r.shirase).toEqual([
      '1月5日 4987 メーターが変わったので、打った請求書（4,000円）は使っていません',
    ]);
  });
});

describe('古い 名・古い 道が 画面に 残って いない', () => {
  const G = ['nyuryoku.html', 'shukei.html', 'uriage.html', 'js/kane-hi.js', 'js/jippi-hozon.js'];
  // 字の 注と 空の 行を 除いた 中身
  const nakami = (f) =>
    yomu(f)
      .split('\n')
      .map((l) => l.replace(/(^|\s)\/\/.*$/, ''))
      .filter((l) => l.trim());
  it('seikyu_mita・dk_seikyu_uchi・前の 関数は 0', () => {
    for (const f of G)
      expect(
        nakami(f).filter((l) =>
          /seikyu_mita|dk_seikyu_uchi|seikyuMita|saveSeikyu\(|seikyuOkuru|kesuSeikyu\(/.test(l)
        ),
        f
      ).toEqual([]);
  });
  // 残る 所＝引っ越し（B10 の ⑤）の 前に 回の 行（dk_shift_edits）に 在る 古い 額だけ（B5 の 2「回の 古い額が 在る→その 額」）
  it('seikyu_yen は 回の 行（edits）の 読みだけ', () => {
    const nokori = {};
    for (const f of G) {
      const l = nakami(f).filter((x) => /seikyu_yen/.test(x));
      if (l.length) nokori[f] = l.map((x) => x.trim());
    }
    expect(nokori).toEqual({
      'nyuryoku.html': [
        // ［この回を消す］の 釦を 出すか（倉庫の dk_shift_hazusu の has_edits と 同じ 条件）
        "var gaku = ['uriage_yen', 'seikyu_yen', 'denshi_yen'].some(function (k) {",
        // 保存が 通った＝倉庫が 空に した 回の 古い 額を 手元でも 空に
        'EDITS[s.shift_id] = Object.assign({}, EDITS[s.shift_id], { seikyu_yen: null });',
      ],
      'js/kane-hi.js': [
        'ireru(out.seikyu, d, s.device_id, e.seikyu_yen);',
        "seikyu: { retsu: 'seikyu_yen', utta: o.seikyuUtta },",
      ],
      'js/jippi-hozon.js': [
        "!!e && typeof e.seikyu_yen === 'number' && Number.isInteger(e.seikyu_yen) && e.seikyu_yen >= 0",
      ],
    });
  });
  it('3つの 画面が 同じ 判じ（js/kane-hi.js）を 通る・判じの 関数は 1つ', () => {
    expect(kansuu(sk, 'recalc')).toContain('KaneHi.teJunHantei({');
    expect(kansuu(ur, 'kaneKeisan')).toContain('KaneHi.teJunHantei({');
    expect(yomu('nyuryoku.html')).toContain('return KaneHi.teShaHi({');
    expect(yomu('js/kane-hi.js').match(/function teJunBan\(/g).length).toBe(1);
    for (const f of ['nyuryoku.html', 'shukei.html', 'uriage.html'])
      expect(yomu(f), f).not.toMatch(/function teJunBan\(/);
  });
});
