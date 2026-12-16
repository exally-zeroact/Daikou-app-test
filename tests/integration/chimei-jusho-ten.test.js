// ============================================================
// ★★住所の 点で 町名を 直す・止まって 押した 位置★★ 2026-12-17
//   司さん「住所が隣の町名の時ある・もっと厳密に」「郷桜井の 家が 長沢に なる（司さんの 例）」
//   定め＝C:/Users/zeroa/reports/daikome_jusho_teigi_2026-12-17.md（v4）
//   見る 物＝本物の js/business.js（chimeiAt・pointFix・stopPoint・onTripStart）に 本物の
//           data/town-polygons-ehime.js と data/address-points-ehime.js を 渡す
//   家の 前の 作り＝tests/fixtures/address-points-imabari-gou.json（g の 並びと 同じ 順の 街区と 号・
//           scripts/build-address-points.js --fixture が 作る）。★その 家の 点は 除いて★ 測る（v1 の 誤り）
// ============================================================
/* global vi */ // vitest の globals（vitest.config.js globals: true）
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const POLY = read('data/town-polygons-ehime.js');
const PTS = read('data/address-points-ehime.js');
const GOU = JSON.parse(read('tests/fixtures/address-points-imabari-gou.json'));

function loadBusiness() {
  const p = path.join(ROOT, 'js', 'business.js');
  delete require.cache[require.resolve(p)];
  return require(p);
}
function setup(withPts) {
  global.window = {};
  new Function('window', POLY)(global.window);
  if (withPts) new Function('window', PTS)(global.window);
  return loadBusiness();
}
const M = 111320;
const K = Math.cos((34 * Math.PI) / 180);
const REI_IE = { lat: 34.008427, lng: 133.03714 };
function kurodaRing() {
  const out = [];
  for (let a = 0; a < 360; a += 15)
    for (const r of [4, 8, 12])
      out.push([
        REI_IE.lat + (r * Math.cos((a * Math.PI) / 180)) / M,
        REI_IE.lng + (r * Math.sin((a * Math.PI) / 180)) / (M * K),
      ]);
  return out;
}
function decode(arr, sc) {
  const out = [];
  let la = 0;
  let ln = 0;
  for (let i = 0; i < arr.length; i += 3) {
    la += arr[i + 1];
    ln += arr[i + 2];
    out.push({ t: arr[i], lat: la / sc, lng: ln / sc });
  }
  return out;
}

