// ★J3c-b2b 住所タイルの 押す門（jusho-mon）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b2b_v2_2026-12-20.md（## Tests add）。期待は 紙から 手で 書いた
//   一時 repo の git は 必ず gitKankyo() を 通す（12-20 GIT_DIR 漏れで core.bare=true の 事故）
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';
import * as M from '../../scripts/jusho-mon.mjs';
import * as B from '../../scripts/jusho-ban.mjs';

const require = createRequire(import.meta.url);
const { gitKankyo } = require('../lib/kari-git');
const ROOT = path.resolve(__dirname, '../..');
const REG = fs.readFileSync(path.join(ROOT, 'js/data-registry.js'), 'utf8');
const TILE = M.tileOfRegistry(REG).find((p) => p.startsWith('data/'));
const URL_T = B.HOSTS.test.url;
const URL_P = B.HOSTS.prod.url;
const cfg = (u) => `const SB_URL = '${u}';\n`;
const A = 'a'.repeat(40);
const C = 'c'.repeat(40);

// 偽の git：rev → { 道: 中身 }。msg は rev ごと
function fakeG(revs, msgs = {}) {
  return {
    show: (r, p) => (revs[r] && p in revs[r] ? revs[r][p] : null),
    blob: (r, p) => (revs[r] && p in revs[r] ? `blob:${revs[r][p]}` : null),
    has: (r) => r in revs,
    msg: (r) => msgs[r] || '',
  };
}
const tree0 = (over = {}) => ({
  'js/data-registry.js': REG,
  'js/dk-config.js': cfg(URL_T),
  'js/business.js': 'b1',
  ...over,
});
// 偽の 網：線（url の 頭）ごとに 返り
function fakeFetch(byLine) {
  const seen = [];
  const f = async (url) => {
    const line = url.startsWith(URL_T) ? 'test' : url.startsWith(URL_P) ? 'prod' : '?';
    seen.push(line);
    const r = byLine[line];
    if (r instanceof Error) throw r;
    return {
      status: r.st,
      arrayBuffer: async () =>
        Buffer.from(typeof r.body === 'string' ? r.body : JSON.stringify(r.body)),
    };
  };
  f.seen = seen;
  return f;
}
const ON = { st: 200, body: { v: 2, state: 'on', set: '0'.repeat(16), head: A } };
const SHADOW = { st: 200, body: { v: 2, state: 'shadow', set: '0'.repeat(16), head: A } };
const OFF = { st: 200, body: { v: 1, state: 'off', set: '0'.repeat(16) } };
const NOKEY = { st: 400, body: { statusCode: '404', code: 'NoSuchKey', error: 'not_found' } };
const NOBUCKET = {
  st: 400,
  body: { statusCode: '404', code: 'NoSuchBucket', error: 'Bucket not found' },
};
const run = (g, fetchFn, tree = C, base = A) => M.decide({ tree, base, g, fetchFn, now: 1 });

describe('S4 指し札の 返り', () => {
  it('NoSuchKey＝none（通す）', () => {
    expect(M.pointerOf(400, Buffer.from(JSON.stringify(NOKEY.body)), 'test').state).toBe('none');
  });
  it('NoSuchBucket：BUCKET_ARU true（test）＝断る・false（prod）＝none', () => {
    expect(M.BUCKET_ARU).toEqual({ test: true, prod: false });
    const b = Buffer.from(JSON.stringify(NOBUCKET.body));
    expect(() => M.pointerOf(400, b, 'test')).toThrow(/入れ物/);
    expect(M.pointerOf(400, b, 'prod').state).toBe('none');
  });
  it('古い notFound は NoSuchBucket も 無いと 読む＝門は それを 使わない', () => {
    const b = Buffer.from(JSON.stringify(NOBUCKET.body));
    expect(B.notFound(400, b)).toBe(true);
    expect(() => M.pointerOf(400, b, 'test')).toThrow(B.Mon);
  });
  it('5xx＝Yomenai・知らない 400＝Mon（Yomenai で ない）・壊れた JSON＝Mon', () => {
    expect(() => M.pointerOf(503, Buffer.from('x'), 'test')).toThrow(M.Yomenai);
    let e;
    try {
      M.pointerOf(400, Buffer.from('{"code":"Other"}'), 'test');
    } catch (x) {
      e = x;
    }
    expect(e).toBeInstanceOf(B.Mon);
    expect(e).not.toBeInstanceOf(M.Yomenai);
    expect(() => M.pointerOf(200, Buffer.from('{'), 'test')).toThrow(B.Mon);
    expect(() => M.pointerOf(200, Buffer.from('{"v":2,"state":"maybe"}'), 'test')).toThrow(
      /知らない/
    );
  });
});

