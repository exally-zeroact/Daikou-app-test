'use strict';
// ============================================================
// ★開きっぱなしの 端末の 控え（料金表）を 新しくし続ける（料金表 A3b）★ 2027-01-01
//   前は 取りに行くのが 起動と 料金設定の 画面だけ＝開いた ままの 端末は 何日も 前の 料金の まま。
//   中身も 見ず、{}・[] は 既定の 1,300円、字の "1500" も そのまま 控えに 入った。
//   紙＝reports/daikome_ryokin_A3b_sadame_v10・A3t_b_v10（2027-01-01）。
//   ★本物を 回す★：tests/helpers/ryokin-sekai.js（js 6本と index.html の 関数）。時計は 場面が 進めた 時だけ 進む。
//   ★直す 前の 版（df378f68d）で 47本中 41本が 赤★（残り 6本は 変えない 事を 縛る 物）。
//   ★わざと壊して 赤（28通り中 28）★ visible・online・5分・中身の検べ・60秒・番号の比べ・印の外し・10秒・
//     止める合図・同時1本・会社の比べ・休む（走行中・便の数・1件目の前）・業務開始／終了／前の日の締め・見張り・事務所の字 ほか。
//   期待値は 手で 書いた 数。画面の 本物（5分・裏から 戻る・圏外から 戻る）は tests/e2e/ryokin-torinaosu.spec.js。
// ============================================================
const { sekai, ryoukin, imaYomu, tori, BS, HIKAE, KAISHA } = require('../helpers/ryokin-sekai.js');

const r1300 = () => ryoukin(1300);
const r1500 = () => ryoukin(1500);
const FUN = 60000;
const MA = { ma: true }; // 60秒 空ける 口
const hikaeNo = (S) => JSON.parse(S.ls.getItem(HIKAE)).config.base_fare;
const tsugi = (w) => w.F.kimeru(null).config.base_fare;

// 控え 1300（hikae で 変える）・圏外で 開いた 端末。1分 経って いる
async function hiraita(hikae) {
  const S = sekai();
  S.hikae(hikae === undefined ? r1300() : hikae);
  S.kotae = { kengai: true };
  const w = S.mado();
  await S.todoku();
  S.tokei.susumu(FUN);
  S.okuru.length = 0;
  return { S, w };
}
// 答えを 手で 返す 通信。返す 物の 並び
function tomeru(S) {
  const l = [];
  S.machi = (r) => l.push(r);
  return l;
}
const nashi = (k) => {
  const c = r1500();
  delete c[k];
  return c;
};

describe('★A3b 控えに 入れる 前に 中身を 見る★', () => {
  const DAME = {
    '{}': {},
    '[]': [],
    字: 'abc',
    空の字: '',
    数: 1500,
    零: 0,
    '基本 "1500"': ryoukin('1500'),
    '加算距離 0': Object.assign(r1500(), { add_distance_m: 0 }),
    '加算距離 0.5': Object.assign(r1500(), { add_distance_m: 0.5 }),
    '基本 負': ryoukin(-1),
    '加算 負': Object.assign(r1500(), { add_fare: -100 }),
    '基本距離 負': Object.assign(r1500(), { base_distance_m: -1 }),
    '基本 null': ryoukin(null),
    'base_fare が 無い': nashi('base_fare'),
    'base_distance_m が 無い': nashi('base_distance_m'),
    'add_distance_m が 無い': nashi('add_distance_m'),
    'add_fare が 無い': nashi('add_fare'),
  };
  for (const [na, nama] of Object.entries(DAME))
    it(na + ' → 控えは 1字も 変わらず ok:false・次の 代行は 前の 料金', async () => {
      const { S, w } = await hiraita(ryoukin(1700));
      const mae = S.ls.getItem(HIKAE);
      S.kotae = { nama };
      const r = await w.F.torikomu();
      expect([r.ok, r.reason]).toEqual([false, 'katachi']);
      expect(S.ls.getItem(HIKAE)).toBe(mae);
      expect(tsugi(w)).toBe(1700);
      expect(S.chuui.length).toBe(1);
    });
  it('基本 0円・鍵 4つだけ の 料金は 通る', async () => {
    const { S, w } = await hiraita();
    S.kotae = {
      nama: { base_fare: 0, base_distance_m: 0, add_distance_m: 1, add_fare: 0 },
    };
    expect((await w.F.torikomu()).ok).toBe(true);
    expect(hikaeNo(S)).toBe(0);
    expect(tsugi(w)).toBe(0);
    expect(S.chuui).toEqual([]);
  });
  it('会社の 行が 無い（null）→ 今の まま（no_row・控えは 同じ）', async () => {
    const { S, w } = await hiraita();
    const mae = S.ls.getItem(HIKAE);
    S.kotae = { nama: null };
    const r = await w.F.torikomu();
    expect([r.ok, r.reason, S.ls.getItem(HIKAE), S.chuui.length]).toEqual([
      false,
      'no_row',
      mae,
      0,
    ]);
  });
});

