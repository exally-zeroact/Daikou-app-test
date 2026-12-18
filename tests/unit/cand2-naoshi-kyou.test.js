'use strict';
// ============================================================
// ★乗車を 直したら 今日の 売上も 直す★ 2026-12-18 CAND2（司さん「直せ」）
//   紙＝reports/daikome_cand2_naoshi_kyou_v2.md。
//   前は TripEdit.apply が 行と 業務を 直しても todayFareYen は 前の 額の まま＝
//   ホームの 売上（max(業務, 今日の 合計−取消)）が 値引きで 下がらなかった。
//   ★本物を 回す★：js/business.js・js/trip-edit.js（apply・torikesu）・index.html の
//     updateBusinessDashboard／_naoshiNoKyou／_kyouWoKaku／_kyouKakinaoshi を 切り出す。
//   期待値は 手で 書いた 数（5000円の 乗車 1件 → 値引き 1000＝4000／追加 500＝5500）。
// ============================================================
/* global vi */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const H = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BUSINESS_JS_SOURCE = fs.readFileSync(path.join(ROOT, 'js', 'business.js'), 'utf8');
const TE = require(path.join(ROOT, 'js', 'trip-edit.js'));

function tori(name) {
  const i = H.indexOf('function ' + name + '(');
  if (i < 0) throw new Error(name + ' が 見つからない');
  let d = 0;
  for (let j = H.indexOf('{', i); j < H.length; j++) {
    if (H[j] === '{') d++;
    else if (H[j] === '}' && --d === 0) return H.slice(i, j + 1);
  }
  throw new Error(name + ' の 終わりが 見つからない');
}
function kiridasu(from, to) {
  const a = H.indexOf(from);
  const b = H.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error('index.html から 切り出せない: ' + from);
  return H.slice(a, b);
}
const DASH_SRC = kiridasu(
  'function updateBusinessDashboard() {',
  'setInterval(updateBusinessDashboard, 200);'
);

function makeLocalStorage() {
  const store = Object.create(null);
  let dame = () => false;
  return {
    store,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      if (dame(k)) throw new Error('QuotaExceededError');
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
    key: (i) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
    setDame(f) {
      dame = f;
    },
  };
}

function loadBusiness(ls) {
  const sandbox = { TripEdit: TE };
  sandbox.window = sandbox;
  sandbox.Meter = {
    getState: () => ({ distance_m: 0, business_distance_m: 20000, running: false }),
  };
  const fn = new Function(
    'window',
    'Meter',
    'localStorage',
    'dlog',
    'console',
    BUSINESS_JS_SOURCE + '\n;return window.Business;'
  );
  return fn(sandbox, sandbox.Meter, ls, () => {}, console);
}

// 端末の 今日の 合計と、それを 直す 本物の 関数（index.html から 切り出し）
function tanmatsu(ls, Business, today) {
  const src = `
var todayDist = ${today.dist}, todayCount = ${today.count}, todayFareYen = ${today.fareYen};
var lastGoodTotalM = 0, _kyouMiHozon = false, appState = 'idle';
var shirase = [];
function showToastLong(m) { shirase.push(m); }
${tori('_kyouWoKaku')}${tori('_kyouKakinaoshi')}${tori('_naoshiNoKyou')}
return {
  naoshi: _naoshiNoKyou,
  kakinaoshi: _kyouKakinaoshi,
  get st() { return { todayDist, todayCount, todayFareYen, _kyouMiHozon, shirase: shirase.slice() }; },
};`;
  // eslint-disable-next-line no-new-func
  return new Function('localStorage', 'Business', src)(ls, Business);
}

