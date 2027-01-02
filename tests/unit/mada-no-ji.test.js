// ============================================================
// ★★まだの字（打った 字は 保存が 通るまで 消さない）の 芯★★ 2027-01-02 Y1
//   紙 sadame_y1_nokosu_v8 の 決め1・2・5・7。表と 比べは js/jippi-hozon.js の MadaNoJi（画面の 繋ぎは e2e nyuryoku-mada-no-ji）。
//   ★期待値は 手で 書く★
// ============================================================
globalThis.window = globalThis;
require('../../js/jippi-hozon.js');
require('../../js/jisuu-hozon.js');
globalThis.UriageAgg = require('../../js/uriage-agg.js');
const { nuru, onaji, tsukuru } = globalThis.MadaNoJi;

const K = '2027-01-01|d:sales_yen|A';
const G = 'd:2027-01-01:A';
// 打って 離れる（塗る字 n・行 G）
const hanare = (t, n, o) => t.hanareru(K, Object.assign({ nuru: n, gyou: G }, o));
const utsu = (t, ji, n, o) => {
  t.uchi(K, ji, { hi: '2027-01-01' });
  return hanare(t, n, o);
};

describe('塗る字・同じ 字か＝欄の 種類 × 倉庫 × 打った 字', () => {
  // [名, 倉庫の 値 → 塗る字（undefined＝行なし）, 0 を「0」と 描くか]
  const S = { fare_total_yen: 9000 };
  const ran = [
    // 0 を 空に 描く 欄
    ['手入力 売上', (v) => nuru.d(v === undefined ? undefined : { sales_yen: v }, 'sales_yen'), 0],
    [
      '手入力 電子決済',
      (v) => nuru.d(v === undefined ? undefined : { denshi_yen: v }, 'denshi_yen'),
      0,
    ],
    [
      '手入力 回数',
      (v) => nuru.d(v === undefined ? undefined : { trip_count: v }, 'trip_count'),
      0,
    ],
    ['手入力 高速代', (v) => nuru.d(v === undefined ? undefined : { toll_yen: v }, 'toll'), 0],
    [
      '手入力 足した 実費',
      (v) => nuru.d(v === undefined ? undefined : { expenses: { k1: v } }, 'k1'),
      0,
    ],
    ['手入力 時数', (v) => nuru.d(v === undefined ? undefined : { hours: v }, 'hours'), 0],
    ['メーター 高速代', (v) => nuru.s(v === undefined ? {} : { toll_yen: v }, 'toll'), 0],
    [
      'メーター 電子決済（それ以外）',
      (v) => nuru.s(v === undefined ? {} : { denshi_yen: v }, 'denshi_yen'),
      0,
    ],
    ['乗った人の 時数', (v) => nuru.hito(v === undefined ? null : { hours: v }), 0],
    // 0 を「0」と 描く 欄
    [
      'メーター 電子決済',
      (v) => nuru.s(v === undefined ? {} : { denshi_uchi_yen: v }, 'denshi_uchi_yen'),
      1,
    ],
    [
      'メーター 売上の 直し',
      (v) => nuru.uri(S, v === undefined ? undefined : { uriage_yen: v }),
      1,
    ],
    ['メーター 時数', (v) => nuru.jikan(v === undefined ? undefined : { hours: v }), 1],
    [
      'メーター 回数の 直し',
      (v) => nuru.kazu(v === undefined ? undefined : { trip_count_naoshi: v }, 'trip_count_naoshi'),
      1,
    ],
  ];
  for (const [na, f, zero] of ran) {
    it(na, () => {
      // 行なし・null・0・額
      expect([f(undefined), f(null), f(0), f(7)]).toEqual(['', '', zero ? '0' : '', '7']);
      // 打った 字：空／0／同じ 額／違う 額（true＝同じ＝送らない）
      const kurabe = (n) => ['', '0', '7', '8'].map((u) => onaji(n, u));
      expect(kurabe(f(undefined))).toEqual([true, false, false, false]);
      expect(kurabe(f(null))).toEqual([true, false, false, false]);
      expect(kurabe(f(0))).toEqual(
        zero ? [false, true, false, false] : [true, false, false, false]
      );
      expect(kurabe(f(7))).toEqual([false, false, true, false]);
    });
  }
  it('距離＝m を km で 描く・直しの 0 は「0」・手入力の 0 は 空', () => {
    expect(nuru.d({ actual_total_m: 12300 }, 'actual_total_km')).toBe('12.3');
    expect(nuru.d({ actual_total_m: 0 }, 'actual_total_km')).toBe('');
    expect(nuru.d({ total_distance_m: 45600 }, 'total_distance_km')).toBe('45.6');
    expect(nuru.kazu({ actual_total_m_naoshi: 0 }, 'actual_total_m_naoshi')).toBe('0');
    expect(nuru.kazu({ actual_total_m_naoshi: 12300 }, 'actual_total_m_naoshi')).toBe('12.3');
    expect(onaji('12.3', '12.30km', true)).toBe(true);
    expect(onaji('12.3', '１２．３', true)).toBe(true);
  });
  it('読めない 売上の 直し（負）＝空に 描く／明細・乗車の 額は 0 も「0」', () => {
    expect(nuru.uri(S, { uriage_yen: -5 })).toBe('');
    expect([nuru.gaku(null), nuru.gaku(0), nuru.gaku('3000')]).toEqual(['0', '0', '3000']);
  });
  it('「3,000」「３０００」は 3000 と 同じ', () => {
    expect(onaji('3000', '3,000')).toBe(true);
    expect(onaji('3000', '３０００')).toBe(true);
    expect(onaji('3000', ' 3000円 ')).toBe(true);
    expect(onaji('3000', '300')).toBe(false);
  });
});

