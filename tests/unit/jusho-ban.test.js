// ★住所タイルの 置き場の 道具（J3c-a）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_a_v2_2026-12-20.md（## Tests）
//   期待は 紙から 手で 書いた（g3 の 数は 作り物・passOf の 床 90000・null 15% で 決まる）
import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { createRequire } from 'module';
import * as B from '../../scripts/jusho-ban.mjs';

const require = createRequire(import.meta.url);
const K = require('../../scripts/jusho-g3-kensa.js');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function pref(over = {}) {
  const r = (v) => Object.fromEntries(K.DS.map((D) => [D, v]));
  const p = {
    n: 1000,
    newIn: r(95000),
    newOut: r(95000),
    prod: r(91000),
    devIn: r(95000),
    devOut: r(95000),
    newNullIn: r(10),
    newNullOut: r(10),
    prodNull: r(5),
    fail: r(0),
    ...over,
  };
  p.pass = K.passOf(p);
  return p;
}
const RUN0 = {
  business: sha('b'),
  registry: sha('r'),
  kotae: sha('k'),
  tile: sha('t'),
  sochi: sha('s'),
  io: sha('i'),
};
// J4a：本物の 形の タイル（"DKJT"＋版1＋頭の 長さ＋頭＋塊）
function mkTile(P, body = 'leafbytes') {
  const h = Buffer.from(JSON.stringify({ v: 1, towns: [P], leaves: [] }), 'utf8');
  const n = Buffer.alloc(12);
  n.write('DKJT', 0, 'latin1');
  n.writeUInt32LE(1, 4);
  n.writeUInt32LE(h.length, 8);
  return Buffer.concat([n, h, Buffer.from(body)]);
}
const PAR = 'a'.repeat(40);
function world() {
  const bufs = {};
  const tiles = {};
  for (const P of K.PREFS) {
    bufs[`tile-${P}.dkjt`] = mkTile(P);
    tiles[P] = sha(bufs[`tile-${P}.dkjt`]);
  }
  bufs['kaku.json'] = Buffer.from('{"kaku":1}');
  bufs['kaku.bin'] = Buffer.from('DKK1');
  const g3 = {
    g3v: 8,
    kijun: 'PROD-only',
    mode: 'build',
    tiles,
    kaku: sha(bufs['kaku.json']),
    kakuBin: sha(bufs['kaku.bin']),
    code: Object.fromEntries(B.CODE6.map((p) => [p, sha(p)])),
    run: RUN0,
    files: { 'data/a.js': { sha256: sha('a'), items: 1 } },
    prefs: Object.fromEntries(K.PREFS.map((P) => [P, pref()])),
  };
  return { bufs, g3 };
}
const withG3 = (bufs, g3) => ({ ...bufs, 'g3.json': Buffer.from(JSON.stringify(g3)) });

describe('要件4b 数から 計り直す', () => {
  it('緑の g3 は 通る', () => {
    const { g3 } = world();
    expect(() => B.checkG3Full(g3)).not.toThrow();
  });
  it('1県の 1距離だけ dev が 本番より 下＝赤（旗も 赤）', () => {
    const { g3 } = world();
    const D = K.DS[0];
    g3.prefs['13'] = pref({ devIn: { ...pref().devIn, [D]: 90500 } });
    expect(g3.prefs['13'].pass).toBe(false);
    expect(() => B.checkG3Full(g3)).toThrow(/赤 1県: 13/);
  });
  it('旗が 嘘（数は 赤・旗は true）＝止め', () => {
    const { g3 } = world();
    g3.prefs['01'] = pref({ devOut: { ...pref().devOut, [K.DS[0]]: 80000 } });
    g3.prefs['01'].pass = true;
    expect(() => B.checkG3Full(g3)).toThrow(/pass/);
  });
  it('null が 15% を 越える＝赤', () => {
    const { g3 } = world();
    g3.prefs['47'] = pref({ newNullIn: { ...pref().newNullIn, [K.DS[0]]: 151 } });
    expect(() => B.checkG3Full(g3)).toThrow(/赤 1県: 47/);
  });
  it('46県＝止め', () => {
    const { g3 } = world();
    delete g3.prefs['47'];
    expect(() => B.checkG3Full(g3)).toThrow(/県の 鍵/);
  });
  it('率が 100000 を 越える＝止め', () => {
    const { g3 } = world();
    g3.prefs['02'].prod[K.DS[0]] = 100001;
    expect(() => B.checkG3Full(g3)).toThrow(/0〜100000/);
  });
  it('g3v7（kaku.bin の 前）・kijun 違い＝止め', () => {
    const { g3 } = world();
    expect(() => B.checkG3Full({ ...g3, g3v: 7 })).toThrow(/g3v/);
    expect(() => B.checkG3Full({ ...g3, kijun: 'NEW' })).toThrow(/kijun/);
  });
});

