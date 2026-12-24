// tests/unit/sentry-herasu-iriguchi.test.js
// SENTRY-HERASU-1（2026-12-25）不具合の知らせに 人・会社・場所を たどれる物を 載せない（入り口）
//   正解は 手書き。実装の 決まり（正規表現・一覧）は 読まない
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '../../scripts/zeroact-test-commons/observability');
const HERE = 'https://app.example/index.html?company_id=KAISHA777#tok=KAGI';

function yomu(file, win) {
  const src = fs.readFileSync(path.join(DIR, file), 'utf8');
  new Function('window', 'location', 'navigator', 'console', src)(
    win,
    win.location,
    { userAgent: 'iPhone' },
    win.console
  );
  return win;
}
function gamen(extra) {
  const log = [];
  const w = {
    location: new URL(HERE),
    console: { log: (...a) => log.push(a.join(' ')), warn: (...a) => log.push(a.join(' ')) },
  };
  return Object.assign(w, { _log: log }, extra);
}
const S = () => yomu('sentry-config.js', gamen()).DaikomeSentryConfig;

const A = 'https://app.example';
const B = 'https://abc123.supabase.co';
const SEIKAI = [
  // 自分の origin：残してよい 置き場
  ['/', A + '/'],
  ['', A + '/index.html'],
  ['/index.html?company_id=KAISHA777#tok=KAGI', A + '/index.html'],
  ['?company_id=KAISHA777', A + '/index.html'],
  ['#tok=KAGI', A + '/index.html'],
  ['js/business.js?v=3', A + '/js/business.js'],
  ['/office/js/business.js', A + '/js/business.js'],
  [
    '/scripts/zeroact-test-commons/observability/ab-config.js',
    A + '/scripts/zeroact-test-commons/observability/ab-config.js',
  ],
  [
    '/supabase/functions/dk-sync-jobs/meisai-row.js',
    A + '/supabase/functions/dk-sync-jobs/meisai-row.js',
  ],
  ['/sw.js', A + '/sw.js'],
  // 今いる 県は 出さない
  ['/data/roads-ehime.js', A + '/data/roads-:x'],
  ['/data/road-flood-ehime.js', A + '/data/road-:x'],
  ['/data/addresses-fine-ehime.js', A + '/data/addresses-:x'],
  ['/data/ehime.js', A + '/data/:x'],
  ['/data/ehime-roads.js', A + '/data/:x'],
  // 会社・人・ID
  ['/KAISHA777.html', A + '/:x'],
  ['/data/8c1d2f30-1111-4222-8333-444455556666.json', A + '/data/:x'],
  ['/page/8c1d2f30-1111-4222-8333-444455556666', A + '/:x'],
  ['/js/%2FKAISHA777.js', A + '/:x'],
  ['/js/%E4%BB%8A%E6%B2%BB.js', A + '/:x'],
  ['/js/../KAISHA777', A + '/:x'],
  // supabase
  [B + '/rest/v1/dk_jobs?company_id=eq.KAISHA777', B + '/rest/v1/dk_jobs'],
  [B + '/rest/v1/dk_jobs/KAISHA777', B + '/rest/v1/dk_jobs/:x'],
  [B + '/rest/v1/KAISHA777', B + '/rest/v1/:x'],
  [B + '/rest/v1/rpc/dk_yomu?a=1', B + '/rest/v1/rpc/dk_yomu'],
  [B + '/rest/v1/rpc/KAISHA777', B + '/rest/v1/rpc/:x'],
  [B + '/functions/v1/dk-sync-jobs/KAISHA777', B + '/functions/v1/dk-sync-jobs/:x'],
  [B + '/auth/v1/token?refresh_token=KAGI', B + '/auth/v1/token'],
  [B + '/storage/v1/object/public/jusho/KAISHA777.png', B + '/storage/v1/object/:x'],
  [B + '/hoka/KAISHA777', B + '/:x'],
  // 他の ホストは ホスト名だけ
  ['//maps.example/KAISHA777?q=1', 'https://maps.example'],
  ['https://hito:KAGI@maps.example:8080/a', 'https://maps.example'],
  ['https://app.example:8080/js/a.js', 'https://app.example'],
  [
    'https://abc.supabase.co.warui.example/rest/v1/dk_jobs',
    'https://abc.supabase.co.warui.example',
  ],
  // 読めない
  ['blob:https://app.example/8c1d2f30', ':x'],
  ['data:text/plain,KAISHA777', ':x'],
  ['http://[', ':x'],
  [undefined, ':x'],
  [null, ':x'],
  [{ url: '/js/a.js' }, ':x'],
];

