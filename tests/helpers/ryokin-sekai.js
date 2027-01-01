'use strict';
// ============================================================
// ★料金表 A3（業務の 料金）の 試験の 世界★ 2027-01-01
//   本物の fare-calc／meter／trip-edit／business／fare-config-store／license-activate と、
//   index.html の 本物の 関数（loadSettings・checkDrivingRestore・onMainBtn・料金の 4つ・Business.load の 直後の 行）を
//   1つの 窓（vm の 箱）に 入れて 動かす。端末（localStorage）は 窓の 間で 同じ 物・字数の 上限つき。
//   yomu(名) で 別の 版の 字を 渡せる（前の 版と 並べる 時）。naosu で わざと 壊した 字を 渡す。
// ============================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const imaYomu = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const BS = 'daikou_business_state';
const HIKAE = 'dk_fare_config_cache';
const KAISHA = 'dk_license_company';
const DS = 'daikou_driving_state';
const RIREKI = 'daikou_business_history';
const MAE = 'dk_business_mae_tsumenai';
const HI = 'daikou_history_Fri Jan 01 2027';

function tori(H, name) {
  const i = H.indexOf('function ' + name + '(');
  if (i < 0) return '';
  let d = 0;
  for (let j = H.indexOf('{', i); j < H.length; j++) {
    if (H[j] === '{') d++;
    else if (H[j] === '}' && --d === 0) return H.slice(i, j + 1);
  }
  throw new Error(name + ' の 終わりが 見つからない');
}

// 起動の 塊から Business.load() の 行と その すぐ 後（前の 日の 業務を 訊く 手前まで）
function loadGyou(H) {
  const i = H.indexOf('          Business.load();\n');
  const j = H.indexOf('// ★前の日の業務が開きっぱなし', i);
  if (i < 0 || j < 0) throw new Error('Business.load() の 所が 見つからない');
  return H.slice(i, j);
}

const JS = ['fare-calc', 'meter', 'trip-edit', 'business', 'fare-config-store', 'license-activate'];
const scriptCache = new Map();
function script(src, name) {
  const k = name + '\n' + src;
  if (!scriptCache.has(k)) scriptCache.set(k, new vm.Script(src, { filename: name }));
  return scriptCache.get(k);
}
const htmlCache = new Map();
function htmlKara(H) {
  if (!htmlCache.has(H))
    htmlCache.set(H, {
      kansuu: [
        '_ryokinKuchi',
        '_ryokinIreru',
        '_ryokinNoru',
        '_ryokinModosu',
        '_ryokinTsukeru',
        'checkDrivingRestore',
        'loadSettings',
        'onMainBtn',
        // 控えを 新しくする（A3b）：呼ぶ 所の 本物
        '_ryokinToru',
        '_ryokinYasumu',
        '_ryokinTokidoki',
        '_ryokinMihari',
        'onBusinessStart',
        'onBusinessEnd',
        '_carryOverMatsu',
        '_askCarryOver',
      ]
        .map((n) => tori(H, n))
        .join('\n'),
      load: loadGyou(H),
    });
  return htmlCache.get(H);
}

// 端末：字数の 上限（鍵＋値の 字の 数）・書けない 鍵
function makeTanmatsu() {
  const T = {
    m: Object.create(null),
    jougen: Infinity,
    dame: () => false,
    kaita: [], // setItem の 順（鍵）
    ookisa: () => Object.keys(T.m).reduce((a, k) => a + k.length + T.m[k].length, 0),
  };
  T.ls = {
    getItem: (k) => (k in T.m ? T.m[k] : null),
    setItem: (k, v) => {
      const x = String(v);
      const ato = T.ookisa() - (k in T.m ? k.length + T.m[k].length : 0) + k.length + x.length;
      if (T.dame(k) || ato > T.jougen) {
        const e = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      }
      T.m[k] = x;
      T.kaita.push(k);
    },
    removeItem: (k) => {
      delete T.m[k];
    },
    key: (i) => Object.keys(T.m)[i] || null,
    get length() {
      return Object.keys(T.m).length;
    },
  };
  return T;
}

// 何を 訊かれても 黙って 返す 画面の 部品
function dummy() {
  const el = {
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild() {},
    addEventListener() {},
    textContent: '',
  };
  return el;
}

