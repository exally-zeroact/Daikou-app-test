'use strict';
// ============================================================
// ★料金は 最初の 代行から 業務の 終わりまで 変わらない（料金表 A3a・A3d）★ 2027-01-01
//   前は 業務の 途中で 端末を 開き直すと、その 間に 届いた 新しい 料金に 変わった（1件目 1,300円・2件目 1,500円）。
//   会社を 切り替えると、前の 会社の 料金の まま 次の 業務が 始まった。
//   紙＝reports/daikome_ryokin_A3a_sadame_v10・A3c_v6・A3d_v5・A3t_acd_v10（2027-01-01）。
//   ★本物を 回す★：tests/helpers/ryokin-sekai.js（js 6本と index.html の 関数を 窓ごとの 箱で 動かす）。
//   期待値は 手で 書いた 数（初めの 1,000m まで 1,300円・3,000m は ＋100円×5＝1,800円）。
//   ★直す 前の 版（eca7ca2d3）で この 紙と ryokin-tsugi-hyou の 56本中 48本が 赤★（残り 8本は 変えない 事を 縛る 物）。
//   ★1つずつ 壊して 赤（70通り中 66）★ 赤に ならない 4つ＝手元だけの 印を 下ろす 所（start・abandon・履歴から・拾う）を
//     1か所だけ 外した 時。二重に 守って いる ためで、拾う＋start／拾う＋履歴から を 一緒に 外すと 赤。
//   ★空きの 総当たり（手元で 1回・前の 版と 並べる）★ 空き 300〜6,000 字 920点＋空き 32,000〜60,000 字 3,372点：減った 物 0。
// ============================================================
const {
  sekai,
  ryoukin,
  imaYomu,
  manpaiNoYoru,
  BS,
  HIKAE,
  KAISHA,
  DS,
  RIREKI,
} = require('../helpers/ryokin-sekai.js');

const hash = (s) => require('crypto').createHash('sha256').update(s).digest('hex').slice(0, 16);
const AKI = 'dk_yohaku';
const r1300 = () => ryoukin(1300);
const r1500 = () => ryoukin(1500);
const r1700 = () => ryoukin(1700);
const disk = (S) => JSON.parse(S.ls.getItem(BS));

// 控え 1300 の 端末で 業務を 始める
async function hajime(hikae, o) {
  const S = sekai();
  S.hikae(hikae === undefined ? r1300() : hikae);
  S.kotae = (o && o.kotae) || { kengai: true };
  const w = S.mado();
  await S.todoku();
  w.hajimeru();
  return { S, w };
}
async function hiraku(S, kotae) {
  if (kotae) S.kotae = kotae;
  const w = S.mado();
  await S.todoku();
  return w;
}
const nochi = { config: ryoukin(1500) };

describe('★A3a 業務の 間は 同じ 料金★', () => {
  it('1件目 1300 → 1500 が 届く → 次・開き直し・続ける・終えて 開き直して 続ける が 全部 1300 → 新しい 業務 1500', async () => {
    const { S, w } = await hajime();
    let m = w;
    const a = [m.bin()];
    await m.toru(r1500());
    a.push(m.bin());
    m = await hiraku(S, nochi); // 便の 間で 開き直し（起動の 取り直しは 1500）
    a.push(m.bin());
    m.owaru();
    m.tsuzukeru();
    a.push(m.bin());
    m.owaru();
    m = await hiraku(S, nochi);
    m.tsuzukeru();
    a.push(m.bin());
    expect(a).toEqual([1300, 1300, 1300, 1300, 1300]);
    m.owaru();
    m.hajimeru();
    expect(m.bin()).toBe(1500);
    expect(S.ayamari).toEqual([]);
  });

  it('代行の 途中で 2回 落ちても 3,000m で 1,800円（1300 の 業務）・次も 1300', async () => {
    const { S, w } = await hajime();
    w.bin();
    await w.toru(r1500());
    w.noru();
    w.hikaeru();
    let m = await hiraku(S, nochi);
    expect(m.M.getState().running).toBe(true);
    expect(m.M.calcFare(3000)).toBe(1800);
    m.hikaeru();
    m = await hiraku(S, nochi);
    expect(m.M.calcFare(3000)).toBe(1800);
    m.oriru();
    expect(m.bin()).toBe(1300);
    expect(S.ayamari).toEqual([]);
  });

  it('終えた 後・終えて 開き直した 後：ryokin() は null・業務の 外の 代行も 新しい 業務も 1500', async () => {
    for (const nao of [false, true]) {
      const { S, w } = await hajime();
      let m = w;
      m.bin();
      await m.toru(r1500());
      m.owaru();
      if (nao) m = await hiraku(S, { kengai: true });
      expect(m.B.ryokin()).toBe(null);
      expect(m.noru()).toBe(1500);
      m.M.stop();
      m.M.reset();
      m.hajimeru();
      expect(m.bin()).toBe(1500);
    }
  });

  it('別の 窓が 業務を 終えた 後に 代行の 途中で 落ちた → 1500 で 戻る（終えた 業務の 料金を 使わない）', async () => {
    const { S, w } = await hajime();
    w.bin();
    w.owaru();
    S.hikae(r1500(), '2027-01-01T09:00:00.000Z');
    w.hikaeru();
    const m = await hiraku(S);
    expect(m.M.calcFare(0)).toBe(1500);
  });

  it('前の 晩を 締めて（メーターの 凍結は 残る）すぐ 始めた 業務は 1500', async () => {
    const { w } = await hajime();
    w.bin();
    await w.toru(r1500());
    w.M.setFareConfig({ base_fare: 9999 }); // 凍結中＝入らない
    expect(w.M.getFareConfig().base_fare).toBe(1300);
    w.B.end();
    w.hajimeru();
    expect(w.bin()).toBe(1500);
  });

  it('業務の 料金の 割増で 決まる（新しい 控えの 物を 混ぜない）・車種は 効かない', async () => {
    const mae = ryoukin(1300, {
      vehiclesEnabled: true,
      vehicles: [{ id: 'v1', name: '大', multiplier: 2, addon: 0, default: true }],
      surcharges: [{ id: 's1', name: '雨', rate: 1.5, active_default: true }],
    });
    const { S, w } = await hajime(mae);
    w.bin();
    await w.toru(r1500());
    const m = await hiraku(S, nochi);
    m.noru();
    expect(m.M.getVehicleType()).toBe(null); // 控えを 読む 所で 外れて いる（2027-01-02）
    expect(Array.from(m.M.getActiveSurcharges())).toEqual(['s1']);
    expect(m.M.calcFare(1000)).toBe(1950); // 1300 × 1.5（車種の 2倍は 掛からない）
    m.oriru();
    m.owaru();
    m.hajimeru();
    m.noru();
    expect(m.M.getVehicleType()).toBe(null);
    expect(m.M.calcFare(1000)).toBe(1500);
  });
});

