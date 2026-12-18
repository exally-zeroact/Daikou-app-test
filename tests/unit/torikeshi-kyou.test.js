'use strict';
// ============================================================
// ★TORIKESHI 件4 KYOU（ホームの 今日の 値＋履歴の 灰色）★ 2026-12-18
//   定め＝reports/daikome_torikeshi_v8_4kyou.md（net i の 答え）。★何も 書かない★ 事を 倉庫の 写しで 見る。
//   本物の index.html から updateBusinessDashboard／_hist_render を 切り出し、
//   小さな 偽の DOM と 本物の business.js・trip-edit.js で 回す。
// ============================================================
/* global vi */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BUSINESS_JS_SOURCE = fs.readFileSync(path.join(ROOT, 'js', 'business.js'), 'utf8');
const TE = require(path.join(ROOT, 'js', 'trip-edit.js'));

function kiridasu(from, to) {
  const a = HTML.indexOf(from);
  const b = HTML.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error('index.html から 切り出せない: ' + from);
  return HTML.slice(a, b);
}
const DASH_SRC = kiridasu(
  'function updateBusinessDashboard() {',
  'setInterval(updateBusinessDashboard, 200);'
);
const HIST_SRC = kiridasu('function _hist_render() {', 'window._hist_render = _hist_render;');

function makeLocalStorage() {
  const store = Object.create(null);
  return {
    store,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
    key: (i) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
  };
}