// 会社の 料金（手書き）。rich＝段階・手で 押す 割増つき
function ryoukin(base, tasu) {
  return Object.assign(
    {
      version: 2,
      base_fare: base,
      base_distance_m: 1000,
      add_fare: 100,
      add_distance_m: 420,
      rounding: 10,
      minFare: null,
      maxFare: null,
      tiers: [],
      tiersEnabled: false,
      surcharges: [],
      vehicles: [],
      vehiclesEnabled: false,
      zonesEnabled: false,
      autoSurcharges: {
        night: { enabled: false, from: 22, to: 5, rate: 1.2 },
        weekend: { enabled: false, rate: 1.1 },
        winter: { enabled: false, from: '12-15', to: '03-15', rate: 1.1 },
      },
      wait: { enabled: false, freeMins: 5, ratePerMin: 100 },
    },
    tasu || {}
  );
}
const RICH = {
  tiersEnabled: true,
  tiers: [
    { from_m: 1000, to_m: 5000, add_distance_m: 420, add_fare: 100 },
    { from_m: 5000, to_m: null, add_distance_m: 380, add_fare: 100 },
  ],
  surcharges: [{ id: 's1', name: '外車', rate: 1.2, active_default: false, color: '#007AFF' }],
};

// 時計：どの 窓も 同じ 時計を 見る。進むのは 場面が 進めた 時だけ（前の 版と 字が 1字まで 比べられる）
function makeTokei(hajime) {
  let t = hajime;
  class Hi extends Date {
    constructor(...a) {
      if (a.length) super(...a);
      else super(Hi.now());
    }
    static now() {
      return t;
    }
  }
  return { Hi, susumu: (ms) => (t += ms) };
}