describe('★A3a 口（メーター・業務・決める 所）★', () => {
  it('ryokinIreru：初期値から 入れ直す（前の 欄を 残さない）・写し・凍結でも 入る・走行中は 何もしない', async () => {
    const { w } = await hajime();
    const c = ryoukin(1500, {
      tiers: [{ from_m: 1000, to_m: null, add_distance_m: 1, add_fare: 1 }],
    });
    expect(w.M.ryokinIreru(c)).toBe(true);
    c.tiers[0].add_fare = 999;
    expect(w.M.getFareConfig().tiers[0].add_fare).toBe(1);
    expect(w.M.ryokinIreru({ base_fare: 1600 })).toBe(true);
    expect(JSON.parse(JSON.stringify(w.M.getFareConfig().tiers))).toEqual([]);
    expect(w.M.getFareConfig().base_fare).toBe(1600);
    w.noru(); // 1300 の 業務
    expect(w.M.ryokinIreru(r1700())).toBe(false);
    expect(w.M.getFareConfig().base_fare).toBe(1300);
    w.oriru();
    expect(w.M.ryokinIreru(r1700())).toBe(true); // 凍結は 残って いる
    expect(w.M.calcFare(0)).toBe(1700);
  });

  it('ryokin() は 写し・ryokinOku は 1回だけ・業務の 外は false・getState に 出ない', async () => {
    const { w } = await hajime();
    const moto = { config: r1300(), totta_at: '2027-01-01T00:00:00Z', updated_by: 'x' };
    expect(w.B.ryokinOku(moto)).toBe(true);
    moto.config.wait.freeMins = 99;
    w.B.ryokin().config.base_fare = 1;
    expect(w.B.ryokin().config.base_fare).toBe(1300);
    expect(w.B.ryokin().config.wait.freeMins).toBe(5);
    expect(w.B.ryokinOku({ config: r1700(), totta_at: 'x' })).toBe(false);
    expect(w.B.ryokin().config.base_fare).toBe(1300);
    expect('ryokin' in w.B.getState()).toBe(false);
    expect(w.B.ryokinNokoru()).toBe(true);
    w.owaru();
    expect(w.B.ryokin()).toBe(null);
    expect(w.B.ryokinNokoru()).toBe(false);
    expect(w.B.ryokinOku(moto)).toBe(false);
    // 1件も 走らずに 終えた 業務（料金が まだ 無い）にも 入らない
    const n = await hajime();
    n.w.owaru();
    expect(n.w.B.ryokinOku({ config: r1300(), totta_at: 't' })).toBe(false);
    expect(n.S.tanmatsu()).toBe(null);
  });
  it('load だけで 料金が 戻る（他の 口を 呼ぶ 前に）', async () => {
    const { S, w } = await hajime();
    w.bin();
    const m = S.mado({ yomanai: true });
    m.B.load();
    expect(m.B.ryokinNokoru()).toBe(true);
  });

  it('使えない 料金（数でない・負・0m ごと）は 業務にも 控えにも 使わない（2つの 判じが 同じ）', async () => {
    const dame = [
      { base_fare: '1300' },
      { base_fare: -1 },
      { base_fare: NaN },
      { base_distance_m: -1 },
      { base_distance_m: null },
      { add_fare: -1 },
      { add_fare: Infinity },
      { add_distance_m: 0 },
      { add_distance_m: 0.5 },
    ];
    const ii = [
      {},
      { base_fare: 0 },
      { base_distance_m: 0 },
      { add_fare: 0 },
      { add_distance_m: 1 },
    ];
    for (const [l, ok] of [
      [dame, false],
      [ii, true],
    ])
      for (const t of l) {
        const { w } = await hajime(null);
        const r = { config: ryoukin(1300, t), totta_at: '2027-01-01T00:00:00Z' };
        expect([JSON.stringify(t), w.B.ryokinOku(r)]).toEqual([JSON.stringify(t), ok]);
        expect([JSON.stringify(t), !!w.F.kimeru(r)]).toEqual([JSON.stringify(t), ok]);
      }
  });

  it('kimeru：業務の 料金 → 控え → 無ければ null。返す 物は 写し', async () => {
    const { w } = await hajime(r1500());
    const g = { config: r1300(), totta_at: 't', updated_by: 'u' };
    const k = w.F.kimeru(g);
    expect(
      JSON.parse(JSON.stringify([k.config.base_fare, k.totta_at, k.updated_by, k.moto]))
    ).toEqual([1300, 't', 'u', 'ryokin']);
    k.config.wait.freeMins = 99;
    expect(g.config.wait.freeMins).toBe(5);
    expect(w.F.kimeru(null).config.base_fare).toBe(1500);
    expect(w.F.kimeru(null).moto).toBe('utsushi');
    const n = await hajime(null);
    expect(n.w.F.kimeru(null)).toBe(null);
  });

  it('送る 物（履歴・日報）に 料金を 入れない', async () => {
    const { S, w } = await hajime();
    w.bin();
    expect('ryokin' in disk(S)).toBe(true);
    expect('ryokin' in w.B.getReport()).toBe(false);
    w.owaru();
    expect(S.ls.getItem(RIREKI)).not.toContain('ryokin');
    expect(S.ls.getItem(RIREKI)).not.toContain('base_fare');
  });
});

