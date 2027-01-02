'use strict';
// ============================================================
// ★★その日に 入れる 分（実費・電子決済）の 読み書き★★ 2026-09-07
//
//   ★司さんの言葉★「フッターに作れってこやろがぼけ」
//     ⇒ 入力は ★下の 帯（フッター）の「入力」★＝1枚の 画面に なった。
//     ⇒ 売上表（uriage.html）と 入力画面（nyuryoku.html）で
//       ★同じ 決まりを 2か所に 書かない★ 為に ここへ 出した。
//
//   ★ここが 持つ 決まり★
//     ①古い 3つ（toll/bridge/other）は ★列★／会社が 足した 物は ★expenses★
//       ＝古い 列は 消しません（前の 記録が 読めなくなる 事故を 防ぐ）
//     ②実費は dk_shift_edits（1回の 業務ごと）
//     ③電子決済 は dk_day_extras（会社×日）
//     ★元データ（dk_shifts / dk_trips）には 1行も 書きません★
//     ★お金の 計算（料金・距離）は ここには 在りません★
// ============================================================

(function (global) {
  const FURUI = { toll: 'toll_yen', bridge: 'bridge_yen', other: 'other_yen' };

  // ★打った 字を 揃える★ 2026-10-30（全角の 数字・点→半角・桁の 区切り「,」・円¥ を 除き 前後の 空白を 落とす）
  //   前は「1,000」を parseInt で 1円・数の 欄（type=number）は 空＝0円に して 黙って 保存した
  //   shousuu＝小数の 欄（時数・距離）＝「,」「，」は 消さない（「1,5」を 15 に しない＝崩れた 字で 止める・対立役 10-30 止1）
  //   空白は ★前後だけ★ 落とす（途中の 空白＝「7 5」は 崩れた 字＝75 に しない・対立役 10-30 止A）
  function seiri(v, shousuu) {
    const t = String(v == null ? '' : v).replace(/[０-９．]/g, function (c) {
      return c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xfee0);
    });
    return (shousuu ? t : t.replace(/[,，円¥￥]/g, '')).trim();
  }
  // ★金額・回数の 欄の 字を 読む★ 2026-10-30：空＝0／0以上の 整数＝その 数／★読めない 字＝undefined（送らない）★
  function yomuEn(value) {
    const t = seiri(value);
    if (t === '') return 0;
    if (!/^\d+$/.test(t)) return undefined;
    const n = Number(t);
    return Number.isSafeInteger(n) ? n : undefined;
  }
  // ★距離（km）・時数の 欄の 字を 読む★：空＝null／0以上の 数（小数 可）＝その 数／読めない 字＝undefined
  function yomuKm(value) {
    const t = seiri(value, true);
    if (t === '') return null;
    if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
    return Number(t);
  }

  function seisuu(v) {
    const n = parseInt(typeof v === 'number' ? v : seiri(v), 10);
    return isFinite(n) && n > 0 ? n : 0;
  }

  // ★1つの 名前の 今の 額★（古い 列でも 足した 物でも 同じ 呼び方で 読める）
  function ima(e, kindId) {
    if (!e) return 0;
    const f = FURUI[kindId];
    if (f) return e[f] || 0;
    const x = e.expenses || {};
    return x[kindId] || 0;
  }

  // ★1回ぶんの 実費の 合計★（★売上から 引く 物★は 呼ぶ側が 選ぶ）
  function goukei(e, kinds, hiku) {
    let g = 0;
    (kinds || []).forEach(function (k) {
      if (hiku && !hiku(k)) return;
      g += ima(e, k.kind_id) || 0;
    });
    return g;
  }

  // ★★請求書の 欄の 字を 読む★★ 2026-10-30（★2027-01-02 B9★ 車×日に 1つ＝手で 入れた 日の 車も 同じ・書くのは 倉庫の 口 dk_seikyu_hi だけ）
  //   司さん 10-29「メーターの方で請求書押してるんやから請求書も自動で反映されるようにしろ」
  //   空＝null（メーターで 請求書を 押した 額＝請求書アプリの 明細を 使う）／0以上の 整数＝打った 額（0＝この 車は 請求書 なし）
  //   読めない 字も null（前の 様に 0 に すると 黙って「請求書 なし」に なる）
  function yomuSeikyu(value) {
    const t = seiri(value);
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t);
    return Number.isSafeInteger(n) ? n : null;
  }
  // 回の 行に 請求書の 古い 額が 在るか（★引っ越し（supabase/apply-seikyu-hi-hikkoshi.sql）の 前だけ 在る★・新しくは 書かない）
  function seikyuUtta(e) {
    return (
      !!e && typeof e.seikyu_yen === 'number' && Number.isInteger(e.seikyu_yen) && e.seikyu_yen >= 0
    );
  }

  // ★★メーターの 車の 電子決済の 欄の 字を 読む★★ 2026-12-19 DENSHI1（司さん 12-18「請求書と同じにしろ」）
  //   空＝null（メーターで 電子決済を 押した 額）／0以上の 整数＝打った 額（0＝この 車は 電子決済 なし）
  //   読めない 字も null（yomuSeikyu の 写し）
  function yomuDenshi(value) {
    return yomuSeikyu(value);
  }
  // 倉庫の 1行に 電子決済の 額が 打って あるか（null・undefined＝メーターの 額）
  function denshiUtta(e) {
    return (
      !!e &&
      typeof e.denshi_uchi_yen === 'number' &&
      Number.isInteger(e.denshi_uchi_yen) &&
      e.denshi_uchi_yen >= 0
    );
  }

  // ★★打った 1つの 欄だけを 送る★★ 2027-01-02 T1（紙 reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v3_T1.md）
  //   前は 手元の 他の 欄も 一緒に 送った＝別の 端末が 後から 直した 額を、開いた ままの 画面の 古い 額に 戻した。
  //   送らない 列は merge-duplicates が 倉庫の 値の まま 残す ⇒ 最後に 直した 物が 正
  //   列の 欄＝{ retsu:{ 列: 値 } }／会社が 足した 物＝{ keihi:{ 鍵: 額 } }（倉庫の 関数が 鍵1つだけ 直す）
  function retsuKeihi(field, v) {
    const o = {};
    if (FURUI[field]) o[FURUI[field]] = v;
    else if (field.indexOf('_yen') > 0)
      o[field] = v; // ★前からの 呼び方（toll_yen 等）も そのまま 通す★
    else {
      o[field] = v;
      return { keihi: o };
    }
    return { retsu: o };
  }
  // メーターの 回（dk_shift_edits）の 1欄
  function uchiKai(field, value) {
    // ★DENSHI1：電子決済は 空＝null（メーターの 額）・0＝なし★（請求書は 回に 書かない）
    if (field === 'denshi_uchi_yen') return { retsu: { denshi_uchi_yen: yomuDenshi(value) } };
    return retsuKeihi(field, seisuu(value));
  }

  // ★行が まだ 無い 時に 出来る 行★＝倉庫の 既定値（送らない 列は この 値に なる）
  const KARA_KAI = {
    toll_yen: 0,
    bridge_yen: 0,
    other_yen: 0,
    other_label: '',
    note: '',
    hours: null,
    expenses: null,
    denshi_yen: null,
    uriage_yen: null,
    uriage_at: null,
    trip_count_naoshi: null,
    actual_total_m_naoshi: null,
    total_distance_m_naoshi: null,
    denshi_uchi_yen: null,
    denshi_uchi_kieta: null,
  };
  const KARA_HI = {
    sales_yen: 0,
    hours: 0,
    toll_yen: 0,
    bridge_yen: 0,
    other_yen: 0,
    trip_count: 0,
    note: '',
    expenses: {},
    denshi_yen: null,
    actual_total_m: null,
    total_distance_m: null,
    // 窓の 列（行が 出来ただけ＝請求書の 額も 事も 無い）
    seikyu_hi_yen: null,
    seikyu_jun: null,
    seikyu_ato: 0,
    seikyu_ban: null,
  };

  // 行に 打った 物だけを 重ねた 写し（元の 行は 触らない）
  function noseru(gyou, uchi) {
    const g = Object.assign({}, gyou, uchi.retsu);
    if (uchi.keihi) g.expenses = Object.assign({}, g.expenses, uchi.keihi);
    return g;
  }
  // ★保存の 返り★＝行の 形（手元の 行＋打った 物）。見えない 持ち物 okutta＝送った 物だけ（kasaneru が 使う）
  function kaeriTsukuru(gyou, uchi) {
    const g = noseru(gyou, uchi);
    g.updated_at = new Date().toISOString();
    Object.defineProperty(g, 'okutta', { value: uchi });
    return g;
  }
  // ★★返事を 受ける★★＝返事が 来た 時の 今の 行（ima）へ 送った 物だけを 写す（返事が 逆順でも 他の 欄を 戻さない）
  //   今の 行が 無ければ 返りごと。okutta が 無い 返り（売上の 直し 等）は 今まで 通り 重ねる
  function kasaneru(ima, kaeri) {
    if (!ima) return Object.assign({}, kaeri);
    return kaeri.okutta ? noseru(ima, kaeri.okutta) : Object.assign({}, ima, kaeri);
  }

  // 1行を 送る（鍵＋打った 列 1つ＋updated_at）
  function okuruRetsu(sess, saki, kagi, retsu) {
    return global.DKSession.rest(sess, saki, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(
        Object.assign({}, kagi, retsu, { updated_at: new Date().toISOString() })
      ),
    }).then(function (r) {
      if (!r.ok) throw r;
    });
  }
  // ★足した 経費を 鍵1つだけ 直す★（supabase/apply-keihi-1kagi.sql）。{ok:true} で なければ 保存の 失敗
  //   ★古い 丸ごとの 保存へ 落とさない★（関数が 無い 線でも 失敗の 字）
  function okuruKeihi(sess, kansuu, kagi, keihi) {
    const k = Object.keys(keihi)[0];
    return global.DKSession.rest(sess, 'rpc/' + kansuu, {
      method: 'POST',
      body: JSON.stringify(Object.assign({}, kagi, { p_kagi: k, p_yen: keihi[k] })),
    }).then(function (r) {
      if (!r.ok) throw r;
      return r.json().then(function (j) {
        if (!j || j.ok !== true) throw r;
      });
    });
  }

  // ★実費を 保存する★（ok なら 行の 形を 返す＝kaeriTsukuru）
  //   cur … 今 手元に 在る 1行（無ければ {}）。★送る 中身には 使わない★
  function saveJippi(sess, shiftId, companyId, cur, field, value) {
    const uchi = uchiKai(field, value);
    const kagi = { shift_id: shiftId, company_id: companyId };
    const okuri = uchi.retsu
      ? okuruRetsu(sess, 'dk_shift_edits?on_conflict=shift_id', kagi, uchi.retsu)
      : okuruKeihi(sess, 'dk_keihi_kai', { p_company: companyId, p_shift: shiftId }, uchi.keihi);
    return okuri.then(function () {
      const moto = cur && cur.shift_id ? cur : Object.assign({}, KARA_KAI, cur, kagi);
      return kaeriTsukuru(moto, uchi);
    });
  }

  // ★★メーターの 車の 売上を 事務所が 直す★★ 2026-10-14（司さん「金額の修正もできんやないか」）
  //   dk_shift_edits の uriage_yen・uriage_at だけ 送る（他の 列を 古い 値で 上書きしない）。
  //   v は 読み終えた 値（UriageAgg.yomuUriage）＝0以上の 整数 か null（メーターに 戻す）
  //   請求書の 一覧で 後から 直すと dk-fix-fare が 空に 戻す＝後から 直した 方が 勝つ
  function saveUriage(sess, shiftId, companyId, v) {
    const ima = new Date().toISOString();
    const body = {
      shift_id: shiftId,
      company_id: companyId,
      uriage_yen: v,
      uriage_at: v === null ? null : ima,
      updated_at: ima,
    };
    return global.DKSession.rest(sess, 'dk_shift_edits?on_conflict=shift_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(body),
    }).then(function (r) {
      if (!r.ok) throw r;
      return body;
    });
  }

  // ★★メーターの 車の 回数・実車距離・総走行距離を 事務所が 直す★★ 2026-10-25
  //   （司さん「全部の車に自動反映できるもので（修正できるように）つけろよ」）
  //   dk_shift_edits の その 1列（*_naoshi）と updated_at だけ 送る（他の 列を 古い 値で 上書きしない）。
  //   col は 直しの 列名だけ。v は 0以上の 整数（回・m）か null（メーターに 戻す）
  const KAZU_RETSU = ['trip_count_naoshi', 'actual_total_m_naoshi', 'total_distance_m_naoshi'];
  function saveKazu(sess, shiftId, companyId, col, v) {
    if (KAZU_RETSU.indexOf(col) < 0) return Promise.reject(new Error('知らない 列: ' + col));
    if (v !== null && !(typeof v === 'number' && Number.isInteger(v) && v >= 0))
      return Promise.reject(new Error('0以上の 整数で ない: ' + v));
    const body = {
      shift_id: shiftId,
      company_id: companyId,
      updated_at: new Date().toISOString(),
    };
    body[col] = v;
    return global.DKSession.rest(sess, 'dk_shift_edits?on_conflict=shift_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(body),
    }).then(function (r) {
      if (!r.ok) throw r;
      return body;
    });
  }

  // ★★走った 記録が 無い 日の 実費★★ 2026-09-08（司さん「入力するとこ出しとけや」）
  //   ★入れる 棚★ daikome.dk_manual_days（会社×日×車）＝「手で 入れた 1日ぶん」
  //   ★売上は 0 の まま★（実費だけ 入れる）＝走っていない 日に 売上は 立たない
  //   ★決まりは 上と 同じ★（打った 1つだけ 送る・古い 3つは 列／足した 物は 鍵1つ）
  function uchiHi(field, value) {
    // ★★車の 時間（時数）★★ 2026-10-23（司さん「入力の各車ごとに経費の下に時数」）
    //   ★小数（0.25 刻み 等）★＝整数に 丸めない。空・0・読めない ⇒ 0（乗った人が 居ても 給料は 出ない＝入れ漏れの 印が 出る）
    if (field === 'hours') {
      const h = parseFloat(seiri(value, true));
      return { retsu: { hours: isFinite(h) && h > 0 ? h : 0 } };
    }
    // ★★回数・実車距離・総走行距離★★ 2026-10-05（司さん「車ごとに回数や実車距離や総走行距離を入れる欄」）
    //   距離は ★画面では km★・しまうのは ★メートル★（メーターの dk_shifts と 同じ 単位）。
    if (field === 'actual_total_km' || field === 'total_distance_km') {
      const km = parseFloat(seiri(value, true));
      const o = {};
      o[field.replace('_km', '_m')] = isFinite(km) && km > 0 ? Math.round(km * 1000) : null;
      return { retsu: o };
    }
    if (field === 'trip_count') return { retsu: { trip_count: seisuu(value) } };
    return retsuKeihi(field, seisuu(value));
  }
  function saveTebiki(sess, companyId, hi, deviceId, cur, field, value) {
    const uchi = uchiHi(field, value);
    const kagi = { company_id: companyId, work_date: hi, device_id: deviceId };
    const okuri = uchi.retsu
      ? okuruRetsu(
          sess,
          'dk_manual_days?on_conflict=company_id,work_date,device_id',
          kagi,
          uchi.retsu
        )
      : okuruKeihi(
          sess,
          'dk_keihi_kuruma',
          { p_company: companyId, p_hi: hi, p_device: deviceId },
          uchi.keihi
        );
    return okuri.then(function () {
      return kaeriTsukuru(cur || Object.assign({}, KARA_HI, kagi), uchi);
    });
  }

  // ★★手で 入れた 1日ぶんを 消す★★ 2026-10-23（給料の 画面の「この車を消す」を 入力の 画面へ 移した）
  //   その 日の その 車の 1行だけ（メーターの 記録は 消さない）
  function delTebiki(sess, companyId, hi, deviceId) {
    return global.DKSession.rest(
      sess,
      'dk_manual_days?company_id=eq.' +
        encodeURIComponent(companyId) +
        '&work_date=eq.' +
        encodeURIComponent(hi) +
        '&device_id=eq.' +
        encodeURIComponent(deviceId),
      { method: 'DELETE' }
    ).then(function (r) {
      if (!r.ok) throw r;
      return true;
    });
  }

  // ★電子決済（その日に 受け取った 分）を 保存する★
  function saveDenshi(sess, companyId, hi, value) {
    const v = seisuu(value);
    return global.DKSession.rest(sess, 'dk_day_extras?on_conflict=company_id,pay_date', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({
        company_id: companyId,
        pay_date: hi,
        denshi_yen: v,
        updated_at: new Date().toISOString(),
      }),
    }).then(function (r) {
      if (!r.ok) throw r;
      return v;
    });
  }

  // ★★画面・紙に 出す 実費の 名前の 決まり（1か所）★★ 2026-10-20（司さん「会社で設定したものがここや月次などに反映されるんやろが」）
  //   kinds  … 会社設定の 一覧（dk_expense_kinds を 絞らずに）。読めない・空 ⇒ 今までの 3つ
  //   gakuOf … その 月（その 範囲）に 入っている 額（kind_id ⇒ 円）
  //   o.nyuryoku … 打つ 欄（「使う」を 外した 物は 出さない＝入力の 画面と 同じ）
  //   o.mieta    … 一度 出した 物（0 を 打っても その 場では 欄を 消さない＝打ち直せる）
  //   出す＝消していない 物 ＋ ★消した・一覧に 行が 無い 物でも その 月に 額が 在れば★（隠れたまま 引かれる 事を 作らない）
  //   ★お金は 見ない★（引く 額は js/uriage-agg.js deductOf＝名前の 一覧に 関わらず 前と 同じ）
  const FURUI_NA = { toll: '高速代', bridge: '橋代', other: 'その他' };
  function mieruKinds(kinds, gakuOf, o) {
    o = o || {};
    const gaku =
      typeof gakuOf === 'function'
        ? gakuOf
        : function () {
            return 0;
          };
    const mieta = o.mieta || {};
    if (!Array.isArray(kinds) || !kinds.length)
      return ['toll', 'bridge', 'other'].map(function (k) {
        return { kind_id: k, label: FURUI_NA[k] };
      });
    // 同じ kind_id が 2行 在る 時は 消していない 行を 使う（対立役 3回目 指4）
    const yoi = {};
    kinds.forEach(function (k) {
      if (!k || !k.kind_id) return;
      const m = yoi[k.kind_id];
      if (!m || (m.deleted_at && !k.deleted_at)) yoi[k.kind_id] = k;
    });
    const out = [];
    const mita = {};
    kinds.forEach(function (k0) {
      if (!k0 || !k0.kind_id || mita[k0.kind_id]) return;
      mita[k0.kind_id] = 1;
      const k = yoi[k0.kind_id];
      const ikiteru = !k.deleted_at && (!o.nyuryoku || k.active !== false);
      if (ikiteru || gaku(k.kind_id) > 0 || mieta[k.kind_id])
        out.push({ kind_id: k.kind_id, label: k.label || FURUI_NA[k.kind_id] || k.kind_id });
    });
    ['toll', 'bridge', 'other'].forEach(function (k) {
      if (!mita[k] && (gaku(k) > 0 || mieta[k])) out.push({ kind_id: k, label: FURUI_NA[k] });
    });
    return out;
  }

  global.JippiHozon = {
    mieruKinds: mieruKinds,
    FURUI: FURUI,
    seisuu: seisuu,
    seiri: seiri,
    yomuEn: yomuEn,
    yomuKm: yomuKm,
    ima: ima,
    goukei: goukei,
    kasaneru: kasaneru,
    yomuSeikyu: yomuSeikyu,
    seikyuUtta: seikyuUtta,
    yomuDenshi: yomuDenshi,
    denshiUtta: denshiUtta,
    saveJippi: saveJippi,
    saveUriage: saveUriage,
    saveKazu: saveKazu,
    saveTebiki: saveTebiki,
    delTebiki: delTebiki,
    saveDenshi: saveDenshi,
  };
})(window);

