'use strict';
// ============================================================
// ★売上を 直接 打つ（TripEdit.uriageNaoshi）★ 2026-12-21 司さん
//   「1,800円でお客が2,000円くれたら…売上の数字を触って2,000円と入力できるように」
//   司さん「1,800円を1,200円とかにしても大丈夫なんか？」＝下げも 同じ 道（値引きの 行）
//   期待値は 手で 書いた 数（式から 作らない）
// ============================================================
const TE = require('../../js/trip-edit.js');

const ride = { meter_fare: 1800, fare: 1800, extras: [], discounts: [] };
const NA = '売上の直し';

describe('★売上を 直接 打つ★', () => {
  it('1,800 → 2,000＝追加料金「売上の直し」200円 1行・合計 2,000', () => {
    const r = TE.uriageNaoshi(ride, [], [], 2000);
    expect(r.extras).toEqual([{ name: NA, amount: 200 }]);
    expect(r.discounts).toEqual([]);
    expect(r.total).toBe(2000);
  });

  it('1,800 → 1,200＝値引き「売上の直し」600円 1行・合計 1,200', () => {
    const r = TE.uriageNaoshi(ride, [], [], 1200);
    expect(r.extras).toEqual([]);
    expect(r.discounts).toEqual([{ name: NA, amount: 600 }]);
    expect(r.total).toBe(1200);
  });

  it('0 円＝値引き 1,800・合計 0（マイナスに ならない）', () => {
    const r = TE.uriageNaoshi(ride, [], [], 0);
    expect(r.discounts).toEqual([{ name: NA, amount: 1800 }]);
    expect(r.total).toBe(0);
  });

  it('同じ 額＝行を 作らない', () => {
    const r = TE.uriageNaoshi(ride, [], [], 1800);
    expect(r.extras).toEqual([]);
    expect(r.discounts).toEqual([]);
    expect(r.total).toBe(1800);
  });

  it('上げてから 下げ直す＝前の「売上の直し」は 消えて 値引き 1行だけ（積み上がらない）', () => {
    const a = TE.uriageNaoshi(ride, [], [], 2000);
    const b = TE.uriageNaoshi(ride, a.extras, a.discounts, 1500);
    expect(b.extras).toEqual([]);
    expect(b.discounts).toEqual([{ name: NA, amount: 300 }]);
    expect(b.total).toBe(1500);
  });

  it('他の 追加料金・値引きは 残す（駐車 500・クーポン 100 が 在って 2,500 と 打つ＝直し 300）', () => {
    const ex = [{ name: '駐車', amount: 500 }];
    const di = [{ name: 'クーポン', amount: 100 }];
    const r = TE.uriageNaoshi(ride, ex, di, 2500);
    expect(r.extras).toEqual([
      { name: '駐車', amount: 500 },
      { name: NA, amount: 300 },
    ]);
    expect(r.discounts).toEqual([{ name: 'クーポン', amount: 100 }]);
    expect(r.total).toBe(2500);
  });

  it('渡した 配列は 書き換えない', () => {
    const ex = [{ name: NA, amount: 200 }];
    TE.uriageNaoshi(ride, ex, [], 1000);
    expect(ex).toEqual([{ name: NA, amount: 200 }]);
  });

  it('数で ない・マイナス・小数＝null（何も 変えない）', () => {
    expect(TE.uriageNaoshi(ride, [], [], NaN)).toBeNull();
    expect(TE.uriageNaoshi(ride, [], [], -1)).toBeNull();
    expect(TE.uriageNaoshi(ride, [], [], 1.5)).toBeNull();
    expect(TE.uriageNaoshi(ride, [], [], '2000')).toBeNull();
  });
});