describe('★A3b 10秒で 切る・遅れて 届いた 答えは 入れない★', () => {
  it('10秒 答えが 無い → ok:false・通信を 止める 合図が 出る', async () => {
    const { S, w } = await hiraita();
    tomeru(S);
    S.shingou.length = 0;
    const p = w.F.torikomu();
    expect(S.shingou[0].aborted).toBe(false);
    S.naru(10000);
    expect((await p).ok).toBe(false);
    expect(S.shingou[0].aborted).toBe(true);
    expect(hikaeNo(S)).toBe(1300);
  });
  it('答えの 頭だけ 届いて 本文が 来ない → 10秒で ok:false', async () => {
    const { S, w } = await hiraita();
    w.ctx.fetch = () => Promise.resolve({ ok: true, json: () => new Promise(() => {}) });
    let r = null;
    w.F.torikomu().then((x) => (r = x));
    await S.todoku();
    expect(r).toBe(null);
    S.naru(10000);
    await S.todoku();
    expect(r && r.ok).toBe(false);
  });
  it('答えが 届いたら 時計は 残らない', async () => {
    const { S, w } = await hiraita();
    S.kotae = { config: r1500() };
    expect((await w.F.torikomu()).ok).toBe(true);
    expect([...S.jikan.values()].filter((x) => x.ms === 10000)).toEqual([]);
  });
  for (const kiku of [true, false])
    it(
      '1本目（1300）が 詰まる → 時間切れ → 2本目 1500 → 1本目が 遅れて 届く → 1500（止める 合図が 効く＝' +
        kiku +
        '）',
      async () => {
        const { S, w } = await hiraita(ryoukin(1700));
        S.abortKiku = kiku;
        const l = tomeru(S);
        const p1 = w.F.torikomu();
        S.naru(10000);
        expect((await p1).ok).toBe(false);
        const p2 = w.F.torikomu();
        l[1]({ config: r1500() });
        expect((await p2).ok).toBe(true);
        l[0]({ config: r1300() });
        await S.todoku();
        expect([hikaeNo(S), tsugi(w)]).toEqual([1500, 1500]);
      }
    );
  it('時間切れの 後に 届いた 答えは、次の 通信が 無くても 控えにも 手元にも 入らない', async () => {
    const { S, w } = await hiraita(ryoukin(1700));
    S.abortKiku = false;
    const l = tomeru(S);
    const p = w.F.torikomu();
    S.naru(10000);
    await p;
    l[0]({ config: r1500() });
    await S.todoku();
    expect([hikaeNo(S), tsugi(w)]).toEqual([1700, 1700]);
  });
  it('2本が 重なる：後から 始めた 1500 が 先に 届き、前の 1300 が 後に 届く → 1500', async () => {
    const { S, w } = await hiraita(ryoukin(1700));
    const l = tomeru(S);
    const p1 = w.F.torikomu();
    const p2 = w.F.torikomu();
    l[1]({ config: r1500() });
    expect((await p2).ok).toBe(true);
    l[0]({ config: r1300() });
    expect((await p1).ok).toBe(false);
    expect([hikaeNo(S), tsugi(w)]).toEqual([1500, 1500]);
  });
});