describe('道の 比べ（S1 和・S7 無い）', () => {
  it('GUARDED＝base の TILE ∪ tree の TILE ∪ SELF', () => {
    const g = M.guardedOf(['js/business.js', 'data/x.js'], ['js/business.js', 'data/y.js']);
    for (const p of ['data/x.js', 'data/y.js', ...M.SELF]) expect(g).toContain(p);
  });
  it('TILE は CODE6 と registry の 道を 全部 持つ', () => {
    const t = M.tileOfRegistry(REG);
    for (const p of B.CODE6) expect(t).toContain(p);
    expect(TILE).toBeTruthy();
  });
  it('片方に 無い＝変わった・両方に 無い＝同じ', () => {
    const g = fakeG({ [A]: { p: '1' }, [C]: {} });
    expect(M.changedOf(['p', 'q'], g.blob, A, C)).toEqual(['p']);
  });
  it('base の registry に だけ 在る 道（tree で 外した）も 守る', async () => {
    const regBase = REG + `\n// extra\n`;
    // tree の registry から 外れた 道を 作る 代わりに：base だけに 在る 道を 和で 拾うかを 直に 見る
    const g = M.guardedOf(['data/only-base.js'], M.tileOfRegistry(regBase));
    expect(g).toContain('data/only-base.js');
  });
});

