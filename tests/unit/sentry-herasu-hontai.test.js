// tests/unit/sentry-herasu-hontai.test.js
// SENTRY-HERASU-2（2026-12-25）誤り 本体は 決めた 欄と 決めた 文句だけの 新しい物に 作り直す
//   正解は 手書き。実装の 一覧（MONKU・型・欄）は 読まない。誤りの 字は Chromium と WebKit で 実測した 物
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(
  __dirname,
  '../../scripts/zeroact-test-commons/observability/sentry-config.js'
);
const A = 'https://app.example';

function yomu(extra) {
  const w = Object.assign(
    {
      location: new URL(A + '/index.html?company_id=KAISHA777#tok=KAGI'),
      console: { log() {}, warn() {} },
    },
    extra
  );
  new Function('window', 'location', 'navigator', 'console', fs.readFileSync(SRC, 'utf8'))(
    w,
    w.location,
    { userAgent: 'iPhone' },
    w.console
  );
  return w.DaikomeSentryConfig;
}
const okuru = (event, hint) => yomu().beforeSend(event, hint);
const ji = (value) => okuru({ exception: { values: [{ type: 'Error', value }] } });
const deru = (value) => ji(value).exception.values[0].value;

const MASK = '(masked)';
const SEIKAI = [
  // 値だけの 字
  ['fail 8c1d2f30-1a2b-4c2d-8e3f-444455556666', MASK],
  ['fail KAISHA777', MASK],
  ['dev u_mjk3x2a1_ab12cd34', MASK],
  ['pos 34.066,132.997 / 34.0661 132.9975', MASK],
  ['tel 090-1234-567', MASK],
  ['x: data/roads-ehime.js [/data/roads-ehime.js] ROADS_EHIME roadsEhime', MASK],
  ['愛媛太郎 今治市1-2-3', MASK],
  ['', MASK],
  [undefined, MASK],
  [{ a: 'KAISHA777' }, MASK],
  // Chromium
  [
    "Cannot use 'in' operator to search for 'a' in Taro Yamada",
    "Cannot use 'in' operator to search for",
  ],
  ['Iterator value Taro is not an entry object', 'Iterator value … is not an entry object'],
  [
    'Object prototype may only be an Object or null: Taro',
    'Object prototype may only be an Object or null',
  ],
  ['Cannot convert Taro to a BigInt', 'Cannot convert … to a BigInt'],
  ["Cannot create property 'a' on string 'Taro Yamada'", 'Cannot create property'],
  [
    "Cannot read properties of undefined (reading 'KAISHA777')",
    'Cannot read properties of undefined',
  ],
  ["Cannot read properties of null (reading 'name')", 'Cannot read properties of null'],
  ['Taro is not a function', 'is not a function'],
  ['Taro is not defined', 'is not defined'],
  [`Unexpected token 'T', "Taro" is not valid JSON`, 'Unexpected token … is not valid JSON'],
  [
    `eval failed: /data/a.js (Unexpected token 'x', "{"name":"Taro Ehime","tel":x}" is not valid JSON)`,
    'eval failed: … Unexpected token … is not valid JSON',
  ],
  ['Incorrect locale information provided: Taro_Yamada', 'Incorrect locale information provided'],
  ["Failed to construct 'URL': Invalid URL", 'Failed to construct … Invalid URL'],
  [
    "Failed to execute 'querySelector' on 'Document': '#Taro Yamada!' is not a valid selector.",
    'Failed to execute … is not a valid selector',
  ],
  ['Failed to fetch', 'Failed to fetch'],
  // WebKit
  [
    `undefined is not an object (evaluating 'j.list.find(x=>x.name==="Taro")')`,
    'undefined is not an object … (evaluating',
  ],
  ["Can't find variable: Taro", "Can't find variable"],
  ['JSON Parse error: Unexpected identifier "Taro"', 'JSON Parse error … Unexpected identifier'],
  ['Load failed', 'Load failed'],
  [
    'The string did not match the expected pattern.',
    'The string did not match the expected pattern',
  ],
  // 画面の js の 投げ・状態番号だけ 残る
  ['not ok: /data/roads-ehime.js status=404', 'not ok: … status=404'],
  ['fetch failed: /data/roads-ehime.js (Failed to fetch)', 'fetch failed: … Failed to fetch'],
  ['OBD timeout: 010C', 'OBD timeout'],
  ['料金表を 読めませんでした status=404', '料金表を 読めませんでした … status=404'],
  ['料金表を 読めませんでした status=0', '料金表を 読めませんでした … status=0'],
  ['HTTP 503', 'HTTP 503'],
  ['lookup HTTP 404', 'lookup HTTP 404'],
  ['q https://x.supabase.co/rest/v1/dk_jobs?name=eq.Taro Yamada', MASK],
  ['company_id=status=404 KAISHA1 x', 'status=404'],
  // 状態番号に 見せた 値は 残さない
  ['HTTP 09011112222', 'HTTP'],
  ['HTTP 132.9975', 'HTTP'],
  ['HTTP 090-1111-2222', 'HTTP'],
  ['HTTP 404-1111', 'HTTP'],
  ['status=777', MASK],
  // 束が 付ける 字：物の 鍵の 名は 捨てる
  [
    'Object captured as promise rejection with keys: KAISHA777, 愛媛太郎',
    'Object captured as promise rejection with keys:',
  ],
  ['[BILLING] distance_m became NaN 愛媛太郎', '[BILLING] … distance_m'],
  // 途中で 切れた 文句は 捨てる
  ['x'.repeat(4995) + 'Failed to fetch', MASK],
];

