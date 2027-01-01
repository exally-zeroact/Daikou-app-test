'use strict';
// ============================================================
// ★メーターの 料金表は「次の 代行で 使う 料金」を 見せる（料金表 A3c）★ 2027-01-01
//   前は 取れた 新しい 料金を 試算にだけ 入れ、表は メーターの 値で 描いた＝同じ 画面で 1,300円と 1,500円が 出た。
//   ★本物を 回す★：index.html の 料金設定の 塊（_fare_load）を そのまま 動かす。画面は 最小の 偽物。
//   表＝「最初の 料金」の 行・距離の 表の 1行目／試算＝試算の 表の 1行目。
// ============================================================
const { sekai, ryoukin, imaYomu, BS } = require('../helpers/ryokin-sekai.js');

const H = imaYomu('index.html');
const KATAMARI = (() => {
  const i = H.indexOf('(function () {\n        const COLOR_PRESETS');
  const j = H.indexOf('\n      })();', i);
  if (i < 0 || j < 0) throw new Error('料金設定の 塊が 見つからない');
  return H.slice(i, j + '\n      })();'.length);
})();

function gamen(w) {
  const mk = () => {
    let ji = '';
    let html = '';
    const e = {
      ko: [],
      style: {},
      dataset: {},
      value: '',
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      appendChild: (k) => e.ko.push(k),
      addEventListener() {},
      querySelectorAll: () => [],
      querySelector: (s) => (e.sagashi[s] = e.sagashi[s] || mk()),
      sagashi: {},
      get textContent() {
        return ji || html.replace(/<[^>]*>/g, ' ') || e.ko.map((k) => k.textContent).join(' ');
      },
      set textContent(v) {
        ji = String(v);
      },
      get innerHTML() {
        return html;
      },
      set innerHTML(v) {
        html = String(v);
        e.ko.length = 0;
        ji = '';
      },
    };
    return e;
  };
  const el = Object.create(null);
  // ［確認］の 札（試算）＝押すと updatePreview が 走る
  const shisan = mk();
  shisan.dataset.tab = 'preview';
  shisan.addEventListener = (_, f) => (shisan.osu = f);
  w.ctx.document = {
    getElementById: (id) => (el[id] = el[id] || mk()),
    createElement: mk,
    querySelectorAll: (s) => (s === '#overlayFare .tab-btn' ? [shisan] : []),
    querySelector: () => null,
    documentElement: { style: {} },
  };
  w.ue(KATAMARI);
  const en = (s) =>
    Number((s.match(/([0-9][0-9,]*)円/) || s.match(/¥([0-9][0-9,]*)/))[1].replace(/,/g, ''));
  return {
    el,
    hiraku: () => w.ue('_fare_load()'),
    // [表・距離の 表・試算]
    gaku: () => {
      shisan.osu();
      return [
        en(el._fare_yomu.ko[0].textContent),
        en(el._fare_kmhyou.ko[0].textContent),
        en(el._fare_previewTbody.ko[0].textContent),
      ];
    },
    fuda: () => el._fare_itsuno.textContent,
    iro: () => el._fare_itsuno.style.background,
  };
}
const NITTEI = '2026-12-31T10:00:00.000Z'; // 控え（日本時間 12/31 19:00）
async function hajime(hikae, totta) {
  const S = sekai();
  S.hikae(hikae === undefined ? ryoukin(1300) : hikae, totta || NITTEI);
  S.kotae = { kengai: true };
  const w = S.mado();
  await S.todoku();
  return { S, w, g: gamen(w) };
}
const fudaNo = (w, t) => w.F.fudaMoji({ totta_at: t });