describe('要件4a 一式', () => {
  it('ちょうど 50 個で sha が 合えば 通る', () => {
    const { bufs, g3 } = world();
    expect(B.NAMES.length).toBe(50);
    expect(B.checkSet(withG3(bufs, g3)).g3v).toBe(8);
  });
  it('タイルが 1枚 無い＝止め', () => {
    const { bufs, g3 } = world();
    delete bufs['tile-05.dkjt'];
    expect(() => B.checkSet(withG3(bufs, g3))).toThrow(/足りない=tile-05.dkjt/);
  });
  it('余分な 物＝止め', () => {
    const { bufs, g3 } = world();
    bufs['x.txt'] = Buffer.from('x');
    expect(() => B.checkSet(withG3(bufs, g3))).toThrow(/余分=x.txt/);
  });
  it('kaku が 1字 違う＝止め', () => {
    const { bufs, g3 } = world();
    bufs['kaku.json'] = Buffer.from('{"kaku":2}');
    expect(() => B.checkSet(withG3(bufs, g3))).toThrow(/kaku.json の sha/);
  });
  it('S1b v5A：kaku.bin が 1字 違う・無い・g3.kakuBin が 無い＝止め', () => {
    const { bufs, g3 } = world();
    const b1 = { ...bufs, 'kaku.bin': Buffer.from('DKK2') };
    expect(() => B.checkSet(withG3(b1, g3))).toThrow(/kaku.bin の sha/);
    const b2 = { ...bufs };
    delete b2['kaku.bin'];
    expect(() => B.checkSet(withG3(b2, g3))).toThrow(/足りない=kaku.bin/);
    expect(() => B.checkSet(withG3(bufs, { ...g3, kakuBin: undefined }))).toThrow(
      /kaku.bin の sha/
    );
  });
  it('タイルの sha が 違う＝止め', () => {
    const { bufs, g3 } = world();
    bufs['tile-30.dkjt'] = Buffer.from('other');
    expect(() => B.checkSet(withG3(bufs, g3))).toThrow(/tile-30/);
  });
});

describe('要件4c 頭と 比べる', () => {
  const tree = { ...Object.fromEntries(B.CODE6.map((p) => [p, p])), 'data/a.js': 'a' };
  const show = (t) => (p) => {
    if (!(p in t)) throw new Error('no');
    return Buffer.from(t[p]);
  };
  it('同じ 木＝違い 0', () => {
    expect(B.headDiff(world().g3, show(tree))).toEqual([]);
  });
  it('business.js が 変わった・data が 消えた＝その 道', () => {
    const t = { ...tree, 'js/business.js': 'biz2' };
    delete t['data/a.js'];
    expect(B.headDiff(world().g3, show(t))).toEqual(['data/a.js', 'js/business.js']);
  });
  it('--g3 は recheck で 違い 0 の 時だけ', () => {
    const { g3 } = world();
    expect(() => B.acceptG3File(g3, [])).toThrow(/recheck/);
    expect(() => B.acceptG3File({ ...g3, mode: 'recheck' }, ['js/business.js'])).toThrow(
      /頭と 違う/
    );
    expect(() => B.acceptG3File({ ...g3, mode: 'recheck' }, [])).not.toThrow();
  });
});

