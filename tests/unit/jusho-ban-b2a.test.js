// ★J3c-b2a ban の 3つの 状態（off/shadow/on）と tsukau（shadow→on）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b2a_v2_2026-12-20.md（## Tests）・v2c（J4 の 送り手の 取り決め）
//   数の 行は 手で 書いた（倉庫の 表の 形・K1c-1）。道具の 組み立てから 作らない
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import * as B from '../../scripts/jusho-ban.mjs';
// ★一時 repo の git は kari-git の 環境で（pre-push の GIT_DIR を 引き継ぐと 本物の repo に 書く・12-20 踏んだ）★
import kariGit from '../lib/kari-git.js';
import { MIHARI_DAME, kuraNise, kuraOf, res } from '../lib/kura-nise.mjs';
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
  v: 4,
  state: 'shadow',
  set: SET,
  metaSha: 'm'.repeat(64),
  head: H1,
  at: AT,
  rireki: [{ set: SET, state: 'shadow', head: H1, at: AT, by: 'dasu' }],
  ...over,
});

describe('要件1 ban v4（P1n-2・12-26。中身は v2・v3 と 同じ）', () => {
  it('nextBan は v:4・行に by', () => {
    const b = B.nextBan(null, {
      state: 'shadow',
      set: SET,
      metaSha: 'm',
      head: H1,
      at: AT,
      by: 'dasu',
    });
    expect(b.v).toBe(4);
    expect(b.state).toBe('shadow');
    expect(b.rireki).toEqual([{ set: SET, state: 'shadow', head: H1, at: AT, by: 'dasu' }]);
  });
  const buf = (o) => Buffer.from(JSON.stringify(o));
  it('parseBan：v1 on／v1 off／v2・v3・v4 3つ＝読む', () => {
    for (const [v, state] of [
      [1, 'on'],
      [1, 'off'],
      [2, 'off'],
      [2, 'shadow'],
      [2, 'on'],
      [3, 'off'],
      [3, 'shadow'],
      [3, 'on'],
      [4, 'off'],
      [4, 'shadow'],
      [4, 'on'],
    ])
      expect(B.parseBan(200, buf({ v, state, rireki: [] })).state).toBe(state);
  });
  it('parseBan：v2 foo／v1 shadow／v3 foo／v4 foo／v5／rireki 無し＝exit3', () => {
    for (const o of [
      { v: 2, state: 'foo', rireki: [] },
      { v: 2, state: 'ON', rireki: [] },
      { v: 1, state: 'shadow', rireki: [] },
      { v: 3, state: 'foo', rireki: [] },
      { v: 4, state: 'foo', rireki: [] },
      { v: 5, state: 'on', rireki: [] },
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
  it('同じ 一式の shadow＝v4 は 書かない・v2・v3 は v4 で 書き直す（今の 端末は v2・v3 を 読まない）', () => {
    expect(B.dasuWrites(shadowBan(), SET)).toBe(false);
    expect(B.dasuWrites(shadowBan({ v: 3 }), SET)).toBe(true);
    expect(B.dasuWrites(shadowBan({ v: 2 }), SET)).toBe(true);
  });
  it('同じ 一式の on：by dasu（測って いない）・v1〜v3＝shadow に 書く／v4 の by tsukau＝書かない', () => {
    const onBy = (by, v = 4) =>
      shadowBan({
        v,
        state: 'on',
        rireki: [{ set: SET, state: 'on', head: H1, at: AT, ...(by ? { by } : {}) }],
      });
    expect(B.dasuWrites(onBy('dasu'), SET)).toBe(true);
    expect(B.dasuWrites(onBy(null, 1), SET)).toBe(true);
    expect(B.dasuWrites(onBy('tsukau', 1), SET)).toBe(true);
    expect(B.dasuWrites(onBy('tsukau'), SET)).toBe(false);
    expect(B.dasuWrites(onBy('tsukau', 3), SET)).toBe(true);
    expect(B.dasuWrites(onBy('tsukau', 2), SET)).toBe(true);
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
  it('v4 の shadow・同じ set だけ 通る（断りの 字で どれで 断ったかまで 見る）', () => {
    expect(() => B.tsukauBanGate(shadowBan(), SET)).not.toThrow();
    for (const [b, ji] of [
      [null, 'ban.json が 無い'],
      [shadowBan({ state: 'off' }), `（v 4・off・${SET}）`],
      [shadowBan({ state: 'on' }), `（v 4・on・${SET}）`],
      [shadowBan({ set: OTHER }), `（v 4・shadow・${OTHER}）`],
      [shadowBan({ v: 1 }), `（v 1・shadow・${SET}）`],
      [shadowBan({ v: 2 }), `（v 2・shadow・${SET}）`],
      [shadowBan({ v: 3 }), `（v 3・shadow・${SET}）`],
    ]) {
      expect(() => B.tsukauBanGate(b, SET)).toThrow(B.Mon);
      expect(() => B.tsukauBanGate(b, SET)).toThrow(ji);
    }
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

// ---------- (d) 裏の 比べの 数 ----------
const D = (s) => Buffer.from(s).toString('hex').padStart(16, '0');
const start = (os, dev, over = {}) => ({
  set: SET,
  at: AT,
  run: RUNTAG,
  dev: D(dev),
  msg: 'start',
  why: '',
  os,
  n: null,
  throw: null,
  diff: null,
  town: null,
  hajime: AT,
  ...over,
});
const sum = (os, dev, n = 20, thr = 0, diff = 1, over = {}) =>
  start(os, dev, { msg: 'sum', n, throw: thr, diff, town: 3, ...over });
const GOOD = [start('ios', 'i1'), sum('ios', 'i1'), start('android', 'a1'), sum('android', 'a1')];
const gate = (rows) =>
  B.deviceGate(B.summaryOf(B.countDevices(rows, { id: SET, at: AT, run: RUNTAG })));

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
  it('J4a 要件6：town 0 の 端末は 数えない', () => {
    expect(() =>
      gate([
        ...GOOD.slice(0, 2),
        start('android', 'a1'),
        sum('android', 'a1', 20, 0, 1, { town: 0 }),
      ])
    ).toThrow(/town>=1/);
  });
  it('start 2台・sum 1台＝止め（落ちた／殺された）', () => {
    expect(() => gate([...GOOD, start('ios', 'i2')])).toThrow(/sum が 来ない/);
  });
  it('他の run の 行は 数えない', () => {
    const f = { run: 'f'.repeat(64) };
    const rows = [GOOD[0], GOOD[1], start('android', 'a1', f), sum('android', 'a1', 20, 0, 0, f)];
    expect(() => gate(rows)).toThrow(/android/);
  });
  it('os other（PC・知らない）は 数えない', () => {
    const rows = [GOOD[0], GOOD[1], start('other', 'p1'), sum('other', 'p1')];
    expect(() => gate(rows)).toThrow(/android/);
    expect(B.summaryOf(B.countDevices(rows, { id: SET, at: AT, run: RUNTAG })).other).toBe(2);
  });
});

// ---------- tsukau の 通し（偽の 置き場・偽の git・偽の 数の 倉庫）：止めは 0 書き・通れば on を 1回 ----------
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
  const kura = kuraNise({
    rows: over.rows || GOOD,
    kou: over.kou || [{ set: SET, at: AT, run: RUNTAG, afure: 0 }],
    hen: over.hen,
    mihari: over.mihari,
  });
  const deps = {
    waitPub: async () => 0,
    store,
    kura: kuraOf(kura),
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
    now: () => NOW,
    log: () => {},
  };
  return { store, kura, deps, ban: () => ban };
}
const tk = (w) => B.tsukau({ cmd: 'tsukau', to: 'test', set: SET }, w.deps);

describe('要件3 tsukau 通し', () => {
  it('全部 通る＝1回 書く・on・by tsukau', async () => {
    const w = world();
    await tk(w);
    expect(w.store.puts.length).toBe(1);
    expect(w.ban().state).toBe('on');
    expect(w.ban().v).toBe(4);
    expect(w.ban().rireki.at(-1).by).toBe('tsukau');
    // on の 公開も 受け付ける（kou の at＝ban に 書いた 字）
    expect(w.kura.kou.at(-1)).toEqual({ set: SET, at: w.ban().at, run: RUNTAG, afure: 0 });
    expect(w.kura.kou.length).toBe(2);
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
    [
      '行が 読めない（500）',
      { hen: (k) => (k.table === 'dk_jusho_kage' && k.n ? res(500, '') : undefined) },
    ],
    ['kou 無し', { kou: [] }],
    ['断った 数 1', { kou: [{ set: SET, at: AT, run: RUNTAG, afure: 1 }] }],
    ['形の 違う 行', { rows: [...GOOD, start('win', 'w1')] }],
    [
      '送り口が 無い（404）',
      { hen: (k) => (k.table === 'rpc/dk_jusho_kage_ireru' ? res(404, '') : undefined) },
    ],
    // K1d：期限の 消しが 決めた 通りで ない
    ...MIHARI_DAME.map(([n, mihari]) => [`期限の 消しが ${n}`, { mihari }]),
    ['期限の 消しが 読めない', { hen: (k) => (/mihari/.test(k.table) ? res(500, '') : undefined) }],
    ['iOS 0', { rows: GOOD.slice(2) }],
    // P2b：止める 線は kazu と 同じ 物（端末の 数の 門 だけ なら 通る 行に why の throw が 1台）
    [
      '止める 線（why throw 1台）',
      { rows: [...GOOD, start('ios', 'i1', { msg: 'why', why: 'throw' })] },
    ],
    ['ban.at 31日', { ban: shadowBan({ at: '2026-11-21T00:00:00.000Z' }) }],
  ];
  for (const [name, over] of cases)
    it(`${name}＝exit3・0 書き`, async () => {
      const w = world(over);
      await expect(tk(w)).rejects.toThrow(B.Mon);
      expect(w.store.puts.length).toBe(0);
      expect(
        w.kura.yobi.filter((y) => y.method === 'POST' && y.table === 'dk_jusho_kage_kou')
      ).toEqual([]);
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
    expect(p.ban.v).toBe(4); // 消す 時は 版を 保つ
  });
  it('parseArgs：tsukau は --set 16桁・--to prod は 止め', () => {
    expect(B.parseArgs(['tsukau', '--to', 'test', '--set', SET]).cmd).toBe('tsukau');
    expect(() => B.parseArgs(['tsukau', '--to', 'test'])).toThrow(B.Mon);
    expect(() => B.parseArgs(['tsukau', '--to', 'prod', '--set', SET])).toThrow(B.Mon);
  });
});
