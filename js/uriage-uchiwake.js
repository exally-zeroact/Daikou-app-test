// ============================================================
// js/uriage-uchiwake.js
// ★本日売上の 内訳（現金／PayPay／請求書）★ 2026-12-15
//
//   司さん 12-15「赤丸のところに 現金いくら、PayPayがいくら、請求書がいくらか 分けて見せろ」
//   ★決まり★（倉庫へ 送る 形 js/job-sync.js と 同じ 分け方）
//     ・請求書 … payment_type が 'invoice' で 相手（customer_id）が 在る 代行
//     ・PayPay … payment_type が 'denshi' で 相手の 無い 代行（［PayPayで精算］で 終えた 代行）
//     ・現金   … それ以外の 'cash'（相手の 無い 'invoice'・相手の 在る 'denshi' も 現金＝送る 時と 同じ）
//   ★3つの 合計が 本日売上と 合わない・読めない 代行が 在る ⇒ 数を 出さず 止める★
//     （ok:false と 訳。間違った 数を 見せない・feedback_okane_ga_tarinai_nara_tomete_keikoku）
//   ★throw しない・丸めない・作らない★
// ============================================================
(function (global) {
  'use strict';

  function isYen(v) {
    return typeof v === 'number' && isFinite(v) && v >= 0 && Math.floor(v) === v;
  }

  function uchiwake(report) {
    try {
      if (!report || !isYen(report.fare_total_yen) || !Array.isArray(report.trips))
        return { ok: false, riyuu: '売上が 読めません' };
      let genkin = 0;
      let paypay = 0;
      let seikyu = 0;
      for (let i = 0; i < report.trips.length; i++) {
        const t = report.trips[i];
        if (!t || !isYen(t.fare_yen))
          return { ok: false, riyuu: i + 1 + '件目の 料金が 読めません' };
        const pt = t.payment_type;
        const cust = typeof t.customer_id === 'string' && t.customer_id ? t.customer_id : null;
        if (pt === 'invoice' && cust) seikyu += t.fare_yen;
        else if (pt === 'denshi' && !cust) paypay += t.fare_yen;
        else if (
          pt === 'cash' ||
          pt === 'invoice' ||
          pt === 'denshi' ||
          pt === undefined ||
          pt === null
        )
          genkin += t.fare_yen;
        else return { ok: false, riyuu: i + 1 + '件目の 支払の 種類が 読めません' };
      }
      const goukei = genkin + paypay + seikyu;
      if (goukei !== report.fare_total_yen)
        return {
          ok: false,
          riyuu: '内訳の 合計 ¥' + goukei.toLocaleString() + ' が 売上と 合いません',
          goukei: goukei,
        };
      return { ok: true, genkin: genkin, paypay: paypay, seikyu: seikyu };
    } catch (_) {
      return { ok: false, riyuu: '内訳が 読めません' };
    }
  }

  const api = { uchiwake: uchiwake };
  /* eslint-disable no-undef */
  if (global) global.UriageUchiwake = api;
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);
