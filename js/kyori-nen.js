// ============================================================
// js/kyori-nen.js
// ★回数・距離の 元と 足し方（1か所）★ 2026-12-20（司さん「今年間の合計が分からない」）
//
//   月次集計（shukei.html の 回数・距離）に 在った kyoriMoto / kyoriTasu を ★中身を 変えずに★ 写した。
//   売上表（uriage.html）の 回数・距離の 紙の「年間の合計」も ★これを 通す★
//   ＝12月の 紙の 年間の 数 と 月次集計の 年ごとの 合計 が 食い違わない。
//
//   moto(raw, tsukiNoHi)
//     raw＝{ shifts, manualDays }（倉庫の dk_shifts・dk_manual_days の 行）
//     tsukiNoHi(日)＝数える 日なら 1〜12（その 会社の 期間の 月）・数えない 日は 0
//     ★同じ 車・同じ 日に メーターの 記録が 在れば 手入力は 足さない★（給料・売上表と 同じ・二重に 数えない）
//     ★使わない 印の 業務は「その日 走った」に 数えない★（数えると 同じ日の 手入力の 距離が 消える）
//   tasu(list, edits)
//     ★事務所が 直した 回数・距離（dk_shift_edits）を 使う★（UriageAgg.kazuOf の 1か所）
//     返り＝{ kaisuu, jissha（m）, sou（m） }
// ============================================================
(function (global) {
  'use strict';

  /* eslint-disable no-undef */
  function PD() {
    return (
      global.PayrollDaily || (typeof require === 'function' ? require('./payroll-daily.js') : null)
    );
  }
  function UA() {
    return global.UriageAgg || (typeof require === 'function' ? require('./uriage-agg.js') : null);
  }

  /* eslint-enable no-undef */

  function moto(raw, tsukiNoHi) {
    const P = PD();
    const sh = (raw && raw.shifts) || [];
    const aru = {};
    sh.forEach(function (x) {
      if (x && x.excluded !== true) aru[x.device_id + '|' + P.dateOf(x.started_at)] = 1;
    });
    const tebiki = ((raw && raw.manualDays) || []).filter(function (m) {
      if (!m || !m.work_date) return false;
      const hi = String(m.work_date).slice(0, 10);
      return !aru[m.device_id + '|' + hi];
    });
    return sh.concat(P.manualAsShifts(tebiki).shifts).filter(function (x) {
      return x && tsukiNoHi(P.dateOf(x.started_at) || '') > 0;
    });
  }

  function tasu(list, edits) {
    const U = UA();
    const k = { kaisuu: 0, jissha: 0, sou: 0 };
    const ed = {};
    (edits || []).forEach(function (e) {
      if (e && e.shift_id) ed[e.shift_id] = e;
    });
    (list || []).forEach(function (x) {
      if (!x || x.excluded) return;
      const kz = U.kazuOf(x, ed[x.shift_id] || null);
      k.kaisuu += kz.trip_count;
      k.jissha += kz.actual_total_m;
      k.sou += kz.total_distance_m;
    });
    return k;
  }

  const api = { moto: moto, tasu: tasu };
  /* eslint-disable no-undef */
  if (global) global.KyoriNen = api;
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);
