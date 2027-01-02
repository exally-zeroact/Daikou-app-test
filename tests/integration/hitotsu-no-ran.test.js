// ============================================================
// ★★1つの 欄の 保存は その 欄だけを 送る★★ 2027-01-02 T1（画面の 本物の 台本を 動かす）
//   紙 reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v3_T1.md。期待値は 手で 書いた（式から 作らない）
//   ★2台＝同じ 倉庫を 2つの 画面で 開く★（読んだ 後に もう1台が 直す）
// ============================================================
import { describe, it, expect } from 'vitest';
const vm = require('node:vm');
const K = require('../e2e/nyuryoku-souko.js');
const Z = require('../e2e/nyuryoku-te-jun-zairyou.js');
const { hiraku, matsu } = require('../helpers/nyuryoku-hiraku.js');
const T = require('../helpers/kane-futatsu.js');

const KINDS = [
  ['toll', '高速代', 10],
  ['bridge', '橋代', 20],
  ['other', 'その他', 30],
  ['kpark', '駐車場代', 40],
  ['kwash', '洗車代', 50],
].map(([kind_id, label, sort_order]) => ({
  company_id: K.CO,
  kind_id,
  label,
  sort_order,
  active: true,
  deleted_at: null,
}));
// 手の 日（メーターの 勤務が 無い）／メーターの 回
const teNoHi = (o) => {
  const F = Z.zai({ te: [Z.te({ seikyu_hi_yen: 5000, seikyu_jun: 'gaku', seikyu_ban: 7, ...o })] });
  F.shifts = [];
  F.edits = [];
  F.kinds = KINDS;
  return F;
};
const kaiNoHi = (o) => {
  const F = Z.zai({ ed: { [Z.R1]: o || {} } });
  F.kinds = KINDS;
  return F;
};
// 2台：B の 倉庫を A の 倉庫に 繋ぐ（読みは もう 済んで いる＝どちらも 前の 額を 持つ）
async function nidai(F, o) {
  const a = await hiraku(F, o);
  const b = await hiraku(F, o);
  b.w.DKSession.rest = a.w.DKSession.rest;
  return { a, b, souko: a.F };
}
const utsu = async (g, f, v) => {
  g.utsu(g.ran(f), v);
  await matsu(12);
};

describe('2台（入力の 画面）', () => {
  it('手の 日：B 請求 8,000 → A 高速 800 ⇒ 8,000 と 800', async () => {
    const { a, b, souko } = await nidai(teNoHi());
    await utsu(b, 'seikyu_hi_yen', '8000');
    await utsu(a, 'toll', '800');
    const r = souko.manualDays[0];
    expect([r.seikyu_hi_yen, r.toll_yen]).toEqual([8000, 800]);
    // 決め6：他の 端末の 直しは 手元に 入れない（次の 読みで 替わる）
    const te = a.w.__T.kiroku().te[Z.A];
    expect([te.seikyu_hi_yen, te.toll_yen]).toEqual([5000, 800]);
  });
  for (const [f, v, retsu, atai] of [
    ['denshi_yen', '700', 'denshi_yen', 700],
    ['hours', '7.5', 'hours', 7.5],
    ['trip_count', '9', 'trip_count', 9],
    ['actual_total_km', '12.3', 'actual_total_m', 12300],
    ['total_distance_km', '45.6', 'total_distance_m', 45600],
    ['bridge', '600', 'bridge_yen', 600],
    ['sales_yen', '20000', 'sales_yen', 20000],
  ])
    it('手の 日：B ' + f + ' → A 高速 800 ⇒ 両方 残る', async () => {
      const { a, b, souko } = await nidai(
        teNoHi({
          denshi_yen: 100,
          hours: 1,
          trip_count: 2,
          actual_total_m: 3000,
          total_distance_m: 4000,
          bridge_yen: 50,
          sales_yen: 6000,
        })
      );
      await utsu(b, f, v);
      await utsu(a, 'toll', '800');
      const r = souko.manualDays[0];
      expect([r[retsu], r.toll_yen]).toEqual([atai, 800]);
    });
  it('手の 日：B 駐車 3,000 → A 洗車 500 ⇒ 両方（前は 駐車が 1,000 に 戻った）', async () => {
    const { a, b, souko } = await nidai(teNoHi({ expenses: { kpark: 1000 } }));
    await utsu(b, 'kpark', '3000');
    await utsu(a, 'kwash', '500');
    expect(souko.manualDays[0].expenses).toEqual({ kpark: 3000, kwash: 500 });
    expect(a.okuri('dk_manual_days')).toEqual([]);
    expect(a.w.__T.kiroku().te[Z.A].expenses).toEqual({ kpark: 1000, kwash: 500 });
  });
  it('回の 行：B 高速 2,000・駐車 3,000 → A 橋 500・洗車 500 ⇒ 4つとも', async () => {
    const { a, b, souko } = await nidai(kaiNoHi({ toll_yen: 1000, expenses: { kpark: 1000 } }));
    await utsu(b, 'toll', '2000');
    await utsu(b, 'kpark', '3000');
    await utsu(a, 'bridge', '500');
    await utsu(a, 'kwash', '500');
    const r = souko.edits[0];
    expect([r.toll_yen, r.bridge_yen, r.expenses]).toEqual([
      2000,
      500,
      { kpark: 3000, kwash: 500 },
    ]);
  });
  it('回の 行：B 高速 2,000 → A 電子決済（内訳）1,500 ⇒ 両方・手元の 他の 欄も 残る', async () => {
    const { a, b, souko } = await nidai(kaiNoHi({ toll_yen: 1000, bridge_yen: 300 }));
    await utsu(b, 'toll', '2000');
    await utsu(a, 'denshi_uchi_yen', '1500');
    const r = souko.edits[0];
    expect([r.toll_yen, r.bridge_yen, r.denshi_uchi_yen]).toEqual([2000, 300, 1500]);
    const e = a.w.__T.kiroku().kai[Z.R1];
    expect([e.toll_yen, e.bridge_yen, e.denshi_uchi_yen]).toEqual([1000, 300, 1500]);
  });
});

