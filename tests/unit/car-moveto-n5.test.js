'use strict';
// ============================================================
// ★並びの 振り直し（moveTo）★ 2026-12-13 N5
//   司さん 12-06「車タブの並びで 2 を 3 に変えると 3 が2つになる → 自動で番号を振り直す＋長押しで並べ替え」
//   定め＝C:/Users/zeroa/dk-n5-narabi-sadame_2026-12-13.md v2（欄と 長押しの 両方が ここを 呼ぶ）
//   わざと壊す：moveTo の 振り直し（rowsOf）を 外す ⇒ 赤
// ============================================================
const CarName = require('../../js/car-name.js');

const nums = (r) => r.rows.map((x) => x.sort_order);
const noDup = (r) => new Set(nums(r)).size === r.rows.length;

describe('★moveTo（n 番目へ 移して 1..N）★', () => {
  it('2 番目を 3 に＝3 が 1つ・1,2,3', () => {
    const r = CarName.moveTo(['a', 'b', 'c'], 1, 2);
    expect(r.order).toEqual(['a', 'c', 'b']);
    expect(r.rows).toEqual([
      { device_id: 'a', sort_order: 1 },
      { device_id: 'c', sort_order: 2 },
      { device_id: 'b', sort_order: 3 },
    ]);
    expect(noDup(r)).toBe(true);
    expect(r.changed).toBe(true);
  });

  it('3 番目を 1 番目へ（長押しで 上へ）', () => {
    const r = CarName.moveTo(['a', 'b', 'c'], 2, 0);
    expect(r.order).toEqual(['c', 'a', 'b']);
    expect(nums(r)).toEqual([1, 2, 3]);
  });

  it('端より 外＝端へ（n<1 は 1・n>台数 は 最後）', () => {
    expect(CarName.moveTo(['a', 'b', 'c'], 1, -5).order).toEqual(['b', 'a', 'c']);
    expect(CarName.moveTo(['a', 'b', 'c'], 0, 99).order).toEqual(['b', 'c', 'a']);
  });

  it('同じ 位置＝順は 変わらない が 番号は 1..N（重なりを 直す 元）', () => {
    const r = CarName.moveTo(['a', 'b', 'c'], 1, 1);
    expect(r.order).toEqual(['a', 'b', 'c']);
    expect(nums(r)).toEqual([1, 2, 3]);
    expect(r.changed).toBe(false);
  });

  it('空・外れた from・数でない to', () => {
    expect(CarName.moveTo([], 0, 1)).toEqual({ order: [], rows: [], changed: false });
    expect(CarName.moveTo(['a', 'b'], 5, 0).changed).toBe(false);
    expect(CarName.moveTo(['a', 'b'], 0, NaN).order).toEqual(['a', 'b']);
  });

  it('同じ 端末IDが 2回＝1回目だけ・番号は 重ならない', () => {
    const r = CarName.moveTo(['a', 'b', 'a', 'c'], 0, 2);
    expect(r.order).toEqual(['b', 'c', 'a']);
    expect(noDup(r)).toBe(true);
  });

  it('振り直した 番号で sortIds が 同じ 順を 返す（売上1/2・明細が この順）', () => {
    const r = CarName.moveTo(['a', 'b', 'c'], 1, 2);
    expect(CarName.sortIds(['a', 'b', 'c'], r.rows)).toEqual(r.order);
  });
});
