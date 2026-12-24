// ★J3c-b2a ban の 3つの 状態（off/shadow/on）と tsukau（shadow→on）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b2a_v2_2026-12-20.md（## Tests）・v2c（J4 の 送り手の 取り決め）
//   Sentry の 行と Link は 手で 書いた（Discover の 形・results="false" で 終わる）。道具の 組み立てから 作らない
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import * as B from '../../scripts/jusho-ban.mjs';
// ★一時 repo の git は kari-git の 環境で（pre-push の GIT_DIR を 引き継ぐと 本物の repo に 書く・12-20 踏んだ）★
import kariGit from '../lib/kari-git.js';
const { gitKankyo } = kariGit;

const SET = '0123456789abcdef';
const OTHER = 'fedcba9876543210';
const H1 = 'a'.repeat(40);
const AT = '2026-12-20T00:00:00.000Z';
const NOW = new Date('2026-12-22T00:00:00.000Z');
const RUN = {
  business: '5'.repeat(64),
  registry: '6'.repeat(64),
  kotae: '1'.repeat(64),
  tile: '2'.repeat(64),
  sochi: '3'.repeat(64),
  io: '4'.repeat(64),
};
// jusho.run の 札＝sha256(canon(RUN))：canon は 鍵の 順に 並べた JSON（手で 書いた）
const RUNTAG = B.sha256(
  Buffer.from(
    `{"business":"${'5'.repeat(64)}","io":"${'4'.repeat(64)}","kotae":"${'1'.repeat(64)}","registry":"${'6'.repeat(64)}","sochi":"${'3'.repeat(64)}","tile":"${'2'.repeat(64)}"}`,
    'utf8'
  )
);
const shadowBan = (over = {}) => ({
  v: 2,
  state: 'shadow',
  set: SET,
  metaSha: 'm'.repeat(64),
  head: H1,
  at: AT,
  rireki: [{ set: SET, state: 'shadow', head: H1, at: AT, by: 'dasu' }],
  ...over,
});

describe('要件1 ban v3（P2a・12-25。中身は v2 と 同じ）', () => {
  it('nextBan は v:3・行に by', () => {
    const b = B.nextBan(null, {
      state: 'shadow',
      set: SET,
      metaSha: 'm',
      head: H1,
      at: AT,
      by: 'dasu',
    });
    expect(b.v).toBe(3);
    expect(b.state).toBe('shadow');
    expect(b.rireki).toEqual([{ set: SET, state: 'shadow', head: H1, at: AT, by: 'dasu' }]);
  });
  const buf = (o) => Buffer.from(JSON.stringify(o));
  it('parseBan：v1 on／v1 off／v2・v3 3つ＝読む', () => {
    for (const [v, state] of [
      [1, 'on'],
      [1, 'off'],
      [2, 'off'],
      [2, 'shadow'],
      [2, 'on'],
      [3, 'off'],
      [3, 'shadow'],
      [3, 'on'],
    ])
      expect(B.parseBan(200, buf({ v, state, rireki: [] })).state).toBe(state);
  });
  it('parseBan：v2 foo／v1 shadow／v3 foo／v4／rireki 無し＝exit3', () => {
    for (const o of [
      { v: 2, state: 'foo', rireki: [] },
      { v: 2, state: 'ON', rireki: [] },
      { v: 1, state: 'shadow', rireki: [] },
      { v: 3, state: 'foo', rireki: [] },
      { v: 4, state: 'on', rireki: [] },
      { v: 2, state: 'on' },
    ])
      expect(() => B.parseBan(200, buf(o))).toThrow(B.Mon);
  });
});