describe('決め（decide）', () => {
  it('守る道に 変わり 無し＝網を 見ない・通す', async () => {
    const f = fakeFetch({ test: ON });
    const g = fakeG({ [A]: tree0(), [C]: tree0({ 'sw.js': 'x' }) });
    expect((await run(g, f)).code).toBe(0);
    expect(f.seen).toEqual([]);
  });
  for (const [name, ptr] of [
    ['on', ON],
    ['shadow', SHADOW],
  ])
    it(`business.js が 変わる・test が ${name}＝断る（kesu の 命令を 出す）`, async () => {
      const g = fakeG({ [A]: tree0(), [C]: tree0({ 'js/business.js': 'b2' }) });
      await expect(run(g, fakeFetch({ test: ptr }))).rejects.toThrow(/kesu --to test/);
    });
  for (const [name, ptr] of [
    ['off', OFF],
    ['NoSuchKey', NOKEY],
  ])
    it(`business.js が 変わる・test が ${name}＝通す（読むのは test だけ）`, async () => {
      const f = fakeFetch({ test: ptr });
      const g = fakeG({ [A]: tree0(), [C]: tree0({ 'js/business.js': 'b2' }) });
      expect((await run(g, f)).code).toBe(0);
      expect(f.seen).toEqual(['test']);
    });
  it('registry の タイルの 道が 変わる・on＝断る', async () => {
    const g = fakeG({ [A]: tree0({ [TILE]: 't1' }), [C]: tree0({ [TILE]: 't2' }) });
    await expect(run(g, fakeFetch({ test: ON }))).rejects.toThrow(B.Mon);
  });
  it('門 自身（SELF）を 変える・on＝断る', async () => {
    const g = fakeG({
      [A]: tree0({ 'scripts/jusho-mon.mjs': 'm1' }),
      [C]: tree0({ 'scripts/jusho-mon.mjs': 'm2' }),
    });
    await expect(run(g, fakeFetch({ test: ON }))).rejects.toThrow(/守る道/);
  });
  it('道が 片方に 無い（消した）・on＝断る', async () => {
    const t = tree0();
    delete t['js/business.js'];
    const g = fakeG({ [A]: tree0(), [C]: t });
    await expect(run(g, fakeFetch({ test: ON }))).rejects.toThrow(B.Mon);
  });
  it('S6 base が 分からない（0000・無い・none）＝両方の 線を 読む・どちらか on＝断る', async () => {
    for (const base of ['0'.repeat(40), 'f'.repeat(40), null]) {
      const f = fakeFetch({ test: OFF, prod: ON });
      const g = fakeG({ [C]: tree0() });
      await expect(run(g, f, C, base)).rejects.toThrow(/prod/);
      expect(f.seen).toEqual(['test', 'prod']);
    }
  });
  it('S6 base が 分からない・両方 off/none＝通す', async () => {
    const f = fakeFetch({ test: OFF, prod: NOBUCKET });
    const g = fakeG({ [C]: tree0() });
    expect((await run(g, f, C, null)).code).toBe(0);
  });
  it('S6 tree の 向き先が 表に 無い＝断る', async () => {
    const g = fakeG({ [C]: tree0({ 'js/dk-config.js': cfg('https://x.supabase.co') }) });
    await expect(run(g, fakeFetch({}), C, null)).rejects.toThrow(/HOSTS/);
  });
  it('S7 tree の registry が 無い＝断る・base の registry が 無い＝分からない（両方 読む）', async () => {
    const t = tree0();
    delete t['js/data-registry.js'];
    await expect(run(fakeG({ [A]: tree0(), [C]: t }), fakeFetch({}))).rejects.toThrow(
      /data-registry/
    );
    const b = tree0();
    delete b['js/data-registry.js'];
    const f = fakeFetch({ test: OFF, prod: NOKEY });
    expect((await run(fakeG({ [A]: b, [C]: tree0() }), f)).code).toBe(0);
    expect(f.seen).toEqual(['test', 'prod']);
  });
  it('この push で 向き先（SB_URL）が 変わる＝断る', async () => {
    const g = fakeG({
      [A]: tree0(),
      [C]: tree0({ 'js/business.js': 'b2', 'js/dk-config.js': cfg(URL_P) }),
    });
    await expect(run(g, fakeFetch({ test: OFF }))).rejects.toThrow(/向き先/);
  });
  it('S8 Jusho-Kinkyu：読めない 時だけ 通す・on なら 通さない・印 無しの 読めない＝断る', async () => {
    const revs = { [A]: tree0(), [C]: tree0({ 'js/business.js': 'b2' }) };
    const kin = { [C]: 'fix\n\nJusho-Kinkyu: 料金の 直し\n' };
    const down = fakeFetch({ test: { st: 503, body: 'x' } });
    expect((await run(fakeG(revs, kin), down)).code).toBe(0);
    const net = fakeFetch({ test: new Error('net') });
    expect((await run(fakeG(revs, kin), net)).code).toBe(0);
    await expect(run(fakeG(revs), fakeFetch({ test: { st: 503, body: 'x' } }))).rejects.toThrow(
      M.Yomenai
    );
    await expect(run(fakeG(revs, kin), fakeFetch({ test: ON }))).rejects.toThrow(/on/);
    await expect(run(fakeG(revs, kin), fakeFetch({ test: NOBUCKET }))).rejects.toThrow(/入れ物/);
  });
});