describe('★A3a 窓が 2つ★', () => {
  // 窓2 は 業務を 始めた 直後に 開く（料金は まだ 無い）→ 窓1 が 1300 で 走る
  async function futatsu() {
    const { S, w } = await hajime();
    const w2 = await hiraku(S);
    expect(w.bin()).toBe(1300);
    S.hikae(r1500(), '2027-01-01T09:00:00.000Z');
    return { S, w, w2 };
  }
  it('窓2 が 先に 保存しても・終えても・代行しても 1300 の まま', async () => {
    let f = await futatsu();
    f.w2.B.save();
    expect(f.S.tanmatsu()).toBe(1300);
    expect(f.w2.B.ryokinNokoru()).toBe(true);
    f = await futatsu();
    f.w2.owaru();
    expect(f.S.tanmatsu()).toBe(1300);
    const m = await hiraku(f.S);
    m.tsuzukeru();
    expect(m.noru()).toBe(1300);
    f = await futatsu();
    expect(f.w2.bin()).toBe(1300);
    expect(f.S.tanmatsu()).toBe(1300);
  });
  it('ryokin()・ryokinOku・保存の どれから 来ても 先に 端末の 料金を 拾う', async () => {
    let f = await futatsu();
    expect(f.w2.B.ryokin().config.base_fare).toBe(1300);
    f = await futatsu();
    expect(f.w2.B.ryokinOku({ config: r1500(), totta_at: '2027-01-01T09:00:00Z' })).toBe(false);
    expect(f.S.tanmatsu()).toBe(1300);
    f = await futatsu();
    f.w2.B.save();
    expect(f.S.tanmatsu()).toBe(1300);
  });
  it('窓2 が 新しい 業務を 始めた 後、窓1 の 保存に 前の 業務の 料金が 混ざっても 新しい 業務の 料金に ならない', async () => {
    const { S, w } = await hajime();
    w.bin();
    w.owaru();
    S.hikae(r1500(), '2027-01-01T09:00:00.000Z');
    const w2 = await hiraku(S);
    w2.hajimeru();
    expect(w2.bin()).toBe(1500);
    w.B.save(); // 窓1＝前の 業務（1300）の 字で 上書き
    w2.B.save();
    expect(S.tanmatsu()).toBe(1500);
    expect(w2.bin()).toBe(1500);
  });
  it('まだ 取れて いない 1300（mitoru）の 窓1：窓2 を 開いても 1300×4・窓1 の 保存は 端末の 1700 を 残す', async () => {
    const { S, w } = await hajime(null);
    const a = [w.bin()];
    await w.toru(r1700());
    a.push(w.bin());
    expect(S.tanmatsu()).toBe(null);
    await hiraku(S);
    expect(S.tanmatsu()).toBe(1700);
    w.B.save();
    expect(S.tanmatsu()).toBe(1700);
    a.push(w.bin(), w.bin());
    expect(a).toEqual([1300, 1300, 1300, 1300]);
    expect(S.tanmatsu()).toBe(1700);
  });
  it('空きが 無い（semai）の 窓1：空きが 戻って 窓2 を 開いても 1300×4', async () => {
    const { S, w } = await hajime();
    S.T.jougen = S.T.ookisa() + 10000;
    const a = [w.bin()];
    await w.toru(r1700());
    a.push(w.bin());
    expect(S.tanmatsu()).toBe(null);
    S.T.jougen = Infinity;
    await hiraku(S);
    expect(S.tanmatsu()).toBe(1700);
    a.push(w.bin(), w.bin());
    expect(a).toEqual([1300, 1300, 1300, 1300]);
  });
});