describe('要件2 dasu は shadow', () => {
  it('ban 無し・他の 一式の on・off＝書く', () => {
    expect(B.dasuWrites(null, SET)).toBe(true);
    expect(B.dasuWrites(shadowBan({ set: OTHER, state: 'on' }), SET)).toBe(true);
    expect(B.dasuWrites(shadowBan({ state: 'off' }), SET)).toBe(true);
  });
  it('同じ 一式の shadow＝v3 は 書かない・v2 は v3 で 書き直す（今の 端末は v2 を 読まない）', () => {
    expect(B.dasuWrites(shadowBan({ v: 3 }), SET)).toBe(false);
    expect(B.dasuWrites(shadowBan(), SET)).toBe(true);
  });
  it('同じ 一式の on：by dasu（測って いない）・v1＝shadow に 書く／by tsukau＝書かない', () => {
    const onBy = (by, v = 2) =>
      shadowBan({
        v,
        state: 'on',
        rireki: [{ set: SET, state: 'on', head: H1, at: AT, ...(by ? { by } : {}) }],
      });
    expect(B.dasuWrites(onBy('dasu'), SET)).toBe(true);
    expect(B.dasuWrites(onBy(null, 1), SET)).toBe(true);
    expect(B.dasuWrites(onBy('tsukau', 1), SET)).toBe(true);
    expect(B.dasuWrites(onBy('tsukau'), SET)).toBe(false);
    expect(B.dasuWrites(onBy('tsukau', 3), SET)).toBe(false);
    expect(B.dasuWrites(onBy('dasu', 3), SET)).toBe(true);
  });
  const SRC = fs.readFileSync(path.resolve(__dirname, '../../scripts/jusho-ban.mjs'), 'utf8');
  it('dasu と modosu の 本体は on を 書かない（on を 書くのは tsukau だけ）', () => {
    const body = (name) => {
      const i = SRC.indexOf(`async function ${name}(`);
      const j = SRC.indexOf('\n}\n', i);
      return SRC.slice(i, j);
    };
    for (const n of ['dasuOku', 'modosu']) {
      expect(body(n)).not.toMatch(/state: 'on'/);
      expect(body(n)).toMatch(/state: 'shadow'/);
    }
    expect(body('dasu')).not.toMatch(/state: 'on'/); // P3：書くのは 後ろ半分の dasuOku
    expect(body('tsukau')).toMatch(/state: 'on'/);
  });
});

describe('要件3 (a) ban の 門', () => {
  it('shadow・同じ set だけ 通る', () => {
    expect(() => B.tsukauBanGate(shadowBan(), SET)).not.toThrow();
    for (const b of [
      null,
      shadowBan({ state: 'off' }),
      shadowBan({ state: 'on' }),
      shadowBan({ set: OTHER }),
      shadowBan({ v: 1 }),
    ])
      expect(() => B.tsukauBanGate(b, SET)).toThrow(B.Mon);
  });
});

// (c)：本物の git の 一時 repo で（任意3＝偽の git では 道の 指定が 試されない）
describe('要件3 (c) shadow の 間に 道が 動かない', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b2a-git-'));
  const g = (args) =>
    execFileSync('git', ['-C', tmp, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: gitKankyo(),
    });
  const commit = (file, text, msg) => {
    fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
    fs.writeFileSync(path.join(tmp, file), text);
    g(['add', '-A']);
    g(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', msg]);
    return String(g(['rev-parse', 'HEAD'])).trim();
  };
  g(['init', '-q']);
  const base = commit('js/business.js', 'a', 'base');
  const sideOnly = commit('sw.js', 'x', 'other path');
  const paths = B.tilePaths({
    code: { 'js/business.js': 's', 'js/jusho-tile.js': 's' },
    files: { 'data/x.json': {} },
  });
  it('tilePaths＝code と files の 道', () => {
    expect(paths).toEqual(['data/x.json', 'js/business.js', 'js/jusho-tile.js']);
  });
  it('道の 外だけ 動いた＝通る', () => {
    expect(() => B.codeStill(base, sideOnly, paths, g)).not.toThrow();
  });
  it('business.js を 変えて 戻した 対＝止め', () => {
    commit('js/business.js', 'b', 'change');
    const back = commit('js/business.js', 'a', 'revert');
    expect(() => B.codeStill(base, back, paths, g)).toThrow(/道が 動いた（2本）/);
  });
  it('shadow の 頭が 先祖で ない・40桁で ない＝止め', () => {
    g(['checkout', '-q', '-b', 'side', base]);
    const side = commit('README', 'r', 'side');
    g(['checkout', '-q', '-']);
    expect(() => B.codeStill(side, sideOnly, paths, g)).toThrow(/先祖で ない/);
    expect(() => B.codeStill('abc', sideOnly, paths, g)).toThrow(B.Mon);
  });
  it('30日より 古い shadow＝止め・読めない at＝止め', () => {
    expect(() => B.atGate(AT, NOW)).not.toThrow();
    expect(() => B.atGate(AT, new Date('2026-01-25T00:00:01Z'))).not.toThrow();
    expect(() => B.atGate(AT, new Date('2027-01-19T00:00:01Z'))).toThrow(/30日/);
    expect(() => B.atGate('x', NOW)).toThrow(B.Mon);
  });
});