describe('pre-push の 行・引数', () => {
  it('main への 行だけ・消す 行は 見ない・新しい 枝は base 無し', () => {
    const z = '0'.repeat(40);
    const t = [
      `refs/heads/x ${C} refs/heads/main ${A}`,
      `refs/heads/x ${C} refs/heads/other ${A}`,
      `(delete) ${z} refs/heads/main ${A}`,
      `refs/heads/x ${C} refs/heads/main ${z}`,
    ].join('\n');
    expect(M.preLines(t)).toEqual([
      { tree: C, base: A },
      { tree: C, base: null },
    ]);
  });
  it('mode は 1つ・--ci は --tree が 要る・知らない 引数＝断る', () => {
    expect(() => M.argsOf([])).toThrow();
    expect(() => M.argsOf(['--ci'])).toThrow(/--tree/);
    expect(() => M.argsOf(['--ci', '--cron'])).toThrow();
    expect(() => M.argsOf(['--x'])).toThrow();
    expect(M.argsOf(['--pre-push', 'origin']).remote).toBe('origin');
  });
});

describe('S5 公開の 読みで 見えるまで 待つ', () => {
  const buf = Buffer.from('{"v":2,"state":"off"}');
  const resp = (b, st = 200) => ({ status: st, arrayBuffer: async () => b });
  it('遅れて 見える＝5秒ずつ 待って 返る', async () => {
    const seq = [resp(Buffer.from('old')), new Error('net'), resp(buf, 503), resp(buf)];
    const sleeps = [];
    const urls = [];
    const f = async (u) => {
      urls.push(u);
      const x = seq.shift();
      if (x instanceof Error) throw x;
      return x;
    };
    const w = await B.waitPublic(
      'https://h/b.json',
      buf,
      f,
      async (ms) => sleeps.push(ms),
      () => 7
    );
    expect(sleeps).toEqual([5000, 5000, 5000]);
    expect(w).toBe(15000);
    expect(urls[0]).toBe('https://h/b.json?t=7');
  });
  it('見えないまま＝120秒で not visible', async () => {
    const sleeps = [];
    await expect(
      B.waitPublic(
        'u',
        buf,
        async () => resp(Buffer.from('old')),
        async (ms) => sleeps.push(ms)
      )
    ).rejects.toThrow(/not visible/);
    expect(sleeps.reduce((a, b) => a + b, 0)).toBe(B.PUB_WAIT_MAX_MS);
  });
  it('kesu は 見えるまで 待つ（見えない＝OFF NOT DONE）', async () => {
    const on = {
      v: 2,
      state: 'on',
      set: '0123456789abcdef',
      metaSha: 'm',
      head: A,
      at: 'x',
      rireki: [],
    };
    let after = null;
    const store = {
      getFresh: async () => after || { st: 200, buf: Buffer.from(JSON.stringify(on)) },
      put: async (n, b) => {
        after = { st: 200, buf: b };
        return { st: 200, buf: Buffer.from('') };
      },
    };
    const deps = (waitPub) => ({ store, sleep: async () => {}, log: () => {}, waitPub });
    let got = null;
    await B.kesu(
      { cmd: 'kesu', to: 'test' },
      deps(async (b) => (got = b))
    );
    expect(JSON.parse(got.toString('utf8')).state).toBe('off');
    after = null;
    await expect(
      B.kesu(
        { cmd: 'kesu', to: 'test' },
        deps(async () => {
          throw new B.Mon('ban.json not visible');
        })
      )
    ).rejects.toThrow(/OFF NOT DONE.*not visible/);
  });
});

// ---------- 一時 repo（gitKankyo を 必ず 通す）----------
function tmpRepo() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jusho-mon-t-'));
  const env = gitKankyo({
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@e',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@e',
  });
  const git = (...a) =>
    execFileSync('git', ['-C', d, ...a], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  git('init', '-q', '-b', 'main');
  const put = (p, s) => {
    fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    fs.writeFileSync(path.join(d, p), s);
  };
  const commit = (m) => {
    git('add', '-A');
    git('commit', '-q', '-m', m);
    return git('rev-parse', 'HEAD');
  };
  return { d, git, put, commit, env };
}