function el() {
  return { className: '', innerHTML: '', textContent: '', dataset: {}, style: {}, children: [] };
}
// ホームの 売上（本物の updateBusinessDashboard）
function homeNoUriage(ls, Business, today) {
  const ids = { totalDist: el(), todayDist: el(), todayCount: el(), fareTotalYen: el() };
  const document = { getElementById: (k) => ids[k] || null, createElement: () => el() };
  const run = new Function(
    'document',
    'window',
    'localStorage',
    'Business',
    'TripEdit',
    'todayDist',
    'todayCount',
    'todayFareYen',
    'dlog',
    'console',
    'let lastGoodTotalM = 0;\n' + DASH_SRC + '\nreturn { updateBusinessDashboard };'
  );
  run(
    document,
    {},
    ls,
    Business,
    TE,
    today.todayDist,
    today.todayCount,
    today.todayFareYen,
    undefined,
    console
  ).updateBusinessDashboard();
  return ids.fareTotalYen.textContent;
}

const T0 = Date.parse('2026-12-18T22:00:00+09:00');
const TRIP = T0 + 10 * 60000;
const ROW = TRIP + 2; // 行の 鍵（名簿の 鍵＋2ms・本物と 同じ ずれ）
const RIDE_KEY = 'daikou_history_' + new Date(T0).toDateString();
const TODAY = { dist: 5000, count: 1, fareYen: 5000 };

let ls;
let A;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  ls = makeLocalStorage();
  A = loadBusiness(ls);
  A.start();
  vi.setSystemTime(TRIP + 5 * 60000);
  A.onTripEnd(5000, 5000, TRIP);
  ls.setItem(
    RIDE_KEY,
    JSON.stringify([{ trip_key: ROW, start_time: TRIP, distance_m: 5000, fare: 5000, extras: [] }])
  );
  vi.setSystemTime(T0 + 30 * 60000);
});
afterEach(() => {
  vi.useRealTimers();
});

function naosu(edit) {
  return TE.apply({
    store: ls,
    business: A,
    rideKey: RIDE_KEY,
    tripKey: ROW,
    edit: Object.assign({ extras: [], discounts: [], now: Date.now() }, edit),
  });
}