// ---------- (d) Sentry ----------
const start = (os, dev, over = {}) => ({
  message: 'jusho-prepare-start',
  'jusho.set': SET,
  'jusho.at': AT,
  'jusho.run': RUNTAG,
  'daikome.line': 'test',
  'jusho.os': os,
  'jusho.dev': dev,
  'jusho.n': null,
  'jusho.throw': null,
  'jusho.diff': null,
  'jusho.town': null,
  ...over,
});
const sum = (os, dev, n = 20, thr = 0, diff = 1, over = {}) =>
  start(os, dev, {
    message: 'jusho-shadow-sum',
    'jusho.n': String(n),
    'jusho.throw': String(thr),
    'jusho.diff': String(diff),
    'jusho.town': '3',
    ...over,
  });
const GOOD = [start('ios', 'i1'), sum('ios', 'i1'), start('android', 'a1'), sum('android', 'a1')];
const gate = (rows) =>
  B.deviceGate(B.summaryOf(B.countDevices(rows, { id: SET, at: AT, run: RUNTAG, line: 'test' })));

describe('要件3 (d) 端末の 数', () => {
  it('iOS 1台＋Android 1台・n20・throw 0＝通る', () => {
    expect(() => gate(GOOD)).not.toThrow();
  });
  it('iOS 0／Android 0＝止め', () => {
    expect(() => gate(GOOD.slice(2))).toThrow(/ios/);
    expect(() => gate(GOOD.slice(0, 2))).toThrow(/android/);
  });
  it('n 19＝止め・throw 1＝止め', () => {
    expect(() =>
      gate([...GOOD.slice(0, 2), start('android', 'a1'), sum('android', 'a1', 19)])
    ).toThrow(/android/);
    expect(() => gate([...GOOD, sum('android', 'a2', 30, 1)])).toThrow(/throw/);
  });
  it('J4a 要件6：town 0 の 端末は 数えない・town 欄 無し＝止め', () => {
    expect(() =>
      gate([
        ...GOOD.slice(0, 2),
        start('android', 'a1'),
        sum('android', 'a1', 20, 0, 1, { 'jusho.town': '0' }),
      ])
    ).toThrow(/town>=1/);
    expect(() =>
      gate([
        ...GOOD.slice(0, 2),
        start('android', 'a1'),
        sum('android', 'a1', 20, 0, 1, { 'jusho.town': null }),
      ])
    ).toThrow(/jusho.town/);
    expect(B.SENTRY_FIELDS).toContain('jusho.town');
    expect(B.SENTRY_FIELDS).toContain('jusho.why');
  });
  it('start 2台・sum 1台＝止め（落ちた／殺された）', () => {
    expect(() => gate([...GOOD, start('ios', 'i2')])).toThrow(/sum が 来ない/);
  });
  it('他の 線・他の run・古い at・他の set の 行は 数えない', () => {
    for (const k of [
      ['daikome.line', 'prod'],
      ['jusho.run', 'f'.repeat(64)],
      ['jusho.at', '2026-12-01T00:00:00.000Z'],
      ['jusho.set', OTHER],
    ]) {
      const rows = [
        GOOD[0],
        GOOD[1],
        start('android', 'a1', { [k[0]]: k[1] }),
        sum('android', 'a1', 20, 0, 0, { [k[0]]: k[1] }),
      ];
      expect(() => gate(rows)).toThrow(/android/);
    }
  });
  it('os other（PC・知らない）は 数えない', () => {
    const rows = [GOOD[0], GOOD[1], start('other', 'p1'), sum('other', 'p1')];
    expect(() => gate(rows)).toThrow(/android/);
    expect(
      B.summaryOf(B.countDevices(rows, { id: SET, at: AT, run: RUNTAG, line: 'test' })).other
    ).toBe(2);
  });
  it('同じ 端末の 2行＝1台', () => {
    const sm = B.summaryOf(
      B.countDevices([...GOOD, sum('ios', 'i1', 25)], {
        id: SET,
        at: AT,
        run: RUNTAG,
        line: 'test',
      })
    );
    expect(sm.ios.devs).toBe(1);
    expect(sm.ios.summed).toBe(1);
  });
  it('欄が 無い・sum の 数が 数で ない＝exit3', () => {
    const noDev = start('ios', 'i1');
    delete noDev['jusho.dev'];
    expect(() => gate([noDev])).toThrow(/jusho.dev/);
    expect(() => gate([sum('ios', 'i1', 'x')])).toThrow(/jusho.n/);
    expect(() => gate([start('ios', 'i1', { message: 'jusho-shadow-sum' })])).toThrow(/jusho.n/);
  });
});