// 1台の 端末。mado() で 窓を 開く（＝読み込む）
function sekai(opt) {
  const o = opt || {};
  const yomu = o.yomu || imaYomu;
  const naosu = o.naosu || ((f, s) => s);
  const T = makeTanmatsu();
  const tokei = makeTokei(Date.parse('2027-01-01T12:00:00Z'));
  const S = {
    T,
    ls: T.ls,
    tokei,
    kotae: { reason: 'no_row' }, // 取りに行った 時の 答え：{config} か {reason}
    okuru: [], // 取りに行った 会社の 鍵
    machi: null, // 関数を 置くと 答えを 手で 返す（止めて おく）
    ayamari: [], // console.error
    chuui: [], // console.warn
    jikan: new Map(), // 待って いる setTimeout（番号 → { f, ms }）
    shingou: [], // 料金を 取る 通信の 止める 合図（AbortSignal）
    abortKiku: true, // false＝止める 合図を 聞かない 通信
  };
  S.js = (f) => T.ls.getItem(f);
  let ban = 0;
  // ms の 時計が 鳴る（通信の 時間切れ＝10000）
  S.naru = (ms) => {
    for (const [id, x] of [...S.jikan])
      if (x.ms === ms) {
        S.jikan.delete(id);
        x.f();
      }
  };
  S.mado = (mo) => {
    tokei.susumu(60000);
    const mimi = []; // 画面が 待って いる 出来事 [名, 関数]
    const ctx = {
      console: {
        log() {},
        warn: (...a) => S.chuui.push(a.map(String).join(' ')),
        error: (...a) => S.ayamari.push(a.map(String).join(' ')),
      },
      localStorage: T.ls,
      Date: tokei.Hi,
      setTimeout: (f, ms) => (S.jikan.set(++ban, { f, ms }), ban),
      clearTimeout: (id) => S.jikan.delete(id),
      setInterval: (f, ms) => (mimi.push(['kankaku' + ms, f]), 0),
      AbortController,
      addEventListener: (na, f) => mimi.push([na, f]),
      clearInterval() {},
      crypto: { randomUUID: () => 'dev-test-0001' },
      navigator: { userAgent: 'test', onLine: true },
      DKConfig: { fn: (x) => x, headers: () => ({}), rest: (x) => x },
      fetch: (url, q) => {
        const b = JSON.parse(q.body);
        if (url === 'dk-issue-license')
          return Promise.resolve({ ok: true, json: async () => ({ ok: true, token: 'tok' }) });
        S.okuru.push(b.url_token);
        S.shingou.push(q.signal);
        // nama＝倉庫の 生の 料金（形の おかしい 物も そのまま）
        const kaesu = (k) => ({
          ok: true,
          json: async () =>
            k.config || 'nama' in k
              ? {
                  ok: true,
                  config: 'nama' in k ? k.nama : k.config,
                  updated_at: '2027-01-01T00:00:00Z',
                  updated_by: 'a@b',
                }
              : { ok: true, config: null },
        });
        if (S.machi)
          return new Promise((r, x) => {
            S.machi((k) => r(kaesu(k)));
            if (S.abortKiku && q.signal)
              q.signal.addEventListener('abort', () => x(new Error('abort')));
          });
        if (S.kotae.kengai) return Promise.reject(new Error('offline'));
        return Promise.resolve(kaesu(S.kotae));
      },
      document: {
        getElementById: () => dummy(),
        documentElement: { style: {} },
        visibilityState: 'visible',
        addEventListener: (na, f) => mimi.push([na, f]),
      },
      // index.html の 変数と、料金に 関わらない 関数
      appState: 'idle',
      extras: [],
      discounts: [],
      surchargeOn: false,
      todayDist: 0,
      todayCount: 0,
      todayFareYen: 0,
      lastGoodTotalM: 0,
      gpsStarted: true,
      dimTimer: null,
      _isIOS: false,
      FB: { setVehicleId() {}, startSession() {} },
    };
    [
      'dlog',
      'showScreen',
      'startUiTimer',
      'startGPS',
      'acquireWakeLock',
      '_nyuuryokuWoModosu',
      '_modosenaiShiraseWoKesu',
      'updateSurchargeBadge',
      'cleanOldHistoryKeys',
      '_autoLoadNearbyRoads',
      'showToast',
      '_maeShirase',
      '_syncAfterEnd',
      'stopGPS',
      'renderBusinessReport',
      'updateBusinessDashboard',
    ].forEach((n) => (ctx[n] = () => {}));
    ctx.blockIfSensorNotGranted = () => false;
    ctx.confirm = () => true;
    ctx.window = ctx;
    vm.createContext(ctx);
    JS.forEach((n) => {
      const f = 'js/' + n + '.js';
      if (mo && mo.nashi && mo.nashi.includes(n)) return;
      script(naosu(f, yomu(f)), f).runInContext(ctx);
    });
    const h = htmlKara(naosu('index.html', yomu('index.html')));
    script(h.kansuu, 'index.html').runInContext(ctx);
    const W = {
      ctx,
      ue: (s) => vm.runInContext(s, ctx),
      get B() {
        return W.ue('typeof Business === "undefined" ? null : Business');
      },
      get M() {
        return W.ue('Meter');
      },
      get F() {
        return W.ue('typeof FareConfigStore === "undefined" ? null : FareConfigStore');
      },
      get LA() {
        return ctx.LicenseActivate;
      },
    };
    // 起動：本物の loadSettings → Business.load の 塊（間に 答えは 届かない＝同じ script）
    if (!(mo && mo.yomanai)) {
      W.ue('try { loadSettings(); } catch (e) { console.error("loadSettings", e && e.stack); }');
      if (mo && mo.mae) mo.mae(W);
      W.ue('if (typeof _ryokinMihari === "function") _ryokinMihari();'); // index.html では loadSettings の 直後
      if (W.B) script('{' + h.load + '}', 'index.html#load').runInContext(ctx);
    }
    // 画面の 出来事：'visibilitychange'・'online'・'kankaku300000'（見えて いるか は W.mieru）
    W.mieru = (x) => (ctx.document.visibilityState = x ? 'visible' : 'hidden');
    W.okoru = (na) => mimi.filter((x) => x[0] === na).forEach((x) => x[1]());
    // ［業務開始］・［業務終了］・前の 日の 業務を 締める：index.html の 本物
    W.oshiteHajimeru = () => {
      tokei.susumu(60000);
      ctx.navigator.standalone = true;
      W.ue('onBusinessStart()');
    };
    W.oshiteOwaru = () => W.ue('onBusinessEnd()');
    W.maeNoHiWoShimeru = () => {
      ctx.CarryOver = { check: () => ({ carryOver: true }), message: () => '' };
      W.ue('_askCarryOver()');
      S.naru(1500);
    };
    W.hajimeru = () => (tokei.susumu(60000), W.B.start());
    W.owaru = () => (tokei.susumu(60000), W.B.end());
    W.tsuzukeru = () => (tokei.susumu(60000), W.B.resume());
    // 代行を 始める（本物の onMainBtn）→ その 代行の 最初の 料金
    W.noru = () => {
      tokei.susumu(60000);
      ctx.appState = 'idle';
      W.ue('onMainBtn()');
      return W.M.getState().fare_yen;
    };
    // 走行中の 控え（index.html の 層2 と 同じ 欄）
    W.hikaeru = () => {
      try {
        T.ls.setItem(
          DS,
          JSON.stringify({
            distance_m: 3000.123456,
            fare_yen: 1800,
            saved_at: tokei.Hi.now(),
            last_lat: null,
            last_lng: null,
            last_altitude: 12.3,
            last_speed_kmh: 30.12,
            last_gps_at: tokei.Hi.now(),
            elapsed_sec: 600,
            mm_distance_m: 3000.12,
            distance_source: 'pipeline',
            mm_snap_rate: 0.98,
            nyuuryoku: { v: 1, extras: [], discounts: [], surchargeOn: false },
          })
        );
        return true;
      } catch (_) {
        return false;
      }
    };
    // 精算終了：走行の 控え・今日の 履歴・業務へ 積む
    W.oriru = (yen) => {
      tokei.susumu(600000);
      const r = { ds: W.hikaeru(), rireki: true };
      const fare = yen == null ? W.M.getState().fare_yen : yen;
      const c = W.B.getCurrentTrip();
      const key = c ? c.start_time : tokei.Hi.now();
      try {
        const l = JSON.parse(T.ls.getItem(HI) || '[]');
        l.push({
          time: '22:10',
          distance_m: 3000.12,
          fare,
          trip_key: key,
          start_address: '見本市本町',
          end_address: '見本市本町',
          end_time: tokei.Hi.now(),
          extras: [],
          discounts: [],
          meter_fare: fare,
        });
        T.ls.setItem(HI, JSON.stringify(l));
      } catch (_) {
        r.rireki = false;
      }
      W.M.stop();
      W.B.onTripEnd(3000.12, fare, key);
      W.M.reset();
      T.ls.removeItem(DS);
      ctx.appState = 'idle';
      W.B.save();
      r.key = key;
      return r;
    };
    // 1回 乗って 降りる → 料金
    W.bin = () => {
      const f = W.noru();
      W.oriru();
      return f;
    };
    // 料金表を 取る（本物の torikomu）
    W.toru = async (c) => {
      S.kotae = c === undefined ? S.kotae : c ? { config: c } : { reason: 'no_row' };
      return W.F.torikomu();
    };
    return W;
  };
  // 起動の 取り直しの 答えが 届くまで 待つ
  S.todoku = () => new Promise((r) => setImmediate(r));
  S.hikae = (c, totta, kaisha) => {
    if (kaisha !== null) T.ls.setItem(KAISHA, kaisha || 'A');
    T.ls.setItem('DAIKOME_DEVICE_ID', 'dev-test-0001');
    if (c)
      T.ls.setItem(
        HIKAE,
        JSON.stringify({
          config: c,
          updated_at: null,
          totta_at: totta === undefined ? '2026-12-31T10:00:00.000Z' : totta,
          updated_by: 'a@b',
        })
      );
  };
  S.tanmatsu = () => {
    const s = JSON.parse(T.ls.getItem(BS) || 'null');
    return s && s.ryokin ? s.ryokin.config.base_fare : null;
  };
  // 事務所へ 届く 便（履歴に 積めた 分＋持ち越し）
  S.todoiteiru = () =>
    JSON.parse(T.ls.getItem(RIREKI) || '[]')
      .concat(JSON.parse(T.ls.getItem(MAE) || '[]'))
      .reduce((a, x) => a + x.trip_count, 0);
  S.kyou = () => JSON.parse(T.ls.getItem(HI) || '[]').length;
  return S;
}