function el() {
  return {
    className: '',
    innerHTML: '',
    textContent: '',
    dataset: {},
    style: {},
    children: [],
    appendChild(c) {
      this.children.push(c);
      return c;
    },
    removeChild(c) {
      this.children = this.children.filter((x) => x !== c);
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

// 画面の 1つの タブ（ホームの 4枚＋履歴の 一覧）
function gamen(ls, Business, today) {
  const ids = {
    totalDist: el(),
    todayDist: el(),
    todayCount: el(),
    fareTotalYen: el(),
    _hist_wrap: el(),
    _hist_emptyMsg: el(),
  };
  ids._hist_wrap.children.push(ids._hist_emptyMsg);
  const document = { getElementById: (k) => ids[k] || null, createElement: () => el() };
  const window = { _te_naoseru: () => ({ ok: true }) };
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
    'let lastGoodTotalM = 0;\n' +
      DASH_SRC +
      '\n' +
      HIST_SRC +
      '\nreturn { updateBusinessDashboard, _hist_render };'
  );
  const f = run(
    document,
    window,
    ls,
    Business,
    TE,
    today.dist,
    today.count,
    today.fareYen,
    undefined,
    console
  );
  f.updateBusinessDashboard();
  f._hist_render();
  const wrap = ids._hist_wrap;
  const summary = wrap.children.find((c) => c.className === 'summary-card');
  const list = wrap.children.find((c) => c.className === 'ride-list');
  return {
    fare: ids.fareTotalYen.textContent,
    count: String(ids.todayCount.textContent),
    dist: ids.todayDist.textContent,
    summary: summary ? summary.innerHTML : '',
    rows: list ? list.children : [],
  };
}

const T0 = Date.parse('2026-12-18T22:00:00+09:00');
const TRIP = [T0 + 10 * 60000, T0 + 40 * 60000, T0 + 100 * 60000]; // 22:10／22:40／23:40
const YEN = [1000, 2000, 3000];
const M = [1000, 2000, 3000];
const TODAY = { dist: 6000, count: 3, fareYen: 6000 }; // 画面の 命綱（取消を 含む）
const RIDE_KEY = 'daikou_history_' + new Date(T0).toDateString();

let ls;
let A;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  ls = makeLocalStorage();
  A = loadBusiness(ls);
  A.start();
  const rows = [];
  TRIP.forEach((t, i) => {
    vi.setSystemTime(t + 5 * 60000);
    A.onTripEnd(M[i], YEN[i], t);
    rows.push({ trip_key: t + 2, start_time: t, distance_m: M[i], fare: YEN[i], extras: [] });
  });
  ls.setItem(RIDE_KEY, JSON.stringify(rows));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('件4 §1 torikeshiOf：件3 と 同じ 突き合わせ（片側 3秒）', () => {
  const L = [{ trip_key: 1000000, shift_start: 1 }];
  it('名簿の 鍵＝行の 鍵 −2ms（行が 後）＝当たる・ぴったりも 当たる', () => {
    expect(TE.torikeshiOf(L, 1000002)).toBe(L[0]);
    expect(TE.torikeshiOf(L, 1000000)).toBe(L[0]);
  });
  it('名簿の 鍵が 行より 後（+2ms）・3秒を 越える＝当たらない', () => {
    expect(TE.torikeshiOf(L, 999998)).toBeNull();
    expect(TE.torikeshiOf(L, 1003001)).toBeNull();
  });
  it('業務を 名指しすると 別の 業務の 札は 当たらない・壊れた 入力で 投げない', () => {
    expect(TE.torikeshiOf(L, 1000002, 2)).toBeNull();
    expect(TE.torikeshiOf('x', 1000002)).toBeNull();
    expect(TE.torikeshiOf([null, 5], 1000002)).toBeNull();
  });
});

describe('件4 net i：1000/2000/3000 の 2000 を 取消（名簿の 鍵＝行の 鍵 −2ms）', () => {
  it('ホーム＝売上 4,000・回数 2・実車 4.00km／履歴＝灰色 1行・その日の 合計 4,000', () => {
    vi.setSystemTime(T0 + 110 * 60000);
    expect(TE.torikesu({ rowKey: TRIP[1] + 2, store: ls, business: A }).ok).toBe(true);
    expect(TE.torikeshiParse(ls.getItem('daikou_torikeshi')).list[0].trip_key).toBe(TRIP[1]);
    const g = gamen(ls, A, TODAY);
    expect(g.fare).toBe('4,000');
    expect(g.count).toBe('2');
    expect(g.dist).toBe('4.00');
    const grey = g.rows.filter((r) => r.className.includes('ride-torikeshi'));
    expect(grey.length).toBe(1);
    expect(grey[0].innerHTML).toContain('取消');
    expect(grey[0].innerHTML).toContain('¥2,000'); // 行は 跡として 残る
    expect(grey[0].className).not.toContain('tappable'); // 押せない
    expect(g.rows.filter((r) => r.className.includes('tappable')).length).toBe(2);
    expect(g.summary).toContain('¥4,000');
    expect(g.summary).toMatch(/>2<span class="summary-unit">回/);
  });

  it('22:00 に 始めた 業務を 0:20 に 取消＝同じ（日付で 見ない）', () => {
    vi.setSystemTime(Date.parse('2026-12-19T00:20:00+09:00'));
    expect(TE.torikesu({ rowKey: TRIP[1] + 2, store: ls, business: A }).ok).toBe(true);
    const g = gamen(ls, A, TODAY);
    expect([g.fare, g.count]).toEqual(['4,000', '2']);
    expect(g.rows.filter((r) => r.className.includes('ride-torikeshi')).length).toBe(1);
    expect(g.summary).toContain('¥4,000');
  });

  it('読むだけの タブ＝同じ 見え方・倉庫は 1字も 変わらない', () => {
    TE.torikesu({ rowKey: TRIP[1] + 2, store: ls, business: A });
    const B = loadBusiness(ls);
    B.load();
    const mae = JSON.stringify(ls.store);
    const g = gamen(ls, B, TODAY);
    expect([g.fare, g.count]).toEqual(['4,000', '2']);
    expect(g.summary).toContain('¥4,000');
    expect(JSON.stringify(ls.store)).toBe(mae);
  });

  it('名簿が "{bad"＝今まで 通りの 値・投げない・倉庫は 変わらない', () => {
    ls.setItem('daikou_torikeshi', '{bad');
    const mae = JSON.stringify(ls.store);
    const g = gamen(ls, A, TODAY);
    expect([g.fare, g.count]).toEqual(['6,000', '3']);
    expect(g.rows.filter((r) => r.className.includes('ride-torikeshi')).length).toBe(0);
    expect(g.summary).toContain('¥6,000');
    expect(JSON.stringify(ls.store)).toBe(mae);
  });

  it('Business が 転んで 0＝r.start_time で C を 引く／start_time 無し＝C 0（今まで 通り）', () => {
    ls.setItem(
      'daikou_torikeshi',
      JSON.stringify([{ trip_key: TRIP[1], shift_start: T0, distance_m: 2000, fare_yen: 2000 }])
    );
    const zero = (st) => ({
      getReport: () => ({
        start_time: st,
        total_distance_m: 0,
        actual_total_m: 0,
        trip_count: 0,
        fare_total_yen: 0,
      }),
    });
    let g = gamen(ls, zero(T0), TODAY);
    expect([g.fare, g.count, g.dist]).toEqual(['4,000', '2', '4.00']);
    g = gamen(ls, zero(null), TODAY);
    expect([g.fare, g.count, g.dist]).toEqual(['6,000', '3', '6.00']);
    // 全部 取消（札が 命綱より 多くても）＝0 より 下げない
    const all = TRIP.map((t, i) => ({
      trip_key: t,
      shift_start: T0,
      distance_m: M[i],
      fare_yen: YEN[i],
    }));
    ls.setItem('daikou_torikeshi', JSON.stringify(all.concat(all)));
    g = gamen(ls, zero(T0), TODAY);
    expect([g.fare, g.count, g.dist]).toEqual(['0', '0', '0.00']);
    expect(TE.kyouNoHiku(all, null)).toEqual({ m: 0, n: 0, yen: 0 });
  });

  it('名簿が 空＝今日の 値は 今まで 通り', () => {
    const g = gamen(ls, A, TODAY);
    expect([g.fare, g.count, g.dist]).toEqual(['6,000', '3', '6.00']);
  });
});

describe('件4 §7 画面の 配線（字）', () => {
  // 2026-12-18 司さん「赤丸の所に・名前は 長くならない」「押してから［この内容で直す］で」「押したら 反応が ないと 分からん」
  it('［乗車を取消］は 走行の 箱の 中・押しても 印だけ・［取り消して直す］で TripEdit.torikesu', () => {
    const box = HTML.slice(
      HTML.indexOf('<div class="te-fixed">'),
      HTML.indexOf('<!-- 直せる所 -->')
    );
    // 整形の 道具が 釦を 複数行に 崩しても 当たる（空白は 問わない）
    expect(box).toMatch(/onclick="_te_torikeshiOshi\(\)"\s*>\s*乗車を取消\s*<\/button>/);
    expect(HTML).not.toContain('onclick="_te_torikesu()"');
    expect(HTML).not.toContain("confirm('この乗車");
    expect(HTML).toContain('if (_cur.torikeshi) return window._te_torikesu();');
    expect(HTML).toContain("tb.textContent = on ? '取消をやめる' : '乗車を取消'");
    expect(HTML).toContain("sb.textContent = on ? '取り消して直す' : 'この内容で直す'");
    expect(HTML).toContain("'この乗車を取り消します。売上・回数から外れます'");
    expect(HTML).toContain("window._showToast('乗車を取り消しました')");
    expect(HTML).toContain("window._showToast('取消できませんでした。事務所に 連絡してください')");
    expect(HTML).toContain("window._showToast('取消済み')");
  });
  it('［乗車を取消］の 釦は 字 14px・高さ 36・押す所 44', () => {
    const css = HTML.slice(
      HTML.indexOf('.te-torikeshi {'),
      HTML.indexOf('.te-torikeshi-on .te-torikeshi')
    );
    expect(css).toContain('height: 36px');
    expect(css).toContain('font-size: 14px');
    expect(css).toContain('top: -4px');
    expect(css).toContain('bottom: -4px');
  });
});