describe('★A3a 戻し・前の 版の 業務・転んだ 時★', () => {
  it('代行の 戻しは Business を 読む 前に 端末の 字を 1字も 変えない', async () => {
    const { S, w } = await hajime();
    w.noru();
    w.hikaeru();
    S.hikae(r1500(), '2027-01-01T09:00:00.000Z');
    const mae = S.ls.getItem(BS);
    let chuu = null;
    S.mado({ mae: (m) => (chuu = [S.ls.getItem(BS), m.M.calcFare(0)]) });
    expect(chuu).toEqual([mae, 1300]);
  });

  // 前の 版の 業務＝料金の 欄が 無い・1件 済み・控え 1300
  async function maeNoHan() {
    const { S, w } = await hajime();
    w.bin();
    const s = disk(S);
    delete s.ryokin;
    S.ls.setItem(BS, JSON.stringify(s));
    return S;
  }
  it('前の 版で 始めた 業務（1件・1300）→ 開く → 1500 が 届く → 2件目 1300（便の 直しの load の 後も）', async () => {
    const S = await maeNoHan();
    const m = await hiraku(S, nochi);
    expect(m.F.kimeru(null).config.base_fare).toBe(1500);
    expect(m.noru()).toBe(1300);
    const key = m.oriru().key;
    expect(naosu(m, S, key).ok).toBe(true);
    expect(m.bin()).toBe(1300);
  });
  it('前の 版で 代行の 途中（1件目）に 落ちた → 戻した 代行の 料金を 業務の 料金に する', async () => {
    const { S, w } = await hajime();
    w.noru();
    w.hikaeru();
    const s = disk(S);
    delete s.ryokin;
    S.ls.setItem(BS, JSON.stringify(s));
    const m = await hiraku(S, nochi);
    expect(S.tanmatsu()).toBe(1300);
    m.oriru();
    expect(m.bin()).toBe(1300);
  });
  it('★一度も 取れて いない 端末★：1件目の 途中で 落ちる → 戻した 後に 1700 が 届く → 業務の 間は 全部 1300（控えが 無い・切り替えの 後）', async () => {
    for (const kirikae of [false, true]) {
      const S = sekai();
      S.hikae(kirikae ? r1700() : null, undefined, 'A');
      let w = await hiraku(S, { kengai: true });
      if (kirikae) {
        S.kotae = { reason: 'no_row' };
        await w.LA.activate('B');
        await S.todoku();
      }
      w.hajimeru();
      const x = [w.noru()];
      w.hikaeru();
      w = await hiraku(S, { config: r1700() });
      x.push(w.M.getFareConfig().base_fare);
      expect(w.B.ryokinNokoru()).toBe(false); // 手元だけ（端末には 残さない）
      w.oriru();
      x.push(w.bin(), w.bin());
      expect(x).toEqual([1300, 1300, 1300, 1300]);
      expect(S.tanmatsu()).toBe(null);
    }
  });
  it('まだ 1件も 走って いない 業務・取った 日が 無い 控えの 業務には 付けない', async () => {
    const { S } = await hajime();
    await hiraku(S);
    expect(S.tanmatsu()).toBe(null);
    const T = await maeNoHan();
    T.hikae(r1300(), null);
    const t = await hiraku(T);
    expect(T.tanmatsu()).toBe(null);
    expect(t.B.ryokin()).toBe(null);
    await t.toru(r1700());
    expect(t.bin()).toBe(1700);
  });

  it('読めない 字・口が 無い・投げる → 代行は 始まる・走行の 控えは 残る', async () => {
    const { S, w } = await hajime();
    w.noru();
    w.hikaeru();
    const ok = S.ls.getItem(BS);
    S.ls.setItem(BS, '{こわれ');
    let m = await hiraku(S);
    expect([m.M.getState().running, S.ls.getItem(DS) !== null]).toEqual([true, true]);
    S.ls.setItem(BS, ok);
    m = S.mado({ nashi: ['fare-config-store'] });
    expect([m.M.getState().running, S.ls.getItem(DS) !== null]).toEqual([true, true]);
    const kuchi = [
      'FareConfigStore.kimeru',
      'Meter.ryokinIreru',
      'Business.ryokin',
      'Business.ryokinOku',
    ];
    for (const k of kuchi)
      for (const v of ['undefined', 'function () { throw new Error("x"); }']) {
        const { S: N, w: n } = await hajime();
        n.ue(k + ' = ' + v);
        n.noru();
        // 口が 無い＝古い js が 混ざる 日は 黙って 今まで 通り
        if (v === 'undefined' && k !== 'Business.ryokin') expect([k, ...N.ayamari]).toEqual([k]);
        expect([k, v, n.M.getState().running, n.M.getState().fare_yen]).toEqual([k, v, true, 1300]);
        n.hikaeru();
        n.M.reset();
        n.ue('_ryokinTsukeru()');
        n.ue('checkDrivingRestore()');
        expect([k, n.M.getState().running, n.ctx.localStorage.getItem(DS) !== null]).toEqual([
          k,
          true,
          true,
        ]);
      }
  });
});