describe('離れた 時の 決め（上から 順）', () => {
  // ★請求書（o.itsumo）★＝触って いれば 同じ 額でも 送る・元から 空で 空の まま だけ 送らない（2027-01-02 B9 の 3）
  it('itsumo＝同じ 字でも 送る／空→空 は 送らない／額→空・0 は 送る', () => {
    const M = globalThis.MadaNoJi;
    for (const [nuru0, ji, te] of [
      ['7500', '7500', 'okuru'],
      ['7500', '7,500', 'okuru'],
      ['', '', 'dasu'],
      ['', '0', 'okuru'],
      ['0', '0', 'okuru'],
      ['0', '', 'okuru'],
      ['7500', '', 'okuru'],
    ]) {
      const m = M.tsukuru();
      m.uchi('k', ji, {});
      const o = { nuru: nuru0, gyou: 'g', itsumo: true };
      expect(m.hanareru('k', o).te, nuru0 + '→' + ji).toBe(te);
    }
    const m = M.tsukuru();
    m.uchi('k', '7500', {});
    const o = { nuru: '', gyou: 'g', itsumo: true };
    expect(m.hanareru('k', o).te).toBe('okuru');
    m.uchi('k', '7500', {}); // 返事の 前に 同じ 字を 打ち直した
    expect(m.hanareru('k', o).te).toBe('okuru');
  });
  it('打って いない・だめ・返事待ち＝何も しない', () => {
    const t = tsukuru();
    expect(hanare(t, '').te).toBe('nashi');
    utsu(t, '41-0', '', { yomenai: 'だめ' });
    expect(t.miru(K).sugata).toBe('dame');
    expect(hanare(t, '').te).toBe('nashi');
    expect(utsu(t, '3000', '').te).toBe('okuru');
    expect(hanare(t, '').te).toBe('nashi');
  });
  it('読めない 字は 塗る字と 比べる 前に だめ', () => {
    const t = tsukuru();
    expect(utsu(t, '41-0', '41-0', { yomenai: 'わけ' }).te).toBe('dame');
    expect(t.miru(K)).toMatchObject({ ji: '41-0', wake: 'わけ', sugata: 'dame' });
  });
  it('3000→41→3000・空→5→空＝送らず 表から 出す／塗る字が 空で 0 を 打つ＝送る', () => {
    const t = tsukuru();
    t.uchi(K, '41', {});
    expect(utsu(t, '3000', '3000').te).toBe('dasu');
    t.uchi(K, '5', {});
    expect(utsu(t, '', '').te).toBe('dasu');
    expect(t.miru(K)).toBe(null);
    expect(utsu(t, '0', '').te).toBe('okuru');
  });
  it('返事待ちの 一番 新しい 字と 同じ＝送らず 返事待ちに 戻す・転べば 今の 字が だめ', () => {
    const t = tsukuru();
    const a = utsu(t, '3500', '3000');
    t.uchi(K, '3600', {});
    expect(utsu(t, '3500', '3000')).toEqual({ te: 'machi' });
    expect(t.henji(K, a.no, false, { wake: '転' })).toBe(true);
    expect(t.miru(K)).toMatchObject({ ji: '3500', sugata: 'dame', korobi: true });
  });
  it('返事待ちが 在れば 塗る字と 同じでも 送る（3000 の 倉庫へ 3500 を 送った 後の 3000）', () => {
    const t = tsukuru();
    utsu(t, '3500', '3000');
    expect(utsu(t, '3000', '3000').te).toBe('okuru');
  });
  it('一番 新しい 字だけ 比べる（3500→3600→3500 を Enter ごとに）＝3本', () => {
    const t = tsukuru();
    expect([utsu(t, '3500', '').te, utsu(t, '3600', '').te, utsu(t, '3500', '').te]).toEqual([
      'okuru',
      'okuru',
      'okuru',
    ]);
  });
  it('転んだ 後＝塗る字と 同じでも 必ず 送る・通れば 戻る・読み直せば 戻る', () => {
    const t = tsukuru();
    t.henji(K, utsu(t, '3500', '3000').no, false, {});
    const b = utsu(t, '3000', '3000');
    expect(b.te).toBe('okuru');
    t.henji(K, b.no, true);
    expect(utsu(t, '3000', '3000').te).toBe('dasu');
    t.henji(K, utsu(t, '3500', '3000').no, false, {});
    t.yominaoshi('2027-01-02'); // 別の 日の 読み直しでは 戻らない
    expect(utsu(t, '3000', '3000').te).toBe('okuru');
    t.yominaoshi('2027-01-01');
    expect(t.miru(K).ji, '★読み直しで 字が 出た★').toBe('3000');
  });
  it('その 行を 消す・直す 釦の 返事待ち・釦が 転んだ 後＝必ず 送る', () => {
    const t = tsukuru();
    t.gyouMachi(G, 1);
    expect(utsu(t, '3000', '3000').te).toBe('okuru');
    expect(utsu(t, '3000', '3000').te, '★消す 前の 送りと 比べた★').toBe('okuru');
    t.gyouMachi(G, -1);
    const u = tsukuru();
    u.gyouKorobi(G, '2027-01-01');
    expect(utsu(u, '3000', '3000').te).toBe('okuru');
    u.yominaoshi('2027-01-01');
    const v = tsukuru();
    v.gyouMachi('d:2027-01-01:B', 1); // 別の 行
    expect(utsu(v, '3000', '3000').te).toBe('dasu');
  });
  it('送る 前の 門（時間が 全部 0 等）＝だめ・塗る字と 同じなら 見ない', () => {
    const t = tsukuru();
    expect(utsu(t, '0', '', { mon: () => '門' })).toEqual({ te: 'dame' });
    expect(t.miru(K).wake).toBe('門');
    expect(utsu(t, '0', '0', { mon: () => '門' }).te).toBe('dasu');
  });
});