describe('要件2・6 meta と SETID', () => {
  it('鍵の 並びが 変わっても 同じ SETID・時刻は 入らない', () => {
    const { bufs, g3 } = world();
    const all = withG3(bufs, g3);
    const m1 = B.makeMeta(all, g3, PAR);
    const rev = Object.fromEntries(Object.entries(all).reverse());
    const g3r = { ...g3, code: Object.fromEntries(Object.entries(g3.code).reverse()) };
    const m2 = B.makeMeta(rev, g3r, PAR);
    expect(B.setIdOf(m1)).toBe(B.setIdOf(m2));
    expect(B.setIdOf(m1)).toMatch(/^[0-9a-f]{16}$/);
    expect(Object.keys(m1).sort()).toEqual([
      'code',
      'files',
      'g3Sha',
      'hdr',
      'paritySha',
      'run',
      'v',
    ]);
    expect(m1.v).toBe(3);
    expect(m1.run).toEqual(RUN0);
    expect(m1.paritySha).toBe(PAR);
    expect(m1.g3Sha).toBe(m1.files['g3.json']);
  });
  it('g3 が 1字 違えば 別の SETID', () => {
    const { bufs, g3 } = world();
    const a = B.makeMeta(withG3(bufs, g3), g3, PAR);
    const g3b = { ...g3, mode: 'recheck' };
    const b = B.makeMeta(withG3(bufs, g3b), g3b, PAR);
    expect(B.setIdOf(a)).not.toBe(B.setIdOf(b));
  });
});