// 本物の 便の 直し（値引き 300円）
function naosu(w, S, key) {
  w.ctx.__key = key;
  return w.ue(
    'TripEdit.apply({ tripKey: __key, rideKey: "daikou_history_Fri Jan 01 2027", business: Business, store: localStorage, edit: { discounts: [{ name: "x", amount: 300 }], now: Date.now() } })'
  );
}

describe('★A3a 5 手元だけの 料金（空きが 無い・まだ 取れて いない）★', () => {
  it('便の 直し（業務中の load）の 後も 1300：ふつうの 端末・空きの 無い 端末', async () => {
    for (const manpai of [false, true]) {
      const { S, w } = await hajime();
      if (manpai) S.T.jougen = S.T.ookisa() + 9000;
      w.noru();
      const key = w.oriru().key;
      await w.toru(r1500());
      expect([manpai, naosu(w, S, key).ok]).toEqual([manpai, true]);
      expect(disk(S).fare_total_yen).toBe(1000); // 1300 − 300
      expect(w.bin()).toBe(1300);
      expect(S.tanmatsu()).toBe(manpai ? null : 1300);
    }
  });
  it('まだ 取れて いない 1300：読み直さない→全部 1300／読み直して 1700 が 届く→1300,1700,1700,1700（前の 版と 同じ）', async () => {
    const a = await hajime(null);
    const x = [a.w.bin()];
    await a.w.toru(r1700());
    x.push(a.w.bin(), a.w.bin());
    expect(x).toEqual([1300, 1300, 1300]);
    const b = await hajime(null);
    const y = [b.w.bin()];
    expect(b.w.B.ryokinNokoru()).toBe(false);
    const m = await hiraku(b.S, { config: r1700() });
    y.push(m.bin(), m.bin(), m.bin());
    expect(y).toEqual([1300, 1700, 1700, 1700]);
  });
  it('窓2＋便の 直し：窓1 は 手元の 1300 の まま（端末が 1700 でも）', async () => {
    const { S, w } = await hajime(null);
    w.noru();
    const key = w.oriru().key;
    await w.toru(r1700());
    await hiraku(S);
    expect(S.tanmatsu()).toBe(1700);
    expect(naosu(w, S, key).ok).toBe(true);
    expect([w.bin(), w.bin()]).toEqual([1300, 1300]);
  });
  it('印は 次の 業務で 下りる：1晩目 手元だけ → 2晩目 1500 → 控え 1800 → 開き直し → 1500', async () => {
    for (const kind of ['mitoru', 'semai']) {
      const { S, w } = await hajime(kind === 'mitoru' ? null : undefined);
      if (kind === 'semai') S.T.jougen = S.T.ookisa() + 10000;
      expect(w.bin()).toBe(1300);
      expect(w.B.ryokinNokoru()).toBe(false);
      S.T.jougen = Infinity;
      await w.toru(r1500());
      w.owaru();
      w.hajimeru();
      expect(w.bin()).toBe(1500);
      expect([kind, w.B.ryokinNokoru()]).toEqual([kind, true]);
      await w.toru(ryoukin(1800));
      const m = await hiraku(S);
      expect([kind, m.bin()]).toEqual([kind, 1500]);
    }
  });
  it('印は 捨てた 時・履歴から 戻した 時・端末から 拾った 時・読んだ 時にも 下りる', async () => {
    const yoi = (w, t) => w.B.ryokinOku({ config: r1500(), totta_at: t });
    // 捨てる（abandon）→ 履歴から 戻す 前に 別の 印が 残らない
    let h = await hajime(null);
    yoi(h.w, null);
    expect(h.w.B.ryokinNokoru()).toBe(false);
    h.w.owaru();
    const rep = JSON.parse(h.S.ls.getItem(RIREKI))[0];
    // 履歴から 戻す：端末に 同じ 業務の 料金（窓2 が 書いた 1700）が 在れば 拾って 印は 無し
    const s = disk(h.S);
    s.ryokin = { config: r1700(), totta_at: 't', updated_by: null };
    h.S.ls.setItem(BS, JSON.stringify(s));
    h.w.ctx.__rep = rep;
    h.w.ue('Business.restoreFromHistory(__rep)');
    expect(h.w.B.ryokin().config.base_fare).toBe(1700);
    expect(h.w.B.ryokinNokoru()).toBe(true);
    expect(h.S.tanmatsu()).toBe(1700);
    // 読み直し：窓1（手元だけ）が 別の 業務の 字を 読む → その 業務の 料金・印 無し
    h = await hajime(null);
    yoi(h.w, null);
    const o = disk(h.S);
    o.start_time += 1;
    o.ryokin = { config: r1700(), totta_at: 't', updated_by: null };
    h.S.ls.setItem(BS, JSON.stringify(o));
    h.w.B.load();
    expect([h.w.B.ryokin().config.base_fare, h.w.B.ryokinNokoru()]).toEqual([1700, true]);
  });
  it('保存が 料金つきで 転んだら 料金を 下ろして 書き直し、その 結果を 返す（知らせは 出さない）', async () => {
    const { S, w } = await hajime();
    w.bin();
    let shirase = 0;
    w.B.onHozonShippai(() => shirase++);
    S.T.jougen = S.T.ookisa() - 100; // 料金つきでは 入らない
    expect(w.B.save()).toBe(true);
    expect(S.tanmatsu()).toBe(null);
    expect('ryokin' in disk(S)).toBe(false);
    expect(w.B.ryokinNokoru()).toBe(false);
    expect(w.B.ryokin().config.base_fare).toBe(1300);
    expect(shirase).toBe(0);
    S.T.jougen = 10; // 料金なしでも 入らない＝今まで 通り 知らせる
    expect(w.B.save()).toBe(false);
    expect(shirase).toBe(1);
  });
  it('空きを 確かめる 字は 残らない（確かめた 後・起動）／料金を 持たない 業務では 書かない', async () => {
    const { S, w } = await hajime();
    w.bin();
    w.owaru();
    expect(S.T.kaita.filter((k) => k === AKI).length).toBe(2); // 乗る 時 1回・終える 時 1回
    expect(S.ls.getItem(AKI)).toBe(null);
    S.ls.setItem(AKI, 'x'.repeat(100));
    await hiraku(S);
    expect(S.ls.getItem(AKI)).toBe(null);
    const n = await hajime();
    n.w.owaru();
    expect(n.S.T.kaita.includes(AKI)).toBe(false);
  });
  it('業務の 途中で 空きが 減る：乗る 時に 料金を 端末から 下ろす（手元は 1300 の まま）', async () => {
    const { S, w } = await hajime();
    w.bin();
    expect(S.tanmatsu()).toBe(1300);
    await w.toru(r1500());
    S.T.jougen = S.T.ookisa() + 20000;
    expect(w.noru()).toBe(1300);
    expect(S.tanmatsu()).toBe(null);
  });
  it('終える 前に 空きを 見る：料金を 下ろしてから 履歴を 書く（履歴・事務所へ 届く 便が 前の 版より 減らない）', async () => {
    // mado2＝料金が まだ 無い 時に 開いた 窓2 が 終える（窓1 の 料金が 端末に 在る）
    for (const mado2 of [false, true]) {
      const { S, w } = await hajime();
      const w2 = await hiraku(S);
      for (let i = 0; i < 3; i++) w.bin();
      const s = disk(S);
      delete s.ryokin;
      const ryokinJi = S.ls.getItem(BS).length - JSON.stringify(s).length;
      // 履歴の 1件が ちょうど 入る 空き（前の 版なら 積める）− 料金の 字
      const owaru = mado2 ? w2 : w;
      const hist = JSON.stringify([owaru.B.getReport()]).length + RIREKI.length + 200;
      S.T.jougen = S.T.ookisa() - ryokinJi + hist;
      expect(ryokinJi).toBeGreaterThan(400);
      owaru.owaru();
      expect([mado2, owaru.B.getState().history_pushed]).toEqual([mado2, true]);
      expect(S.todoiteiru()).toBe(mado2 ? 0 : 3);
    }
  });
  it('前の 業務の 手元だけの 印が、窓2 の 決めた 次の 業務の 料金に 移らない', async () => {
    const { S, w } = await hajime(null);
    w.bin(); // 手元だけ
    w.owaru();
    w.hajimeru();
    S.hikae(r1500());
    const w2 = await hiraku(S);
    expect(w2.bin()).toBe(1500);
    expect(w.B.ryokin().config.base_fare).toBe(1500);
    expect(w.B.ryokinNokoru()).toBe(true);
  });
});

