// ============================================================
// js/fare-config-store.js
// ★★料金表の 置き場（Supabase）★★ 2026-08-30
//
//   ★司さんの指示★
//     「なんで旧クラウドにあるんど 全部Supabaseに引越ししたろが」
//     「★旧クラウドは2度と使うな★」「引っ越しもしろよ」
//
//   ★これは 何か★
//     料金表を ★Supabase★ から 読み書きします。★旧クラウド は 1行も 呼びません★
//     （試験が それを 機械で 見ています）。
//
//   ★★2026-08-30 直し（自分の間違い）★★
//     はじめ `DKSupabase.from(...)` で 書いていましたが、
//     ★この repo に DKSupabase という物は 存在しません★（supabase-js を 積んでいない）。
//     この repo の 作りは ★fetch で 直に 叩く★（js/dk-session.js / js/job-sync.js と同じ）。
//     ⇒ ★周りと 同じ書き方★に 直しました。
//
//   ★★読み書きの 道が 2つ ある（作りが 違うから）★★
//     ①★メーター（運転する人の 画面）★… ログインを ★持たない★・★オフライン前提★
//        ⇒ Edge Function `dk-fare-config`（url_token＋端末ID）で 読む／書く。
//        ⇒ 取れたら ★localStorage に 焼く★＝★圏外でも 料金が 出る★。
//        ★これが 一番 大事な所★です。ダイコメは 完全オフライン前提なので、
//        「通信できないと 料金が 出ない」作りには ★絶対に しません★。
//     ②★事務所（ログインしている 画面）★… PostgREST を 直に 叩く（RLS が 効く）
//        ⇒ 読む・書く・★1つ前に 戻す★。
//     ★メーターの 設定画面から 料金表を 変えられる力は 落としません★
//     （前は 旧クラウド へ 認証なしで 全社共通の1件に 書いていた＝今の方が 狭い）。
//
//   ★前（旧クラウド）と 何が 違うか★
//     ①★倉庫が 1つに なる★（片方が 止まって 片方だけ 死ぬ、が 無くなる）
//     ②★会社ごとに 持てる★（前は 全社 共通の 1件だけ＝別の会社が 入れたら 全員 同じ料金）
//     ③★変えた記録が 残る★（前は ★上書き 1件だけ＝間違えても 戻せない★）
//     ④★圏外でも 前の料金表が 出る★（前は 圏外だと 何も 来なかった）
//
//   ★お金は 1円も 変えません★
//     読み込む形（キーの名前・値の意味）は ★前と 同じ★＝ Meter.setFareConfig に 渡す物が 変わらない。
//     ★1,044通りの 距離（段の境目 92個 全部込み）で 料金が 1円も 変わらない事を 試験で 見ています★。
//
//   ★走行中は 変えない★（今ある決まり＝Meter 側の _fareConfigFrozen を そのまま 使う）
// ============================================================
(function (global) {
  'use strict';

  // ★既定の 料金表★＝★引っ越し前に 使われていた 既定と 同じ値★
  //   （倉庫に まだ 1件も 無い会社は これを 使う。★勝手な 数字では ありません★）
  //
  //   ★★2026-08-30 直し（自分の間違い・お金の 差）★★
  //     はじめ rounding を ★1★ と 書いていました。★これは 前と 違います★。
  //     前の 既定は ★どちらの道でも 10★でした:
  //       ・js/meter.js の 内蔵の 既定 …………………… rounding ★10★
  //       ・旧クラウドの js の _migrateFareConfig の 穴埋め … rounding ★10★
  //     ★1 は 端数を 丸めない・10 は 10円に 丸める★＝割増や 率を 使う会社で
  //     ★1円ずつ ずれます★。★引っ越しで 既定を 変えない★ので 10 に 戻しました。
  //     （司さんの 実物は rounding を ★1 と 自分で 持っている★ので この会社は 影響なし。
  //       効くのは「棚に まだ 何も 無い会社」だけ）
  const KITEI = {
    version: 2,
    base_fare: 1300,
    base_distance_m: 1000,
    add_fare: 100,
    add_distance_m: 420,
    rounding: 10,
    // ★最低料金・最高料金は 無ければ「無し」（null）を はっきり 入れる★（10-11）
    //   事務所で 空に すると 倉庫の 料金表から 鍵ごと 消える。前は 端末の 古い 写しの 値が
    //   上書きされずに 残り、消したのに 最低料金で 計算していた（司さん「外したら 外すやろが」）。
    minFare: null,
    maxFare: null,
    tiersEnabled: false,
    vehiclesEnabled: false,
    zonesEnabled: false,
    autoSurcharges: {
      night: { enabled: false, from: 22, to: 5, rate: 1.2 },
      weekend: { enabled: false, rate: 1.1 },
      winter: { enabled: false, from: '12-15', to: '03-15', rate: 1.1 },
    },
    wait: { enabled: false, freeMins: 5, ratePerMin: 100 },
  };

  const K_CACHE = 'dk_fare_config_cache'; // ★圏外用の 写し★
  const K_COMPANY = 'dk_license_company'; // 会社url_token（license-activate と 同じ鍵）
  const DEVICE_ID_KEY = 'DAIKOME_DEVICE_ID'; // 端末ID（job-sync / license と 同じ鍵）

  function _utsushi(o) {
    return o == null ? o : JSON.parse(JSON.stringify(o));
  }

  function _ls() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : global && global.localStorage;
    } catch (_) {
      return null;
    }
  }

  function _get(k) {
    try {
      const ls = _ls();
      return ls ? ls.getItem(k) : null;
    } catch (_) {
      return null;
    }
  }

  function _cfg() {
    try {
      return global && global.DKConfig ? global.DKConfig : null;
    } catch (_) {
      return null;
    }
  }

  // ★足りない所を 既定で 埋める★（前の _migrateFareConfig と 同じ考え方）
  //   ★在る値は 書き換えません★（勝手に 料金を 変えない）。外すのは 車種の 料金だけ
  function totonoeru(raw) {
    const out = _utsushi(raw) || {};
    // ★段階を 使うかの 印が 無い 古い 料金表は、段階が 在れば 使う★（設定画面の ateru と 同じ 考え・10-11）
    //   既定の false で 埋めると、印の 無い 古い 料金表の 段階が 計算から 消える（お金が 変わる）
    if (out.tiersEnabled === undefined || out.tiersEnabled === null)
      out.tiersEnabled = Array.isArray(out.tiers) && out.tiers.length > 0;
    Object.keys(KITEI).forEach((k) => {
      if (out[k] === undefined || out[k] === null) out[k] = _utsushi(KITEI[k]);
    });
    // 入れ子も 足りない所だけ 埋める
    ['autoSurcharges', 'wait'].forEach((k) => {
      const kitei = KITEI[k];
      if (typeof kitei !== 'object') return;
      if (typeof out[k] !== 'object' || out[k] === null) out[k] = _utsushi(kitei);
      else {
        Object.keys(kitei).forEach((k2) => {
          if (out[k][k2] === undefined || out[k][k2] === null) out[k][k2] = _utsushi(kitei[k2]);
        });
      }
    });
    // ★車種の 料金は 無い（2027-01-02）★ 古い 控え・倉庫の 行・1つ前の 記録に 在っても 外して 出す
    out.vehiclesEnabled = false;
    delete out.vehicles;
    return out;
  }

  // ─── 段（距離で変わる料金）の つながり ─────────────
  //   重なり＝その分を 二重に 請求する。先頭の「から」＝基本の距離・次の「から」＝前の「まで」。
  //   倉庫も 同じ 事を 別の 字で 見る（supabase/apply-fare-dan-mon.sql）。
  const DAN_JI = '距離の段がつながっていません';
  function _kazu(v) {
    return typeof v === 'number' && isFinite(v);
  }
  // ★写し★の「から」を 前から 引き直して 返す（渡した 物は 変えない）
  function danTsunagu(config) {
    const out = _utsushi(config) || {};
    let kara = _kazu(out.base_distance_m) ? out.base_distance_m : null;
    (Array.isArray(out.tiers) ? out.tiers : []).forEach((t) => {
      if (!t || typeof t !== 'object') return;
      t.from_m = kara;
      kara = _kazu(t.to_m) ? t.to_m : null;
    });
    return out;
  }
  // '' ＝ よい。段を 使う 時だけ 見る。JSON に する 前の 値を 渡す（NaN・無限が null に 化ける 前）
  function danKatachi(config) {
    const c = config || {};
    const li = c.tiers;
    if (c.tiersEnabled === false || !Array.isArray(li) || !li.length) return '';
    let kara = c.base_distance_m;
    if (!_kazu(kara) || kara < 0) return DAN_JI;
    for (let i = 0; i < li.length; i++) {
      const t = li[i];
      if (!t || typeof t !== 'object' || !_kazu(t.from_m) || t.from_m !== kara) return DAN_JI;
      if (!_kazu(t.add_distance_m) || !(t.add_distance_m > 0)) return DAN_JI;
      if (!_kazu(t.add_fare) || t.add_fare < 0) return DAN_JI;
      if (t.to_m === null || t.to_m === undefined) {
        if (i !== li.length - 1) return DAN_JI;
      } else if (!_kazu(t.to_m) || !(t.to_m > kara)) return DAN_JI;
      kara = t.to_m;
    }
    return '';
  }

  // ─── ①メーター側（ログイン無し・オフライン前提） ─────────────

  // ★焼いてある 写しを 読む★（通信 0回）。無ければ 既定。
  //   ★ここは 絶対に throw しません★（料金が 出ない画面を 作らない）
  function yomuOffline() {
    const raw = _get(K_CACHE);
    if (!raw)
      return {
        config: totonoeru(null),
        moto: 'kitei',
        totta_at: null,
        updated_by: null,
        furusa: furusa(null),
        fuda: '会社の料金表を読めていません（はじめから入っている料金で計算します）',
        fudaKaeta: fudaKaeta(null),
      };
    try {
      const v = JSON.parse(raw);
      const c = v && v.config ? v.config : null;
      if (!c)
        return {
          config: totonoeru(null),
          moto: 'kitei',
          totta_at: null,
          updated_by: null,
          furusa: furusa(null),
          fuda: '会社の料金表を読めていません（はじめから入っている料金で計算します）',
          fudaKaeta: fudaKaeta(null),
        };
      return {
        config: totonoeru(c),
        moto: 'utsushi',
        updated_at: v.updated_at || null,
        totta_at: v.totta_at || null,
        updated_by: v.updated_by || null,
        furusa: furusa(v.totta_at),
        fuda: fudaMoji(v),
        fudaKaeta: fudaKaeta(v),
      };
    } catch (_) {
      return {
        config: totonoeru(null),
        moto: 'kitei',
        totta_at: null,
        updated_by: null,
        furusa: furusa(null),
        fuda: '会社の料金表を読めていません（はじめから入っている料金で計算します）',
        fudaKaeta: fudaKaeta(null),
      };
    }
  }

  // ★焼く時に「★いつ 取ったか★」も 一緒に 焼く★（2026-08-30・監査役の指摘）
  //   ★2つは 別の物です★
  //     updated_at … ★会社が 料金表を 変えた日★（倉庫が 持っている）
  //     totta_at   … ★この端末が 取りに行った日★（古さは こちらで 測る）
  //   ★端末は「いつの物か」を 知っているのに 見せていませんでした★＝
  //   ★持っているのに 渡していない★。画面に 出せるように ここで 残します。
  //   kaisha＝どの 会社の 物か（取りに行った 時の 鍵・手元の 写しだけが 覚える）
  function _yaku(config, updatedAt, tottaAt, updatedBy, kaisha) {
    _nokosu(kaisha, {
      config: config,
      updated_at: updatedAt || null,
      totta_at: tottaAt || new Date().toISOString(),
      updated_by: updatedBy === undefined ? null : updatedBy,
    });
  }

  // ★手元の 写し（A3d 1・2027-01-01）★ { kaisha, v }。端末に 焼けなくても 取れた 料金を 次の 業務で 使う
  let _temoto = null;
  // ★控えを 書く 口は ここ 1つ★（先に 手元・次に 端末）
  function _nokosu(kaisha, v) {
    _temoto = { kaisha: kaisha || null, v: _utsushi(v) };
    try {
      const ls = _ls();
      if (!ls) return;
      ls.setItem(K_CACHE, JSON.stringify(v));
    } catch (_) {
      /* 焼けなくても 今の走行は 続けられる */
    }
  }

  // ★会社が 変わった★（license-activate が 鍵を 書いた 直後に 呼ぶ・A3d 2）
  //   前の 会社の 控えを 既定で 上書きする。消すだけだと Meter や 端末の 古い 設定の 額に 戻る。
  //   取った 日は 無し（＝まだ 取れて いない）。
  function kaishaKawatta() {
    _nokosu(_get(K_COMPANY), {
      config: totonoeru(null),
      updated_at: null,
      totta_at: null,
      updated_by: null,
    });
  }

  // 料金として 使えるか（A3a 2・js/business.js の _ryokinYoi と 同じ 決まり＝試験で 揃える）
  function _yoi(c) {
    if (!c || typeof c !== 'object') return false;
    const ijou = (x, min) => typeof x === 'number' && isFinite(x) && x >= min;
    return (
      ijou(c.base_fare, 0) &&
      ijou(c.base_distance_m, 0) &&
      ijou(c.add_fare, 0) &&
      ijou(c.add_distance_m, 1)
    );
  }
  // 控え：手元（今の 会社の 物で 端末より 古くない）→ 端末。取った 日が 無い 物は 一番 古い
  function _hikae() {
    const off = yomuOffline();
    const tanmatsu = off.moto === 'utsushi' && _yoi(off.config) ? off : null;
    const temoto =
      _temoto && _temoto.kaisha === (_get(K_COMPANY) || null) && _yoi(_temoto.v.config)
        ? _temoto.v
        : null;
    if (!temoto) return tanmatsu;
    if (!tanmatsu) return temoto;
    const toki = (x) => {
      const t = x.totta_at ? Date.parse(x.totta_at) : NaN;
      return isFinite(t) ? t : -Infinity;
    };
    return toki(temoto) >= toki(tanmatsu) ? temoto : tanmatsu;
  }
  // ★次の 代行の 料金を 決める 口は ここ 1つ（A3a 6）★
  //   業務の 料金 → 控え → null（＝Meter の まま）。返す 物は 写し
  function kimeru(ryokin) {
    const gyoumu = ryokin && _yoi(ryokin.config) ? ryokin : null;
    const k = gyoumu || _hikae();
    if (!k) return null;
    return {
      config: _utsushi(k.config),
      totta_at: k.totta_at || null,
      updated_by: k.updated_by || null,
      moto: gyoumu ? 'ryokin' : 'utsushi',
    };
  }

  // ★古さを 数える★（画面が そのまま 使える形で 返す）
  //   ★取った日が 分からない物は「分からない」と 言う★＝★0日 と 言わない★
  const FURUI_NICHI = 7; // ★7日 以上で はっきり 知らせる★
  function furusa(tottaAt, imaMs) {
    if (!tottaAt) return { wakaru: false, nichi: null, furui: false };
    const t = Date.parse(tottaAt);
    if (!isFinite(t)) return { wakaru: false, nichi: null, furui: false };
    const ima = isFinite(imaMs) ? imaMs : Date.now();
    const nichi = Math.floor((ima - t) / 86400000);
    return { wakaru: true, nichi: nichi, furui: nichi >= FURUI_NICHI };
  }

  // ★日付の 言い方を 1か所に する★（2つの札で 別々に 書くと すぐ 食い違う）
  function _hiduke(iso, jikanMo) {
    const t = Date.parse(iso);
    if (!isFinite(t)) return null;
    const d = new Date(t);
    const hi = d.getMonth() + 1 + '月' + d.getDate() + '日';
    if (!jikanMo) return hi;
    const fu = ('0' + d.getMinutes()).slice(-2);
    return hi + ' ' + d.getHours() + ':' + fu;
  }

  // ★画面に 出す 1行★（部品側で 作る＝2つの画面で 別々に 書かない）
  function fudaMoji(v) {
    if (!v || !v.totta_at) return '料金表：いつ取ったか分かりません';
    const f = furusa(v.totta_at);
    const hi = _hiduke(v.totta_at, false);
    if (!f.wakaru || !hi) return '料金表：いつ取ったか分かりません';
    if (f.furui) return '⚠ 料金表：' + hi + ' 取得（' + f.nichi + '日前・古いかもしれません）';
    return '料金表：' + hi + ' 取得';
  }

  // ★★最後に 変えたのは 誰・いつ（2026-08-30・監査役の指摘）★★
  //   ★記録は 前から 持っていたのに ★誰も 見ていませんでした★＝持っているのに 渡していない★
  //   ★名前が 出れば 変えにくくなります★（勝手に 変えても 誰にも 分からない、が 終わる）
  //
  //   ★倉庫が 持っている 中身は 2種類★
  //     'device:<端末ID>' … メーターの 設定画面から 変えた
  //     メール            … 事務所（ログイン）から 変えた ※事務所側の画面は まだ 無い
  //   ★端末IDを そのまま 出しません★（長い・意味が 読めない）ので
  //     ★自分のなら「今使っている機械」／他なら「別の機械（末尾4文字）」★に します。
  //   ★分からない物は「分かりません」と 言う★（空欄や 0 に しない）
  function dareMoji(updatedBy, jibunNoDeviceId) {
    const raw = updatedBy == null ? '' : String(updatedBy).trim();
    if (!raw) return null;
    // ★事務所（ログイン）から 変えた時★ 2026-08-31（指示役の 差し戻し）
    //   ★uid を そのまま 出さない★（英数字の 羅列は 誰か 分からない）。
    //   メールが 取れていれば メールが そのまま 入る（下の 最後の return）。
    //   取れなかった 時だけ ここに 来る。
    if (raw.indexOf('jimusho:') === 0) {
      const id = raw.slice(8);
      if (!id) return '事務所の人';
      return '事務所の人（…' + id.slice(-4) + '）';
    }
    if (raw.indexOf('device:') === 0) {
      const id = raw.slice(7);
      if (!id) return null;
      const jibun = jibunNoDeviceId === undefined ? _get(DEVICE_ID_KEY) : jibunNoDeviceId;
      if (jibun && String(jibun) === id) return '今使っている機械';
      return '別の機械（…' + id.slice(-4) + '）';
    }
    return raw;
  }

  function fudaKaeta(v, jibunNoDeviceId) {
    const dare = v ? dareMoji(v.updated_by, jibunNoDeviceId) : null;
    const itsu = v && v.updated_at ? _hiduke(v.updated_at, true) : null;
    if (!dare && !itsu) return '最後に変えた人：分かりません';
    if (!dare) return '最後に変えた人：分かりません（' + itsu + '）';
    if (!itsu) return '最後に変えた人：' + dare + '（いつかは分かりません）';
    return '最後に変えた人：' + dare + '（' + itsu + '）';
  }

  // ★倉庫から 取り直して 写しを 焼く★
  //   返り値は ★必ず オブジェクト（throw しない）★
  //     { ok:true, config, moto:'souko'|'kitei' } … 取れた
  //     { ok:false, reason }                      … 取れなかった（★写しは 消しません★）
  //   ★10秒（本文の 読みまで）で 切る・遅れて 届いた 答えは どこにも 入れない（A3b 1・2027-01-01）★
  //     通信に 番号を 付ける。自分より 後に 始めた 通信が 在れば 古い 答え＝捨てる。
  const KIRU_MS = 10 * 1000;
  let _ban = 0; // 一番 新しい 通信の 番号
  let _hajimeta = null; // それを 始めた 時刻
  async function torikomu(opts) {
    opts = opts || {};
    const cfg = _cfg();
    const urlToken = opts.urlToken || _get(K_COMPANY) || '';
    const deviceId = opts.deviceId || _get(DEVICE_ID_KEY) || '';
    if (!cfg) return { ok: false, reason: 'no_config' };
    if (!urlToken || !deviceId) return { ok: false, reason: 'not_activated' };
    const ban = ++_ban;
    _hajimeta = Date.now();
    const kotae = await _toruHontai(cfg, { url_token: urlToken, device_id: deviceId });
    if (kotae.reason) return { ok: false, reason: kotae.reason };
    const body = kotae.body;
    // ★待つ 間に 会社が 変わった＝前の 会社の 答え。どこにも 残さない（A3d 3）★
    if (!opts.urlToken && urlToken !== (_get(K_COMPANY) || ''))
      return { ok: false, reason: 'kaisha' };
    if (ban !== _ban) return { ok: false, reason: 'furui' };
    if (!body || body.ok !== true) return { ok: false, reason: (body && body.reason) || 'ng' };
    // ★config が null＝棚に まだ 無い★。★写しを 消さない★（前の料金で 走り続ける）
    if (body.config == null) return { ok: false, reason: 'no_row' };
    // ★生の 中身を 見てから 入れる（A3b 1）★ 足りない 鍵を 既定で 埋めて 1,300円に しない
    if (!_yoi(body.config)) {
      // eslint-disable-next-line no-console
      console.warn('[料金表] 中身が おかしいので 入れません（今の 控えの まま）');
      return { ok: false, reason: 'katachi' };
    }
    // ★待つ 間に 代行が 始まった＝控えを 動かさない★ 次の 取り直しは 60秒を 待たない（業務終了で 取る・A3b v11）
    if (typeof opts.yasumu === 'function' && opts.yasumu()) {
      _hajimeta = null;
      return { ok: false, reason: 'yasumi' };
    }
    const c = totonoeru(body.config);
    _yaku(c, body.updated_at, null, body.updated_by || null, urlToken);
    return { ok: true, config: c, moto: 'souko', updated_at: body.updated_at || null };
  }

  // 取りに行って 本文まで 読む。{ body } か { reason }（throw しない）。10秒で 答えを 打ち切る
  async function _toruHontai(cfg, okuru) {
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    let tokei = null;
    const kireru = new Promise((owari) => {
      tokei = setTimeout(() => {
        owari({ reason: 'jikan' }); // 止める 合図を 聞かない 通信でも ここで 終わる
        if (ac) ac.abort();
      }, KIRU_MS);
    });
    const yomu1 = async () => {
      let res;
      try {
        res = await fetch(cfg.fn('dk-fare-config'), {
          method: 'POST',
          headers: cfg.headers(),
          body: JSON.stringify(okuru),
          signal: ac ? ac.signal : undefined,
        });
      } catch (_) {
        return { reason: 'network' }; // ★圏外＝写しは そのまま★
      }
      if (!res || !res.ok) return { reason: 'http_' + ((res && res.status) || 0) };
      try {
        return { body: await res.json() };
      } catch (_) {
        return { reason: 'bad_json' };
      }
    };
    try {
      return await Promise.race([yomu1(), kireru]);
    } finally {
      clearTimeout(tokei);
    }
  }

  // ★取り直しの 口（A3b 2）★ 開きっぱなしの 端末の 控えを 新しくする。投げない・失敗は 黙って 今の 控え。
  //   同時は 1本（同じ 会社で 10秒 以内の 物が 在れば 同じ 答えを 待つ。会社が 違えば 新しく 取る）。
  //   o.yasumu＝控えに 書く 直前に 呼ぶ。true なら 書かない（代行が 始まって いた）
  //   o.ma＝前に 通信を 始めた 時から 60秒 以内は 取らない（裏から 戻る・圏外から 戻る・5分ごと 等）
  const MA_MS = 60 * 1000;
  let _tochuu = null; // { kaisha, p }
  const _tatta = () => (_hajimeta == null ? Infinity : Date.now() - _hajimeta);
  const _inai = (ms) => _tatta() >= 0 && _tatta() < ms; // 時計が 戻った 端末は「過ぎた」と 見る
  function ryokinTorinaosu(o) {
    const kaisha = _get(K_COMPANY) || '';
    if (_tochuu && _tochuu.kaisha === kaisha && _inai(KIRU_MS)) return _tochuu.p;
    if (o && o.ma && _inai(MA_MS)) return Promise.resolve({ ok: false, reason: 'mada' });
    const jibun = { kaisha: kaisha, p: null };
    jibun.p = torikomu({ yasumu: o && o.yasumu })
      .catch(() => ({ ok: false, reason: 'ng' }))
      .then((r) => {
        if (_tochuu === jibun) _tochuu = null;
        return r;
      });
    _tochuu = jibun;
    return jibun.p;
  }

  // ★メーターから 料金表を 変える★（今の 設定画面の 力を 落とさない）
  //   ★先に 写しを 焼いてから 送ります★＝送信が 落ちても
  //   ★画面と 次の走行は 新しい料金で 動く★（前は 旧クラウド が 落ちたら 何も 残らなかった）
  //   返り値は ★必ず オブジェクト（throw しない）★
  async function kakuMeter(config, opts) {
    opts = opts || {};
    const cfg = _cfg();
    const ato = totonoeru(config);
    // ★つながらない 段は 端末にも 焼かない★
    if (danKatachi(config)) return { ok: false, reason: 'dan', config: ato };
    const urlToken = opts.urlToken || _get(K_COMPANY) || '';
    _yaku(ato, null, undefined, undefined, urlToken); // ★まず 手元に 残す★
    const deviceId = opts.deviceId || _get(DEVICE_ID_KEY) || '';
    if (!cfg) return { ok: false, reason: 'no_config', config: ato };
    if (!urlToken || !deviceId) return { ok: false, reason: 'not_activated', config: ato };
    let res;
    try {
      res = await fetch(cfg.fn('dk-fare-config'), {
        method: 'POST',
        headers: cfg.headers(),
        body: JSON.stringify({ url_token: urlToken, device_id: deviceId, config: ato }),
      });
    } catch (_) {
      return { ok: false, reason: 'network', config: ato };
    }
    if (!res || !res.ok)
      return { ok: false, reason: 'http_' + ((res && res.status) || 0), config: ato };
    let body;
    try {
      body = await res.json();
    } catch (_) {
      return { ok: false, reason: 'bad_json', config: ato };
    }
    if (!body || body.ok !== true)
      return { ok: false, reason: (body && body.reason) || 'ng', config: ato };
    _yaku(ato, body.updated_at, null, body.updated_by || null, urlToken);
    return { ok: true, config: ato, updated_at: body.updated_at || null };
  }

  // ─── ②事務所側（ログインあり・PostgREST 直） ─────────────

  function _rest(sess, pathAndQuery, opts) {
    const cfg = _cfg();
    if (!cfg) return Promise.reject(new Error('no_config'));
    opts = opts || {};
    const h = cfg.headers(sess && sess.access_token ? sess.access_token : null);
    if (opts.headers) for (const k in opts.headers) h[k] = opts.headers[k];
    opts.headers = h;
    return fetch(cfg.rest(pathAndQuery), opts);
  }

  // 画面は「保存できませんでした。」等の 後ろに この字を 足す。番号は 客に 見せず console へ
  function _ng(naka, res, ji) {
    const status = (res && res.status) || 0;
    /* eslint-disable-next-line no-console */
    console.error('[料金表] ' + naka + ' status=' + status);
    const e = new Error(ji || 'もう一度押してください');
    e.status = status;
    return e;
  }

  // ★読む★: 無ければ 既定を 返す（★null を 返して 画面を 空にしない★）
  //   ★取れなかった時は throw します★（事務所は 通信ありきの 画面なので、
  //   「読めなかった」を「既定です」と 見せると ★人が 上書きしてしまう★）
  async function yomu(sess, companyId) {
    if (!companyId) throw new Error('会社が決まっていません');
    const res = await _rest(
      sess,
      'dk_fare_config?select=config,updated_at,updated_by&company_id=eq.' +
        encodeURIComponent(companyId)
    );
    if (!res || !res.ok) throw _ng('料金表を 読めませんでした', res);
    const rows = await res.json();
    const raw = Array.isArray(rows) && rows[0] ? rows[0].config : null;
    return {
      config: totonoeru(raw),
      moto: raw ? 'souko' : 'kitei',
      updated_at: (Array.isArray(rows) && rows[0] && rows[0].updated_at) || null,
      // ★誰が 変えたか★（事務所の 画面が 出す。★2026-08-31 追加★）
      updated_by: (Array.isArray(rows) && rows[0] && rows[0].updated_by) || null,
    };
  }

  // ★書く★: ★変えた記録も 一緒に 残す★（前は 上書きだけで 戻せなかった）
  async function kaku(sess, companyId, config, dare, opts) {
    if (!companyId) throw new Error('会社が決まっていません');
    const dan = danKatachi(config);
    if (dan) throw new Error(dan);
    const mae = await yomu(sess, companyId);
    const ato = totonoeru(config);
    const up = await _rest(sess, 'dk_fare_config?on_conflict=company_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        company_id: companyId,
        config: ato,
        updated_at: new Date().toISOString(),
        updated_by: dare || null,
      }),
    });
    if (!up || !up.ok) {
      // DKF01＝倉庫の 門（dk_fare_dan_mon）が 断った
      const naka = up && up.json ? await up.json().catch(() => null) : null;
      throw _ng('料金表を 保存できませんでした', up, naka && naka.code === 'DKF01' ? DAN_JI : '');
    }
    // ★記録は 失敗しても 本体を 止めません★（料金は 保存済み）
    try {
      await _rest(sess, 'dk_fare_config_history', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          company_id: companyId,
          changed_by: dare || null,
          before_config: mae.moto === 'souko' ? mae.config : null,
          after_config: ato,
          is_revert: !!(opts && opts.modoshi),
        }),
      });
    } catch (_) {
      /* 記録が 残らなくても 料金は 保存されています */
    }
    return ato;
  }

  // ★1つ前に 戻す★（戻した事も 記録に 残る）
  // kensa（任意）＝戻す 中身を 見て、だめな 字を 返したら 書かずに その字で 止める
  async function modosu(sess, companyId, dare, kensa) {
    if (!companyId) throw new Error('会社が決まっていません');
    const res = await _rest(
      sess,
      'dk_fare_config_history?select=before_config&company_id=eq.' +
        encodeURIComponent(companyId) +
        '&order=changed_at.desc&limit=1'
    );
    if (!res || !res.ok) throw _ng('記録を 読めませんでした', res);
    const rows = await res.json();
    const saigo = Array.isArray(rows) && rows[0] ? rows[0].before_config : null;
    if (!saigo) return null; // 戻る先が 無い
    const dame = kensa ? kensa(saigo) : '';
    if (dame) throw new Error(dame);
    return kaku(sess, companyId, saigo, dare, { modoshi: true });
  }

  const api = {
    KITEI: KITEI,
    K_CACHE: K_CACHE,
    totonoeru: totonoeru,
    danTsunagu: danTsunagu,
    danKatachi: danKatachi,
    // メーター側
    yomuOffline: yomuOffline,
    furusa: furusa,
    fudaMoji: fudaMoji,
    fudaKaeta: fudaKaeta,
    dareMoji: dareMoji,
    FURUI_NICHI: FURUI_NICHI,
    torikomu: torikomu,
    ryokinTorinaosu: ryokinTorinaosu,
    kakuMeter: kakuMeter,
    kimeru: kimeru,
    kaishaKawatta: kaishaKawatta,
    // 事務所側
    yomu: yomu,
    kaku: kaku,
    modosu: modosu,
  };
  if (global) global.FareConfigStore = api;
  /* eslint-disable no-undef */
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);
