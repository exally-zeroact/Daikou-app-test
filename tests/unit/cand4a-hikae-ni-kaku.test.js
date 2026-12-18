'use strict';
// ============================================================
// ★CAND4a 控えに 入力を 書く★ 2026-12-18（紙＝reports/daikome_cand4a_hikae_ni_kaku_v1.md）
//   落ちて 開き直すと 追加・値引き・割増が 消えていた。daikou_driving_state の 書き手3つ
//   （刻み・隠れた時・pagehide/freeze）が 欄 nyuuryoku を 書くかを 本物の 塊で 見る。
//   期待値は 手で 書いた 物（追加1,000・値引き500・旧割増 on 1.2・新割増 night1 ×1.5）。
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const H = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const PL_SRC = fs.readFileSync(path.join(ROOT, 'js', 'page-lifecycle.js'), 'utf8');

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
  return H.slice(a, b + to.length);
}
const HIKAE_SRC = tori('_nyuuryokuNoHikae');
// 刻み（100ms）の 書き手
const KIZAMI_SRC = kiridasu(
  '// 走行状態をlocalStorageに保存（リロード復元用）',
  '/* 刻みは 止めない */\n          }'
);
// 隠れた時の 書き手
const KAKURE_SRC = kiridasu(
  "if (document.hidden && appState === 'driving') {",
  "console.error('[復元] visibilitychange保存エラー:', e);\n          }\n        }"
);