describe('★空きの 少ない 端末：便・履歴・走行の 控えが 前の 版より 減らない★', () => {
  // 期待値＝前の 版（eca7ca2d3）を 同じ 場面で 回した 数（2027-01-01）。全部の 点（手元で 1回）は 下の 紙の 範囲
  const MAE_NO_HAN = require('../fixtures/ryokin-manpai-mae-eca7ca2d3.json');
  it('代表の 点：走行の 控え・今日の 履歴・事務所へ 届く 便・端末の 字・料金', async () => {
    expect(MAE_NO_HAN.length).toBeGreaterThanOrEqual(12);
    for (const [o, mae] of MAE_NO_HAN) {
      const r = await manpaiNoYoru(null, o);
      const na = JSON.stringify(o);
      expect(r.ayamari).toEqual([]);
      for (const k of ['ds', 'kyou', 'hoka', 'jimusho'])
        expect([na, k, r[k] >= mae[k]]).toEqual([na, k, true]);
      expect([na, r.tsumeta || !mae.tsumeta]).toEqual([na, true]);
      if (o.yomiNaoshi === undefined) expect([na, ...new Set(r.ryokin)]).toEqual([na, 1300]);
      else expect([na, ...r.ryokin]).toEqual([na, ...mae.ryokin]);
      // 空きが 32KB 無い 端末＝端末の 字は 前の 版と 1字も 違わない
      if (o.aki < 7000) expect([na, hash(r.ji)]).toEqual([na, mae.ji]);
    }
  });
});