describe('★A3b 取り直しの 口 ryokinTorinaosu★', () => {
  it('失敗の 次の 回で 入る', async () => {
    const { S, w } = await hiraita();
    expect((await w.F.ryokinTorinaosu(MA)).ok).toBe(false);
    S.tokei.susumu(FUN);
    S.kotae = { config: r1500() };
    expect((await w.F.ryokinTorinaosu(MA)).ok).toBe(true);
    expect(tsugi(w)).toBe(1500);
  });
  it('60秒の 中は 1本・60秒で 次・空けない 口（起動・業務開始・料金表）は 取る・端末の 時計が 戻っても 止まらない', async () => {
    const { S, w } = await hiraita();
    S.kotae = { config: r1500() };
    const n = async (o) => (await w.F.ryokinTorinaosu(o), S.okuru.length);
    expect(await n(MA)).toBe(1);
    S.tokei.susumu(59999);
    expect(await n(MA)).toBe(1);
    S.tokei.susumu(1);
    expect(await n(MA)).toBe(2);
    expect(await n()).toBe(3);
    S.tokei.susumu(-3600000);
    expect(await n(MA)).toBe(4);
  });
  it('同時は 1本・両方に 同じ 答え・終わったら 次が 取れる', async () => {
    const { S, w } = await hiraita();
    const l = tomeru(S);
    const p = [w.F.ryokinTorinaosu(), w.F.ryokinTorinaosu(MA)];
    expect(S.okuru.length).toBe(1);
    l[0]({ config: r1500() });
    expect((await Promise.all(p)).map((r) => [r.ok, r.config.base_fare])).toEqual([
      [true, 1500],
      [true, 1500],
    ]);
    w.F.ryokinTorinaosu();
    expect(S.okuru.length).toBe(2);
  });
  it('★会社が 変わったら 待たずに 新しく 取る★ 前の 会社の 答えは 入らない', async () => {
    const { S, w } = await hiraita();
    const l = tomeru(S);
    const p1 = w.F.ryokinTorinaosu();
    S.ls.setItem(KAISHA, 'B');
    const p2 = w.F.ryokinTorinaosu();
    expect(S.okuru).toEqual(['A', 'B']);
    l[1]({ config: r1500() });
    expect((await p2).ok).toBe(true);
    l[0]({ config: ryoukin(1700) });
    expect((await p1).ok).toBe(false);
    expect([hikaeNo(S), tsugi(w)]).toEqual([1500, 1500]);
  });
  it('時間切れの 後も 次が 取れる', async () => {
    const { S, w } = await hiraita();
    S.abortKiku = false;
    const l = tomeru(S);
    const p = w.F.ryokinTorinaosu();
    S.naru(10000);
    expect((await p).ok).toBe(false);
    const p2 = w.F.ryokinTorinaosu();
    expect(S.okuru.length).toBe(2);
    l[1]({ config: r1500() });
    expect((await p2).ok).toBe(true);
    expect(tsugi(w)).toBe(1500);
  });
  it('裏で 時計ごと 止まって いた 通信（10秒 過ぎ）は 待たずに 新しく 取る', async () => {
    const { S, w } = await hiraita();
    S.abortKiku = false;
    const l = tomeru(S);
    w.F.ryokinTorinaosu();
    S.tokei.susumu(FUN);
    const p2 = w.F.ryokinTorinaosu(MA);
    expect(S.okuru.length).toBe(2);
    [...S.jikan.values()].find((x) => x.ms === 10000).f(); // 古い 方の 時計だけ 鳴る
    await S.todoku();
    // 古い 方が 終わっても 新しい 方の 印は 外れない
    const p3 = w.F.ryokinTorinaosu();
    expect(S.okuru.length).toBe(2);
    expect(p3 === p2).toBe(true);
    l[0]({ config: r1500() });
    await S.todoku();
    expect(hikaeNo(S)).toBe(1300);
  });
});

