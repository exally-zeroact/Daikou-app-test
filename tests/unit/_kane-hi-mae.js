// ★★触らない★★ 2026-12-20 U2a
// 6994d6bad の shukei.html から 1回だけ 切った 元の 本体（kane-hi.js と 同じ 数を 出すかの 物差し）。
// 本体は 1字も 直していない（直すと 物差しで なくなる）。元の グローバルは 包みの 引数の 名前で 渡す。
/* eslint-disable */
'use strict';
function meterHiTsukuru(shifts, dateOf, ireru, utta) {
  var hi = {};
  var dame = '';
  (shifts || []).forEach(function (s) {
    if (!s || s.excluded === true) return;
    var v = s.denshi_meter_yen;
    if (v === null || v === undefined) return;
    var d = dateOf(s.started_at);
    if (!d || !ireru(d)) return;
    if (utta && utta(s, d)) return;
    var fare = s.fare_total_yen === null || s.fare_total_yen === undefined ? 0 : s.fare_total_yen;
    if (
      typeof v !== 'number' ||
      !isFinite(v) ||
      v < 0 ||
      Math.floor(v) !== v ||
      typeof fare !== 'number' ||
      !(v <= fare)
    ) {
      if (!dame)
        dame =
          'メーターの 電子決済が 読めません（' +
          Number(d.slice(5, 7)) +
          '月' +
          Number(d.slice(8, 10)) +
          '日の 業務）';
      return;
    }
    if (v) hi[d] = (hi[d] || 0) + v;
  });
  return { hi: hi, dame: dame };
}
function denshiKurumaHi(o) {
  var out = { uchi: {}, utta: {}, sha: {}, kieta: [], dame: '' };
  if (o.sen === 'nai') return out; // ★列が 無い 倉庫＝今の 数（打った 額は 全部 空と 同じ）★
  var YOMENAI = '電子決済の 打った 額を 読めません（通信）。もう一度 読んでください';
  if (o.sen !== 'aru' || !Array.isArray(o.ochi)) {
    out.dame = YOMENAI;
    return out;
  }
  var hiNa = function (d, dev) {
    return Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日 ' + o.na(dev);
  };
  var edBy = {};
  var kagiNai = false;
  (o.edits || []).forEach(function (e) {
    if (!e || !e.shift_id) return;
    if (!('denshi_uchi_yen' in e) || !('denshi_uchi_kieta' in e)) kagiNai = true;
    edBy[e.shift_id] = e;
  });
  if (kagiNai) {
    out.dame = YOMENAI;
    return out;
  }
  var kietaBy = {};
  var dameHi = '';
  (o.shifts || []).forEach(function (s) {
    if (!s || !s.shift_id) return;
    var d = o.dateOf(s.started_at);
    if (!d || !o.ireru(d)) return;
    var dev = s.device_id;
    var e = edBy[s.shift_id];
    // ★空に 戻した 知らせ★（除いた 回も）
    if (e && e.denshi_uchi_kieta !== null && e.denshi_uchi_kieta !== undefined) {
      var kk = d + '|' + dev;
      if (!kietaBy[kk]) {
        kietaBy[kk] = { hi: d, dev: dev, n: 0 };
        out.kieta.push(kietaBy[kk]);
      }
      kietaBy[kk].n += Number(e.denshi_uchi_kieta) || 0;
    }
    if (s.excluded === true) return;
    var c = ((out.sha[d] = out.sha[d] || {})[dev] = out.sha[d][dev] || {
      uchi: 0,
      meter: 0,
      utta: false,
    });
    var m = s.denshi_meter_yen;
    if (typeof m === 'number' && isFinite(m)) c.meter += m;
    var v = e ? e.denshi_uchi_yen : null;
    if (v === null || v === undefined) return;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
      if (!dameHi) dameHi = '電子決済の 打った 額を 読めません（' + hiNa(d, dev) + '）';
      return;
    }
    c.utta = true;
    c.uchi += v;
    (out.utta[d] = out.utta[d] || {})[dev] = true;
    out.uchi[d] = (out.uchi[d] || 0) + v;
  });
  if (dameHi) {
    out.dame = dameHi;
    return out;
  }
  // ★空に 戻せなかった（ochi）＋打った 額＝止める★（除いた 回の 印も）
  var shBy = {};
  (o.shifts || []).forEach(function (s) {
    if (s && s.shift_id) shBy[s.shift_id] = s;
  });
  o.ochi.some(function (r) {
    var s = r && shBy[r.shift_id];
    if (!s) return false;
    var d = o.dateOf(s.started_at);
    if (!d || !o.ireru(d) || !(out.utta[d] && out.utta[d][s.device_id])) return false;
    out.dame =
      'メーターの 電子決済が 変わった 時に、打った 額を 空に 戻せませんでした（' +
      hiNa(d, s.device_id) +
      '）。入力で この 車の 電子決済を 空に するか 打ち直して ください';
    return true;
  });
  return out;
}
function denshiPaysTsukuru(o) {
  var pays = [];
  var higotoNoTsuki = {};
  // ★車ごとが 1件でも 在る 月は ★車ごとだけ★ を 使う（二重に 数えない）
  var kurumaNoTsuki = {};
  Object.keys(o.kuruma).forEach(function (d) {
    if (!o.tsukiNoHi(d) || !o.kuruma[d]) return;
    kurumaNoTsuki[o.tsukiKagi(d)] = true; // ★二重 防ぎも 会社の 期間の 月で★
    higotoNoTsuki[o.tsukiKagi(d)] = true;
    pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.kuruma[d] });
  });
  Object.keys(o.hiDe).forEach(function (d) {
    if (!o.tsukiNoHi(d) || !o.hiDe[d]) return;
    // ★車ごとが 在る 月は 日ごとを 足さない★
    if (kurumaNoTsuki[o.tsukiKagi(d)]) return;
    higotoNoTsuki[o.tsukiKagi(d)] = true;
    pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.hiDe[d] });
  });
  // 月ごとの 電子決済 手入力を「その月の 期間の 頭の 日ぶん」として足す（末日の 会社＝1日・今まで 通り）
  //   鍵 'YYYY-MM'＝期間の 名前の 月（2026-10-24 会社の 締め日・叩き役 K-5）
  Object.keys(o.pp).forEach(function (k) {
    var ky = Number(k.slice(0, 4));
    var km = Number(k.slice(5, 7));
    if (ky !== o.year || !(km >= 1 && km <= 12) || !o.pp[k]) return;
    if (higotoNoTsuki[k]) return; // ★日ごとが 在る 月は 足さない★
    pays.push({ pay_date: o.kikanStart(km), invoice_yen: 0, denshi_yen: o.pp[k] });
  });
  // ★メーター分★（手入力の 優先の 後・higotoNoTsuki を 立てない）
  Object.keys(o.meter).forEach(function (d) {
    if (!o.tsukiNoHi(d) || !o.meter[d]) return;
    pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.meter[d], meter: true });
  });
  // ★DENSHI1 打った 額★＝その 車日の メーター分の 置き換え＝メーター分と 同じ 道（higotoNoTsuki を 立てない）・表は「手」の 列
  Object.keys(o.uchi || {}).forEach(function (d) {
    if (!o.tsukiNoHi(d) || !o.uchi[d]) return;
    pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.uchi[d] });
  });
  return pays;
}
// 元の kamiUriageHi（グローバル CTX・PAYS・kikanOf を 引数で）
function maeUriageHi(CTX, PAYS, kikanOf, tsuki) {
  function kamiUriageHi(tsuki) {
    var hi = {};
    var ban = {};
    kikanOf(tsuki).dates.forEach(function (d0, i) {
      ban[d0] = i + 1;
    });
    function masu(d) {
      if (!hi[d]) hi[d] = { uriage: 0, keihi: 0, seikyu: 0, denshi: 0, genkin: 0 };
      return hi[d];
    }
    var by = (CTX && CTX.byDate) || {};
    Object.keys(by).forEach(function (date) {
      var d = ban[date];
      if (!d) return;
      var cars = by[date] || {};
      var x = masu(d);
      Object.keys(cars).forEach(function (dev) {
        var c = cars[dev];
        if (!c) return;
        x.uriage += (Number(c.sales) || 0) - (Number(c.expense) || 0);
        x.keihi += Number(c.expense) || 0;
      });
    });
    (PAYS || []).forEach(function (p2) {
      if (!p2) return;
      var d = ban[String(p2.pay_date || '').slice(0, 10)];
      if (!d) return;
      var x = masu(d);
      x.seikyu += Number(p2.invoice_yen) || 0;
      x.denshi += Number(p2.denshi_yen) || 0;
    });
    Object.keys(hi).forEach(function (d) {
      hi[d].genkin = hi[d].uriage - hi[d].seikyu - hi[d].denshi;
    });
    return hi;
  }
  return kamiUriageHi(tsuki);
}
// 元の recalc の 塊（var pays … PAYS = pays;）。グローバルは 引数・知らせの 2つは 写しを 取る だけ
function maePays(
  PAYMENTS,
  RAW,
  PayrollDaily,
  num,
  JippiHozon,
  KAISHA_KAZU,
  CTX,
  MEISAI_HI,
  tsukiNoHi,
  tsukiKagi,
  kikanOf,
  DENSHI_HI,
  PP,
  METER,
  DENSHI,
  YEAR
) {
  var SEIKYU_KUICHIGAI, SEIKYU_URI_NASHI, DENSHI_SHIRASE, PAYS, shaHiMoto;
  function denshiShiraseTsukuru(x) {
    shaHiMoto = x;
    return [];
  }
  function seikyuShirase() {}
  var pays = PAYMENTS.slice();
  // ★★日ごとが 在る 月は 日ごとを 使う（二重に 数えない）★★ 2026-09-06
  //   ★司さん★「毎日 入れれるように しろ」
  //   ★前に 入れた 月ごとの 分は 消していません★ので、
  //   ★その月に 日ごとが 1件でも 在れば 月ごとは 使わない★
  // ★★車ごとの 電子決済★★ 2026-09-11（司さん「車毎に 出す」）
  //   ★走った 車★ … dk_shift_edits（業務の 日で 数える）
  //   ★走っていない 車★ … dk_manual_days
  //   ★お金の 計算式は 変えていません★＝今まで通り 足すだけ
  // ★shift_id から 業務を 引く★（日の 切り方は PayrollDaily.dateOf の 1か所）
  var SHIFT_BY_ID = {};
  (RAW.shifts || []).forEach(function (x) {
    if (x && x.shift_id) SHIFT_BY_ID[x.shift_id] = x;
  });
  var kurumaNoHi = {};
  (RAW.edits || []).forEach(function (e) {
    if (!e || !e.denshi_yen) return;
    var sh = SHIFT_BY_ID[e.shift_id];
    if (!sh) return;
    var d = PayrollDaily.dateOf(sh.started_at);
    if (!d) return;
    kurumaNoHi[d] = (kurumaNoHi[d] || 0) + num(e.denshi_yen);
  });
  (RAW.manualDays || []).forEach(function (m) {
    if (!m || !m.denshi_yen || !m.work_date) return;
    var d = String(m.work_date).slice(0, 10);
    kurumaNoHi[d] = (kurumaNoHi[d] || 0) + num(m.denshi_yen);
  });

  // ★★請求書（日ごと）＝入力で 打った 額 か 請求書アプリの 明細★★ 2026-10-06
  //   ★司さん「両方に 対応しろ」★
  //   ★その日 どこかの 車に 打った 額が 在れば その日は 打った 額の 合計★／無ければ 明細の 合計
  //   （打った 額と 明細は 鍵で 繋がらない＝両方 足すと 同じ 請求書が 二重に なる・対立役 10-06）
  //   ★下がるのは 現金だけ★（売上・給料は 下げない＝Excel の 式・司さん 1A）
  // ★★2026-10-30 打っていない 車は メーターで 請求書を 押した 額★★（司さん 10-29「請求書も自動で反映されるようにしろ」）
  //   決まり＝★車×日★：その 車の その 日の 回の どれかに 打って あれば 打った 額の 合計（空の 回は 0）、
  //   どれにも 打って いなければ メーターの 額（窓 dk_meisai_gyoumu_goukei・明細の 日＝業務の 日の 分だけ）。
  //   ★1台も 打っていない 日は 今まで 通り 明細の 日の 合計★（車に 結べない 手入れの 明細も 入る）
  //   ★打った 日は Σ車＋手で 入れた 日★＝車に 結べない 明細は 入らない（事務所が 車に 打つ 形・本番 10-30 実測 8日中 6日）
  //   空＝null（メーター）・0＝この 車は 請求書 なし（js/jippi-hozon.js yomuSeikyu）
  var gyoMeter = {};
  (RAW.gyoumuSeikyu || []).forEach(function (g) {
    var sh = g && SHIFT_BY_ID[g.shift_id];
    if (!sh || PayrollDaily.dateOf(sh.started_at) !== String(g.date).slice(0, 10)) return;
    gyoMeter[g.shift_id] = (gyoMeter[g.shift_id] || 0) + num(g.goukei);
  });
  var edBy = {};
  (RAW.edits || []).forEach(function (e) {
    if (e && e.shift_id) edBy[e.shift_id] = e;
  });
  var shaHi = {}; // 日 → 車 → { utta, ji（打った 額）, meter }
  (RAW.shifts || []).forEach(function (x) {
    if (!x || !x.shift_id || x.excluded === true) return;
    var d = PayrollDaily.dateOf(x.started_at);
    if (!d) return;
    var hi = (shaHi[d] = shaHi[d] || {});
    var c = (hi[x.device_id] = hi[x.device_id] || { utta: false, ji: 0, meter: 0 });
    var e = edBy[x.shift_id];
    if (JippiHozon.seikyuUtta(e)) {
      c.utta = true;
      c.ji += e.seikyu_yen;
    }
    c.meter += gyoMeter[x.shift_id] || 0;
  });
  var utta = {};
  var meterHi = {}; // 打った 日の 車に 結べた メーターの 額（知らせの 内訳）
  Object.keys(shaHi).forEach(function (d) {
    var cs = shaHi[d];
    var aru = Object.keys(cs).some(function (k) {
      return cs[k].utta;
    });
    // 会社が 2つ 以上＝明細の 日の 額は 使えない（どの 会社の 物か 決められない）＝どの 日も 車ごとの 額で 数える
    if (!aru && KAISHA_KAZU <= 1) return;
    var g = 0;
    var mg = 0;
    Object.keys(cs).forEach(function (k) {
      g += cs[k].utta ? cs[k].ji : cs[k].meter;
      mg += cs[k].meter;
    });
    utta[d] = g;
    meterHi[d] = mg;
  });
  (RAW.manualDays || []).forEach(function (m) {
    if (!m || !num(m.seikyu_yen) || !m.work_date) return;
    var d = String(m.work_date).slice(0, 10);
    if (utta[d] === undefined) {
      // 手で 入れた 日だけ 打った 日＝メーターの 車は 空＝メーターの 額（本番 10-30 は 0行）
      var cs = shaHi[d] || {};
      utta[d] = 0;
      meterHi[d] = 0;
      Object.keys(cs).forEach(function (k) {
        utta[d] += cs[k].meter;
        meterHi[d] += cs[k].meter;
      });
    }
    utta[d] += num(m.seikyu_yen);
  });
  SEIKYU_KUICHIGAI = [];
  var seikyuHi = {};
  // ★★明細は ★売上が 在る 日だけ★ 使う★★（対立役 10-06）
  //   請求書アプリは 1月から 在るが ダイコメの 売上は 8月から＝売上の 無い 日の 明細を 引くと 現金が マイナスに なる。
  //   ★売上の 在る 月の 中で 売上の 無い 日★の 明細は 数えず 知らせに 出す（売上の 入れ忘れの 合図）。
  var uriHi = {};
  var uriTsuki = {};
  Object.keys((CTX && CTX.byDate) || {}).forEach(function (d) {
    var g = 0;
    Object.keys(CTX.byDate[d]).forEach(function (dev) {
      g += num(CTX.byDate[d][dev].sales);
    });
    if (g > 0) {
      uriHi[d] = true;
      uriTsuki[tsukiKagi(d)] = true; // ★会社の 期間の 月★
    }
  });
  SEIKYU_URI_NASHI = [];
  // ★知らせも その年の 期間の 日だけ★ 2026-10-25（前は 前の 年の 12月 等の 日が 知らせに 混ざった＝お金は 下の 門で 既に 除いて いた）
  Object.keys(MEISAI_HI).forEach(function (d) {
    if (!MEISAI_HI[d] || !tsukiNoHi(d)) return;
    if (!uriHi[d]) {
      if (uriTsuki[tsukiKagi(d)]) SEIKYU_URI_NASHI.push({ hi: d, meisai: MEISAI_HI[d] });
      return;
    }
    seikyuHi[d] = MEISAI_HI[d];
  });
  Object.keys(utta).forEach(function (d) {
    if (MEISAI_HI[d] && MEISAI_HI[d] !== utta[d] && tsukiNoHi(d)) {
      SEIKYU_KUICHIGAI.push({
        hi: d,
        utta: utta[d],
        meisai: MEISAI_HI[d],
        // 車に 結べない 請求書アプリの 額（手で 足した 明細・別の 日へ 動かした 明細 等）
        musubenai: Math.max(0, MEISAI_HI[d] - (meterHi[d] || 0)),
      });
    }
    seikyuHi[d] = utta[d];
  });
  Object.keys(seikyuHi).forEach(function (d) {
    if (!tsukiNoHi(d) || !seikyuHi[d]) return; // ★その年の 期間の 日だけ★
    pays.push({ pay_date: d, invoice_yen: seikyuHi[d], denshi_yen: 0 });
  });
  DENSHI_SHIRASE = denshiShiraseTsukuru(shaHi);
  seikyuShirase();

  // ★電子決済★＝手入力（車＞日＞月）＋メーター分（2026-12-15 B・denshiPaysTsukuru の 1か所）
  denshiPaysTsukuru({
    kuruma: kurumaNoHi,
    hiDe: DENSHI_HI,
    pp: PP,
    meter: METER.hi,
    uchi: DENSHI.uchi,
    tsukiNoHi: tsukiNoHi,
    tsukiKagi: tsukiKagi,
    kikanStart: function (km) {
      return kikanOf(km).start;
    },
    year: YEAR,
  }).forEach(function (p) {
    pays.push(p);
  });
  PAYS = pays; // ★紙も ★同じ 物★ を 見る（自分で 作り直さない）
  return {
    pays: PAYS,
    kuichigai: SEIKYU_KUICHIGAI,
    uriNashi: SEIKYU_URI_NASHI,
    shaHi: shaHiMoto,
    kurumaNoHi: kurumaNoHi,
    shirase: DENSHI_SHIRASE,
  };
}
module.exports = { meterHiTsukuru, denshiKurumaHi, denshiPaysTsukuru, maeUriageHi, maePays };