describe('★A3d 会社の 切り替え★', () => {
  const kirikae = (w, k) => w.LA.activate(k);
  // 会社 A・1700 の 端末
  async function A() {
    const S = sekai();
    S.hikae(r1700());
    S.kotae = { kengai: true };
    const w = S.mado();
    await S.todoku();
    return { S, w };
  }
  it('A 1700 → B 1500：次の 業務は 1500', async () => {
    const { S, w } = await A();
    S.kotae = { config: r1500() };
    expect(JSON.parse(JSON.stringify(await kirikae(w, 'B')))).toEqual({ ok: true });
    await S.todoku();
    expect(S.okuru.slice(-1)).toEqual(['B']);
    w.hajimeru();
    expect(w.bin()).toBe(1500);
  });
  it('B に 料金が まだ 無い・端末の 古い 設定 1700 → 1300・札に 日付は 出ない', async () => {
    const { S, w } = await A();
    S.ls.setItem('daikou_settings', JSON.stringify({ baseFare: 1700 }));
    S.kotae = { reason: 'no_row' };
    await kirikae(w, 'B');
    await S.todoku();
    for (const m of [w, await hiraku(S)]) {
      m.hajimeru();
      expect(m.noru()).toBe(1300);
      m.M.stop();
      m.M.reset();
      m.owaru();
      expect(m.F.kimeru(null).totta_at).toBe(null);
      expect(m.F.yomuOffline().fuda).toBe('料金表：いつ取ったか分かりません');
    }
  });
  it('切り替えの 後に 届いた A の 答えは どこにも 残さない', async () => {
    const { S, w } = await A();
    let kaesu = null;
    S.machi = (r) => (kaesu = r);
    const p = w.F.torikomu();
    S.machi = null;
    S.kotae = { reason: 'no_row' };
    await kirikae(w, 'B');
    await S.todoku();
    kaesu({ config: r1700() });
    const r = await p;
    expect([r.ok, r.reason]).toEqual([false, 'kaisha']);
    expect(JSON.parse(S.ls.getItem(HIKAE)).config.base_fare).toBe(1300);
    expect(w.F.kimeru(null).config.base_fare).toBe(1300);
    // 会社を はっきり 渡した 時は 見ない（今まで 通り）
    S.kotae = { config: r1500() };
    expect((await w.F.torikomu({ urlToken: 'C' })).ok).toBe(true);
  });
  it('A の 業務の 途中で 切り替え：2件目は 1700・次の 業務は B の 1500', async () => {
    const { S, w } = await A();
    w.hajimeru();
    expect(w.bin()).toBe(1700);
    S.kotae = { config: r1500() };
    await kirikae(w, 'B');
    await S.todoku();
    expect(w.bin()).toBe(1700);
    w.owaru();
    w.hajimeru();
    expect(w.bin()).toBe(1500);
  });
  it('同じ 会社・鍵が 書けない → 控えは 1字も 変わらない・取りに行かない', async () => {
    const { S, w } = await A();
    const mae = S.ls.getItem(HIKAE);
    const n = S.okuru.length;
    await kirikae(w, 'A');
    expect([S.ls.getItem(HIKAE), S.okuru.length]).toEqual([mae, n]);
    S.T.dame = (k) => k === KAISHA;
    await kirikae(w, 'B');
    expect([S.ls.getItem(HIKAE), S.okuru.length, S.ls.getItem(KAISHA)]).toEqual([mae, n, 'A']);
  });
  it('置き場が 無い・投げる → 登録は ok:true', async () => {
    const { w } = await A();
    for (const [i, s] of [
      'FareConfigStore.kaishaKawatta = function () { throw new Error("x"); }',
      'FareConfigStore.kaishaKawatta = undefined; FareConfigStore.torikomu = function () { throw new Error("x"); }',
      'FareConfigStore.torikomu = function () { return Promise.reject(new Error("x")); }',
      'window.FareConfigStore = undefined',
    ].entries()) {
      w.ue(s);
      expect([s, (await kirikae(w, 'B' + i)).ok]).toEqual([s, true]);
    }
  });
  it('★初めての 登録★：控えは そのまま・1回 取りに行く → 1500 → 新しい 業務 1500', async () => {
    const S = sekai();
    S.hikae(r1300(), undefined, null); // 会社の 鍵は 無い
    S.kotae = { kengai: true };
    const w = S.mado();
    await S.todoku();
    expect(S.okuru).toEqual([]);
    const mae = S.ls.getItem(HIKAE);
    let kaesu = null;
    S.machi = (r) => (kaesu = r);
    await kirikae(w, 'B');
    expect(S.ls.getItem(HIKAE)).toBe(mae);
    expect(S.okuru).toEqual(['B']);
    kaesu({ config: r1500() });
    await S.todoku();
    w.hajimeru();
    expect(w.bin()).toBe(1500);
  });
  it('登録の 後の 券の 確かめが 終わらなくても、その 間の 代行は A の 1700 に ならない・鍵と 上書きの 間に 何も 挟まらない', async () => {
    const { S, w } = await A();
    S.kotae = { reason: 'no_row' };
    w.ctx.LicenseV2 = { verifyLicenseTokenEmbedded: () => new Promise(() => {}) };
    S.T.kaita.length = 0;
    // 鍵を 書いた その 次の 隙（microtask）で 控えを 見る
    let sukima = null;
    const moto = S.ls.setItem;
    S.ls.setItem = (k, v) => {
      moto(k, v);
      if (k === KAISHA)
        Promise.resolve().then(() => (sukima = JSON.parse(S.ls.getItem(HIKAE)).config.base_fare));
    };
    kirikae(w, 'B');
    await S.todoku();
    expect(sukima).toBe(1300);
    const i = S.T.kaita.indexOf(KAISHA);
    expect(S.T.kaita[i + 1]).toBe(HIKAE);
    w.hajimeru();
    expect(w.noru()).toBe(1300);
  });
  it('別の 窓が B に 変えた（料金は まだ 無い）→ 窓1 の 次の 業務は 1300（A の 1700 を 覚えて いない）', async () => {
    const { S, w } = await A();
    await w.toru(r1700());
    const w2 = await hiraku(S, { reason: 'no_row' });
    await kirikae(w2, 'B');
    await S.todoku();
    w.hajimeru();
    expect(w.bin()).toBe(1300);
  });
  it('控えが 書けない 端末：1300 → 1500 が 届く → 終える → 次の 業務 1500／A 1700 → B（料金 無し）→ 1300', async () => {
    const { S, w } = await hajime();
    w.bin();
    S.T.dame = (k) => k === HIKAE;
    await w.toru(r1500());
    expect(w.bin()).toBe(1300);
    w.owaru();
    w.hajimeru();
    expect(w.bin()).toBe(1500);
    const a = await A();
    a.w.hajimeru();
    a.S.T.jougen = a.S.T.ookisa() + 3000;
    a.w.bin();
    a.S.kotae = { reason: 'no_row' };
    await kirikae(a.w, 'B');
    await a.S.todoku();
    a.w.bin();
    a.w.owaru();
    a.w.hajimeru();
    expect(a.w.bin()).toBe(1300);
  });
  it('空きの 無い 端末：1500 が 届く → 終える → 閉じる → 圏外で 開く → 1500／ふつうの 端末も 1500', async () => {
    for (const manpai of [true, false]) {
      const { S, w } = await hajime();
      if (manpai) S.T.jougen = S.T.ookisa() + 9000;
      w.bin();
      await w.toru(r1500());
      w.owaru();
      const m = await hiraku(S, { kengai: true });
      m.hajimeru();
      expect([manpai, m.bin()]).toEqual([manpai, 1500]);
    }
  });
  it('手元と 端末：端末が 新しければ 端末・同じ 日時は 手元・取った 日が 無い 物は 一番 古い', async () => {
    const { S, w } = await A();
    await w.toru(r1500()); // 手元 1500（取った＝試験の 今）
    const ima = JSON.parse(S.ls.getItem(HIKAE)).totta_at;
    const oku = (t) => S.hikae(r1300(), t);
    oku(ima);
    expect(w.F.kimeru(null).config.base_fare).toBe(1500);
    oku(new Date(Date.parse(ima) + 1000).toISOString());
    expect(w.F.kimeru(null).config.base_fare).toBe(1300);
    oku(null);
    expect(w.F.kimeru(null).config.base_fare).toBe(1500);
  });
});