describe('★A3b 呼ぶ 時★', () => {
  const DEKIGOTO = ['visibilitychange', 'online', 'kankaku300000'];
  for (const na of DEKIGOTO)
    it(
      na + '：開いた まま 1300 → 1500 → 次の 代行 1,500円・60秒の 中は もう 取らない',
      async () => {
        const { S, w } = await hiraita();
        S.kotae = { config: r1500() };
        w.okoru(na);
        w.okoru(na);
        await S.todoku();
        w.okoru(na);
        expect(S.okuru.length).toBe(1);
        w.hajimeru();
        expect(w.bin()).toBe(1500);
        expect(S.ayamari).toEqual([]);
      }
    );
  it('見えて いない 間：裏に 回った 時・5分は 取らない', async () => {
    const { S, w } = await hiraita();
    w.mieru(false);
    w.okoru('visibilitychange');
    w.okoru('kankaku300000');
    expect(S.okuru.length).toBe(0);
  });
  it('業務の 1件目の 後に 1500 が 届く → 2件目 1,300円・終えて 次の 業務 1,500円', async () => {
    const { S, w } = await hiraita();
    w.hajimeru();
    expect(w.bin()).toBe(1300);
    S.tokei.susumu(FUN);
    S.kotae = { config: r1500() };
    w.okoru('kankaku300000');
    await S.todoku();
    expect(hikaeNo(S)).toBe(1300); // 代行 1本以上の 業務の 間は 動かさない（A3b v11）
    expect(w.bin()).toBe(1300);
    w.oshiteOwaru(); // ここで 取る
    await S.todoku();
    w.hajimeru();
    expect(w.bin()).toBe(1500);
  });
  it('［業務開始］：60秒の 中でも 1本・待たない・返事の 後の 1件目は 1,500円', async () => {
    const { S, w } = await hiraita();
    await w.F.torikomu();
    S.tokei.susumu(-FUN + 1000); // ［業務開始］の 1分を 引く＝1秒後に 押す
    S.okuru.length = 0;
    const l = tomeru(S);
    w.oshiteHajimeru();
    expect([w.B.getState().active, w.ctx.appState, S.okuru.length]).toEqual([true, 'idle', 1]);
    l[0]({ config: r1500() });
    await S.todoku();
    expect(w.bin()).toBe(1500);
  });
  it('取り直しの 口が 転んでも 起動・業務開始・業務終了は 止まらない', async () => {
    const { S, w } = await hiraita();
    w.ue('FareConfigStore.ryokinTorinaosu = function () { throw new Error("x"); }');
    w.oshiteHajimeru();
    expect([w.B.getState().active, w.ctx.appState]).toEqual([true, 'idle']);
    w.okoru('online');
    w.oshiteOwaru();
    expect([w.B.getState().active, w.ctx.appState]).toEqual([false, 'businessReport']);
    expect(S.okuru.length).toBe(0);
  });
  it('古い js が 混ざる 日（取り直しの 口が 無い）：起動は 今まで 通り 取る・他は 取らない', async () => {
    const { S, w } = await hiraita();
    w.ue('FareConfigStore.ryokinTorinaosu = undefined');
    w.ue('loadSettings()');
    expect(S.okuru.length).toBe(1);
    S.tokei.susumu(FUN);
    DEKIGOTO.forEach((na) => w.okoru(na));
    w.oshiteHajimeru();
    expect([S.okuru.length, w.B.getState().active, S.ayamari]).toEqual([1, true, []]);
  });
});