describe('要件5 Sentry の 読み', () => {
  it('token の 紙：JSON・token・org slug', () => {
    expect(B.sentryCfg('{"token":"t","org":"zeroact"}')).toEqual({ token: 't', org: 'zeroact' });
    for (const t of [
      'x',
      '{}',
      '{"token":"","org":"a"}',
      '{"token":"t"}',
      '{"token":"t","org":"A B"}',
    ])
      expect(() => B.sentryCfg(t)).toThrow(B.Mon);
  });
  it('URL：US の 口・org・start/end・欄・set', () => {
    const u = new URL(B.sentryUrl({ token: 't', org: 'zeroact' }, SET, AT, NOW.toISOString()));
    expect(u.origin + u.pathname).toBe('https://us.sentry.io/api/0/organizations/zeroact/events/');
    expect(u.searchParams.get('start')).toBe(AT);
    expect(u.searchParams.get('query')).toBe(`jusho.set:${SET}`);
    expect(u.searchParams.getAll('field')).toContain('daikome.line');
  });
  it('Link：results="true" の next だけ 次へ（最後の 頁は results="false"）', () => {
    const L = (r) =>
      `<https://us.sentry.io/api/0/x/?cursor=0:0:1>; rel="previous"; results="false"; cursor="0:0:1", <https://us.sentry.io/api/0/x/?cursor=0:100:0>; rel="next"; results="${r}"; cursor="0:100:0"`;
    expect(B.nextLink(L('true'))).toBe('https://us.sentry.io/api/0/x/?cursor=0:100:0');
    expect(B.nextLink(L('false'))).toBe(null);
    expect(B.nextLink(null)).toBe(null);
  });
  const resp = (status, body, more) => ({
    status,
    text: async () => body,
    headers: {
      get: () =>
        `<https://us.sentry.io/next>; rel="next"; results="${more ? 'true' : 'false'}"; cursor="c"`,
    },
  });
  it('2頁＝全部 読む', async () => {
    const pages = [
      resp(200, JSON.stringify({ data: GOOD.slice(0, 2) }), true),
      resp(200, JSON.stringify({ data: GOOD.slice(2) }), false),
    ];
    const rows = await B.sentryRows({ token: 't', org: 'o' }, SET, AT, AT, async () =>
      pages.shift()
    );
    expect(rows.length).toBe(4);
  });
  it('21頁＝exit3・500・JSON で ない・data 無し・届かない＝exit3', async () => {
    const cfg = { token: 't', org: 'o' };
    await expect(
      B.sentryRows(cfg, SET, AT, AT, async () => resp(200, '{"data":[]}', true))
    ).rejects.toThrow(/20/);
    await expect(B.sentryRows(cfg, SET, AT, AT, async () => resp(500, ''))).rejects.toThrow(/500/);
    await expect(B.sentryRows(cfg, SET, AT, AT, async () => resp(200, '<html>'))).rejects.toThrow(
      /JSON/
    );
    await expect(B.sentryRows(cfg, SET, AT, AT, async () => resp(200, '{}'))).rejects.toThrow(
      /data/
    );
    await expect(
      B.sentryRows(cfg, SET, AT, AT, async () => {
        throw new Error('net');
      })
    ).rejects.toThrow(/届かない/);
  });
});