describe('★CAND2 乗車を 直したら 今日の 売上も 直す（12-18）★', () => {
  it('直す 前の 形：値引きしても 今日の 合計を 動かさないと ホームは 5,000 の まま（直す 訳）', () => {
    const r = naosu({ discounts: [{ name: '常連', amount: 1000 }] });
    expect(r.ok).toBe(true);
    expect(homeNoUriage(ls, A, { todayDist: 5000, todayCount: 1, todayFareYen: 5000 })).toBe(
      '5,000'
    );
  });

  it('5000 → 値引き 1000＝今日 4000（手元・保存・ホーム）・距離と 回数は 動かない', () => {
    const t = tanmatsu(ls, A, TODAY);
    const r = naosu({ discounts: [{ name: '常連', amount: 1000 }] });
    expect([r.prevTotal, r.total]).toEqual([5000, 4000]);
    expect(t.naoshi(r)).toBe('ok');
    expect(t.st.todayFareYen).toBe(4000);
    expect([t.st.todayDist, t.st.todayCount]).toEqual([5000, 1]);
    const k = JSON.parse(ls.getItem('daikou_today'));
    expect([k.dist, k.count, k.fare]).toEqual([5000, 1, 4000]);
    expect(homeNoUriage(ls, A, t.st)).toBe('4,000');
    expect(t.st.shirase).toEqual([]);
  });

  it('追加 500＝5500・続けて 値引き 1000 に 直す＝4000（2回目は 前の 直しの 額から）', () => {
    const t = tanmatsu(ls, A, TODAY);
    expect(t.naoshi(naosu({ extras: [{ name: '高速', amount: 500 }] }))).toBe('ok');
    expect(t.st.todayFareYen).toBe(5500);
    expect(homeNoUriage(ls, A, t.st)).toBe('5,500');
    const r2 = naosu({ discounts: [{ name: '常連', amount: 1000 }] });
    expect([r2.prevTotal, r2.total]).toEqual([5500, 4000]);
    expect(t.naoshi(r2)).toBe('ok');
    expect(t.st.todayFareYen).toBe(4000);
    expect(homeNoUriage(ls, A, t.st)).toBe('4,000');
  });

  it('何も 変えずに 保存＝何も 書かない', () => {
    const t = tanmatsu(ls, A, TODAY);
    expect(t.naoshi(naosu({}))).toBe('nashi');
    expect(ls.getItem('daikou_today')).toBe(null);
    expect(t.st.todayFareYen).toBe(5000);
  });

  it('前の 業務の 行（shiftStart が 今の 業務と 違う）・prevTotal が 数で ない・ok で ない＝何もしない', () => {
    const t = tanmatsu(ls, A, TODAY);
    const base = { ok: true, total: 4000, prevTotal: 5000, shiftStart: A.getState().start_time };
    expect(t.naoshi(Object.assign({}, base, { shiftStart: T0 - 86400000 }))).toBe('nashi');
    expect(t.naoshi(Object.assign({}, base, { shiftStart: null }))).toBe('nashi');
    expect(t.naoshi(Object.assign({}, base, { prevTotal: null }))).toBe('nashi');
    expect(t.naoshi(Object.assign({}, base, { prevTotal: '5000' }))).toBe('nashi');
    expect(t.naoshi(Object.assign({}, base, { ok: false }))).toBe('nashi');
    expect(t.naoshi(null)).toBe('nashi');
    expect(t.st.todayFareYen).toBe(5000);
    expect(ls.getItem('daikou_today')).toBe(null);
    // 同じ 業務なら 動く（上の 何もしないが 鍵の 違いの せいだと 確かめる）
    expect(t.naoshi(base)).toBe('ok');
    expect(t.st.todayFareYen).toBe(4000);
  });

  it('0 未満は 0（今日の 合計が 直す 前の 額より 小さい 時）', () => {
    const t = tanmatsu(ls, A, { dist: 5000, count: 1, fareYen: 300 });
    expect(t.naoshi(naosu({ discounts: [{ name: '常連', amount: 1000 }] }))).toBe('ok');
    expect(t.st.todayFareYen).toBe(0);
  });

  it('直した 後に 取消＝ホーム 0（名簿の 額＝直した 後の 額と 合う）', () => {
    const t = tanmatsu(ls, A, TODAY);
    t.naoshi(naosu({ discounts: [{ name: '常連', amount: 1000 }] }));
    expect(TE.torikesu({ rowKey: ROW, store: ls, business: A }).ok).toBe(true);
    expect(TE.torikeshiParse(ls.getItem('daikou_torikeshi')).list[0].fare_yen).toBe(4000);
    expect(homeNoUriage(ls, A, t.st)).toBe('0');
  });

  it('今日の 合計が 書けない＝手元は 直す・知らせ 1回・空車の 毎秒で 書けたら 書き直す', () => {
    const t = tanmatsu(ls, A, TODAY);
    const r = naosu({ discounts: [{ name: '常連', amount: 1000 }] });
    ls.setDame((k) => k === 'daikou_today');
    expect(t.naoshi(r)).toBe('kyou-dame');
    expect(t.st.todayFareYen).toBe(4000);
    expect(t.st._kyouMiHozon).toBe(true);
    expect(t.st.shirase.length).toBe(1);
    expect(t.st.shirase[0]).toMatch(/^今日の 合計が 保存できませんでした/);
    t.kakinaoshi(); // まだ 書けない
    expect(ls.getItem('daikou_today')).toBe(null);
    ls.setDame(() => false);
    t.kakinaoshi();
    expect(JSON.parse(ls.getItem('daikou_today')).fare).toBe(4000);
    expect(t.st._kyouMiHozon).toBe(false);
  });

  it('本物の 置き場：_te_save は 直せた 時だけ（!r.ok で 抜けた 後）・ホームの 集計より 前に 呼ぶ', () => {
    const s = kiridasu('window._te_save = function () {', 'window._te_torikesu = function () {');
    const iNuke = s.indexOf('if (!r || !r.ok) {');
    const iNaoshi = s.indexOf('_naoshiNoKyou(r);');
    const iDash = s.indexOf('updateBusinessDashboard();');
    expect(iNuke).toBeGreaterThan(0);
    expect(iNaoshi).toBeGreaterThan(iNuke);
    expect(iDash).toBeGreaterThan(iNaoshi);
  });
});