describe('★A3b 料金を 端末に 残せて いない 業務では 休む（落ちた 後の 復元を 今の まま）★', () => {
  const MITTSU = ['visibilitychange', 'online', 'kankaku300000'];
  const zenbu = (S, w) =>
    MITTSU.forEach((na) => {
      S.tokei.susumu(5 * FUN);
      w.okoru(na);
    });
  // 空き無し／まだ 取れて いない（既定の 1,300円で 走った）
  const DEKI = {
    空き無し: async () => {
      const x = await hiraita();
      x.w.hajimeru();
      x.S.T.jougen = x.S.T.ookisa() + 9000;
      return x;
    },
    未取得: async () => {
      const x = await hiraita(null);
      x.w.hajimeru();
      return x;
    },
  };
  for (const [na, tsukuru] of Object.entries(DEKI)) {
    it(
      na +
        '：代行中・支払の 画面・便の 間は 取らない → 落ちて 戻しても 1,300円・業務終了で 1回 取る',
      async () => {
        const { S, w } = await tsukuru();
        S.kotae = { config: r1500() };
        expect(w.noru()).toBe(1300);
        expect(w.B.ryokinNokoru()).toBe(false);
        zenbu(S, w);
        w.ctx.appState = 'fare'; // 支払の 画面（メーターは 動いた まま）
        zenbu(S, w);
        await S.todoku();
        expect(S.okuru.length).toBe(0);
        w.hikaeru();
        S.kotae = { kengai: true };
        const m = S.mado(); // 落ちた
        await S.todoku();
        expect(m.M.getState().running).toBe(true);
        expect(m.M.calcFare(0)).toBe(1300);

        w.oriru();
        S.okuru.length = 0;
        S.kotae = { config: r1500() };
        zenbu(S, w);
        await S.todoku();
        expect(S.okuru.length).toBe(0);
        w.oshiteOwaru();
        await S.todoku();
        expect(S.okuru.length).toBe(1);
        w.hajimeru();
        expect(w.noru()).toBe(1500);
      }
    );
  }
  it('未取得でも 1件目の 前は 取る → 1件目 1,500円', async () => {
    const { S, w } = await DEKI['未取得']();
    S.kotae = { config: r1500() };
    w.okoru('online');
    await S.todoku();
    expect(w.bin()).toBe(1500);
  });
  it('★残せて いる 業務でも 取らない★ 代行中・便の 間 → 2件目で 空きが 無くなって 落ちても 1,300円・終えて 1,500円', async () => {
    for (const na of MITTSU) {
      const { S, w } = await hiraita();
      w.hajimeru();
      w.bin();
      expect(w.B.ryokinNokoru()).toBe(true);
      S.tokei.susumu(5 * FUN);
      S.kotae = { config: r1500() };
      w.okoru(na); // 便の 間
      await S.todoku();
      S.T.jougen = S.T.ookisa() + 9000; // 空きが 足りなく なる＝料金が 端末から 下りる
      expect([na, w.noru(), w.B.ryokinNokoru()]).toEqual([na, 1300, false]);
      S.tokei.susumu(5 * FUN);
      w.okoru(na); // 代行中
      await S.todoku();
      expect([na, S.okuru.length, hikaeNo(S)]).toEqual([na, 0, 1300]);
      w.hikaeru();
      S.kotae = { kengai: true };
      const m = S.mado(); // 落ちて 圏外で 開いた
      await S.todoku();
      expect([na, m.M.getState().running, m.M.calcFare(0)]).toEqual([na, true, 1300]);
      m.oriru();
      S.kotae = { config: r1500() };
      S.tokei.susumu(FUN);
      m.oshiteOwaru();
      await S.todoku();
      expect([na, hikaeNo(S)]).toEqual([na, 1500]);
    }
  });
  it('★業務の 記録が 消えて 走行だけ 残った 時も 取らない★ もう 一度 落ちても 1,300円', async () => {
    for (const na of MITTSU) {
      const { S, w } = await hiraita();
      w.hajimeru();
      w.noru();
      w.hikaeru();
      S.ls.removeItem(BS);
      S.kotae = { kengai: true };
      const m = S.mado();
      await S.todoku();
      expect([m.B.getState().active, m.M.getState().running]).toEqual([false, true]);
      S.tokei.susumu(5 * FUN);
      S.kotae = { config: r1500() };
      m.okoru(na);
      await S.todoku();
      m.hikaeru();
      S.kotae = { kengai: true };
      const m2 = S.mado();
      await S.todoku();
      expect([na, hikaeNo(S), m2.M.calcFare(0)]).toEqual([na, 1300, 1300]);
    }
  });
  it('★［業務開始］の 返事が 代行の 後に 届く★ 控えは 1,300円の まま・60秒の 中に 終えても 取り直す', async () => {
    const { S, w } = await hiraita();
    const tome = tomeru(S);
    const hajime = S.tokei.Hi.now();
    w.ue('navigator.standalone = true; onBusinessStart()');
    expect(tome.length).toBe(1);
    expect(w.noru()).toBe(1300);
    tome[0]({ config: r1500() });
    await S.todoku();
    expect([hikaeNo(S), w.M.calcFare(0)]).toEqual([1300, 1300]);
    w.oriru();
    S.tokei.susumu(hajime + 30 * 1000 - S.tokei.Hi.now()); // 通信を 始めてから 30秒
    S.machi = null;
    S.kotae = { config: r1500() };
    w.oshiteOwaru();
    await S.todoku();
    expect([S.okuru.length, hikaeNo(S)]).toEqual([2, 1500]);
  });
  it('★5分の 返事を 待つ 間に 代行が 始まる★ 控えを 動かさない', async () => {
    const { S, w } = await hiraita();
    w.hajimeru();
    const tome = tomeru(S);
    w.okoru(MITTSU[0]);
    expect(tome.length).toBe(1);
    expect(w.noru()).toBe(1300);
    tome[0]({ config: r1500() });
    await S.todoku();
    expect(hikaeNo(S)).toBe(1300);
  });
  it('★会社の 登録の 直ぐ 後に ［業務開始］★ 通信は 1本・その 返事が 1件目に 効く', async () => {
    const { S, w } = await hiraita();
    const tome = tomeru(S);
    w.LA.activate('B');
    await S.todoku();
    await S.todoku();
    w.ue('navigator.standalone = true; onBusinessStart()');
    expect(S.okuru).toEqual(['B']);
    tome[0]({ config: r1500() });
    await S.todoku();
    expect(w.noru()).toBe(1500);
  });
  it('前の 日の 業務を 締めた 時も 1回 取る', async () => {
    const { S, w } = await DEKI['未取得']();
    w.bin();
    S.tokei.susumu(FUN);
    S.kotae = { config: r1500() };
    w.maeNoHiWoShimeru();
    await S.todoku();
    expect([w.B.getState().active, S.okuru.length, tsugi(w)]).toEqual([false, 1, 1500]);
  });
});

describe('★A3b 置き場と 字★', () => {
  const H = imaYomu('index.html');
  const kazu = (s, re) => (s.match(re) || []).length;
  it('見張りは 1回だけ 付ける・起動と 料金設定の 画面は 取り直しの 口を 通る', () => {
    expect(kazu(H, /^\s+_ryokinMihari\(\);/gm)).toBe(1);
    expect(kazu(H, /\(_ryokinToru\(\) \|\| FareConfigStore\.torikomu\(\)\)\.then\(/g)).toBe(2);
    expect(kazu(H, /FareConfigStore\.torikomu\(/g)).toBe(2);
    expect(
      kazu(tori(H, 'loadSettings'), /if \(r && r\.ok\) Meter\.setFareConfig\(r\.config\);/g)
    ).toBe(1);
  });
  it('事務所の 画面に 動きと 違う 古い 説明が 残って いない', () => {
    const s = imaYomu('ryokinhyou.html')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ');
    expect(s).not.toContain('次に 通信できた 端末から');
    expect(s).not.toContain('走行中は 料金表を 止めています');
  });
});