describe('J3c-b1 v11b 要件4 meta v2・run の 門', () => {
  it('run が 1部品 違えば 別の SETID・parity が 違えば 別の SETID', () => {
    const { bufs, g3 } = world();
    const a = B.makeMeta(withG3(bufs, g3), g3, PAR);
    const g3b = { ...g3, run: { ...RUN0, io: sha('i2') } };
    expect(B.setIdOf(B.makeMeta(withG3(bufs, g3b), g3b, PAR))).not.toBe(B.setIdOf(a));
    expect(B.setIdOf(B.makeMeta(withG3(bufs, g3), g3, 'b'.repeat(40)))).not.toBe(B.setIdOf(a));
  });
  it('g3.run 無し・形違い・paritySha 無し・code が 6本で ない＝止め', () => {
    const { bufs, g3 } = world();
    const all = withG3(bufs, g3);
    expect(() => B.makeMeta(all, { ...g3, run: undefined }, PAR)).toThrow(/g3.run/);
    expect(() => B.makeMeta(all, { ...g3, run: { ...RUN0, x: sha('x') } }, PAR)).toThrow(/g3.run/);
    expect(() => B.makeMeta(all, { ...g3, run: { ...RUN0, io: 'zz' } }, PAR)).toThrow(/g3.run/);
    expect(() => B.makeMeta(all, g3, 'abc')).toThrow(/40桁/);
    const c5 = { ...g3.code };
    delete c5['js/jusho-io.js'];
    expect(() => B.makeMeta(all, { ...g3, code: c5 }, PAR)).toThrow(/6本/);
    expect(() => B.checkCode6({ code: { ...g3.code, 'js/x.js': sha('x') } })).toThrow(/6本/);
    expect(() => B.checkCode6(g3)).not.toThrow();
  });
  it('gateRun：g3.run≠頭・parity≠頭＝止め／全部 同じ＝通る', () => {
    const other = { ...RUN0, sochi: sha('s2') };
    expect(() => B.gateRun(RUN0, RUN0, RUN0)).not.toThrow();
    expect(() => B.gateRun(other, RUN0, RUN0)).toThrow(/g3.run/);
    expect(() => B.gateRun(RUN0, RUN0, other)).toThrow(/parity/);
    expect(() => B.gateRun(RUN0, RUN0, null)).toThrow(/parity/);
  });
  it('checkMetaRun：v1＝古い 一式・run 違い＝止め・v2 同じ＝通る', () => {
    expect(() => B.checkMetaRun({ v: 1, files: {} }, RUN0)).toThrow(/v1/);
    expect(() => B.checkMetaRun({ v: 3, run: { ...RUN0, kotae: sha('k2') } }, RUN0)).toThrow(/run/);
    expect(() => B.checkMetaRun({ v: 3 }, RUN0)).toThrow(/run/);
    expect(() => B.checkMetaRun({ v: 3, run: RUN0 }, RUN0)).not.toThrow();
    // J4a 要件2：v2 は 古い（同じ run でも）
    expect(() => B.checkMetaRun({ v: 2, run: RUN0 }, RUN0)).toThrow(/v2/);
  });
  it('parityOk：job parity が success の 時だけ・走り 無し／失敗／gh が 落ちる＝止め', () => {
    const calls = [];
    const fake = (list, jobs) => (args) => {
      calls.push(args);
      if (args[1] === 'list') {
        if (list instanceof Error) throw list;
        return JSON.stringify(list);
      }
      return JSON.stringify({ jobs: jobs[args[2]] || [] });
    };
    expect(
      B.parityOk(
        PAR,
        'o/r',
        fake([{ databaseId: 1 }], { 1: [{ name: 'parity', conclusion: 'success' }] })
      )
    ).toBe(true);
    expect(calls[0]).toEqual([
      'run',
      'list',
      '-R',
      'o/r',
      '--commit',
      PAR,
      '--workflow',
      'test.yml',
      '--json',
      'databaseId',
    ]);
    expect(calls[1]).toEqual(['run', 'view', '1', '-R', 'o/r', '--json', 'jobs']);
    expect(() => B.parityOk(PAR, 'o/r', fake([], {}))).toThrow(/走りが 無い/);
    expect(() =>
      B.parityOk(
        PAR,
        'o/r',
        fake([{ databaseId: 1 }], { 1: [{ name: 'parity', conclusion: 'failure' }] })
      )
    ).toThrow(/success/);
    expect(() =>
      B.parityOk(
        PAR,
        'o/r',
        fake([{ databaseId: 1 }], { 1: [{ name: 'e2e (1)', conclusion: 'success' }] })
      )
    ).toThrow(/success/);
    expect(() => B.parityOk(PAR, 'o/r', fake(new Error('net'), {}))).toThrow(/gh run list/);
    expect(() => B.parityOk('abc', 'o/r', fake([], {}))).toThrow(/40桁/);
    expect(
      B.parityOk(
        PAR,
        'o/r',
        fake([{ databaseId: 1 }, { databaseId: 2 }], {
          2: [{ name: 'parity', conclusion: 'success' }],
        })
      )
    ).toBe(true);
  });
  it('dasu は --parity 40桁が 要る', () => {
    expect(() => B.parseArgs(['dasu', '--to', 'test', '--dir', 'x'])).toThrow(/--parity/);
    expect(() => B.parseArgs(['dasu', '--to', 'test', '--dir', 'x', '--parity', 'abc'])).toThrow(
      /--parity/
    );
    expect(B.parseArgs(['dasu', '--to', 'test', '--dir', 'x', '--parity', PAR]).parity).toBe(PAR);
  });
  it('G3 の fail が 1 でも 赤', () => {
    const r = (v) => Object.fromEntries(K.DS.map((D) => [D, v]));
    expect(K.passOf(pref())).toBe(true);
    expect(K.passOf(pref({ fail: { ...r(0), 10: 1 } }))).toBe(false);
    expect(K.passOf(pref({ fail: undefined }))).toBe(false);
  });
});

