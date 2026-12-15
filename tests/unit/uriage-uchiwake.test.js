'use strict';
// ============================================================
// 本日売上の 内訳（現金／PayPay／請求書）の 答え合わせ 2026-12-15
//   ★3つの 合計＝本日売上★。合わない・読めない 時は 数を 出さない（ok:false）。
// ============================================================
import { describe, it, expect } from 'vitest';
const U = require('../../js/uriage-uchiwake.js');

const T = (fare, pt, cust) => ({ fare_yen: fare, payment_type: pt, customer_id: cust || null });

describe('本日売上の 内訳', () => {
  it('現金・PayPay・請求書に 分かれ、合計が 売上', () => {
    const r = U.uchiwake({
      fare_total_yen: 17400,
      trips: [
        T(1300, 'cash'),
        T(4200, 'denshi'),
        T(5900, 'invoice', 'c1'),
        T(3000, 'cash'),
        T(3000, 'invoice', 'c2'),
      ],
    });
    expect(r).toEqual({ ok: true, genkin: 4300, paypay: 4200, seikyu: 8900 });
    expect(r.genkin + r.paypay + r.seikyu).toBe(17400);
  });
  it('相手の 無い 請求書は 現金（倉庫へ 送る 形と 同じ）', () => {
    expect(U.uchiwake({ fare_total_yen: 2000, trips: [T(2000, 'invoice', '')] })).toEqual({
      ok: true,
      genkin: 2000,
      paypay: 0,
      seikyu: 0,
    });
  });
  it('支払の 種類が 無い 古い 代行は 現金', () => {
    expect(U.uchiwake({ fare_total_yen: 1500, trips: [{ fare_yen: 1500 }] })).toEqual({
      ok: true,
      genkin: 1500,
      paypay: 0,
      seikyu: 0,
    });
  });
  it('代行 0件・売上 0 は 全部 0', () => {
    expect(U.uchiwake({ fare_total_yen: 0, trips: [] })).toEqual({
      ok: true,
      genkin: 0,
      paypay: 0,
      seikyu: 0,
    });
  });
  it('合計が 売上と 合わない ⇒ 数を 出さない', () => {
    const r = U.uchiwake({ fare_total_yen: 5000, trips: [T(1300, 'cash')] });
    expect(r.ok).toBe(false);
    expect(r.goukei).toBe(1300);
    expect(r.genkin).toBeUndefined();
  });
  it('料金が 読めない・知らない 支払・売上が 無い ⇒ 止める', () => {
    expect(U.uchiwake({ fare_total_yen: 100, trips: [T('100', 'cash')] }).ok).toBe(false);
    expect(U.uchiwake({ fare_total_yen: 100, trips: [T(100, 'card')] }).ok).toBe(false);
    expect(U.uchiwake({ fare_total_yen: 100, trips: [null] }).ok).toBe(false);
    expect(U.uchiwake({ fare_total_yen: NaN, trips: [] }).ok).toBe(false);
    expect(U.uchiwake(null).ok).toBe(false);
    expect(U.uchiwake({ fare_total_yen: 100 }).ok).toBe(false);
  });

  it('相手の 在る PayPay は 送る 時と 同じく 現金（job-sync.js の 3分けと 同じ）', () => {
    const r = U.uchiwake({
      fare_total_yen: 9000,
      trips: [T(2000, 'denshi', 'c1'), T(3000, 'denshi'), T(4000, 'invoice', 'c2')],
    });
    expect(r).toEqual({ ok: true, genkin: 2000, paypay: 3000, seikyu: 4000 });
  });
});