describe('入力の 画面：失敗と 版の 食い違い', () => {
  it('足した 経費の 関数が 無い（404）＝失敗の 字・手元も 倉庫も 変えない・丸ごとは 送らない', async () => {
    const g = await hiraku(teNoHi({ expenses: { kpark: 1000 } }), { keihiNai: true });
    await utsu(g, 'kwash', '500');
    expect(g.document.getElementById('err').textContent).toContain('保存できませんでした');
    expect(g.ran('kwash').value, '打った 字は 残る').toBe('500');
    expect(g.w.__T.kiroku().te[Z.A].expenses).toEqual({ kpark: 1000 });
    expect(g.F.manualDays[0].expenses).toEqual({ kpark: 1000 });
    expect(g.okuri('dk_manual_days')).toEqual([]);
  });
  // 新しい js＋古い html＝重ねる 関数を 使わない 道／古い js＋新しい html＝okutta も 重ねる 関数も 無い
  const furuiJs = (g) => {
    const J = g.w.JippiHozon;
    delete J.kasaneru;
    const moto = J.saveTebiki;
    J.saveTebiki = (...x) => moto(...x).then((r) => Object.assign({}, r));
  };
  for (const [na, suru] of [
    ['今の 組', () => {}],
    ['新しい js＋古い html', (g) => delete g.w.JippiHozon.kasaneru],
    ['古い js＋新しい html', furuiJs],
  ])
    it(na + '＝高速 800・橋 500・洗車 300 で 額が 同じ', async () => {
      const g = await hiraku(teNoHi({ sales_yen: 9000 }));
      suru(g);
      await utsu(g, 'toll', '800');
      await utsu(g, 'bridge', '500');
      await utsu(g, 'kwash', '300');
      const te = g.w.__T.kiroku().te[Z.A];
      const mite = (r) => [r.sales_yen, r.seikyu_hi_yen, r.toll_yen, r.bridge_yen, r.expenses];
      expect(mite(te)).toEqual([9000, 5000, 800, 500, { kwash: 300 }]);
      expect(mite(g.F.manualDays[0])).toEqual([9000, 5000, 800, 500, { kwash: 300 }]);
    });
});