describe('要件6・7 ban', () => {
  it('履歴は 最後の 50', () => {
    let b = null;
    for (let i = 0; i < 53; i++)
      b = B.nextBan(b, { state: 'on', set: `s${i}`, metaSha: 'm', head: 'h', at: 't' });
    expect(b.rireki.length).toBe(50);
    expect(b.rireki[0].set).toBe('s3');
    expect(b.rireki[49].set).toBe('s52');
    expect(b.v).toBe(4); // P1n-2：v4 だけ 書く
  });
  it('404＝無し・5xx／壊れた JSON／v 違い＝止め', () => {
    expect(B.parseBan(404, Buffer.from(''))).toBe(null);
    expect(() => B.parseBan(503, Buffer.from(''))).toThrow(/503/);
    expect(() => B.parseBan(200, Buffer.from('{x'))).toThrow(/JSON/);
    expect(() => B.parseBan(200, Buffer.from('{"v":2,"rireki":[]}'))).toThrow(/v\/state/);
  });
  it('ban 無しで 通すのは sets/ が 空か 今の 一式 だけ（meta の 後で 止まった 続き）', () => {
    expect(B.orphanOk([], null)).toBe(true);
    expect(B.orphanOk(['ca75341489dbd900.json'], 'ca75341489dbd900')).toBe(true);
    expect(B.orphanOk(['ca75341489dbd900.json'], null)).toBe(false);
    expect(B.orphanOk(['ca75341489dbd900.json'], 'ffffffffffffffff')).toBe(false);
    expect(B.orphanOk(['ca75341489dbd900.json', 'ffffffffffffffff.json'], 'ca75341489dbd900')).toBe(
      false
    );
  });
  it('ban は md5＝一覧の eTag の 時だけ 今の 物（CDN の 古い 写しは 読み直し）', () => {
    const b = Buffer.from('{"v":1}');
    const md5 = crypto.createHash('md5').update(b).digest('hex');
    expect(B.freshOk(`"${md5}"`, 200, b)).toBe(true);
    expect(B.freshOk(md5, 200, b)).toBe(true);
    expect(B.freshOk('"d47e20a40f282cf147e6ccc5a224a07b"', 200, b)).toBe(false);
    expect(B.freshOk(`"${md5}"`, 404, Buffer.from(''))).toBe(false);
    expect(B.freshOk(null, 404, Buffer.from(''))).toBe(true);
    expect(B.freshOk(null, 200, b)).toBe(false);
    expect(B.freshOk('', 200, b)).toBe(false);
  });
  it('倉庫の 400＋statusCode 404 は 無し・400 の 他は 無しで ない', () => {
    expect(B.notFound(400, Buffer.from('{"statusCode":"404","error":"not_found"}'))).toBe(true);
    expect(B.notFound(400, Buffer.from('{"statusCode":"403","error":"Unauthorized"}'))).toBe(false);
    expect(B.notFound(500, Buffer.from('not_found'))).toBe(false);
  });
});

describe('要件3 本番と 2回目の 公開', () => {
  it('J4a 要件3：本番は miru・kesu・junbi・dasu（--g3 要る）だけ・modosu／tsukau は 閉じる', () => {
    const S = '0123456789abcdef';
    for (const c of ['modosu', 'tsukau'])
      expect(() => B.parseArgs([c, '--to', 'prod', '--set', S])).toThrow(/本番/);
    for (const c of ['miru', 'kesu', 'junbi']) expect(B.parseArgs([c, '--to', 'prod']).cmd).toBe(c);
    expect(() => B.parseArgs(['dasu', '--to', 'prod', '--dir', 'x', '--parity', PAR])).toThrow(
      /--g3/
    );
    expect(
      B.parseArgs(['dasu', '--to', 'prod', '--dir', 'x', '--parity', PAR, '--g3', 'g.json']).g3
    ).toBe('g.json');
  });
  it('--to が 無い／知らない 命令＝止め', () => {
    expect(() => B.parseArgs(['miru'])).toThrow(/--to/);
    expect(() => B.parseArgs(['kowasu', '--to', 'test'])).toThrow(/知らない/);
  });
  it('別の 一式が 出ていれば 止め・--kasane は 裏だけ だった 物の 上', () => {
    const ban = B.nextBan(null, { state: 'off', set: 'aaaa', metaSha: 'm', head: 'h', at: 't' });
    expect(() => B.secondPub(ban, 'bbbb', false, 'test')).toThrow(/2回目/);
    // P3（12-25）：裏だけ だった 一式の 上なら 本番も --kasane で 通す・on の 行が 在れば 断る
    expect(() => B.secondPub(ban, 'bbbb', true, 'prod')).not.toThrow();
    const on = B.nextBan(ban, { state: 'on', set: 'aaaa', metaSha: 'm', head: 'h', at: 't' });
    expect(() => B.secondPub(on, 'bbbb', true, 'prod')).toThrow(/2回目/);
    expect(() => B.secondPub(ban, 'bbbb', true, 'test')).not.toThrow();
    expect(() => B.secondPub(ban, 'aaaa', false, 'test')).not.toThrow();
    expect(() => B.secondPub(null, 'aaaa', false, 'test')).not.toThrow();
  });
});
