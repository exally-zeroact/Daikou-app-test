/* eslint-disable no-undef */
// ============================================================
// ★あとから代行を直す（追加料金・値引き・請求書）★ 2026-08-05
//
//   ★司さんの指示★
//     「メーターの方のやけど履歴で修正できるようにして
//       その業務押したら追加料金や値引きや請求書などちゃんと編集できな
//       忘れとる時があると思うから」
//
//   ▼絶対に動かさない物
//     ★距離★             … distance_m は1バイトも触らない
//     ★メーターの料金★   … 走った分の料金は再計算しない。そのまま持ち回る。
//     ＝直せるのは★あとから足し引きする物★だけ:  追加料金 / 値引き / 請求先
//
//   ▼直すと3つの帳面がずれるので、必ず全部そろえる
//     ① daikou_history_<日付>   … 運転手が見る履歴（画面）
//     ② 業務の trips[]          … 事務所へ上げる中身（今の業務 or daikou_business_history）
//     ③ dk_synced_shifts        … 「送信済み」の印。★外さないと直しが事務所に届かない★
//
//   ▼お金の式（ここが唯一の正）
//     メーター料金 = 走った分（割増を掛けたあと）
//     合計 = max(0, メーター料金 + 追加料金の合計 − 値引きの合計)
//
//     古い履歴には「メーター料金」が入っていない（合計しか無い）。
//     その時は  メーター料金 = 合計 − 追加料金 + 値引き  で戻す。
//     ★値引きも古い履歴には入っていない＝0として戻す★。
//     この戻し方だと、何も直さなければ★合計は1円も変わらない★（そこが大事）。
// ============================================================
(function (global) {
  'use strict';

  const K_SYNCED = 'dk_synced_shifts';
  const K_BIZ_HISTORY = 'daikou_business_history';
  const RIDE_PREFIX = 'daikou_history_';

  const _num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
  const _arr = (v) => (Array.isArray(v) ? v : []);
  const _sum = (list) => _arr(list).reduce((a, b) => a + _num(b && b.amount), 0);

  // ─────────────────────────────────────────
  // お金の式（純粋・ここだけ見れば金額が分かる）
  // ─────────────────────────────────────────

  // 走った分の料金（割増を掛けたあと）。直しても絶対に変わらない値。
  function meterFareOf(ride) {
    if (!ride) return 0;
    // 新しい履歴は明示的に持っている
    if (typeof ride.meter_fare === 'number' && isFinite(ride.meter_fare)) {
      return Math.round(ride.meter_fare);
    }
    // 古い履歴は合計から戻す（値引きは記録が無いので 0）
    return Math.round(_num(ride.fare) - _sum(ride.extras) + _sum(ride.discounts));
  }

  // 合計。★これがお客に出す金額★
  function totalOf(meterFare, extras, discounts) {
    return Math.max(0, Math.round(_num(meterFare) + _sum(extras) - _sum(discounts)));
  }

  // ★売上を 直接 打つ★ 2026-12-21 司さん（1,800円で お客が 2,000円 くれたら 2,000円と 打つ）
  //   打った 額 − 今の 額（メーター＋追加−値引き・前の「売上の直し」は 除く）の 差を「売上の直し」1行に する。
  //   上げ＝追加料金・下げ＝値引き・同じ＝行 無し。打ち直したら 前の「売上の直し」は 消して 作り直す（積み上がらない）。
  //   走った分の料金は 触らない。typed は 0 以上の 整数（呼び手が 読む）。それ以外＝null（何も 変えない）
  const URI_NAOSHI = '売上の直し';
  function uriageNaoshi(ride, extras, discounts, typed) {
    if (!Number.isSafeInteger(typed) || typed < 0) return null;
    const nokosu = (x) => !(x && x.name === URI_NAOSHI);
    const ex = _arr(extras).filter(nokosu);
    const di = _arr(discounts).filter(nokosu);
    const moto = Math.round(meterFareOf(ride) + _sum(ex) - _sum(di));
    const sa = typed - moto;
    if (sa > 0) ex.push({ name: URI_NAOSHI, amount: sa });
    else if (sa < 0) di.push({ name: URI_NAOSHI, amount: -sa });
    return { extras: ex, discounts: di, total: totalOf(meterFareOf(ride), ex, di) };
  }

  // 直したあとの合計（画面のプレビュー用）
  function previewTotal(ride, edit) {
    const e = edit || {};
    return totalOf(
      meterFareOf(ride),
      e.extras !== undefined ? e.extras : ride && ride.extras,
      e.discounts !== undefined ? e.discounts : ride && ride.discounts
    );
  }

  // ─────────────────────────────────────────
  // 帳面①: 運転手が見る履歴の1件
  // ─────────────────────────────────────────
  function applyToRide(ride, edit) {
    if (!ride) return ride;
    const e = edit || {};
    const base = meterFareOf(ride); // ★走った分は動かさない★
    const extras = e.extras !== undefined ? _arr(e.extras).slice() : _arr(ride.extras).slice();
    const discounts =
      e.discounts !== undefined ? _arr(e.discounts).slice() : _arr(ride.discounts).slice();

    const out = Object.assign({}, ride, {
      meter_fare: base, // 次からは戻し計算しなくて済むよう残す
      extras: extras,
      discounts: discounts,
      fare: totalOf(base, extras, discounts),
      edited_at: _num(e.now) || null, // 直した印（画面に「修正済み」と出す）
    });

    // 請求先。空にすると現金に戻る。
    if (e.customer !== undefined) {
      const c = e.customer;
      out.customer_id = c && c.customer_id ? c.customer_id : null;
      out.customer_name = c && c.customer_id ? c.customer_name || null : null;
      // 会社を変えたら「誰が乗ったか」は必ず消す（前の客のが残ったら請求書が狂う）
      out.customer_note = null;
    }
    // ★誰が乗ったか(会長/社長/専務など) 2026-08-05★
    //   請求書の備考に入り、そこで小計が分かれる会社がある。選び忘れをここで直せる。
    if (e.customerNote !== undefined) {
      out.customer_note = out.customer_id && e.customerNote ? String(e.customerNote) : null;
    }
    // ★距離には一切代入しない★（元の値は Object.assign がそのまま運ぶ）
    //   「念のため戻す」も書かない。書けば触れる余地が残る。
    return out;
  }

  // ─────────────────────────────────────────
  // 帳面②: 事務所へ上げる代行の1件
  // ─────────────────────────────────────────
  //   ★opt.customer === false＝請求先を 触って いない 保存★ 2026-12-03 K6
  //     請求先（customer_id・名前・現金か 請求書か）には 触らない。誰が乗ったかだけ、請求書の 代行なら 写す。
  //     （前は 行の customer_id:null を そのまま 運び、触って いないのに 請求書が 現金に 化けた）
  function applyToTrip(trip, ride, opt) {
    if (!trip) return trip;
    const sawatta = !(opt && opt.customer === false);
    // ★距離には触れない★（Object.assign が元の値をそのまま運ぶ）
    const out = Object.assign({}, trip, {
      fare_yen: _num(ride && ride.fare), // ★値引き反映済みの実請求額★
    });
    if (!sawatta) {
      // 行と 送る側が 同じ 会社の 時だけ 写す（違う 会社の「社長」を 別の 会社の 請求書に 付けない・taiketsu 任意1）
      if (
        out.customer_id &&
        ride &&
        ride.customer_id === out.customer_id &&
        Object.prototype.hasOwnProperty.call(ride, 'customer_note')
      )
        out.customer_note = ride.customer_note || null;
    } else if (ride && Object.prototype.hasOwnProperty.call(ride, 'customer_id')) {
      const id = ride.customer_id || null;
      out.customer_id = id;
      out.customer_name = id ? ride.customer_name || null : null;
      out.customer_note = id ? ride.customer_note || null : null; // 誰が乗ったか
      // 請求先を 外したら：直す 前の 代行が PayPay（denshi）なら PayPay・他は 現金（2026-12-15 B5）
      out.payment_type = id ? 'invoice' : trip.payment_type === 'denshi' ? 'denshi' : 'cash';
    }
    // ★支払（現金／PayPay）★ 2026-12-15 B5：触った 時だけ・請求先が 無い 時だけ 写す（請求先が 在れば 請求書が 勝つ）
    const pay = opt && opt.payment;
    if ((pay === 'cash' || pay === 'denshi') && !out.customer_id) out.payment_type = pay;
    return out;
  }

  // その代行の 今の 支払（'invoice'／'denshi'／'cash'）。代行に 結べない 時は null（te 窓は 支払の 行を 出さない）。
  //   送る 所（js/job-sync.js）と 同じ 読み＝相手在り＋invoice／相手無し＋denshi／他は 現金。
  function paymentOfTrip(tripKey, currentState, bizHistory) {
    try {
      const f = findShiftOf(tripKey, currentState, bizHistory);
      if (!f) return null;
      const trips = _arr(f.shift && f.shift.trips);
      const t = trips[tripIndexOf(trips, tripKey)];
      if (!t) return null;
      const id = typeof t.customer_id === 'string' && t.customer_id ? t.customer_id : null;
      if (id && t.payment_type === 'invoice') return 'invoice';
      if (!id && t.payment_type === 'denshi') return 'denshi';
      return 'cash';
    } catch (_) {
      return null;
    }
  }

  // 業務の合計を積み直す（1件だけ足し引きせず、trips から数え直す＝ずれない）
  function recountShift(shift) {
    if (!shift) return shift;
    const trips = _arr(shift.trips);
    return Object.assign({}, shift, {
      trips: trips,
      fare_total_yen: trips.reduce((a, t) => a + _num(t && t.fare_yen), 0),
      trip_count: trips.length,
      actual_total_m: trips.reduce((a, t) => a + _num(t && t.distance_m), 0),
    });
  }

  // ─────────────────────────────────────────
  // 帳面③: 「送信済み」の印を外す
  //   ★これを忘れると、直しても事務所には古いままが残る★
  // ─────────────────────────────────────────
  function unmarkSynced(syncedList, shiftStartTime) {
    const key = String(shiftStartTime);
    return _arr(syncedList).filter((k) => String(k) !== key);
  }

  // ★★代行の 突き合わせは「近い 時刻」★★ 2026-10-22（対立役 止1・机の Chrome で 測った）
  //   画面の 履歴の 鍵（ride.trip_key＝current_trip.start_time・index.html）と 業務の trips の start_time
  //   （daikou_last_start）は 別々の Date.now()。間に GPS・メーター・住所引きが 挟まり 1〜2ms ずれる
  //   （開き直して 最初の 代行は 6回中 6回）。前は === で 見て、ずれた 代行は「この 画面だけ」直り
  //   事務所へ 1円も 届かなかった。★鍵より 前 3秒 以内で 一番 近い 代行★を 同じ 代行と 見る。
  //   ★片側だけ★ 2026-10-22（対立役 直1・手元で 再現）：業務の 代行の 時刻（daikou_last_start）は 行の 鍵
  //   （current_trip.start_time）より 先に 書く＝代行は 鍵と 同じか 前にしか ならない。両側に すると、代行の 無い 行
  //   （確定→走行に 戻る→キャンセル で 残る）を 直した 時に 3秒 後に 始まった 隣の 代行の 額を 書き換えた。
  const TRIP_MADO_MS = 3000;
  //   ★ぴったり 同じ 時刻を 先に 探し、無い 時だけ 近さで 探す★（今まで 当たっていた 物は 今まで 通り）
  function tripIndexOf(trips, tripKey, chikaku) {
    const k = _num(tripKey);
    if (!k) return -1;
    const list = _arr(trips);
    const ex = list.findIndex((t) => _num(t && t.start_time) === k);
    if (ex >= 0 || chikaku === false) return ex;
    let best = -1;
    let bestD = TRIP_MADO_MS + 1;
    list.forEach((t, i) => {
      const st = _num(t && t.start_time);
      const d = k - st; // ★鍵より 前の 代行だけ★
      if (st && d >= 0 && d <= TRIP_MADO_MS && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    return best;
  }

  // ★送る側の 同じ 代行の 請求先★ 2026-12-03 K6（履歴の 行が 空でも 宛名を 出す・埋め戻す ため）
  //   無い・現金・壊れた 入力は null（★throw しない★）
  function customerOfTrip(tripKey, currentState, bizHistory) {
    try {
      const f = findShiftOf(tripKey, currentState, bizHistory);
      if (!f) return null;
      const trips = _arr(f.shift && f.shift.trips);
      const t = trips[tripIndexOf(trips, tripKey)];
      if (!t || !t.customer_id) return null;
      return {
        customer_id: t.customer_id,
        customer_name: t.customer_name || null,
        customer_note: t.customer_note || null,
      };
    } catch (_) {
      return null;
    }
  }

  // その代行がどの業務のものか（trip_key = 代行の開始時刻 で突き合わせる）
  function findShiftOf(tripKey, currentState, bizHistory) {
    const k = _num(tripKey);
    if (!k) return null;
    // ぴったり（今の 業務→履歴）を 先に、無ければ 近さ（今の 業務→履歴）
    const list = _arr(bizHistory);
    for (const chikaku of [false, true]) {
      const inTrips = (s) => tripIndexOf(s && s.trips, k, chikaku) >= 0;
      if (currentState && currentState.start_time && inTrips(currentState)) {
        return { where: 'current', shift: currentState, shiftStart: currentState.start_time };
      }
      for (let i = 0; i < list.length; i++) {
        if (inTrips(list[i])) {
          return { where: 'history', shift: list[i], index: i, shiftStart: list[i].start_time };
        }
      }
    }
    return null; // 昔の履歴で trip が残っていない（画面だけ直す）
  }

  // ─────────────────────────────────────────
  // ★★運転手が 直せるのは「その日の 営業」だけ★★ 2026-10-22 司さん
  //   「やっぱり運転手の修正はその日の営業だけにしろ キャンセルや履歴での金額の編集や後から請求書など全て」
  //   「その日の営業」＝「業務終了を押すまで」／「再開してもその日の分しか修正さすな」／切れ目＝「正午」
  //   ＝直せるのは ①今の 業務の 中の 代行 ②業務中（active・ended で ない）③代行の 営業日が 今の 営業日
  //   （営業日＝日本時間で 時刻−12時間 の 日付＝正午より 前の 代行は 前の 日の 分）。終わった 分は 事務所が 直す。
  //   ★判じは ここ 1か所★（履歴の 押せる 印・開く 時・保存の 時・apply が 同じ 物を 呼ぶ）
  // ─────────────────────────────────────────
  const SHOGO_MS = 12 * 60 * 60 * 1000;
  function eigyoubi(ms) {
    const n = _num(ms);
    if (!n) return '';
    const d = new Date(n + 9 * 60 * 60 * 1000 - SHOGO_MS);
    const p = (x) => String(x).padStart(2, '0');
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
  }
  // o = { tripKey, state（Business の 控え）, history（daikou_business_history）, now, readOnly }
  //   返り＝{ ok, reason }（reason＝yomidake／eigyou_owari／betsu_no_gyoumu／mae_no_hi）
  function naoseru(o) {
    const x = o || {};
    if (x.readOnly) return { ok: false, reason: 'yomidake' };
    const st = x.state;
    if (!st || st.active !== true || st.ended === true)
      return { ok: false, reason: 'eigyou_owari' };
    const found = findShiftOf(x.tripKey, st, x.history);
    if (!found || found.where !== 'current') return { ok: false, reason: 'betsu_no_gyoumu' };
    const ima = eigyoubi(x.now === undefined ? Date.now() : x.now);
    if (!ima || eigyoubi(x.tripKey) !== ima) return { ok: false, reason: 'mae_no_hi' };
    return { ok: true, reason: null };
  }
  // 運転手に 出す 字（reason ごと）
  function naosenaiBun(reason) {
    if (reason === 'yomidake') return 'この 画面は 見るだけです（別の 画面で 業務中）。';
    if (reason === 'mae_no_hi')
      return '前の 日の 分は 直せません。事務所に 直して もらってください。';
    if (reason === 'betsu_no_gyoumu')
      return '今の 業務の 代行では ないので 直せません。事務所に 直して もらってください。';
    return '業務終了の 後は 直せません。事務所に 直して もらってください。';
  }

  // ─────────────────────────────────────────
  // 実際に書き換える（localStorage を触るのはここだけ）
  // ─────────────────────────────────────────
  function apply(opts) {
    const o = opts || {};
    const store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return { ok: false, reason: 'no_store' };
    const rideKey = o.rideKey; // 'daikou_history_Mon Aug 04 2026'
    const tripKey = _num(o.tripKey);
    if (!rideKey || !tripKey) return { ok: false, reason: 'bad_key' };

    // ★その日の 営業 だけ★（何も 書く 前に 見る）2026-10-22
    //   読むのは Business の 控え（倉庫の 字は 保存が 転ぶと 業務終了の 前の 古い 状態の まま＝対立役 直3）
    const biz0 =
      o.business !== undefined ? o.business : typeof Business !== 'undefined' ? Business : null;
    let histNow = [];
    try {
      const raw = store.getItem(K_BIZ_HISTORY);
      histNow = raw ? JSON.parse(raw) : [];
    } catch (_) {
      histNow = [];
    }
    let st0 = null;
    try {
      st0 =
        biz0 && typeof biz0.getState === 'function'
          ? biz0.getState()
          : JSON.parse(store.getItem(o.stateKey || 'daikou_business_state') || 'null');
    } catch (_) {
      st0 = null;
    }
    const nao = naoseru({
      tripKey: tripKey,
      state: st0,
      history: histNow,
      now: o.edit && o.edit.now,
      readOnly: !!o.readOnly,
    });
    if (!nao.ok) return { ok: false, reason: nao.reason };

    // ★Business は自分の控えを持っている (2026-08-05・実機で踏んだ)★
    //   倉庫(localStorage)だけ直しても、Business が次に保存した瞬間に
    //   ★控えで上書きされて直しが消える★。業務中は1秒ごとに保存しているので必ず消える。
    //   実測: 直して 1,700円 → GPSが1回来た瞬間に 2,500円 に戻った。
    //   ⇒ ★書く前に控えを流し込み(save)、書いた後に読み直させる(load)★
    //     呼ぶ側に任せると忘れる（同じ配線漏れを何度もやっている）ので、ここで面倒を見る。
    const biz =
      o.business !== undefined ? o.business : typeof Business !== 'undefined' ? Business : null;
    let reloaded = false;
    // ★控えを 倉庫に 書けない 時は 直さない★ 2026-10-22（対立役 直3：書けずに 直すと 古い 倉庫を 読み直し
    //   業務終了した 控えが 業務中に 戻る）
    try {
      if (biz && typeof biz.save === 'function' && biz.save() === false)
        return { ok: false, reason: 'hozon_dekinai' };
    } catch (_) {
      return { ok: false, reason: 'hozon_dekinai' };
    }

    const readJson = (k, d) => {
      try {
        const raw = store.getItem(k);
        return raw ? JSON.parse(raw) : d;
      } catch (_) {
        return d;
      }
    };

    // ① 画面の履歴
    const rides = _arr(readJson(rideKey, []));
    const ri = rides.findIndex((r) => _num(r && r.trip_key) === tripKey);
    if (ri < 0) return { ok: false, reason: 'ride_not_found' };

    // ② 事務所へ上げる分（★行を 直す 前に 探す★ 2026-12-03 K6）
    const bizState = readJson(o.stateKey || 'daikou_business_state', null);
    const bizHist = _arr(readJson(K_BIZ_HISTORY, []));
    const found = findShiftOf(tripKey, bizState, bizHist);
    let resend = false;

    // ★順番が 大事★ 2026-12-03 K6（対立役 止3）
    //   ① 行に 請求先が 無く、送る側の 同じ 代行に 在れば 先に 行へ 写す（古い 履歴は いつも 空だった）
    //   ② その後で 直しを 当てる（誰が乗ったかの 直しが 写した 古い 値に 負けない）
    let ride0 = rides[ri];
    if (ride0 && !ride0.customer_id && found) {
      const c = customerOfTrip(tripKey, null, [found.shift]);
      if (c) ride0 = Object.assign({}, ride0, c);
    }
    const custOpt = {
      customer: !!(o.edit && o.edit.customer !== undefined),
      payment: o.edit ? o.edit.payment : undefined, // 支払（現金／PayPay）を 触った 時だけ（B5）
    };
    // 直す 前の 額（今日の 売上を 直した 分だけ 動かす 為・数で なければ null）2026-12-18 CAND2
    const prevTotal =
      ride0 && typeof ride0.fare === 'number' && isFinite(ride0.fare) ? ride0.fare : null;
    const newRide = applyToRide(ride0, o.edit);
    rides[ri] = newRide;

    if (found) {
      const trips = _arr(found.shift.trips).slice();
      const ti = tripIndexOf(trips, tripKey);
      if (ti >= 0) {
        trips[ti] = applyToTrip(trips[ti], newRide, custOpt);
        // 行の 支払は 見せるだけの 写し（今の 支払は 代行の 方・B5）
        newRide.payment_type = trips[ti].payment_type || 'cash';
        const fixed = recountShift(Object.assign({}, found.shift, { trips: trips }));
        if (found.where === 'current') {
          store.setItem(o.stateKey || 'daikou_business_state', JSON.stringify(fixed));
          // ★控えを倉庫に合わせる（これが無いと次の保存で直しが消える）★
          try {
            if (biz && typeof biz.load === 'function') {
              biz.load();
              reloaded = true;
            }
          } catch (_) {
            /* ignore */
          }
          // ★★2026-09-29 追加＝履歴にも 同じ勤務が 居たら そっちも 直す★★
          //   ★対立役に 叩かれて 見つかった（お金が そのまま ずれる）★
          //     [業務終了] を 押すと business.js:end が ★履歴にも 積む★。
          //     でも state.start_time は 残る（limbo）ので findShiftOf は ★current を 先に 返す★。
          //     ⇒ 直るのは 画面と state だけ。★job-sync が 読むのは 履歴★
          //       （grep: js/job-sync.js に daikou_business_state の字は 0個）
          //     ⇒ 値引きが 届かないどころか ★印を 外して 古い額を わざわざ 送り直す★。
          //     実測: 画面 4,000／state 4,000／★履歴 5,000／送る額 5,000★
          //       ＝値引き 1,000円 を 余計に 請求する。請求先の 付け直しなら ★その代行の 全額★。
          //   ★どちらが 使われるかを 当てるのでなく「居る方を 全部 揃える」★
          try {
            const hi = _arr(bizHist).findIndex(
              (x) => x && _num(x.start_time) === _num(found.shiftStart)
            );
            if (hi >= 0) {
              const hTrips = _arr(bizHist[hi].trips).slice();
              const hti = tripIndexOf(hTrips, tripKey);
              if (hti >= 0) {
                hTrips[hti] = applyToTrip(hTrips[hti], newRide, custOpt);
                bizHist[hi] = recountShift(Object.assign({}, bizHist[hi], { trips: hTrips }));
                store.setItem(K_BIZ_HISTORY, JSON.stringify(bizHist));
              }
            }
          } catch (_) {
            /* 履歴を 直せなくても 画面の 直しは 通す */
          }
        } else {
          bizHist[found.index] = fixed;
          store.setItem(K_BIZ_HISTORY, JSON.stringify(bizHist));
        }
        // ③ 送信済みの印を外す（★直しを事務所へ届ける★）
        const synced = _arr(readJson(K_SYNCED, []));
        const next = unmarkSynced(synced, found.shiftStart);
        if (next.length !== synced.length) {
          store.setItem(K_SYNCED, JSON.stringify(next));
          resend = true;
        }
      }
    }

    // ①は最後に書く（②が落ちても画面と中身がちぐはぐにならない）
    store.setItem(rideKey, JSON.stringify(rides));

    return {
      ok: true,
      ride: newRide,
      total: newRide.fare,
      prevTotal: prevTotal, // 直す 前の 額（CAND2）
      linkedToShift: !!found,
      resend: resend,
      reloaded: reloaded, // 今の業務の控えを読み直したか
      shiftStart: found ? found.shiftStart : null,
    };
  }

  // ─────────────────────────────────────────
  // ★★代行の 取消（精算の 後）★★ 2026-12-18 TORIKESHI 件3（reports/daikome_torikeshi_v8_3tanmatsu.md）
  //   司さん「キャンセルできるようにしとけよ」。直せる 窓は naoseru と 同じ（その日の 営業だけ）。
  //   ★取消の 正は 1つの 名簿★ localStorage 'daikou_torikeshi'＝[{trip_key, shift_start, distance_m, fare_yen,
  //   customer_id, customer_name, payment_type, torikeshi_at}]（足すだけ・trip_key＋shift_start で 1つ）。
  //   業務の 中身は 名簿から 当て直す（ateru＝同じ 入力→同じ 出力）。保存・読み直し・送る 時に 毎回 当てる
  //   ＝古い 控えが 保存しても 取り消した 代行は 生き返らない。画面の 行（daikou_history_*）は 消さない（件4 が 灰色で 見せる）。
  //   売上・回数・実車距離から 外し、距離は 空車へ（司さん 12-18）。
  // ─────────────────────────────────────────
  const K_TORIKESHI = 'daikou_torikeshi';
  const K_TORIKESHI_OKUTTA = 'daikou_torikeshi_okutta'; // 事務所が 受け取った 取消（shift_start:trip_key）
  const _isObj = (v) => !!v && typeof v === 'object';

  // 名簿の 字を 読む。null・空・"null"＝[]／読めない・配列で ない＝kowareta（呼び手が 字を 退けて から 空で 使う）
  function torikeshiParse(raw) {
    if (raw === null || raw === undefined || raw === '') return { list: [], kowareta: false };
    try {
      const v = JSON.parse(raw);
      if (v === null) return { list: [], kowareta: false };
      if (Array.isArray(v)) return { list: v.filter(_isObj), kowareta: false };
    } catch (_) {
      /* 下で kowareta */
    }
    return { list: [], kowareta: true };
  }

  // 行の 鍵（または 代行の 鍵）に 当たる 名簿の 札。突き合わせは tripIndexOf と 同じ（ぴったり→前 3秒の 片側）
  //   shiftStart を 渡すと その 業務の 札だけ。無い・読めない 時は null（★throw しない★）
  function torikeshiOf(list, key, shiftStart) {
    try {
      const ss = shiftStart === undefined || shiftStart === null ? null : _num(shiftStart);
      const cand = _arr(list).filter(
        (e) => _isObj(e) && (ss === null || _num(e.shift_start) === ss)
      );
      const i = tripIndexOf(
        cand.map((e) => ({ start_time: _num(e.trip_key) })),
        key
      );
      return i >= 0 ? cand[i] : null;
    } catch (_) {
      return null;
    }
  }

  // 業務に 名簿を 当てる（純）。名簿に 在る 鍵の 代行を 全部 torikeshi_trips へ 移し（1つずつ・まとめない・
  //   同じ start_time＋end_time が もう 在れば 足さない）、売上・回数・実車距離から 引き、空車距離に 足す。
  //   何も 動かない 時は 同じ 物を 返す（呼び手が 書き直すかを === で 決める）
  function ateru(shift, list) {
    if (!_isObj(shift)) return shift;
    const ss = _num(shift.start_time);
    if (!ss) return shift;
    const at = Object.create(null); // trip_key → torikeshi_at
    _arr(list).forEach((e) => {
      if (!_isObj(e) || _num(e.shift_start) !== ss || !_num(e.trip_key)) return;
      const k = String(_num(e.trip_key));
      if (!(k in at)) at[k] = _num(e.torikeshi_at) || null;
    });
    const nokoru = [];
    const ugoku = [];
    _arr(shift.trips).forEach((t) => {
      const st = _num(t && t.start_time);
      if (st && String(st) in at) ugoku.push(t);
      else nokoru.push(t);
    });
    if (!ugoku.length) return shift;
    const kiroku = _arr(shift.torikeshi_trips).filter(_isObj);
    ugoku.forEach((t) => {
      const dup = kiroku.some(
        (x) => _num(x.start_time) === _num(t.start_time) && _num(x.end_time) === _num(t.end_time)
      );
      if (!dup) kiroku.push(Object.assign({}, t, { torikeshi_at: at[String(_num(t.start_time))] }));
    });
    const fare = ugoku.reduce((a, t) => a + _num(t && t.fare_yen), 0);
    const m = ugoku.reduce((a, t) => a + _num(t && t.distance_m), 0);
    const hiku = (v, d) => (typeof v === 'number' && isFinite(v) ? Math.max(0, v - d) : v);
    const kuusha = shift.empty_distance_m;
    // 空車距離は 持っている 業務（履歴の 報告）だけ 足す。Business の 控えは getReport が 総−実車 で 出す
    const kuushaNi =
      typeof kuusha === 'number' && isFinite(kuusha) ? { empty_distance_m: kuusha + m } : {};
    return Object.assign({}, shift, kuushaNi, {
      trips: nokoru,
      torikeshi_trips: kiroku,
      fare_total_yen: hiku(shift.fare_total_yen, fare),
      trip_count: hiku(shift.trip_count, ugoku.length),
      actual_total_m: hiku(shift.actual_total_m, m),
    });
  }

  // ★今日の 値から 引く 分 C★ 2026-12-18 TORIKESHI 件4 §2（reports/daikome_torikeshi_v8_4kyou.md）
  //   ★何も 書かない★＝表示の 時に 名簿から 出す。Business の 値は もう 取消を 除いている（件3 ateru）が、
  //   画面の 命綱 today（todayDist／todayCount／todayFareYen）は 取消を 含む＝今の 業務の 札の 合計を 引く。
  //   C は 業務ごと（shiftStart＝r.start_time）＝日付は 見ない。shiftStart 無し＝0（今まで 通り）
  function kyouNoHiku(list, shiftStart) {
    const c = { m: 0, n: 0, yen: 0 };
    const ss = _num(shiftStart);
    if (!ss) return c;
    _arr(list).forEach((e) => {
      if (!_isObj(e) || _num(e.shift_start) !== ss) return;
      c.m += _num(e.distance_m);
      c.n += 1;
      c.yen += _num(e.fare_yen);
    });
    return c;
  }

  // 名簿を 今の 業務（Business の 控え＋保存）と 履歴の 業務に 当てる。履歴が 書けなくても 送る 所（toPayload）が 当てる
  function ateruAll(opts) {
    const o = opts || {};
    const store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    const biz =
      o.business !== undefined ? o.business : typeof Business !== 'undefined' ? Business : null;
    let list = [];
    try {
      list = torikeshiParse(store ? store.getItem(K_TORIKESHI) : null).list;
    } catch (_) {
      list = [];
    }
    try {
      if (biz && typeof biz.save === 'function') biz.save(); // 保存の 中で 当てる（business.js _saveHontai）
    } catch (_) {
      /* 送る 所が 当てる */
    }
    try {
      const hist = JSON.parse((store && store.getItem(K_BIZ_HISTORY)) || '[]');
      if (Array.isArray(hist)) {
        let kawatta = false;
        const next = hist.map((s) => {
          const a = ateru(s, list);
          if (a !== s) kawatta = true;
          return a;
        });
        if (kawatta) store.setItem(K_BIZ_HISTORY, JSON.stringify(next));
      }
    } catch (_) {
      /* 書けなくても 送る 所（toPayload）が 当てる */
    }
  }

  // ［取消］ o = { rowKey（行の 鍵＝trip_key）, store, business, now, readOnly }
  //   返り＝{ ok, already?, reason? }。ok:true は 名簿に 書けた（または もう 在った）時だけ
  function torikesu(opts) {
    try {
      const o = opts || {};
      const store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return { ok: false, reason: 'no_store' };
      const rowKey = _num(o.rowKey !== undefined ? o.rowKey : o.tripKey);
      if (!rowKey) return { ok: false, reason: 'bad_key' };
      const biz =
        o.business !== undefined ? o.business : typeof Business !== 'undefined' ? Business : null;

      // 名簿を 読む（読めない 字は 退けて から 空で 使う。退けられない＝書かない）
      let list = null;
      if (biz && typeof biz.torikeshiYomu === 'function') {
        list = biz.torikeshiYomu();
      } else {
        const p = torikeshiParse(store.getItem(K_TORIKESHI));
        list = p.kowareta ? null : p.list;
      }
      if (!Array.isArray(list)) return { ok: false, reason: 'kowareta' };

      // もう 取り消して ある＝成功（2回 押し）
      if (torikeshiOf(list, rowKey)) {
        ateruAll({ store: store, business: biz });
        return { ok: true, already: true };
      }

      // 窓（その日の 営業だけ）
      let hist = [];
      try {
        hist = _arr(JSON.parse(store.getItem(K_BIZ_HISTORY) || '[]'));
      } catch (_) {
        hist = [];
      }
      let st0 = null;
      try {
        st0 =
          biz && typeof biz.getState === 'function'
            ? biz.getState()
            : JSON.parse(store.getItem('daikou_business_state') || 'null');
      } catch (_) {
        st0 = null;
      }
      const nao = naoseru({
        tripKey: rowKey,
        state: st0,
        history: hist,
        now: o.now,
        readOnly: !!o.readOnly,
      });
      if (!nao.ok) return { ok: false, reason: nao.reason };
      try {
        if (biz && typeof biz.save === 'function' && biz.save() === false)
          return { ok: false, reason: 'hozon_dekinai' };
      } catch (_) {
        return { ok: false, reason: 'hozon_dekinai' };
      }
      const trips = _arr(st0 && st0.trips);
      const t = trips[tripIndexOf(trips, rowKey)];
      if (!t || !_num(t.start_time)) return { ok: false, reason: 'trip_nai' };
      const tripKey = _num(t.start_time);
      const shiftStart = _num(st0.start_time);
      const now = o.now === undefined ? Date.now() : _num(o.now);
      const fuda = {
        trip_key: tripKey,
        shift_start: shiftStart,
        distance_m: _num(t.distance_m),
        fare_yen: _num(t.fare_yen),
        customer_id: t.customer_id || null,
        customer_name: t.customer_id ? t.customer_name || null : null,
        payment_type: t.payment_type || 'cash',
        torikeshi_at: now,
      };
      const next = list
        .filter((e) => !(_num(e.trip_key) === tripKey && _num(e.shift_start) === shiftStart))
        .concat([fuda]);
      try {
        store.setItem(K_TORIKESHI, JSON.stringify(next)); // ★書くのは ここ 1回★
      } catch (_) {
        return { ok: false, reason: 'kakenai' };
      }
      ateruAll({ store: store, business: biz });
      return { ok: true, already: false, fuda: fuda };
    } catch (_) {
      return { ok: false, reason: 'error' };
    }
  }

  const api = {
    // 純ロジック
    meterFareOf: meterFareOf,
    totalOf: totalOf,
    uriageNaoshi: uriageNaoshi,
    previewTotal: previewTotal,
    applyToRide: applyToRide,
    applyToTrip: applyToTrip,
    recountShift: recountShift,
    unmarkSynced: unmarkSynced,
    findShiftOf: findShiftOf,
    customerOfTrip: customerOfTrip,
    paymentOfTrip: paymentOfTrip,
    tripIndexOf: tripIndexOf,
    eigyoubi: eigyoubi,
    naoseru: naoseru,
    naosenaiBun: naosenaiBun,
    torikeshiParse: torikeshiParse,
    torikeshiOf: torikeshiOf,
    ateru: ateru,
    kyouNoHiku: kyouNoHiku,
    // 実行
    apply: apply,
    torikesu: torikesu,
    ateruAll: ateruAll,
    // 定数
    K_TORIKESHI: K_TORIKESHI,
    K_TORIKESHI_OKUTTA: K_TORIKESHI_OKUTTA,
    RIDE_PREFIX: RIDE_PREFIX,
    K_SYNCED: K_SYNCED,
    K_BIZ_HISTORY: K_BIZ_HISTORY,
  };

  if (global) global.TripEdit = api;
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