// ---------- tsukau の 通し（偽の 倉庫・偽の git・偽の Sentry）：止めは 0 書き・通れば on を 1回 ----------
const G3 = { code: { 'js/business.js': B.sha256(Buffer.from('biz')) }, files: {} };
function world(over = {}) {
  let ban = over.ban === undefined ? shadowBan() : over.ban;
  const store = {
    puts: [],
    getFresh: async () =>
      ban ? { st: 200, buf: Buffer.from(JSON.stringify(ban)) } : { st: 404, buf: Buffer.from('') },
    list: async () => [],
    get: async () => ({ st: 404, buf: Buffer.from('') }),
    put: async (name, buf) => {
      store.puts.push({ name, buf });
      ban = JSON.parse(buf.toString('utf8'));
      return { st: 200, buf: Buffer.from('') };
    },
  };
  const rows = over.rows || GOOD;
  const deps = {
    waitPub: async () => 0,
    store,
    headOf: () => 'b'.repeat(40),
    git: (args) => {
      if (args[0] === 'show') return Buffer.from('biz');
      if (args[0] === 'merge-base') return Buffer.from('');
      if (args[0] === 'log') return Buffer.from(over.log || '');
      throw new Error('知らない git');
    },
    runAt: () => over.headRun || RUN,
    loadSet: async () => ({
      meta: over.meta || { v: 3, run: RUN },
      metaSha: 'm'.repeat(64),
      bufs: {},
    }),
    checkSet: () => over.g3 || G3,
    fetch: async () =>
      over.fetch || {
        status: 200,
        text: async () => JSON.stringify({ data: rows }),
        headers: { get: () => null },
      },
    now: () => NOW,
    readToken: () => {
      if (over.noToken) throw new Error('ENOENT');
      return '{"token":"t","org":"zeroact"}';
    },
    log: () => {},
  };
  return { store, deps, ban: () => ban };
}
const tk = (w) => B.tsukau({ cmd: 'tsukau', to: 'test', set: SET }, w.deps);

describe('要件3 tsukau 通し', () => {
  it('全部 通る＝1回 書く・on・by tsukau', async () => {
    const w = world();
    await tk(w);
    expect(w.store.puts.length).toBe(1);
    expect(w.ban().state).toBe('on');
    expect(w.ban().v).toBe(3);
    expect(w.ban().rireki.at(-1).by).toBe('tsukau');
  });
  const cases = [
    ['ban off', { ban: shadowBan({ state: 'off' }) }],
    ['ban on', { ban: shadowBan({ state: 'on' }) }],
    ['他の set', { ban: shadowBan({ set: OTHER }) }],
    ['ban 無し', { ban: null }],
    ['meta v1', { meta: { v: 1, run: RUN } }],
    ['run 違い', { headRun: { ...RUN, io: '9'.repeat(64) } }],
    ['headDiff 1道', { g3: { code: { 'js/business.js': 'x'.repeat(64) }, files: {} } }],
    ['shadow の 間に commit', { log: 'c'.repeat(40) }],
    ['token 無し', { noToken: true }],
    ['Sentry 500', { fetch: { status: 500, text: async () => '', headers: { get: () => null } } }],
    ['iOS 0', { rows: GOOD.slice(2) }],
    // P2b：止める 線は kazu と 同じ 物（端末の 数の 門 だけ なら 通る 行に why の throw が 1台）
    [
      '止める 線（why throw 1台）',
      { rows: [...GOOD, start('ios', 'i1', { message: 'jusho-why', 'jusho.why': 'throw' })] },
    ],
    ['ban.at 31日', { ban: shadowBan({ at: '2026-11-21T00:00:00.000Z' }) }],
  ];
  for (const [name, over] of cases)
    it(`${name}＝exit3・0 書き`, async () => {
      const w = world(over);
      await expect(tk(w)).rejects.toThrow(B.Mon);
      expect(w.store.puts.length).toBe(0);
    });
  it('通った 後の kesu＝off', () => {
    const on = B.nextBan(shadowBan(), {
      state: 'on',
      set: SET,
      metaSha: 'm',
      head: H1,
      at: AT,
      by: 'tsukau',
    });
    const p = B.kesuPlan(200, Buffer.from(JSON.stringify(on)), AT);
    expect(p.ban.state).toBe('off');
    expect(p.ban.v).toBe(3); // 消す 時は 版を 保つ
  });
  it('parseArgs：tsukau は --set 16桁・--to prod は 止め', () => {
    expect(B.parseArgs(['tsukau', '--to', 'test', '--set', SET]).cmd).toBe('tsukau');
    expect(() => B.parseArgs(['tsukau', '--to', 'test'])).toThrow(B.Mon);
    expect(() => B.parseArgs(['tsukau', '--to', 'prod', '--set', SET])).toThrow(B.Mon);
  });
});