// ── 売上表：saveEdit を 本物の 字の まま 動かす。返事は 試験が 好きな 順に 返す ──
const NULL_KAGI = T.ur.slice(
  T.ur.indexOf('        var NULL_KAGI = ['),
  T.ur.indexOf('];', T.ur.indexOf('        var NULL_KAGI = [')) + 3
);
function uriage(gyou, naosu) {
  const c = vm.createContext({ console });
  vm.runInContext(
    'var window = this, SESS = {}, COMPANY = { company_id: "c1" }, YOMICHU = false, EDITS_DAME = false, EDITS_DAME_JI = "", ERR = [], KAKI = 0;' +
      'function tsukiYometa() { return true; } function showErr(m) { ERR.push(m); } function kakiOkErrKesu() {}' +
      'function recalc() { KAKI++; } function render() {} function uteruKinds() {}',
    c
  );
  for (const f of ['uriage-agg', 'jippi-hozon'])
    vm.runInContext(T.yomu('js/' + f + '.js'), c, { filename: f + '.js' });
  if (naosu) naosu(c);
  const souko = JSON.parse(JSON.stringify(gyou || {}));
  const q = [];
  c.DKSession = {
    rest: (s, p, o) =>
      new Promise((ok) => {
        const b = JSON.parse(o.body);
        // 倉庫には 送った 順に 入る・返事だけ 後から
        if (p === 'rpc/dk_keihi_kai')
          souko.expenses = Object.assign({}, souko.expenses, { [b.p_kagi]: b.p_yen });
        else Object.assign(souko, b);
        q.push(() => ok({ ok: true, json: () => Promise.resolve({ ok: true }) }));
      }),
  };
  c.__editsById = gyou ? { s1: JSON.parse(JSON.stringify(gyou)) } : {};
  vm.runInContext(NULL_KAGI + T.kansuu(T.ur, 'saveEdit'), c);
  return {
    c,
    souko,
    utsu: (f, v) => c.saveEdit('s1', f, v),
    kaesu: async (n) => {
      q[n]();
      await matsu();
    },
    hikae: () => c.__editsById.s1,
    hiku: (e) => c.UriageAgg.deductOf(e),
  };
}
const GYOU = {
  shift_id: 's1',
  company_id: 'c1',
  toll_yen: 0,
  bridge_yen: 0,
  other_yen: 0,
  denshi_yen: 0,
  expenses: {},
};

describe('売上表（uriage）', () => {
  for (const jun of [
    [0, 1],
    [1, 0],
  ]) {
    it('高速 800＋橋 500・返事 ' + jun.join('→') + ' ⇒ 差引 1,300（控えも 倉庫も）', async () => {
      const g = uriage(GYOU);
      g.utsu('toll', '800');
      g.utsu('bridge', '500');
      for (const n of jun) await g.kaesu(n);
      expect([g.hiku(g.hikae()), g.hiku(g.souko)]).toEqual([1300, 1300]);
    });
    it('駐車 300＋洗車 500・返事 ' + jun.join('→') + ' ⇒ 両方・差引 800', async () => {
      const g = uriage(GYOU);
      g.utsu('kpark', '300');
      g.utsu('kwash', '500');
      for (const n of jun) await g.kaesu(n);
      expect(g.hikae().expenses).toEqual({ kpark: 300, kwash: 500 });
      expect(g.souko.expenses).toEqual({ kpark: 300, kwash: 500 });
      expect([g.hiku(g.hikae()), g.hiku(g.souko)]).toEqual([800, 800]);
    });
  }
  // 行の 無い 回：返りの 行で お金の 日ごとを 数える（足りない 列が 在ると「読めない」に なる）
  const nisshi = (e) =>
    T.uriage({
      shifts: [T.gyo('s1')],
      edits: [e],
      mado: [],
      meisai: {},
    });
  for (const [na, naosu] of [
    ['今の 組', null],
    ['新しい js＋古い html', (c) => delete c.JippiHozon.kasaneru],
    [
      '古い js＋新しい html',
      (c) => {
        const J = c.JippiHozon;
        delete J.kasaneru;
        // 前の js の 返り＝鍵と 前からの 列だけ（他の 列は 無い）
        J.saveJippi = (s, sid, co, cur, f, v) =>
          Promise.resolve({
            shift_id: sid,
            company_id: co,
            toll_yen: f === 'toll' ? Number(v) : cur.toll_yen || 0,
            bridge_yen: cur.bridge_yen || 0,
            other_yen: cur.other_yen || 0,
            denshi_yen: cur.denshi_yen || 0,
            expenses: cur.expenses || {},
          });
      },
    ],
  ])
    it('行の 無い 回に 800 だけ（' + na + '）⇒「読めない」が 出ない・差引 800', async () => {
      const g = uriage(null, naosu);
      g.utsu('toll', '800');
      await matsu();
      if (!/古い js/.test(na)) await g.kaesu(0);
      expect(g.c.ERR).toEqual([]);
      expect(g.hiku(g.hikae())).toBe(800);
      const k = nisshi(g.hikae());
      expect(k.dame).toBeUndefined();
      expect([k.seikyu, k.denshi]).toEqual([0, 0]);
    });
  it('（測りが 効く 証し）列の 足りない 行は「読めない」に なる', () => {
    expect(nisshi({ shift_id: 's1', toll_yen: 800 }).dame).toBeTruthy();
  });
});
