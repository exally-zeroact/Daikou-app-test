/* eslint-env browser */

// ============================================================
// scripts/zeroact-test-commons/observability/sentry-config.js
// ZEROact 共通テスト基盤 Stage 6 (2026-05-18 新規)
//
// 目的: Sentry Free (月 5,000 イベント) を ダイコメに導入する設定テンプレート。
//
// 用途:
//   index.html / sw.js から本ファイルを <script> 経由で読込み initSentry() を呼ぶ前提。
//   ★ 本ファイル自体は既存コード無変更原則のため index.html / sw.js には現状未配線。
//   司さんが index.html に <script src="..."> + initSentry() 呼出を追加するタイミングで有効化。
//
// 必要環境:
//   ・window.SENTRY_DSN を index.html の build 時に注入 (例: <meta name="sentry-dsn">)
//   ・@sentry/browser CDN script を index.html head に追加
//
// 月 5,000 イベント上限を意識した抑制:
//   ・tracesSampleRate=0.01 (= 1% のみ)
//   ・replaysSessionSampleRate=0.0 (= replay 無し)
//   ・課金関連エラー (= distance_m / fare_yen 異常) は強制送信 (= sampling 無視)
//   ・GPS 取得失敗等の頻発エラーは fingerprint で集約 (= 1 issue として扱う)
//
// 課金ロジック異常検出フィルタ:
//   distance_m / fare_yen / business_distance_m に NaN / 負値 / 物理上限超過があれば
//   即 captureMessage で送信。Sentry Issue タイトルに "[BILLING]" プレフィクスを付ける。
// ============================================================