// ★空きの 少ない 端末の 1晩★ 便 n 件 → 終了 → 次の 開始 → 閉じる。1件 目の 後に 1500 が 届く
//   aki＝業務を 始めた 時の 空き（字）／fukuramu＝1件ごとに 他の 記録が 膨らむ 字／yomiNaoshi＝この 件の 後に 読み直す
async function manpaiNoYoru(opt, o) {
  const S = sekai(opt);
  S.hikae(ryoukin(1300, o.rich ? RICH : null));
  S.kotae = { kengai: true };
  S.ls.setItem('hoka', '');
  let w = S.mado();
  await S.todoku();
  w.hajimeru();
  S.T.jougen = S.T.ookisa() + o.aki;
  const r = { ryokin: [], ds: 0, kyou: 0, hoka: 0 };
  for (let i = 0; i < o.n; i++) {
    r.ryokin.push(w.noru());
    const c = w.ue('Business.getCurrentTrip()');
    if (c) w.B.setEndAddress(null, null, null);
    r.ds += w.hikaeru();
    const e = w.oriru(1800);
    r.ds += e.ds;
    r.kyou += e.rireki;
    if (o.fukuramu) {
      try {
        S.ls.setItem('hoka', S.ls.getItem('hoka') + 'x'.repeat(o.fukuramu));
        r.hoka++;
      } catch (_) {
        /* 一杯 */
      }
    }
    if (i === 0) await w.toru(ryoukin(1500, o.rich ? RICH : null));
    if (o.yomiNaoshi === i) {
      S.kotae = { kengai: true };
      w = S.mado();
      await S.todoku();
    }
  }
  r.ji = S.ls.getItem(BS);
  w.owaru();
  r.tsumeta = w.B.getState().history_pushed;
  w.hajimeru();
  r.ji2 = S.ls.getItem(BS);
  S.mado();
  r.jimusho = S.todoiteiru();
  r.ayamari = S.ayamari;
  return r;
}

module.exports = {
  manpaiNoYoru,
  sekai,
  ryoukin,
  RICH,
  imaYomu,
  tori,
  BS,
  HIKAE,
  KAISHA,
  DS,
  RIREKI,
  MAE,
  HI,
};