describe('S1 門は base の 版で 走る（一時 repo）', () => {
  it('base に 門が 在る＝base の 門が 決める（押す 木で 門を 弱めても 効かない）', () => {
    const r = tmpRepo();
    try {
      // base の 門＝必ず 断る（exit 3）・押す 木の 門＝本物（ここで 走るのは 本物の 方）
      r.put('scripts/jusho-mon.mjs', "console.error('base-gate-ran');process.exit(3);\n");
      r.put('js/data-registry.js', REG);
      r.put('js/dk-config.js', cfg(URL_T));
      const base = r.commit('base');
      r.put('scripts/jusho-mon.mjs', 'process.exit(0);\n');
      const tree = r.commit('tree weakens gate');
      const x = spawnSync(
        process.execPath,
        [
          path.join(ROOT, 'scripts/jusho-mon.mjs'),
          '--ci',
          '--repo',
          r.d,
          '--tree',
          tree,
          '--base',
          base,
        ],
        { env: gitKankyo(), encoding: 'utf8' }
      );
      expect(x.stderr).toMatch(/base-gate-ran/);
      expect(x.status).toBe(3);
    } finally {
      fs.rmSync(r.d, { recursive: true, force: true });
    }
  });
});

describe('S3 oshu.sh：作業木に husky の 門が 無い＝押さない（exit 5）', () => {
  it('.husky/_/pre-push 無し＝exit 5・log に push exit=5', () => {
    const r = tmpRepo();
    const log = path.join(r.d, '..', `oshu-${path.basename(r.d)}.log`);
    try {
      r.put('a.txt', '1');
      const sha = r.commit('a');
      const x = spawnSync('bash', [path.join(ROOT, 'scripts/oshu.sh'), sha, log, r.d], {
        env: gitKankyo(),
        encoding: 'utf8',
      });
      expect(x.status).toBe(5);
      expect(fs.readFileSync(log, 'utf8')).toMatch(/push exit=5/);
    } finally {
      fs.rmSync(r.d, { recursive: true, force: true });
      fs.rmSync(log, { force: true });
    }
  });
});

describe('置き方（門が 弱まっていないか）', () => {
  const HOOK = fs.readFileSync(path.join(ROOT, '.husky/pre-push'), 'utf8');
  const WF = (n) => fs.readFileSync(path.join(ROOT, '.github/workflows', n), 'utf8');
  it('pre-push は 試験の 前に 門を 呼び、断られたら exit', () => {
    const i = HOOK.indexOf('scripts/jusho-mon.mjs --pre-push "$1" || exit 1');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(HOOK.indexOf('npm run test'));
  });
  it('test.yml に jusho-mon の job（--ci・fetch-depth 0）', () => {
    const t = WF('test.yml');
    const j = t.slice(t.indexOf('\n  jusho-mon:'));
    expect(j).toMatch(/fetch-depth: 0/);
    expect(j).toMatch(/jusho-mon\.mjs --ci --tree "\$T" --base "\$B"/);
  });
  for (const n of ['osm-update.yml', 'poi-update.yml'])
    it(`${n}：git push の 前に 門`, () => {
      const t = WF(n);
      const g = t.indexOf('jusho-mon.mjs --ci --tree HEAD');
      expect(g).toBeGreaterThan(0);
      expect(t.indexOf('git push', g)).toBeGreaterThan(g);
      expect(t.lastIndexOf('git push', g)).toBe(-1);
    });
  it('cron は 1時間ごと・--cron', () => {
    const t = WF('jusho-mon-cron.yml');
    expect(t).toMatch(/cron: '17 \* \* \* \*'/);
    expect(t).toMatch(/jusho-mon\.mjs --cron/);
  });
  it('SELF は 門の 道を 全部 持つ（在る ファイル）', () => {
    for (const p of M.SELF) expect(fs.existsSync(path.join(ROOT, p)), p).toBe(true);
  });
});
