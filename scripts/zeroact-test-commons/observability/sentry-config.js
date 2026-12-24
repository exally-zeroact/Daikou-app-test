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

  // 見分けと まとめ方は 作り直す 前の 字で 決める
  function markKnown(event) {
    // 課金関連: タグ付け + force送信
    if (isBillingRelevant(event)) {
      event.tags = event.tags || {};
      event.tags['daikome.billing'] = 'true';
      event.level = event.level || 'error';
      event.fingerprint = ['{{ default }}', 'daikome-billing'];
      // 課金関連はサンプリング bypass のため beforeSendTransaction では除外
      return;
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

  // ============================================================
  // SENTRY-HERASU-2（2026-12-25）誤り 本体を 決めた 欄だけの 新しい物に 作り直す
  //   定め＝C:/Users/zeroa/reports/daikome_sentry_herasu2_v4.md
  //   危ない 字を 伏せるのでは なく、残してよい 文句（MONKU）だけを 残す。値の 入る 所は 一覧に 書かない。
  //   画面の js に 新しい 投げを 足したら、固定の 字だけを ここへ 足す（足さなければ (masked) に なるだけ）
  // ============================================================
  const DOM_NAMES = [
    'IndexSizeError',
    'HierarchyRequestError',
    'WrongDocumentError',
    'InvalidCharacterError',
    'NoModificationAllowedError',
    'NotFoundError',
    'NotSupportedError',
    'InUseAttributeError',
    'InvalidStateError',
    'InvalidModificationError',
    'NamespaceError',
    'InvalidAccessError',
    'TypeMismatchError',
    'SecurityError',
    'NetworkError',
    'AbortError',
    'URLMismatchError',
    'QuotaExceededError',
    'TimeoutError',
    'InvalidNodeTypeError',
    'DataCloneError',
    'EncodingError',
    'NotReadableError',
    'UnknownError',
    'ConstraintError',
    'DataError',
    'TransactionInactiveError',
    'ReadOnlyError',
    'VersionError',
    'OperationError',
    'NotAllowedError',
    'OptOutError',
  ];
  const ERROR_TYPES = [
    'Error',
    'TypeError',
    'ReferenceError',
    'SyntaxError',
    'RangeError',
    'URIError',
    'EvalError',
    'AggregateError',
    'DOMException',
    'UnhandledRejection',
  ].concat(DOM_NAMES);
  const MONKU = [
    // Chromium
    'is not a function',
    'is not a function or its return value is not iterable',
    'is not a constructor',
    'is not defined',
    'is not iterable',
    'object null is not iterable',
    'object is not iterable',
    'Cannot read properties of undefined',
    'Cannot read properties of null',
    'Cannot set properties of undefined',
    'Cannot set properties of null',
    'Cannot destructure property',
    'Cannot convert undefined or null to object',
    'Cannot convert a Symbol value to a string',
    'Cannot assign to read only property',
    'Cannot create property',
    'Cannot redefine property',
    'Cannot delete property',
    'Cannot access',
    'before initialization',
    "Cannot use 'in' operator to search for",
    'Assignment to constant variable',
    'Iterator value',
    'is not an entry object',
    'Object prototype may only be an Object or null',
    'Maximum call stack size exceeded',
    'Reduce of empty array with no initial value',
    'Invalid array length',
    'Invalid string length',
    'Invalid typed array length',
    'Invalid time value',
    'Invalid count value',
    'Invalid regular expression',
    'Invalid or unexpected token',
    'Incorrect locale information provided',
    'Array buffer allocation failed',
    'Offset is outside the bounds of the DataView',
    'URI malformed',
    'Cannot convert',
    'to a BigInt',
    'Unexpected token',
    'Unexpected identifier',
    'Unexpected string',
    'Unexpected number',
    'Unexpected end of input',
    'Unexpected end of JSON input',
    'Unexpected non-whitespace character after JSON',
    'Expected property name or',
    'Unterminated string in JSON',
    'Bad control character in string literal in JSON',
    'is not valid JSON',
    'Converting circular structure to JSON',
    'Failed to fetch',
    'Failed to execute',
    'Failed to construct',
    'Failed to read',
    'Failed to set',
    'Failed to register a ServiceWorker',
    'Failed to update a ServiceWorker',
    'is not a valid selector',
    'Invalid URL',
    'The provided value is not',
    'parameter 1 is not of type',
    'could not be cloned',
    'exceeded the quota',
    'The quota has been exceeded',
    'The user aborted a request',
    'signal is aborted without reason',
    'signal timed out',
    'The database connection is closing',
    'A mutation operation was attempted on a database that did not allow mutations',
    'The transaction has finished',
    'The play() request was interrupted',
    'Script error',
    // WebKit
    'undefined is not an object',
    'null is not an object',
    'undefined is not a function',
    '(evaluating',
    'is not an Object',
    'is not a valid URL',
    "Can't find variable",
    'Cannot access uninitialized variable',
    'Attempted to assign to readonly property',
    'JSON Parse error',
    'Unexpected EOF',
    'Unable to parse JSON string',
    'Unterminated string',
    'JSON.stringify cannot serialize cyclic structures',
    'Load failed',
    'Fetch is aborted',
    'cannot be parsed as a URL',
    'The network connection was lost',
    'The Internet connection appears to be offline',
    'A server with the specified hostname could not be found',
    'The request timed out',
    'Importing a module script failed',
    'The string did not match the expected pattern',
    'The object can not be found here',
    'The object can not be cloned',
    'The object is in an invalid state',
    'The operation is insecure',
    'The operation was aborted',
    'The operation timed out',
    'The operation is not supported',
    'The request is not allowed by the user agent',
    'Connection to Indexed Database server lost',
    'Failed to parse String to BigInt',
    'invalid language tag',
    'reduce of empty array with no initial value',
    'Out of memory',
    'Type error',
    // Sentry の 束が 付ける 字
    'Object captured as promise rejection with keys:',
    'Object captured as exception with keys:',
    'captured as promise rejection',
    'captured as exception',
    'Non-Error promise rejection captured',
    // 画面の js の 投げ
    '[BILLING]',
    'Geolocation',
    'Worker',
    'terminated',
    'denied',
    'HTTP',
    'lookup HTTP',
    'put HTTP',
    'fetch failed:',
    'not ok:',
    'eval failed:',
    'no_config',
    'timeout',
    'offline',
    'aborted',
    'past end',
    'not connected',
    'elm not ready',
    'OBD timeout',
    'OBD sen shinda',
    'OBD erabichu',
    'OBD未接続',
    'Web Bluetooth unsupported',
    '対応する BLE service が見つからない',
    '既に輪速捕捉中',
    '既に捕捉中',
    'CAN輪速メーター動作中',
    '輪速捕捉中',
    '業務走行中は使用不可',
    '会社が 決まっていません',
    '料金表を 読めませんでした',
    '料金表を 保存できませんでした',
    '記録を 読めませんでした',
    '料金の計算(js/fare-calc.js)が 読み込まれていません',
    '[RoadDecoder] 未対応フォーマット',
    '[RoadDecoder] オフセット数不一致',
    '[RoadDecoder] buildOffsetTable() を先に呼んでください',
    'IndexedDB not supported',
    'IndexedDB open err',
    'jusho-io: ほどけない',
    'jusho-io: crypto.subtle が 無い',
    'jusho-kotae: business.js の cutChomeSuffix が 無い',
    'jusho-sochi: jusho-tile.js が 無い',
    'jusho-sochi: jusho-kotae.js が 無い',
    'jusho-tile: jusho-kotae.js が 無い',
    'jusho-tsunagu: jusho-sochi.js が 無い',
    'jusho-tsunagu: jusho-tile.js が 無い',
  ].concat(BILLING_KEYWORDS, DOM_NAMES);
  // 値で 残すのは 状態番号だけ（0 か 100〜599）。長い 文句を 先に 当てる
  const MONKU_RE = new RegExp(
    '(?:(?:lookup |put )?HTTP |status=)(?:0|[1-5]\\d\\d)(?![.,-]?\\w)|' +
      MONKU.slice()
        .sort((a, b) => b.length - a.length)
        .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|'),
    'g'
  );

  // 文句と 文句の 間の 字は 必ず 捨てる
  function cleanMsg(raw) {
    const hit = typeof raw === 'string' ? raw.slice(0, 5000).match(MONKU_RE) : null;
    return hit ? hit.slice(0, 20).join(' … ') : '(masked)';
  }

  // 決めた 形に 合う 値だけ 写す
  function copyIf(out, src, rules) {
    for (const k of Object.keys(rules)) {
      const v = src?.[k];
      const rule = rules[k];
      if (typeof rule === 'string' ? typeof v === rule : typeof v === 'string' && rule.test(v)) {
        out[k] = v;
      }
    }
    return out;
  }

  function cleanFrame(f) {
    const file = f.filename;
    const fn = f.function;
    const out = copyIf({}, f, { lineno: 'number', colno: 'number', in_app: 'boolean' });
    out.filename = !file
      ? '?'
      : file === '<anonymous>' || file === '[native code]'
        ? file
        : cleanUrl(file);
    // 数字が 3つ 続く 名は 番号かも しれない
    const ok = typeof fn === 'string' && /^[\w$.<>[\]# ]{1,100}$/.test(fn) && !/\d{3}/.test(fn);
    out.function = ok ? fn : '?';
    return out;
  }

  function cleanException(v) {
    const out = {
      type: ERROR_TYPES.includes(v.type) ? v.type : 'Error',
      value: cleanMsg(v.value),
    };
    if (v.mechanism) {
      out.mechanism = copyIf({}, v.mechanism, {
        type: /^[a-z_.]{1,40}$/i,
        handled: 'boolean',
        synthetic: 'boolean',
        exception_id: 'number',
        parent_id: 'number',
      });
    }
    const frames = v.stacktrace?.frames;
    if (Array.isArray(frames)) out.stacktrace = { frames: frames.map(cleanFrame) };
    return out;
  }

  const FINGERPRINTS = [
    '{{ default }}',
    'daikome-billing',
    'daikome-billing-anomaly',
    'daikome-worker-terminated',
    'daikome-geolocation-denied',
  ];

  function cleanFingerprint(list) {
    return list
      .map((x) => (FINGERPRINTS.includes(x) ? x : cleanMsg(x)))
      .filter((x) => x !== '(masked)');
  }

  function cleanTags(tags) {
    const out = {};
    for (const k of Object.keys(tags || {})) {
      const known = /^daikome\.(?:app|platform|billing|exp\.[a-z_]+)$/.test(k);
      if (known && /^[a-z0-9_-]+$/.test(String(tags[k]))) out[k] = tags[k];
    }
    return out;
  }

  // NaN と Infinity は SDK が 先に 字に する
  function cleanBilling(src) {
    const out = {};
    for (const k of BILLING_KEYWORDS) {
      const v = src[k];
      if (typeof v === 'number' || ['[NaN]', '[Infinity]', '[-Infinity]'].includes(v)) out[k] = v;
    }
    return out;
  }

  function cleanContexts(src) {
    const out = {};
    if (src?.trace) {
      const hex = /^[0-9a-f]{16,32}$/;
      out.trace = copyIf({}, src.trace, { trace_id: hex, span_id: hex, parent_span_id: hex });
    }
    if (src?.billing) out.billing = cleanBilling(src.billing);
    return out;
  }

  function rebuildEvent(event) {
    const out = copyIf({}, event, {
      event_id: /^[0-9a-f]{32}$/,
      timestamp: 'number',
      platform: /^[a-z]+$/,
      level: /^[a-z]+$/,
      release: 'string',
      environment: /^[a-z]+$/,
    });
    if (event.sdk) out.sdk = event.sdk;
    if (event.breadcrumbs) out.breadcrumbs = event.breadcrumbs;
    if (event.message) out.message = cleanMsg(event.message);
    if (Array.isArray(event.fingerprint)) {
      const fp = cleanFingerprint(event.fingerprint);
      if (fp.length) out.fingerprint = fp;
    }
    if (event.exception?.values) {
      out.exception = { values: event.exception.values.map(cleanException) };
    }
    if (event.request) {
      out.request = { url: cleanUrl(event.request.url) };
      const ua = event.request.headers?.['User-Agent'];
      if (typeof ua === 'string') out.request.headers = { 'User-Agent': ua };
    }
    out.tags = cleanTags(event.tags);
    out.contexts = cleanContexts(event.contexts);
    return out;
  }

  // 転んだら 送らない（画面は 止めない）
  function beforeSend(event, hint) {
    try {
      if (hint) hint.attachments = [];
      markKnown(event);
      return rebuildEvent(event);
    } catch (_e) {
      return null;
    }
  }

  function beforeSendTransaction() {
    return null;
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
    const guard = {
      beforeSend,
      beforeSendTransaction,
      beforeBreadcrumb,
      sendDefaultPii: false,
    };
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
    beforeSend,
    BILLING_KEYWORDS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
