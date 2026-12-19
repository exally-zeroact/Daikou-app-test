'use strict';
// ============================================================
// ★CAND3b-B1（12-19 司さん「何日たっても続きから」）★
//   走行の 控え（daikou_driving_state）が 24時間を 過ぎても、
//   今の 業務の 今の 便の 物なら checkDrivingRestore は 消さない。
//   checkDrivingRestore は Business.load より 前に 走る＝業務の 状態は
//   localStorage の daikou_business_state を 自分で 読む。
//   ここでは index.html から 本物の _onajiBinNoHikae と 24時間の 判定の 行を 切り出して 回す。
//   本物の 起動順（loadSettings→Business.load→_restoreMeterSnapshot）は e2e の cand3b-b1-24h.spec.js。
// ============================================================
const fs = require('fs');
const path = require('path');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');
const H = 60 * 60 * 1000;
const NOW = 1785900000000;

let store;
beforeEach(() => {
  store = {};
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  };
});
afterEach(() => {
  delete globalThis.localStorage;
});

function kiridasu(name) {
  const at = HTML.indexOf('function ' + name + '(');
  expect(at, name + ' が index.html に 無い').toBeGreaterThan(0);
  const end = HTML.indexOf('\n      }\n', at);
  return HTML.slice(at, end + 8);
}

// 本物の checkDrivingRestore の 先頭（控えを 読んで 24時間の 判定まで）を 回す。
//   戻る＝'nokosu'（先へ 進む）／'kesu'（消して return）
function hantei(driving) {
  const helper = kiridasu('_onajiBinNoHikae');
  const src = kiridasu('checkDrivingRestore');
  const cut = src.indexOf("appState = 'driving'");
  expect(cut, 'checkDrivingRestore の 形が 変わった').toBeGreaterThan(0);
  const head = src.slice(0, cut) + "return 'nokosu'; } catch (_) { return 'nage'; } }";
  store.daikou_driving_state = JSON.stringify(driving);
  const realNow = Date.now;
  Date.now = () => NOW;
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(helper + '\n' + head + '\nreturn checkDrivingRestore;')();
    const r = fn();
    return r === undefined ? 'kesu' : r;
  } finally {
    Date.now = realNow;
  }
}

function gyoumu(over) {
  store.daikou_business_state = JSON.stringify(
    Object.assign(
      { active: true, start_time: NOW - 30 * H, current_trip: { start_time: NOW - 26 * H } },
      over
    )
  );
}

it('業務中・便が合う・25時間前の 控え → 消さない', () => {
  gyoumu();
  expect(hantei({ distance_m: 3000, saved_at: NOW - 25 * H })).toBe('nokosu');
  expect(store.daikou_driving_state).toBeDefined();
});

it('23時間前は 今の 通り 残す（業務を 見ない）', () => {
  expect(hantei({ distance_m: 3000, saved_at: NOW - 23 * H })).toBe('nokosu');
});

it.each([
  ['current_trip が null', { current_trip: null }],
  ['業務が 終わっている', { active: false }],
  ['便の 始めが 業務より 前', { current_trip: { start_time: NOW - 31 * H } }],
  ['便の 始めが 控えより 後', { current_trip: { start_time: NOW - 24.5 * H } }],
  ['業務の 始めが 数で ない', { start_time: 'x' }],
])('25時間前で %s → 消す', (_n, over) => {
  gyoumu(over);
  expect(hantei({ distance_m: 3000, saved_at: NOW - 25 * H })).toBe('kesu');
  expect(store.daikou_driving_state).toBeUndefined();
});

it('業務の 状態が 壊れている・無い → 消す', () => {
  store.daikou_business_state = '{壊れ';
  expect(hantei({ distance_m: 3000, saved_at: NOW - 25 * H })).toBe('kesu');
  delete store.daikou_business_state;
  store.daikou_driving_state = '';
  expect(hantei({ distance_m: 3000, saved_at: NOW - 25 * H })).toBe('kesu');
});

it('便の 始め＝控えの 時刻（等号）は 残す', () => {
  gyoumu({ current_trip: { start_time: NOW - 25 * H } });
  expect(hantei({ distance_m: 3000, saved_at: NOW - 25 * H })).toBe('nokosu');
});