describe('★数える（決める 口・書く 口が 増えて いない）★', () => {
  const H = imaYomu('index.html');
  const kazu = (s, re) => (s.match(re) || []).length;
  it('決める 口・Meter.start・会社の 鍵・控えの 書き手', () => {
    expect(kazu(H, /FareConfigStore\.kimeru\(/g)).toBe(2); // 代行の 前・前の 版の 業務
    expect(kazu(H, /^\s*Meter\.start\(\);/gm)).toBe(2);
    expect(kazu(H, /Meter\.ryokinIreru\(/g)).toBe(1);
    expect(kazu(H, /Business\.ryokinOku\(/g)).toBe(2);
    expect(kazu(imaYomu('js/license-activate.js'), /_set\(K_COMPANY,/g)).toBe(1);
    const st = imaYomu('js/fare-config-store.js');
    expect(kazu(st, /setItem\(/g)).toBe(1);
    expect(kazu(st, /_nokosu\(/g)).toBe(3); // 作り 1・取れた 時・会社が 変わった 時
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '..', '..', 'js');
    const kaku = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.js'))
      .filter((f) => {
        const s = fs.readFileSync(path.join(dir, f), 'utf8');
        return /(setItem|_set)\(\s*(K_COMPANY|'dk_license_company'|'dk_fare_config_cache')/.test(s);
      });
    expect(kaku).toEqual(['license-activate.js']);
  });
  it('診断の 写しに 料金を 変えた 人を 出さない', () => {
    const s = imaYomu('shindan.html');
    const i = s.indexOf("const st = j('daikou_business_state');");
    const j = s.indexOf("const tS = document.getElementById('tState');");
    const st = {
      current_trip: { a: 1, end_press: { lat: 1 } },
      ryokin: { config: {}, updated_by: 'a@b' },
    };
    const dump = {};
    new Function('j', 'dump', s.slice(i, j))(() => st, dump);
    const ji = JSON.stringify(dump);
    expect(ji).not.toContain('a@b');
    expect(ji).not.toContain('end_press');
    expect(ji).toContain('"ryokin"');
  });
});