describe('cleanUrl の 正解表', () => {
  it.each(SEIKAI)('%s → %s', (iri, de) => {
    expect(S().cleanUrl(iri)).toBe(de);
  });
});

describe('beforeBreadcrumb', () => {
  it('fetch は 決めた 欄だけの 新しい物に なる', () => {
    const moto = {
      category: 'fetch',
      type: 'http',
      level: 'info',
      timestamp: 12.5,
      message: '愛媛太郎',
      event_id: 'KAISHA777',
      data: {
        method: 'GET',
        status_code: 404,
        url: B + '/rest/v1/dk_jobs?company_id=eq.KAISHA777',
        body: '今治市',
        __span: 'x',
      },
    };
    expect(S().beforeBreadcrumb(moto)).toEqual({
      category: 'fetch',
      type: 'http',
      level: 'info',
      timestamp: 12.5,
      data: { method: 'GET', status_code: 404, url: B + '/rest/v1/dk_jobs' },
    });
  });
  it('navigation は from と to を 掃除する', () => {
    const c = { category: 'navigation', data: { from: HERE, to: '/KAISHA777' } };
    expect(S().beforeBreadcrumb(c)).toEqual({
      category: 'navigation',
      data: { from: A + '/index.html', to: A + '/:x' },
    });
  });
  it('形の 違う 値は 写さない', () => {
    const c = {
      category: 'xhr',
      type: '愛媛太郎',
      level: 'KAISHA777',
      timestamp: '09011112222',
      data: { method: '今治', status_code: '09011112222', url: 5 },
    };
    expect(S().beforeBreadcrumb(c)).toEqual({ category: 'xhr', data: { url: ':x' } });
  });
  it.each(['console', 'ui.click', 'ui.input', 'sentry.event', 'KAISHA777', undefined])(
    '%s は 捨てる',
    (category) => {
      expect(S().beforeBreadcrumb({ category, message: '愛媛太郎' })).toBe(null);
    }
  );
  it('読むと 投げる 記録・null は 捨てる（投げない）', () => {
    const data = {
      get url() {
        throw new Error('x');
      },
    };
    expect(S().beforeBreadcrumb({ category: 'fetch', data })).toBe(null);
    expect(S().beforeBreadcrumb(null)).toBe(null);
  });
});

describe('initSentry', () => {
  function okosu(extra) {
    const got = {};
    const w = gamen({
      SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1',
      Sentry: { init: (o) => (got.opts = o), addEventProcessor: (f) => (got.proc = f) },
    });
    yomu('sentry-config.js', w).DaikomeSentryConfig.initSentry(extra);
    return got;
  }
  it('落とす 決まりは extraOpts で 外せない', () => {
    const kara = { beforeSend: null, beforeBreadcrumb: null, sendDefaultPii: true, sampleRate: 1 };
    const { opts } = okosu(kara);
    expect(typeof opts.beforeSend).toBe('function');
    expect(typeof opts.beforeBreadcrumb).toBe('function');
    expect(opts.sendDefaultPii).toBe(false);
    expect(opts.sampleRate).toBe(1);
  });
  it('IP を 埋めない 印を 足す・他の sdk の 欄は 残る・転んだら 送らない', () => {
    const { proc } = okosu();
    expect(proc({ sdk: { name: 'n', settings: { a: 1 } } }).sdk).toEqual({
      name: 'n',
      settings: { a: 1, infer_ip: 'never' },
    });
    expect(proc({}).sdk).toEqual({ settings: { infer_ip: 'never' } });
    expect(
      proc(
        Object.freeze({
          get sdk() {
            throw new Error('x');
          },
        })
      )
    ).toBe(null);
  });
});

describe('ab-config', () => {
  it('端末の 番号を 札にも console にも 出さない・割り当てと 返り値は 今のまま', async () => {
    let tags = null;
    const w = gamen({
      localStorage: { getItem: () => 'u_tanmatsu_1', setItem: () => {} },
      Sentry: { setTags: (t) => (tags = t) },
    });
    const r = await yomu('ab-config.js', w).DaikomeABConfig.initABConfig({});
    expect(r.userId).toBe('u_tanmatsu_1');
    expect(Object.keys(tags).sort()).toEqual([
      'daikome.exp.fare_display_mode',
      'daikome.exp.viterbi_n_ios',
      'daikome.exp.warmup_retry_count',
    ]);
    expect(JSON.stringify(tags) + w._log.join()).not.toContain('u_tanmatsu_1');
    expect(w._log.join()).toContain('init OK');
  });
});