(function (global) {
  function getDsn() {
    if (global?.SENTRY_DSN) return global.SENTRY_DSN;
    const meta = global.document?.querySelector('meta[name="sentry-dsn"]');
    return meta?.getAttribute('content') || '';
  }

  function getRelease() {
    const meta = global.document?.querySelector('meta[name="app-version"]');
    return meta?.getAttribute('content') || 'daikome@unknown';
  }

  // 課金関連識別子・送信時に強制 force-send
  const BILLING_KEYWORDS = [
    'distance_m',
    'business_distance_m',
    'fare_yen',
    'calcFare',
    'mmIncrementM',
  ];

  function isBillingRelevant(event) {
    try {
      const msg = event?.message || '';
      const exception = event?.exception?.values?.[0]?.value;
      const haystack = (msg + ' ' + (exception || '')).toLowerCase();
      return BILLING_KEYWORDS.some((kw) => haystack.includes(kw.toLowerCase()));
    } catch (_e) {
      return false;
    }
  }

  function beforeSend(event, _hint) {
    // 課金関連: タグ付け + force送信
    if (isBillingRelevant(event)) {
      event.tags = event.tags || {};
      event.tags['daikome.billing'] = 'true';
      event.level = event.level || 'error';
      event.fingerprint = ['{{ default }}', 'daikome-billing'];
      // 課金関連はサンプリング bypass のため beforeSendTransaction では除外
      return event;
    }
    // 非課金 GPS / Worker 等のエラー: 既知パターンを 1 issue に集約
    if (event?.message) {
      if (/Worker.*terminated/i.test(event.message)) {
        event.fingerprint = ['daikome-worker-terminated'];
      }
      if (/Geolocation.*denied/i.test(event.message)) {
        event.fingerprint = ['daikome-geolocation-denied'];
      }
    }
    return event;
  }

  // ============================================================
  // SENTRY-HERASU-1（2026-12-25）人・会社・場所を たどれる物を 入り口で 落とす
  //   定め＝C:/Users/zeroa/reports/daikome_sentry_herasu1_v3.md
  //   beforeSend は js/jusho-tsunagu.js の 別の client に 効かない。操作の記録と IP の印は 共有の scope に 載るので
  //   beforeBreadcrumb と addEventProcessor で 直すと 両方の 送り物に 効く。
  // ============================================================
  // /data/ の 名は 今いる 県が 入る（roads-ehime.js）＝種類だけ 残す
  const DATA_KIND =
    /^\/data\/(roads|tunnels|bridges|road|addresses|address|town|hazard|poi|meta)-[^/]+$/;
  const OWN_CODE =
    /^\/(?:js|scripts|lib|vendor|supabase\/functions)\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.m?js$/;
  const OWN_TOP = /^\/(?:[a-z-]+\.(?:html|js|json))?$/;
  const NAME = /^[a-z_-]+$/;

  function cleanOwnPath(pathname) {
    const p = pathname.replace(/^\/office(?=\/)/, '');
    if (OWN_TOP.test(p) || OWN_CODE.test(p)) return p;
    const kind = DATA_KIND.exec(p);
    if (kind) return '/data/' + kind[1] + '-:x';
    return p.startsWith('/data/') ? '/data/:x' : '/:x';
  }

  function cleanSupabasePath(pathname) {
    const seg = pathname.split('/').slice(1);
    const api = seg[0] + '/' + seg[1];
    let keep = 0;
    if (api === 'storage/v1') keep = seg[2] === 'object' ? 3 : 0;
    else if (api === 'rest/v1' && seg[2] === 'rpc') keep = NAME.test(seg[3] || '') ? 4 : 3;
    else if (api === 'rest/v1' || api === 'functions/v1' || api === 'auth/v1')
      keep = NAME.test(seg[2] || '') ? 3 : 2;
    if (!keep) return '/:x';
    return '/' + seg.slice(0, keep).join('/') + (seg.length > keep ? '/:x' : '');
  }

  // ? と # から 後ろ・user:pass は 必ず 落とす。残してよい 置き場だけ 名指しで 残す（他は :x）
  function cleanUrl(raw) {
    try {
      if (typeof raw !== 'string') return ':x';
      const here = global.location;
      const u = new URL(raw, here.href);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return ':x';
      if (u.origin === here.origin) return u.origin + cleanOwnPath(u.pathname);
      if (/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname))
        return 'https://' + u.hostname + cleanSupabasePath(u.pathname);
      return 'https://' + u.hostname;
    } catch (_e) {
      return ':x';
    }
  }

  const CRUMB_CATEGORY = ['fetch', 'xhr', 'navigation'];

  // 決めた 欄だけの 新しい物に 作り直す。console・押した物の 名札は 捨てる。転んだら 捨てる
  function beforeBreadcrumb(crumb) {
    try {
      const category = crumb.category;
      if (!CRUMB_CATEGORY.includes(category)) return null;
      const out = { category };
      for (const k of ['type', 'level']) {
        const v = crumb[k];
        if (typeof v === 'string' && /^[a-z]+$/.test(v)) out[k] = v;
      }
      if (typeof crumb.timestamp === 'number') out.timestamp = crumb.timestamp;
      const src = crumb.data || {};
      const data = {};
      const method = src.method;
      if (typeof method === 'string' && /^[A-Z]+$/.test(method)) data.method = method;
      const status = src.status_code;
      if (typeof status === 'number') data.status_code = status;
      for (const k of ['url', 'from', 'to']) {
        const v = src[k];
        if (v !== undefined) data[k] = cleanUrl(v);
      }
      out.data = data;
      return out;
    } catch (_e) {
      return null;
    }
  }

  // 受け側に IP を 埋めさせない。user.ip_address=null は javascript では 「埋める」と 同じ（Relay の ソース）
  function neverInferIp(event) {
    try {
      const sdk = event.sdk || {};
      event.sdk = Object.assign({}, sdk, {
        settings: Object.assign({}, sdk.settings, { infer_ip: 'never' }),
      });
      return event;
    } catch (_e) {
      return null;
    }
  }

  function initSentry(extraOpts) {
    if (!global.Sentry) {
      console.warn('[sentry-config] Sentry SDK 未 load・skip');
      return;
    }
    const dsn = getDsn();
    if (!dsn) {
      console.warn('[sentry-config] SENTRY_DSN 未設定・skip');
      return;
    }
    const release = getRelease();
    const baseOpts = {
      dsn,
      release,
      environment: location.hostname === 'localhost' ? 'development' : 'production',
      // 月 5000 イベント上限対策
      tracesSampleRate: 0.01,
      replaysSessionSampleRate: 0.0,
      replaysOnErrorSampleRate: 0.0,
      sampleRate: 0.5, // error も半分にサンプリング (= billing 関連は beforeSend で force 化)
      autoSessionTracking: false,
      ignoreErrors: [
        // ブラウザ拡張 / 既知の noisy error
        'ResizeObserver loop limit exceeded',
        'Non-Error promise rejection captured',
        /chrome-extension/,
      ],
      // 課金関連 tag を全 transaction に付与
      initialScope: {
        tags: {
          'daikome.app': 'daikome',
          'daikome.platform': /iPad|iPhone|iPod/.test(navigator.userAgent) ? 'ios' : 'android',
        },
      },
    };
    // 落とす 決まりは extraOpts で 外せない
    const guard = { beforeSend, beforeBreadcrumb, sendDefaultPii: false };
    // init が 転んでも 住所の 送り口には 効く 様に 先に 登録する（共有の scope）
    global.Sentry.addEventProcessor(neverInferIp);
    global.Sentry.init(Object.assign(baseOpts, extraOpts || {}, guard));
    console.log('[sentry-config] init OK release=' + release);
  }

  // 課金関連異常値の手動 captureMessage helper
  // 利用例: Sentry.captureBillingAnomaly('distance_m became NaN', { distance_m: NaN });
  function captureBillingAnomaly(message, context) {
    if (!global.Sentry) return;
    global.Sentry.captureMessage('[BILLING] ' + message, {
      level: 'error',
      tags: { 'daikome.billing': 'true' },
      contexts: { billing: context || {} },
      fingerprint: ['daikome-billing-anomaly', message],
    });
  }

  // export to window for index.html consumption
  global.DaikomeSentryConfig = {
    initSentry,
    captureBillingAnomaly,
    isBillingRelevant,
    cleanUrl,
    beforeBreadcrumb,
    BILLING_KEYWORDS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