describe('住所の 点で 町名を 直す（今治）', () => {
  afterEach(() => {
    delete global.window;
  });

  it('郷桜井の 例の 家の 前 72か所（4・8・12m × 15°）は 全部 今治市郷桜井（今は 35/37 で 長沢が 混ざる）', () => {
    const B0 = setup(false);
    const before = {};
    for (const [la, ln] of kurodaRing()) {
      const s = B0.__addressFormatter.chimeiAt(la, ln).s;
      before[s] = (before[s] || 0) + 1;
    }
    expect(before['今治市長沢']).toBeGreaterThan(0); // 直す 前は 外れる（試験が 効いて いる 証し）
    const B = setup(true);
    const got = {};
    for (const [la, ln] of kurodaRing()) {
      const s = B.__addressFormatter.chimeiAt(la, ln).s;
      got[s] = (got[s] || 0) + 1;
    }
    expect(got).toEqual({ 今治市郷桜井: 72 });
  });

  // 測った 数（12-17・筆の 点 70m 込み）：今 90.17% → 91.21%・新しく 外れ 0・直る 211（n=20,267）
  //   定め v4 の 91.6% は 筆の 点を 足す 前（v2）の 測り＝筆は 上書きを 止める 向きにだけ 効くので 少し 下がる
  it('家の 前（車 4m・GPS ずれ 5m・家は 道の 左右 半々・その 家の 点は 除く）で 新しく 外れ 0・1点 以上 上がる・91% 以上', () => {
    const B = setup(true);
    const F = B.__addressFormatter;
    const A = global.window.ADDRESS_POINTS_EHIME;
    const G = decode(A.g, A.precision);
    expect(G.length).toBe(GOU.n);
    const idx = F.ptIndex(A);
    const cellOf = (p) => idx.cells[Math.floor(p.lat * 1000) + '_' + Math.floor(p.lng * 1000)];
    const byBlk = {};
    GOU.blk.forEach((b, i) => (byBlk[b] = byBlk[b] || []).push(i));
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const toXY = (p) => [p.lng * M * K, p.lat * M];
    const pts = global.window.ADDRESS_POINTS_EHIME;
    let n = 0;
    let okNow = 0;
    let okNew = 0;
    let brk = 0;
    let fix = 0;
    for (const b in byBlk) {
      const ids = byBlk[b].sort((x, y) => GOU.no[x] - GOU.no[y]);
      if (ids.length < 4) continue;
      const xy = ids.map((i) => toXY(G[i]));
      const cx = xy.reduce((s, v) => s + v[0], 0) / xy.length;
      const cy = xy.reduce((s, v) => s + v[1], 0) / xy.length;
      for (let j = 0; j < ids.length; j += 3) {
        const a = xy[(j - 1 + ids.length) % ids.length];
        const c2 = xy[(j + 1) % ids.length];
        const p = xy[j];
        let dx = c2[0] - a[0];
        let dy = c2[1] - a[1];
        const L = Math.hypot(dx, dy);
        if (L < 1) continue;
        dx /= L;
        dy /= L;
        let nx = -dy;
        let ny = dx;
        if ((p[0] - cx) * nx + (p[1] - cy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        const carX = p[0] + nx * 4 + gauss() * 5;
        const carY = p[1] + ny * 4 + gauss() * 5;
        rnd(); // hidari4 と 同じ 乱数の 進み（左右の 向き）
        gauss();
        const la = carY / M;
        const ln = carX / (M * K);
        const me = G[ids[j]];
        const truth = A.towns[me.t];
        // その 家の 点を 除く
        const cell = cellOf(me);
        const ci = cell.findIndex((q) => q.g && q.lat === me.lat && q.lng === me.lng);
        const own = cell.splice(ci, 1)[0];
        delete global.window.ADDRESS_POINTS_EHIME;
        const T = F.chimeiAt(la, ln);
        global.window.ADDRESS_POINTS_EHIME = pts;
        const r = T ? F.pointFix(la, ln, T.s, T.how).s : null;
        cell.splice(ci, 0, own);
        n++;
        const b0 = T && T.s === truth;
        const b1 = r === truth;
        if (b0) okNow++;
        if (b1) okNew++;
        if (b0 && !b1) brk++;
        if (!b0 && b1) fix++;
      }
    }
    console.log(
      `[家の前] n=${n} 今 ${((100 * okNow) / n).toFixed(2)}% → 点で直す ${((100 * okNew) / n).toFixed(2)}% 新しく外れ ${brk} 直る ${fix}`
    );
    expect(n).toBeGreaterThan(15000);
    expect(brk).toBe(0);
    expect(okNew / n).toBeGreaterThanOrEqual(0.91);
    expect((okNew - okNow) / n).toBeGreaterThanOrEqual(0.01);
  }, 120000);

  it('住居表示で ない 町（号の 点が 無い 町）の 証拠の 点の 周り 25m（自分の 点を 除く）で 新しく 外れ 0.02% 以下', () => {
    const B = setup(true);
    const F = B.__addressFormatter;
    const A = global.window.ADDRESS_POINTS_EHIME;
    const pts = A;
    const idx = F.ptIndex(A);
    const gTowns = new Set(decode(A.g, A.precision).map((p) => p.t));
    const E = decode(A.e, A.precision).filter((p) => !gTowns.has(p.t));
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let n = 0;
    let brk = 0;
    let changed = 0;
    for (const me of E) {
      const cell = idx.cells[Math.floor(me.lat * 1000) + '_' + Math.floor(me.lng * 1000)];
      const ci = cell.findIndex(
        (q) => !q.g && q.lat === me.lat && q.lng === me.lng && q.t === me.t
      );
      const own = cell.splice(ci, 1)[0];
      for (let s = 0; s < 4; s++) {
        const a = rnd() * 2 * Math.PI;
        const d = rnd() * 25;
        const la = me.lat + (d * Math.cos(a)) / M;
        const ln = me.lng + (d * Math.sin(a)) / (M * K);
        delete global.window.ADDRESS_POINTS_EHIME;
        const T = F.chimeiAt(la, ln);
        global.window.ADDRESS_POINTS_EHIME = pts;
        if (!T) continue;
        const r = F.pointFix(la, ln, T.s, T.how).s;
        n++;
        if (r !== T.s) changed++;
        if (T.s === A.towns[me.t] && r !== A.towns[me.t]) brk++;
      }
      cell.splice(ci, 0, own);
    }
    console.log(`[地番の町] n=${n} 上書き ${changed} 新しく外れ ${brk}`);
    expect(n).toBeGreaterThan(40000);
    expect(brk / n).toBeLessThanOrEqual(0.0002);
  }, 120000);

  it('全部の 関数を 通しても 点で 直す 物と 同じ（chimeiAt＝pointFix(データ 無しの chimeiAt)）', () => {
    const B = setup(true);
    const F = B.__addressFormatter;
    const pts = global.window.ADDRESS_POINTS_EHIME;
    let diff = 0;
    for (const [la, ln] of kurodaRing()) {
      const full = F.chimeiAt(la, ln);
      delete global.window.ADDRESS_POINTS_EHIME;
      const T = F.chimeiAt(la, ln);
      global.window.ADDRESS_POINTS_EHIME = pts;
      if (F.pointFix(la, ln, T.s, T.how).s !== full.s) diff++;
    }
    expect(diff).toBe(0);
  });

  it('T が データに 載って いない 町（隣の 市）は 上書き しない', () => {
    const F = setup(true).__addressFormatter;
    // 例の 家の 前（N＝郷桜井 が 候補に なる 所）でも、T が 今治市で ない 町なら そのまま
    expect(F.pointFix(REI_IE.lat, REI_IE.lng, '西条市長沢', 'pip').s).toBe('西条市長沢');
    // 今治市の 町（載って いる）なら 直る
    expect(F.pointFix(REI_IE.lat, REI_IE.lng, '今治市長沢', 'pip').s).toBe('今治市郷桜井');
    // ヶ と ケ は 同じ 町
    const A = global.window.ADDRESS_POINTS_EHIME;
    const ke = A.towns.find((t) => /ケ/.test(t));
    if (ke)
      expect(F.pointFix(0, 0, ke.replace(/ケ/g, 'ヶ'), 'pip').s).toBe(ke.replace(/ケ/g, 'ヶ'));
  });

  it('データが 壊れて いる・大き過ぎる・無い ＝ 今の 作りの まま（null を 増やさない）', () => {
    const F = setup(true).__addressFormatter;
    const good = global.window.ADDRESS_POINTS_EHIME;
    const T = '今治市長沢';
    const cases = [
      null,
      'x',
      { v: 2, towns: good.towns, g: good.g, e: good.e },
      { v: 1, towns: good.towns, g: good.g.slice(0, 4), e: [] },
      { v: 1, towns: good.towns, g: [99999, 3400000, 13300000], e: [] },
      { v: 1, towns: good.towns, g: good.g, e: new Array(3000003).fill(0) },
      { v: 1, towns: good.towns, g: [0, NaN, 1], e: [] },
    ];
    for (const bad of cases) {
      global.window = { ADDRESS_POINTS_EHIME: bad };
      expect(F.pointFix(REI_IE.lat, REI_IE.lng, T, 'pip')).toEqual({ s: T, how: 'pip' });
    }
    global.window = {};
    expect(F.pointFix(REI_IE.lat, REI_IE.lng, T, 'pip')).toEqual({ s: T, how: 'pip' });
  });
});

describe('止まって 押した 位置で 町名を 引く', () => {
  afterEach(() => {
    delete global.window;
    vi.useRealTimers();
  });
  // 例の 家の 前の 道（境の 道）：止まった 所＝境で 郷桜井 の 点・道に 合わせた 点＝長沢 側（点の データ 無しで 決める）
  const pick = (name) => {
    const F = setup(false).__addressFormatter;
    for (const r of [8, 12, 16, 20])
      for (let a = 0; a < 360; a += 15) {
        const la = REI_IE.lat + (r * Math.cos((a * Math.PI) / 180)) / M;
        const ln = REI_IE.lng + (r * Math.sin((a * Math.PI) / 180)) / (M * K);
        const s = F.chimeiAt(la, ln);
        if (s && s.s === name) return { lat: la, lng: ln };
      }
    return null;
  };
  const HOUSE = pick('今治市郷桜井');
  const NAGASAWA = pick('今治市長沢');
  function drive(B, t0, opts) {
    // 東から 40m を 10m/s で 来て 止まる（止まり 8秒）
    let t = t0;
    for (let i = 4; i >= 1; i--) {
      vi.setSystemTime(t);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng + (i * 10) / (M * K), 5, false);
      t += 1000;
    }
    for (let i = 0; i < (opts.stopN || 8); i++) {
      vi.setSystemTime(t);
      const j = ((i % 3) - 1) * 0.3; // 30cm の 揺れ
      B.notifyRawGps(HOUSE.lat + j / M, HOUSE.lng, 5, false);
      if (opts.snapDuringStop) B.notifyMMSnap(NAGASAWA.lat, NAGASAWA.lng);
      t += 1000;
    }
    return t;
  }

  it('前提：道に 合わせた 点は 長沢・家の 前は 郷桜井（点で 直す 前でも）', () => {
    expect(NAGASAWA).not.toBeNull();
    expect(HOUSE).not.toBeNull();
  });

  it('走って 止まって 押す ＝ 止まった 所の 町（郷桜井）', () => {
    vi.useFakeTimers();
    const B = setup(false);
    const t = drive(B, 1e12, {});
    vi.setSystemTime(t);
    B.notifyMMSnap(NAGASAWA.lat, NAGASAWA.lng);
    expect(B.__addressFormatter.stopPoint()).not.toBeNull();
    expect(B.onTripStart(NAGASAWA.lat, NAGASAWA.lng, 5)).toBe('今治市郷桜井');
  });

  it('止まって いる 間も 道に 合わせた 点が 来る ＝ 止まった 所の 町（経由・到着も）', () => {
    vi.useFakeTimers();
    const B = setup(false);
    B.onTripStart(HOUSE.lat, HOUSE.lng, 5);
    const t = drive(B, 1e12, { snapDuringStop: true });
    vi.setSystemTime(t);
    expect(B.onWaypoint(NAGASAWA.lat, NAGASAWA.lng, 5)).toBe('今治市郷桜井');
    expect(B.setEndAddress(NAGASAWA.lat, NAGASAWA.lng, 5)).toBe('今治市郷桜井');
  });

  it('走りながら 押す ＝ 今と 同じ（道に 合わせた 点＝長沢）', () => {
    vi.useFakeTimers();
    const B = setup(false);
    let t = 1e12;
    for (let i = 10; i >= 0; i--) {
      vi.setSystemTime(t);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng + (i * 10) / (M * K), 5, false);
      t += 1000;
    }
    B.notifyMMSnap(NAGASAWA.lat, NAGASAWA.lng);
    expect(B.__addressFormatter.stopPoint()).toBeNull();
    expect(B.onTripStart(HOUSE.lat, HOUSE.lng, 5)).toBe('今治市長沢');
  });

  it('GPS の 穴の 中で 押す（合成点だけが 届く）＝ 止まりの 点を 作らず 今の 道', () => {
    vi.useFakeTimers();
    const B = setup(false);
    let t = drive(B, 1e12, {});
    for (let i = 0; i < 10; i++) {
      vi.setSystemTime(t);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng, 5, true);
      t += 1000;
    }
    vi.setSystemTime(t);
    B.notifyMMSnap(NAGASAWA.lat, NAGASAWA.lng);
    expect(B.__addressFormatter.stopPoint()).toBeNull();
    expect(B.onTripStart(HOUSE.lat, HOUSE.lng, 5)).toBe('今治市長沢');
    // 合成点だけの 輪も null
    B.__addressFormatter.resetRawRing();
    for (let i = 0; i < 10; i++) {
      vi.setSystemTime(t + i * 1000);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng, 5, true);
    }
    expect(B.__addressFormatter.stopPoint()).toBeNull();
  });

  // 本番前 taiketsu 止め（12-17）：点どうしの 間が 空いた（画面を 伏せて GPS が 切れた まま 移った）＝前の 所を 数えない
  for (const [name, gapMs] of [['8時間', 8 * 3600e3], ['30分', 30 * 60e3], ['11秒', 11e3]]) {
    it('前の 所で ' + name + ' 空いて 別の 所で 押す ＝ 押した 所の 町（前の 所の 町に しない）', () => {
      vi.useFakeTimers();
      const B = setup(false);
      let t = 1e12;
      for (let i = 0; i < 296; i++) {
        vi.setSystemTime(t);
        B.notifyRawGps(HOUSE.lat + (((i % 3) - 1) * 0.3) / M, HOUSE.lng, 5, false);
        t += 1000;
      }
      t += gapMs;
      for (let i = 0; i < 4; i++) {
        vi.setSystemTime(t);
        B.notifyRawGps(NAGASAWA.lat + (((i % 3) - 1) * 0.3) / M, NAGASAWA.lng, 5, false);
        t += 1000;
      }
      vi.setSystemTime(t - 1000);
      const sp = B.__addressFormatter.stopPoint();
      expect(sp && sp.n).toBe(3);
      expect(Math.abs(sp.lat - NAGASAWA.lat) * M).toBeLessThan(1);
      expect(B.onTripStart(NAGASAWA.lat, NAGASAWA.lng, 5)).toBe('今治市長沢');
    });
  }

  it('点どうしの 間が 10秒 までなら 続けて 数える（1Hz の 揺れ）', () => {
    vi.useFakeTimers();
    const B = setup(false);
    let t = 1e12;
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(t);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng, 5, false);
      t += i === 2 ? 10000 : 1000;
    }
    vi.setSystemTime(t - 1000);
    const sp = B.__addressFormatter.stopPoint();
    expect(sp && sp.n).toBe(4);
  });

  it('精度が 無い／30m より 悪い 点・2点 だけ ＝ 止まりの 点を 作らない', () => {
    vi.useFakeTimers();
    const B = setup(false);
    let t = 1e12;
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(t);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng, i % 2 ? null : 50, false);
      t += 1000;
    }
    expect(B.__addressFormatter.stopPoint()).toBeNull();
    B.__addressFormatter.resetRawRing();
    for (let i = 0; i < 3; i++) {
      vi.setSystemTime(t);
      B.notifyRawGps(HOUSE.lat, HOUSE.lng, 5, false);
      t += 1000;
    }
    expect(B.__addressFormatter.stopPoint()).toBeNull(); // 速さの 出る 点は 2つ
    vi.setSystemTime(t);
    B.notifyRawGps(HOUSE.lat, HOUSE.lng, 5, false);
    const sp = B.__addressFormatter.stopPoint();
    expect(sp && sp.n).toBe(3);
    // 一番 新しい 点が 5秒より 古い
    vi.setSystemTime(t + 5001);
    expect(B.__addressFormatter.stopPoint()).toBeNull();
  });

  it('保存する 座標は 変えない（町名だけ）・止まりの 点で 引けない 時は 今の 道', () => {
    vi.useFakeTimers();
    const B = setup(false);
    const t = drive(B, 1e12, {});
    vi.setSystemTime(t);
    delete global.window.TOWN_POLYGONS_EHIME; // 町の 束が まだ 無い
    expect(B.onTripStart(HOUSE.lat, HOUSE.lng, 5)).toBeNull();
    const pend = B.__addressFormatter.addrPending();
    expect(pend.length).toBe(1);
    expect(pend[0].lat).toBe(HOUSE.lat);
    expect(pend[0].lng).toBe(HOUSE.lng);
  });
});