describe('誤りの 字の 正解表', () => {
  it.each(SEIKAI)('%s', (iri, de) => {
    expect(deru(iri)).toBe(de);
  });
  it('原因（cause）も message も 同じ 決まり', () => {
    const e = okuru({
      message: '愛媛太郎 HTTP 500',
      exception: {
        values: [
          { type: 'Error', value: 'KAISHA777' },
          { type: 'Error', value: 'CAUSE Taro' },
        ],
      },
    });
    expect(e.message).toBe('HTTP 500');
    expect(e.exception.values.map((v) => v.value)).toEqual([MASK, MASK]);
  });
  it('長い 字でも 固まらない', () => {
    const t = Date.now();
    for (const s of ['a'.repeat(1e6), 'HTTP '.repeat(1e5), 'Cannot '.repeat(1e5)]) deru(s);
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe('残る 欄', () => {
  const ID = 'a'.repeat(32);
  const moto = () => ({
    event_id: ID,
    timestamp: 12.5,
    platform: 'javascript',
    level: 'error',
    release: 'daikome@dev',
    environment: 'production',
    sdk: { name: 'sentry.javascript.browser', settings: { infer_ip: 'never' } },
    breadcrumbs: [{ category: 'fetch' }],
    transaction: 'KAISHA777',
    server_name: 'KAISHA777',
    user: { id: 'KAISHA777' },
    extra: { a: '愛媛太郎' },
    sdkProcessingMetadata: { a: '愛媛太郎' },
    fingerprint: ['{{ default }}', 'KAISHA777', 'HTTP 404 愛媛'],
    tags: {
      'daikome.app': 'daikome',
      'daikome.platform': 'ios',
      'daikome.exp.fare_display_mode': 'control',
      'daikome.exp.viterbi_n_ios': 'KAISHA777',
      'daikome.user_id': 'u_1',
      name: 'taro',
    },
    contexts: {
      trace: { trace_id: ID, span_id: 'b'.repeat(16), data: { url: 'KAISHA777' } },
      billing: { distance_m: '[NaN]', fare_yen: 1800, calcFare: '愛媛太郎', name: '愛媛太郎' },
      kaisha: { id: 'KAISHA777' },
    },
    request: {
      url: A + '/index.html?company_id=KAISHA777#tok=KAGI',
      query_string: 'company_id=KAISHA777',
      headers: { 'User-Agent': 'iPhone', Referer: A + '/?company_id=KAISHA777' },
    },
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'Taro is not a function',
          module: 'KAISHA777',
          mechanism: { type: 'onerror', handled: false, data: { a: 'KAISHA777' }, exception_id: 0 },
          stacktrace: {
            frames: [
              {
                filename: A + '/js/business.js?company_id=KAISHA777',
                function: 'Object.calc [as x]',
                lineno: 3,
                colno: 9,
                in_app: true,
                vars: { a: '愛媛太郎' },
                context_line: '愛媛太郎',
              },
              { filename: '<anonymous>', function: 'KAISHA777', lineno: 'KAISHA777' },
              { filename: '[native code]', function: '愛媛' },
              { filename: A + '/data/roads-ehime.js' },
              {},
            ],
          },
        },
        { type: '愛媛太郎', value: 'x' },
      ],
    },
  });
  it('決めた 欄だけの 新しい物に なる', () => {
    const hint = { attachments: [{ data: '愛媛太郎' }] };
    expect(okuru(moto(), hint)).toEqual({
      event_id: ID,
      timestamp: 12.5,
      platform: 'javascript',
      level: 'error',
      release: 'daikome@dev',
      environment: 'production',
      sdk: { name: 'sentry.javascript.browser', settings: { infer_ip: 'never' } },
      breadcrumbs: [{ category: 'fetch' }],
      fingerprint: ['{{ default }}', 'HTTP 404'],
      tags: {
        'daikome.app': 'daikome',
        'daikome.platform': 'ios',
        'daikome.exp.fare_display_mode': 'control',
      },
      contexts: {
        trace: { trace_id: ID, span_id: 'b'.repeat(16) },
        billing: { distance_m: '[NaN]', fare_yen: 1800 },
      },
      request: { url: A + '/index.html', headers: { 'User-Agent': 'iPhone' } },
      exception: {
        values: [
          {
            type: 'TypeError',
            value: 'is not a function',
            mechanism: { type: 'onerror', handled: false, exception_id: 0 },
            stacktrace: {
              frames: [
                {
                  filename: A + '/js/business.js',
                  function: 'Object.calc [as x]',
                  lineno: 3,
                  colno: 9,
                  in_app: true,
                },
                { filename: '<anonymous>', function: '?' },
                { filename: '[native code]', function: '?' },
                { filename: A + '/data/roads-:x', function: '?' },
                { filename: '?', function: '?' },
              ],
            },
          },
          { type: 'Error', value: MASK },
        ],
      },
    });
    expect(hint.attachments).toEqual([]);
  });
  it.each([
    'UnhandledRejection',
    'NotFoundError',
    'QuotaExceededError',
    'AbortError',
    'SyntaxError',
  ])('型 %s は 残る', (type) => {
    expect(okuru({ exception: { values: [{ type, value: '' }] } }).exception.values[0].type).toBe(
      type
    );
  });
});

describe('見分けと まとめ方は 作り直す 前の 字で 決める', () => {
  it('課金の 字が 在れば 札と まとめ方が 付く', () => {
    const e = ji('FARE_YEN が 愛媛太郎');
    expect(e.tags['daikome.billing']).toBe('true');
    expect(e.fingerprint).toEqual(['{{ default }}', 'daikome-billing']);
    expect(e.level).toBe('error');
  });
  it('Worker と Geolocation', () => {
    expect(okuru({ message: 'Worker KAISHA777 terminated' }).fingerprint).toEqual([
      'daikome-worker-terminated',
    ]);
    expect(okuru({ message: 'Geolocation 愛媛 denied' }).fingerprint).toEqual([
      'daikome-geolocation-denied',
    ]);
  });
  it('まとめ方が 全部 落ちたら 欄ごと 無い', () => {
    expect(okuru({ fingerprint: ['KAISHA777'] })).not.toHaveProperty('fingerprint');
  });
});

describe('転んだ時・外せない', () => {
  it('読むと 投げる 物・null は 送らない（投げない）', () => {
    const nage = {
      get exception() {
        throw new Error('KAISHA777');
      },
    };
    expect(okuru(nage)).toBe(null);
    expect(okuru(null)).toBe(null);
  });
  it('extraOpts で 外せない・transaction は 送らない', () => {
    let opts = null;
    yomu({
      SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1',
      Sentry: { init: (o) => (opts = o), addEventProcessor() {} },
    }).initSentry({ beforeSend: null, beforeSendTransaction: (e) => e });
    expect(opts.beforeSend({ message: 'KAISHA777' }).message).toBe(MASK);
    expect(opts.beforeSendTransaction({ transaction: 'KAISHA777' })).toBe(null);
  });
});