describe('★A3c 表も 試算も 次の 代行の 料金★', () => {
  it('業務の 外：1300 の 端末で 1500 を 取る → 表も 試算も 1,500円', async () => {
    const { S, g } = await hajime();
    S.kotae = { config: ryoukin(1500) };
    g.hiraku();
    expect(g.gaku()).toEqual([1300, 1300, 1300]);
    await S.todoku();
    expect(g.gaku()).toEqual([1500, 1500, 1500]);
    expect(S.ayamari).toEqual([]);
  });
  it('1件目 1300 の 後に 1500 を 取る → どちらも 1,300円・札は 1300 を 取った 日', async () => {
    const { S, w, g } = await hajime();
    w.hajimeru();
    w.bin();
    S.tokei.susumu(3 * 86400000);
    S.kotae = { config: ryoukin(1500) };
    g.hiraku();
    await S.todoku();
    expect(g.gaku()).toEqual([1300, 1300, 1300]);
    expect(g.fuda()).toBe(fudaNo(w, NITTEI));
    expect(g.fuda()).not.toBe(fudaNo(w, w.F.yomuOffline().totta_at));
  });
  it('代行中に 開く・取れる → 1,300円の まま・メーターも 変わらない・札は 業務の 料金の 日', async () => {
    const { S, w, g } = await hajime();
    w.hajimeru();
    w.noru();
    S.tokei.susumu(3 * 86400000);
    S.kotae = { config: ryoukin(1500) };
    g.hiraku();
    await S.todoku();
    expect(g.gaku()).toEqual([1300, 1300, 1300]);
    expect(w.M.calcFare(3000)).toBe(1800);
    expect(g.fuda()).toBe(fudaNo(w, NITTEI));
  });
  it('開いても 業務の 字は 1字も 変わらない（1件目の 前＝料金を 決めない・後）', async () => {
    const { S, w, g } = await hajime();
    w.hajimeru();
    for (const ato of [false, true]) {
      if (ato) w.bin();
      const mae = S.ls.getItem(BS);
      S.kotae = { config: ryoukin(1300) };
      g.hiraku();
      await S.todoku();
      expect([ato, S.ls.getItem(BS) === mae]).toEqual([ato, true]);
      expect([ato, !!w.B.ryokin()]).toEqual([ato, ato]);
    }
  });
  it('画面の 写しを 書き換えても メーターの 料金は 同じ', async () => {
    const { w, g } = await hajime(
      ryoukin(1300, {
        surcharges: [{ id: 's1', name: '雨', rate: 1.5, active_default: true }],
      })
    );
    g.hiraku();
    const mae = JSON.stringify(w.M.getFareConfig());
    const card = g.el._fare_surchargesList.ko[0];
    card.sagashi['.btn-del'].onclick(); // 割増を 消す
    w.ue('_fare_addSurcharge()');
    expect(JSON.stringify(w.M.getFareConfig())).toBe(mae);
  });
  it('業務の 料金に 車種が 直に 在っても 札に「車種」が 出ない・額は 素の 1,300円（SHASHU・2027-01-02）', async () => {
    const { S, w } = await hajime();
    w.hajimeru();
    w.bin();
    const b = JSON.parse(S.ls.getItem(BS));
    b.ryokin.config.vehiclesEnabled = true;
    b.ryokin.config.vehicles = [{ id: 'v1', name: '大', multiplier: 2, addon: 500, default: true }];
    S.ls.setItem(BS, JSON.stringify(b));
    const m = S.mado();
    await S.todoku();
    m.noru();
    const g = gamen(m);
    g.hiraku();
    expect(m.M.getFareConfig().vehiclesEnabled).toBe(true); // 空振りで ない
    expect(g.gaku()).toEqual([1300, 1300, 1300]);
    expect(g.el._fare_yomu.textContent).toContain('最初の 料金');
    expect(g.el._fare_yomu.textContent).not.toContain('車種');
    expect(S.ayamari).toEqual([]);
  });
  it('控えが 無い → 今まで 通り（メーターの 1,300円・「読めていません」・注意の 色）', async () => {
    const { S, g } = await hajime(null);
    g.hiraku();
    await S.todoku();
    expect(g.gaku()).toEqual([1300, 1300, 1300]);
    expect(g.fuda()).toBe('会社の料金表を読めていません（はじめから入っている料金で計算します）');
    expect(g.iro()).toBe('#fffaf0');
  });
  it('取った 日の 無い 料金で 走った 業務 → 札は「分かりません」・注意の 色', async () => {
    const { S, w, g } = await hajime(null);
    w.hajimeru();
    w.bin();
    S.kotae = { config: ryoukin(1500) };
    g.hiraku();
    await S.todoku();
    expect(g.gaku()).toEqual([1300, 1300, 1300]);
    expect(g.fuda()).toBe('料金表：いつ取ったか分かりません');
    expect(g.iro()).toBe('#fffaf0');
  });
  it('★表の 額＝次の 代行の 額★：業務の 外・1件目の 前・便の 間・終えた 後・終えて 開き直した 後', async () => {
    const miru = async (S, w, g, na, yen) => {
      S.kotae = { config: ryoukin(1500) };
      g.hiraku();
      await S.todoku();
      expect([na, ...g.gaku()]).toEqual([na, yen, yen, yen]);
    };
    let { S, w, g } = await hajime();
    await miru(S, w, g, '業務の 外', 1500);
    w.noru();
    expect(w.M.getFareConfig().base_fare).toBe(1500);
    ({ S, w, g } = await hajime());
    w.hajimeru();
    await miru(S, w, g, '1件目の 前', 1500);
    expect(w.bin()).toBe(1500);
    for (const nao of [false, true]) {
      ({ S, w, g } = await hajime());
      w.hajimeru();
      w.bin();
      await miru(S, w, g, '便の 間', 1300);
      expect(w.bin()).toBe(1300);
      w.owaru();
      if (nao) {
        S.kotae = { kengai: true };
        w = S.mado();
        await S.todoku();
        g = gamen(w);
      }
      await miru(S, w, g, '終えた 後 ' + nao, 1500);
      w.hajimeru();
      expect(w.bin()).toBe(1500);
    }
  });
  it('古い js が 混ざる 日（決める 口が 無い）→ 落ちずに 描く', async () => {
    const { S, w, g } = await hajime();
    w.ue('FareConfigStore.kimeru = undefined');
    S.kotae = { config: ryoukin(1500) };
    g.hiraku();
    await S.todoku();
    expect(g.gaku()).toEqual([1300, 1300, 1500]); // 前の 版と 同じ
    expect(S.ayamari).toEqual([]);
  });
});