function makeLS() {
  const store = Object.create(null);
  return {
    store,
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
}

// 手で 書いた 入力
function nyuuryokuNoJoutai() {
  return {
    extras: [{ name: '高速代', amount: 1000 }],
    discounts: [{ name: '常連', amount: 500 }],
    surchargeOn: true,
    surchargeRate: 1.2,
    activeIds: ['night1'],
    surcharges: [
      { id: 'night1', name: '深夜', rate: 1.5 },
      { id: 'rain', name: '雨', rate: 1.1 },
    ],
  };
}
const TE_DE_KAITA = {
  v: 1,
  ok: true,
  extras: [{ name: '高速代', amount: 1000 }],
  discounts: [{ name: '常連', amount: 500 }],
  surcharge_on: true,
  surcharge_rate: 1.2,
  surcharge_ids: ['night1'],
  surcharge_rates: { night1: 1.5 },
};

function makeMeter(j, kowasu) {
  return {
    getState: () => ({
      distance_m: 4321,
      fare_yen: 3000,
      elapsed_sec: 600,
      last_gps: { lat: 33.8, lng: 132.7, altitude: 10 },
      last_speed_kmh: 30,
      last_timestamp: 1700000000000,
    }),
    getMMStats: () => ({ mm_distance_m: 4300, distance_source: 'mm', snap_rate: 0.9 }),
    getActiveSurcharges: () => {
      if (kowasu) throw new Error('壊した');
      return j.activeIds.slice();
    },
    getFareConfig: () => ({ surcharges: j.surcharges }),
  };
}

// index.html の 本物の 関数と 書き手を 同じ 箱で 回す
function hakoDeMawasu(writerSrc, { kowasu = false, ls = makeLS() } = {}) {
  const j = nyuuryokuNoJoutai();
  const Meter = makeMeter(j, kowasu);
  const fn = new Function(
    'Meter',
    'localStorage',
    'extras',
    'discounts',
    'surchargeOn',
    'surchargeRate',
    's',
    'total',
    'document',
    'appState',
    'dlog',
    'console',
    '_discountTotal',
    HIKAE_SRC + '\n' + writerSrc
  );
  fn(
    Meter,
    ls,
    j.extras,
    j.discounts,
    j.surchargeOn,
    j.surchargeRate,
    { distance_m: 4321, elapsed_sec: 600 },
    5180,
    { hidden: true },
    'driving',
    () => {},
    { error: () => {} },
    () => 500
  );
  return JSON.parse(ls.getItem('daikou_driving_state'));
}

// page-lifecycle.js の 本物を 読み、pagehide を 撃つ
function plDeMawasu({ hikae, kowasu = false, mae = null } = {}) {
  const j = nyuuryokuNoJoutai();
  const ls = makeLS();
  if (mae) ls.setItem('daikou_driving_state', JSON.stringify(mae));
  const win = new EventTarget();
  const g = {
    window: win,
    document: new EventTarget(),
    localStorage: ls,
    Meter: makeMeter(j, false),
    Business: { save() {} },
    appState: 'driving',
    surchargeOn: true,
    surchargeRate: 1.2,
    extras: j.extras,
    dlog: () => {},
    console: { error: () => {}, log: () => {} },
    JSON,
    Array,
    Math,
    Date,
  };
  if (hikae) {
    // index.html の 本物の 関数（と その 外の 変数）を 同じ 箱に 置く
    const mk = new Function(
      'Meter',
      'extras',
      'discounts',
      'surchargeOn',
      'surchargeRate',
      HIKAE_SRC + '\nreturn _nyuuryokuNoHikae;'
    );
    win._nyuuryokuNoHikae = mk(
      makeMeter(j, kowasu),
      j.extras,
      j.discounts,
      j.surchargeOn,
      j.surchargeRate
    );
  }
  const ctx = vm.createContext(g);
  vm.runInContext(PL_SRC, ctx, { filename: 'js/page-lifecycle.js' });
  win.PageLifecycle.init();
  const ev = new Event('pagehide');
  win.dispatchEvent(ev);
  return JSON.parse(ls.getItem('daikou_driving_state'));
}

describe('CAND4a 控えに 入力を 書く', () => {
  it('刻みの 書き手が 手で 書いた nyuuryoku を 書く・今の 欄は 前と 同じ', () => {
    const o = hakoDeMawasu(KIZAMI_SRC);
    expect(o.nyuuryoku).toEqual(TE_DE_KAITA);
    expect(o.distance_m).toBe(4321);
    expect(o.fare_yen).toBe(5180);
    expect(o.elapsed_sec).toBe(600);
    expect(o.mm_distance_m).toBe(4300);
    expect(o.distance_source).toBe('mm');
  });
  it('隠れた時の 書き手も 同じ nyuuryoku', () => {
    const o = hakoDeMawasu(KAKURE_SRC);
    expect(o.nyuuryoku).toEqual(TE_DE_KAITA);
    expect(o.distance_m).toBe(4321);
    // 3000×1.2=3600 +1000 −500
    expect(o.fare_yen).toBe(4100);
  });
  it('pagehide（page-lifecycle）も 同じ nyuuryoku', () => {
    const o = plDeMawasu({ hikae: true });
    expect(o.nyuuryoku).toEqual(TE_DE_KAITA);
    expect(o.distance_m).toBe(4321);
  });
  it('中を 壊すと 3か所とも 距離・合計は 書け nyuuryoku は ok:false', () => {
    const a = hakoDeMawasu(KIZAMI_SRC, { kowasu: true });
    const b = hakoDeMawasu(KAKURE_SRC, { kowasu: true });
    const c = plDeMawasu({ hikae: true, kowasu: true });
    for (const o of [a, b, c]) {
      expect(o.nyuuryoku).toEqual({ v: 1, ok: false });
      expect(o.distance_m).toBe(4321);
      expect(typeof o.fare_yen).toBe('number');
    }
  });
  it('page-lifecycle で 関数が 無い＋前の 控え 有り→引き継ぐ／前も 無い→ok:false', () => {
    const o = plDeMawasu({ hikae: false, mae: { distance_m: 1, nyuuryoku: TE_DE_KAITA } });
    expect(o.nyuuryoku).toEqual(TE_DE_KAITA);
    expect(o.distance_m).toBe(4321);
    const p = plDeMawasu({ hikae: false });
    expect(p.nyuuryoku).toEqual({ v: 1, ok: false });
    expect(p.distance_m).toBe(4321);
  });
  it('控えは 写し＝後で 入力を 変えても 書いた 物は 変わらない', () => {
    const j = nyuuryokuNoJoutai();
    const mk = new Function(
      'Meter',
      'extras',
      'discounts',
      'surchargeOn',
      'surchargeRate',
      HIKAE_SRC + '\nreturn _nyuuryokuNoHikae;'
    );
    const f = mk(makeMeter(j, false), j.extras, j.discounts, true, 1.2);
    const n = f();
    j.extras.push({ name: 'x', amount: 9 });
    j.extras[0].amount = 1;
    expect(n.extras).toEqual([{ name: '高速代', amount: 1000 }]);
  });
  it('index.html は window に 置く（page-lifecycle から 呼べる）', () => {
    expect(H).toContain('window._nyuuryokuNoHikae = _nyuuryokuNoHikae;');
  });
});