// ============================================================
// ★★まだの字（打った 字は 保存が 通るまで 消さない）★★ 2027-01-02 Y1
//   打った 瞬間に 表へ 入れ、保存が 通るまで 出さない。ここは 表と 比べだけ（画面・通信は 知らない）
//   鍵＝日|欄の 種類|行。姿＝utta（まだ 送っていない）／machi（返事待ち）／dame（読めない 字・転び・門）
//   ★別の js に しない★＝事務所の 配信は 別の repo の 名簿（1本ずつ）＝新しい js は 名簿に 載るまで 404
// ============================================================
(function (global) {
  // ★塗る字★＝塗る 口が その 欄に 書く 字（画面の HTML を 作る 口も 比べも ここから 取る＝写しの 式を 作らない）
  const en = function (v) {
    return String(global.JippiHozon.seisuu(v) || ''); // 倉庫の 0 は 空に 描く 欄
  };
  const kmJi = function (m) {
    return String(Math.round(m / 100) / 10);
  };
  const nuru = {
    // メーターの 車の 実費・電子決済（打った 0 は「0」）
    s: function (e, f) {
      const J = global.JippiHozon;
      if (f === 'denshi_uchi_yen') return J.denshiUtta(e) ? String(e.denshi_uchi_yen) : '';
      if (f === 'denshi_yen') return en(e && e.denshi_yen);
      return String(J.ima(e, f) || '');
    },
    // 手で 入れた 日（dk_manual_days の 1行）
    d: function (t, f) {
      t = t || {};
      if (f === 'sales_yen' || f === 'denshi_yen') return en(t[f]);
      if (f === 'trip_count') return t.trip_count ? String(t.trip_count) : '';
      if (f === 'hours') return Number(t.hours) > 0 ? String(t.hours) : '';
      if (f === 'actual_total_km' || f === 'total_distance_km') {
        const m = Number(t[f.replace('_km', '_m')]);
        return isFinite(m) && m > 0 ? kmJi(m) : '';
      }
      return String(global.JippiHozon.ima(t, f) || '');
    },
    // メーターの 売上の 直し（読めない 直しは 空）
    uri: function (s, e) {
      const aru = !!e && e.uriage_yen !== null && e.uriage_yen !== undefined;
      return aru && global.UriageAgg.uriageOf(s, e) !== null ? String(e.uriage_yen) : '';
    },
    // メーターの 車の 時数（0 は「0」）
    jikan: function (e) {
      const v = global.JisuuHozon.yomuCarJikan(e && e.hours);
      return v === null || v === undefined ? '' : String(v);
    },
    // メーターの 車の 回数・距離の 直し（0 は「0」）
    kazu: function (e, col) {
      const v = e && e[col];
      if (!(typeof v === 'number' && Number.isInteger(v) && v >= 0)) return '';
      return col === 'trip_count_naoshi' ? String(v) : kmJi(v);
    },
    // 乗った人の 時数
    hito: function (w) {
      return w && Number(w.hours) > 0 ? String(w.hours) : '';
    },
    // 明細・乗車の 額
    gaku: function (v) {
      return String(Number(v) || 0);
    },
  };

  // ★同じ 字か★＝両方 空か、同じ 数（空と 0 は 違う・「3,000」「３０００」は 3000 と 同じ）
  function onaji(a, b, shousuu) {
    const soroe = function (v) {
      return global.JippiHozon.seiri(
        String(v === null || v === undefined ? '' : v).replace(/km|回/gi, ''),
        shousuu
      );
    };
    const x = soroe(a);
    const y = soroe(b);
    if (x === '' || y === '') return x === y;
    return Number(x) === Number(y);
  }

  function tsukuru() {
    const hyou = {}; // 鍵 → { kagi, ji, sugata, no, ban, wake, korobi, mon, meta }
    const okuri = {}; // 鍵 → 返事を 待つ 送り [{ no, ji }]（古い 順）
    const korobi = {}; // 鍵 → true（転んだ 後・通るか 読み直すまで 必ず 送る）
    const gyouMachi = {}; // 行 → 消す・直す 釦の 返事待ちの 数
    const gyouKorobi = {}; // 行 → 日（釦が 転んだ＝倉庫の 行が 分からない・読み直すまで）
    let NO = 0;
    let BAN = 0;

    // 打った（また 打てば「打った」に 戻る）
    function uchi(kagi, ji, meta) {
      const e = hyou[kagi] || { kagi: kagi, no: 0 };
      e.ji = ji;
      e.sugata = 'utta';
      e.ban = ++BAN;
      e.meta = meta || e.meta || {};
      e.wake = '';
      e.korobi = e.mon = false;
      hyou[kagi] = e;
      return e;
    }
    function dame(kagi, wake) {
      const e = hyou[kagi];
      if (!e) return;
      e.sugata = 'dame';
      e.wake = wake;
    }
    // 送る＝番号を 進めて 返事待ち（返り＝番号）
    function okuru(kagi) {
      const no = ++NO;
      const e = hyou[kagi];
      (okuri[kagi] = okuri[kagi] || []).push({ no: no, ji: e ? e.ji : '' });
      if (e) {
        e.sugata = 'machi';
        e.no = no;
      }
      return no;
    }
    // ★欄を 離れた・Enter★ 上から 順に 決める。返り＝{ te: nashi|dame|machi|dasu|okuru, no }
    //   o.itsumo＝触って いれば 同じ 字でも 送る（請求書・B9 の 3）＝元から 空で 空の まま だけ 送らない
    //   o.yomenai＝読めない 字の 訳／o.nuru＝塗る字／o.gyou＝行／o.shousuu＝小数の 欄／o.mon()＝送る 前の 門の 訳
    function hanareru(kagi, o) {
      const e = hyou[kagi];
      if (!e || e.sugata !== 'utta') return { te: 'nashi' };
      if (o.yomenai) {
        dame(kagi, o.yomenai);
        return { te: 'dame' };
      }
      if (!korobi[kagi] && !gyouMachi[o.gyou] && !gyouKorobi[o.gyou]) {
        const q = okuri[kagi] || [];
        const saigo = q[q.length - 1];
        if (!o.itsumo && saigo && onaji(saigo.ji, e.ji, o.shousuu)) {
          e.sugata = 'machi';
          e.no = saigo.no;
          return { te: 'machi' };
        }
        if (!saigo && onaji(o.nuru, e.ji, o.shousuu) && !(o.itsumo && !onaji('', e.ji))) {
          delete hyou[kagi];
          return { te: 'dasu' };
        }
      }
      const mon = o.mon ? o.mon() : '';
      if (mon) {
        dame(kagi, mon);
        return { te: 'dame' };
      }
      return { te: 'okuru', no: okuru(kagi) };
    }
    // ★返事★ 一番 新しい 番号で 姿が 返事待ちの 時だけ 姿を 変える（返り＝変えたか）
    function henji(kagi, no, ok, o) {
      okuri[kagi] = (okuri[kagi] || []).filter(function (x) {
        return x.no !== no;
      });
      if (ok) delete korobi[kagi];
      else korobi[kagi] = true;
      const e = hyou[kagi];
      if (!e || e.no !== no || e.sugata !== 'machi') return false;
      if (ok) delete hyou[kagi];
      else {
        dame(kagi, (o && o.wake) || '');
        e.korobi = true;
        e.mon = !!(o && o.mon);
      }
      return true;
    }
    // 合う 物を 表から 出す（made＝この 番までに 打った 字だけ）
    function kesu(au, made) {
      Object.keys(hyou).forEach(function (k) {
        if ((made === undefined || hyou[k].ban <= made) && au(hyou[k])) delete hyou[k];
      });
    }
    return {
      uchi: uchi,
      dame: dame,
      okuru: okuru,
      hanareru: hanareru,
      henji: henji,
      kesu: kesu,
      dasu: function (kagi) {
        delete hyou[kagi];
      },
      miru: function (kagi) {
        return hyou[kagi] || null;
      },
      ban: function () {
        return BAN;
      },
      ichiran: function () {
        return Object.keys(hyou).map(function (k) {
          return hyou[k];
        });
      },
      gyouMachi: function (gyou, n) {
        gyouMachi[gyou] = Math.max(0, (gyouMachi[gyou] || 0) + n);
      },
      gyouKorobi: function (gyou, hi) {
        gyouKorobi[gyou] = hi;
      },
      // その 日を 読み直せた＝手元は 倉庫の 姿（転んだ 印を 消す。★字は 出さない★）
      yominaoshi: function (hi) {
        Object.keys(korobi).forEach(function (k) {
          if (k.split('|')[0] === hi) delete korobi[k];
        });
        Object.keys(gyouKorobi).forEach(function (g) {
          if (gyouKorobi[g] === hi) delete gyouKorobi[g];
        });
      },
    };
  }

  global.MadaNoJi = { nuru: nuru, onaji: onaji, tsukuru: tsukuru };
})(window);