describe('返事', () => {
  it('1本目だけ 転ぶ＝表に 残らない／2本目だけ 転ぶ＝だめ', () => {
    for (const [ichi, ni, kitai] of [
      [false, true, null],
      [true, false, 'dame'],
    ]) {
      const t = tsukuru();
      const a = utsu(t, '3000', '');
      const b = utsu(t, '3500', '');
      expect(t.henji(K, a.no, ichi, { wake: 'x' }), '★古い 返事で 姿を 変えた★').toBe(false);
      expect(t.miru(K).sugata).toBe('machi');
      t.henji(K, b.no, ni, { wake: 'x' });
      expect(t.miru(K) && t.miru(K).sugata).toBe(kitai);
    }
  });
  it('打ちかけ・だめの 間に 前の 返事が 来ても 字は そのまま', () => {
    const t = tsukuru();
    const a = utsu(t, '3000', '');
    utsu(t, '41-0', '', { yomenai: 'わけ' });
    expect(t.henji(K, a.no, true)).toBe(false);
    expect(t.miru(K)).toMatchObject({ ji: '41-0', sugata: 'dame', wake: 'わけ' });
    const b = utsu(t, '3000', '');
    t.uchi(K, '35', {});
    expect(t.henji(K, b.no, false, {})).toBe(false);
    expect(t.miru(K)).toMatchObject({ ji: '35', sugata: 'utta' });
  });
  it('消す＝押す 前に 打った 字だけ 出す（後に 打った 字は 残る）', () => {
    const t = tsukuru();
    t.uchi('a', '1', { id: 'A' });
    t.uchi('b', '2', { id: 'B' });
    const made = t.ban();
    t.uchi('c', '3', { id: 'A' });
    t.kesu((e) => e.meta.id === 'A', made);
    expect(t.ichiran().map((e) => e.ji)).toEqual(['2', '3']);
  });
});
