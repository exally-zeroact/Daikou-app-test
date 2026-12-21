// ★G3 の 門（J3b2）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3b2_v81_2026-12-20.md（要件1〜9）・daikome_j3b2_g3json_2026-12-20.md（## Tests）
//   試す 物＝scripts/jusho-g3-kensa.js・scripts/build-jusho-tile.js の G3 の 繋ぎ
//   小さい 世界＝滋賀の 本物の 町の 形（data/town-polygons-shiga.js・addresses-fine-shiga.js）を 入れた 作り物の 本番 repo（TMP の git）
//     ＋ 作り物の ten-25（町の 奥の 点＋まわり 8点 同じ 町）→ タイル・在り表。期待は 紙から 手で 書いた
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync, execFileSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { gitKankyo } = require('../lib/kari-git');
const ROOT = path.resolve(__dirname, '..', '..');
const G3 = require(path.join(ROOT, 'scripts', 'jusho-g3-kensa.js'));
const B = require(path.join(ROOT, 'scripts', 'build-jusho-tile.js'));
const KAKU = require(path.join(ROOT, 'scripts', 'build-jusho-kaku.js'));
const JT = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const BUILD = path.join(ROOT, 'scripts', 'build-jusho-tile.js');
const G3JS = path.join(ROOT, 'scripts', 'jusho-g3-kensa.js');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const GATES = ['表', '町0', '遠点', 'G0'];
const NAMES =
  'hokkaido aomori iwate miyagi akita yamagata fukushima ibaraki tochigi gunma saitama chiba tokyo kanagawa niigata toyama ishikawa fukui yamanashi nagano gifu shizuoka aichi mie shiga kyoto osaka hyogo nara wakayama tottori shimane okayama hiroshima yamaguchi tokushima kagawa ehime kochi fukuoka saga nagasaki kumamoto oita miyazaki kagoshima okinawa'.split(
    ' '
  );
const POLY = fs.readFileSync(path.join(ROOT, 'data', 'town-polygons-shiga.js'));
const FINE = fs.readFileSync(path.join(ROOT, 'data', 'addresses-fine-shiga.js'));

// 作り物の 表（data-registry.js と 同じ 形・県を 絞る）
function regText(k) {
  const kinds = [
    ['town-polygons', 'TOWN_POLYGONS_', k.polys],
    ['addresses-fine', 'ADDRESSES_FINE_', k.fine],
    ['address-points', 'ADDRESS_POINTS_', k.points],
  ].filter((x) => x[2] && x[2].length);
  const defs = kinds
    .map(
      ([kind, g, prefs]) =>
        `{kind:'${kind}',template:'/data/${kind}-{pref}.js',globalKeyFn:function(p){return '${g}'+p.toUpperCase();},target:'main',optional:true,prefs:${JSON.stringify(prefs)}}`
    )
    .join(',');
  return `(function RegistryF(global){const P=${JSON.stringify(NAMES)};
function ex(d){return (Array.isArray(d.prefs)?d.prefs:P).map(function(p){return {url:d.template.replace('{pref}',p),globalKey:d.globalKeyFn(p),kind:d.kind,pref:p};});}
global.DataRegistry={PREFECTURES_47:P,DATA_REGISTRY:{global:[],perPref:[${defs}]},expandPerPref:ex,VERSION:'t'};
global.DataRegistry.__src=RegistryF.toString();
})(typeof window!=='undefined'?window:globalThis);\n`;
}

const BASE_FILES = () => ({
  'js/business.js': fs.readFileSync(path.join(ROOT, 'js', 'business.js')),
  'js/data-registry.js': regText({ polys: ['shiga'], fine: ['shiga'] }),
  'js/jusho-tile.js': fs.readFileSync(path.join(ROOT, 'js', 'jusho-tile.js')),
  'js/jusho-kotae.js': fs.readFileSync(path.join(ROOT, 'js', 'jusho-kotae.js')),
  'js/jusho-sochi.js': fs.readFileSync(path.join(ROOT, 'js', 'jusho-sochi.js')),
  'js/jusho-io.js': fs.readFileSync(path.join(ROOT, 'js', 'jusho-io.js')),
  'data/town-polygons-shiga.js': POLY,
  'data/addresses-fine-shiga.js': FINE,
});

let TMP;
let nrepo = 0;
function gitc(cwd, ...a) {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
    cwd,
    env: gitKankyo(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
// 作り物の 本番 repo（honban＝hb.git・origin＝org.git・どちらも main に 押す）
function mkRepo(files) {
  const d = path.join(TMP, 'repo' + nrepo++);
  fs.mkdirSync(d);
  gitc(d, 'init', '-q', '--bare', 'hb.git');
  gitc(d, 'init', '-q', '--bare', 'org.git');
  const w = path.join(d, 'w');
  fs.mkdirSync(w);
  gitc(w, 'init', '-q', '-b', 'main');
  for (const [p, b] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(w, p)), { recursive: true });
    fs.writeFileSync(path.join(w, p), b);
  }
  gitc(w, 'add', '-A');
  gitc(w, 'commit', '-q', '-m', 'x');
  gitc(w, 'remote', 'add', 'honban', path.join(d, 'hb.git'));
  gitc(w, 'remote', 'add', 'origin', path.join(d, 'org.git'));
  gitc(w, 'push', '-q', 'honban', 'main');
  gitc(w, 'push', '-q', 'origin', 'main');
  return { repo: w, sha: gitc(w, 'rev-parse', 'HEAD') };
}

// ---------- ten-25 と タイル ----------
let TEN; // {towns, pts, sample:[{la,lo,t}], big}
function makeTen() {
  const win = {};
  new Function('window', POLY.toString('utf8'))(win);
  new Function('window', FINE.toString('utf8'))(win);
  const save = global.window;
  global.window = win;
  delete require.cache[require.resolve(path.join(ROOT, 'js', 'business.js'))];
  const Bz = require(path.join(ROOT, 'js', 'business.js'));
  const F = Bz.__addressFormatter;
  const X = (la, lo) => {
    const c = F.chimeiAt(la / 1e5, lo / 1e5);
    return c ? F.cutChomeSuffix(c.s) : null;
  };
  const by = new Map();
  const items = win.ADDRESSES_FINE_SHIGA.items;
  for (let i = 0; i < items.length; i += 3) {
    const it = items[i];
    let hit = null;
    for (let d = 0; d < 30 && !hit; d++)
      for (let e = 0; e < 30 && !hit; e++)
        if (G3.hashPt(it.lat + d, it.lng + e) % 150 === 0) hit = [it.lat + d, it.lng + e];
    if (!hit) continue;
    const x = X(hit[0], hit[1]);
    if (!x) continue;
    if (
      [
        [40, 0],
        [-40, 0],
        [0, 50],
        [0, -50],
      ].some(([a, b]) => X(hit[0] + a, hit[1] + b) !== x)
    )
      continue;
    if (!by.has(x)) by.set(x, []);
    by.get(x).push(hit);
  }
  global.window = save;
  const groups = [...by].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const big = groups[0][0];
  const chosen = groups[0][1].map((h) => [h, big]);
  for (const [x, hs] of groups.slice(1)) {
    if (chosen.length >= Math.floor(groups[0][1].length / 0.3)) break;
    chosen.push([hs[0], x]);
  }
  const towns = [];
  const ti = (t) => {
    let i = towns.indexOf(t);
    if (i < 0) i = towns.push(t) - 1;
    return i;
  };
  const pts = [];
  const sample = [];
  const RING = [
    [3, 0],
    [-3, 0],
    [0, 4],
    [0, -4],
    [3, 4],
    [-3, -4],
    [3, -4],
    [-3, 4],
  ];
  for (const [[la, lo], t] of chosen) {
    pts.push([la, lo, ti(t)]);
    sample.push({ la, lo, t });
    for (const [a, b] of RING)
      if (G3.hashPt(la + a, lo + b) % 150 !== 0) pts.push([la + a, lo + b, ti(t)]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { towns, pts, sample, big };
}
function tenJson(j) {
  return JSON.stringify({
    v: 'J3a-v10',
    pref: '25',
    mon: { gates: GATES, pref: '25', zips: {} },
    towns: j.towns,
    pts: j.pts,
  });
}
// 世界＝{ten, tiles}（tileTowns を 渡すと タイルだけ 町の 名を 替える＝ten の sha は 同じ）
function mkWorld(name, opt) {
  const o = opt || {};
  const d = path.join(TMP, name);
  const ten = path.join(d, 'ten');
  const tiles = path.join(d, 'tiles');
  fs.mkdirSync(ten, { recursive: true });
  fs.mkdirSync(tiles, { recursive: true });
  const raw = Buffer.from(tenJson(TEN));
  fs.writeFileSync(path.join(ten, 'ten-25.json'), raw);
  const j = JSON.parse(raw.toString('utf8'));
  const jt = o.tileTowns ? { ...j, towns: o.tileTowns(j.towns) } : j;
  fs.writeFileSync(path.join(tiles, 'tile-25.dkjt'), B.buildTile('25', jt, sha(raw)).buf);
  const k = new KAKU.Kaku();
  k.add('25', j.pts);
  const kj = k.toJSON({ 25: sha(raw) });
  fs.writeFileSync(path.join(tiles, 'kaku.json'), JSON.stringify(kj));
  fs.writeFileSync(path.join(tiles, 'kaku.bin'), KAKU.packKaku(o.binOf ? o.binOf(kj) : kj));
  return { ten, tiles, d };
}

let R0; // 緑の repo
let W0; // 緑の 世界
async function g3(w, extra, op) {
  const argv = ['--tiles', w.tiles, '--ten', w.ten, '--workers', '2', ...extra];
  try {
    return { code: await G3.main(argv, { prefs: ['25'], ...op }) };
  } catch (e) {
    return { code: e.code || 1, msg: e.message };
  }
}
const buildOut = (w) => ['--g3out', path.join(w.tiles, 'g3.json')];
const readG3 = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

beforeAll(() => {
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jusho-g3-'));
  TEN = makeTen();
  R0 = mkRepo(BASE_FILES());
  W0 = mkWorld('w0');
}, 120000);
afterAll(() => {
  if (TMP) fs.rmSync(TMP, { recursive: true, force: true });
});

describe('J3b2 手の 値（要件1・5）', () => {
  it('hashPt・rate', () => {
    expect(G3.hashPt(0, 0)).toBe(0);
    expect(G3.hashPt(1, 0)).toBe(2654435761);
    expect(G3.hashPt(0, 1)).toBe(40503);
    expect(G3.rate(1, 3)).toBe(33333);
    expect(G3.rate(2, 3)).toBe(66666);
    expect(G3.rate(3, 3)).toBe(100000);
    expect(G3.rate(0, 5)).toBe(0);
  });
  it('標本：M: と h%150≠0 は 入らない・点の 順', () => {
    const ten = {
      n: 4,
      towns: ['ア', 'M:イ'],
      la: [0, 0, 1, 0],
      lo: [0, 0, 0, 2],
      t: [0, 1, 0, 0],
    };
    expect(G3.sampleOf(ten)).toEqual([{ la: 0, lo: 0, t: 'ア' }]);
  });
  // v7：門は dev（端末の 道）で 比べる（紙 g3v7 要件4）
  const P = (ni, no, pr) => ({
    n: 100,
    newIn: { 4: 0, 10: 0, 15: 0 },
    newOut: { 4: 0, 10: 0, 15: 0 },
    devIn: { 4: ni, 10: ni, 15: ni },
    devOut: { 4: no, 10: no, 15: no },
    prod: { 4: pr, 10: pr, 15: pr },
    newNullIn: { 4: 0, 10: 0, 15: 0 },
    newNullOut: { 4: 0, 10: 0, 15: 0 },
    fail: { 4: 0, 10: 0, 15: 0 },
  });
  it('J3c-b1：answer の ok:false が 1つでも 在る → 赤', () => {
    const p = P(95000, 95000, 95000);
    expect(G3.passOf(p)).toBe(true);
    expect(G3.passOf({ ...p, fail: { 4: 0, 10: 1, 15: 0 } })).toBe(false);
    expect(G3.passOf({ ...p, fail: undefined })).toBe(false);
  });
  it('門の 端：同じ＝緑・PROD+1＝赤・NEW 89999＝赤・OUT だけ 負け＝赤', () => {
    expect(G3.passOf(P(95000, 95000, 95000))).toBe(true);
    expect(G3.passOf(P(95000, 95000, 95001))).toBe(false);
    expect(G3.passOf(P(89999, 95000, 80000))).toBe(false);
    expect(G3.passOf(P(95000, 89999, 80000))).toBe(false);
    expect(G3.passOf(P(99000, 94000, 95000))).toBe(false);
    expect(G3.passOf(P(90000, 90000, 90000))).toBe(true);
    const p = P(99000, 99000, 95000);
    p.prod[15] = 99001;
    expect(G3.passOf(p)).toBe(false);
  });
  it('v7 答えない 上限：15000 ちょうど＝緑・15001＝赤（IN も OUT も・n＝100000 で ぴったり）', () => {
    const p = P(95000, 95000, 95000);
    p.n = 100000;
    p.newNullIn[10] = 15000;
    p.newNullOut[4] = 15000;
    expect(G3.passOf(p)).toBe(true);
    expect(G3.passOf({ ...p, newNullIn: { ...p.newNullIn, 10: 15001 } })).toBe(false);
    expect(G3.passOf({ ...p, newNullOut: { ...p.newNullOut, 4: 15001 } })).toBe(false);
  });
  it('v7：v6 の 式（raw）では 赤でも dev が 緑なら pass＝true（旗は 要件4 の 式に 従う）', () => {
    const p = P(95000, 95000, 95000);
    p.newIn = { 4: 80000, 10: 80000, 15: 80000 };
    p.newOut = { 4: 80000, 10: 80000, 15: 80000 };
    expect(G3.passOf(p)).toBe(true);
  });
});

describe('J3b2 数え方（要件2・3・4）', () => {
  // 作り物の F・J・TL で 呼ばれ方を 見る
  function stub(opt) {
    const calls = { chimei: [], decide: [] };
    const F = {
      chimeiAt: (la, lo) => {
        calls.chimei.push([la, lo]);
        return opt.chimei ? opt.chimei(la, lo) : { s: '町A' };
      },
      cutChomeSuffix: (s) => s,
    };
    const Jx = {
      decide: (q, cs) => {
        calls.decide.push([q, cs]);
        return cs.length ? { t: opt.t || cs[0].t } : null;
      },
    };
    return { F, J: Jx, TL: JT, calls };
  }
  // J3c-b1：S（jusho-sochi）の 代わり＝answer は sp を 丸めて decide・candsOf は 列を そのまま（ok:false の 時は why）
  function sx(st, list, why) {
    const S = {
      answer: (sp) => {
        if (why) return { ok: false, why };
        const q = { la: Math.round(sp.lat * 1e5), lo: Math.round(sp.lng * 1e5) };
        const d = st.J.decide(q, list);
        return { ok: true, town: d ? st.TL.shown(d.t) : null };
      },
      candsOf: () => (why ? { ok: false, why } : { ok: true, pts: list }),
    };
    return { S, ready: { gi: {}, prep: {} } };
  }
  const s0 = { la: 3500000, lo: 13600000, t: '町A' };
  // 丸める 前の sp（q は その 丸め）
  const SP = { lat: 35.0001012, lng: 136.0000534 };
  const Q = { la: 3500010, lo: 13600005 };
  const other = { la: 3500003, lo: 13600000, t: '町A' };
  it('v7：PROD は 丸めない sp（端末と 同じ）・NEW は q・OUT は 家の 点を 抜く', () => {
    const st = stub({});
    const q = Q;
    const r = G3.scorePref({
      sample: [s0],
      pre: [4, 10, 15].map((D) => ({ s: s0, D, q, sp: SP })),
      ...st,
      ...sx(st, [s0, other]),
    });
    // 標本の MAP 1回＋D 3つ（sp の 丸めない 値で 呼ぶ）
    expect(st.calls.chimei[0]).toEqual([s0.la / 1e5, s0.lo / 1e5]);
    expect(st.calls.chimei.slice(1)).toEqual([
      [SP.lat, SP.lng],
      [SP.lat, SP.lng],
      [SP.lat, SP.lng],
    ]);
    expect(SP.lat).not.toBe(q.la / 1e5);
    // D ごとに 3回＝answer・篩わない 答え（J4b1 opt3）・OUT
    expect(st.calls.decide.length).toBe(9);
    for (const [qq] of st.calls.decide) expect(qq).toEqual(q);
    expect(st.calls.decide[0][1]).toEqual([s0, other]);
    expect(st.calls.decide[1][1]).toEqual([s0, other]);
    expect(st.calls.decide[2][1]).toEqual([other]);
    expect(r.newIn[4]).toBe(100000);
    expect(r.newOut[4]).toBe(100000);
    expect(r.prod[4]).toBe(100000);
    expect(r.devIn[4]).toBe(100000);
    expect(r.devOut[4]).toBe(100000);
  });
  it('J4b1 opt3：箱で 篩った 答えが 篩わない 答えと 違う → 測れない（Mon）', () => {
    const st = stub({});
    const far = { la: 3500010, lo: 13600005, t: '町Z' };
    const S = {
      answer: () => ({ ok: true, town: '町A' }),
      candsOf: (ready, q, all) => ({ ok: true, pts: all ? [far] : [s0] }),
    };
    expect(() =>
      G3.scorePref({
        sample: [s0],
        pre: [4, 10, 15].map((D) => ({ s: s0, D, q: Q, sp: SP })),
        ...st,
        S,
        ready: {},
      })
    ).toThrow(/篩/);
  });
  it('v7 dev：NEW が null の 標本は その 標本の PROD の 正否・raw は 不正解のまま', () => {
    // 2標本：s0 は PROD 正解、s1 は PROD 不正解（字が 違う）。タイルは 2つとも 答えない（null）
    const s1 = { la: 3500100, lo: 13600100, t: '町B' };
    const st = stub({ chimei: (la) => ({ s: la === s1.la / 1e5 ? '町B' : '町A' }) });
    const sp1 = { lat: 35.0010004, lng: 136.0010004 };
    const r = G3.scorePref({
      sample: [s0, s1],
      pre: [4, 10, 15].flatMap((D) => [
        { s: s0, D, q: Q, sp: SP },
        { s: s1, D, q: { la: 3500100, lo: 13600100 }, sp: sp1 },
      ]),
      ...st,
      ...sx(st, []),
    });
    // s0：PROD 町A 正解／s1：PROD は sp1 で 町A（la が 違う）＝不正解
    expect(r.prod[4]).toBe(50000);
    expect(r.newIn[4]).toBe(0);
    expect(r.newOut[4]).toBe(0);
    expect(r.newNullIn[4]).toBe(2);
    expect(r.newNullOut[4]).toBe(2);
    expect(r.devIn[4]).toBe(50000);
    expect(r.devOut[4]).toBe(50000);
  });
  it('v7 dev：NEW が 答えて 違えば PROD が 正解でも 不正解（PROD に 戻らない）', () => {
    const st = stub({ t: '町Z' });
    const r = G3.scorePref({
      sample: [s0],
      pre: [4, 10, 15].map((D) => ({ s: s0, D, q: Q, sp: SP })),
      ...st,
      ...sx(st, [s0, other]),
    });
    expect(r.prod[4]).toBe(100000);
    expect(r.devIn[4]).toBe(0);
    expect(r.devOut[4]).toBe(0);
  });
  it('J3c-b1：answer が ok:false → fail に 数え・dev は その 標本の PROD（端末は 本番の 道）', () => {
    const st = stub({});
    const r = G3.scorePref({
      sample: [s0],
      pre: [4, 10, 15].map((D) => ({ s: s0, D, q: Q, sp: SP })),
      ...st,
      ...sx(st, [s0, other], 'leaf'),
    });
    expect(r.fail).toEqual({ 4: 1, 10: 1, 15: 1 });
    expect(r.newIn[4]).toBe(0);
    expect(r.newNullIn[4]).toBe(1);
    expect(r.devIn[4]).toBe(100000);
    expect(st.calls.decide.length).toBe(0);
  });
  it('v7：q が 在るのに sp が 無い → exit 3', () => {
    const st = stub({});
    expect(() =>
      G3.scorePref({
        sample: [s0],
        pre: [4, 10, 15].map((D) => ({ s: s0, D, q: Q, sp: null })),
        ...st,
        ...sx(st, [s0]),
      })
    ).toThrow(/sp/);
  });
  it('OUT の 列：家の 点しか 無い＝OUT は null（不正解）・IN は 正解', () => {
    const st = stub({});
    const q = { la: 3500010, lo: 13600005 };
    const r = G3.scorePref({
      sample: [s0],
      pre: [4, 10, 15].map((D) => ({ s: s0, D, q, sp: SP })),
      ...st,
      ...sx(st, [s0]),
    });
    expect(r.newIn[10]).toBe(100000);
    expect(r.newOut[10]).toBe(0);
    expect(r.newNullOut[10]).toBe(1);
    expect(r.newNullIn[10]).toBe(0);
  });
  it('字 ぴったり：大中山 ≠ 字大中山', () => {
    const s = { ...s0, t: '大中山' };
    const st = stub({ t: '字大中山', chimei: () => ({ s: '大中山' }) });
    const q = { la: 3500010, lo: 13600005 };
    const r = G3.scorePref({
      sample: [s],
      pre: [4, 10, 15].map((D) => ({ s, D, q, sp: SP })),
      ...st,
      ...sx(st, [s, other]),
    });
    expect(r.newIn[4]).toBe(0);
    expect(r.prod[4]).toBe(100000);
  });
  it('本番の 道が null が 1% を 超える → exit 3', () => {
    const st = stub({ chimei: () => null });
    const q = { la: 3500010, lo: 13600005 };
    expect(() =>
      G3.scorePref({
        sample: [s0],
        pre: [4, 10, 15].map((D) => ({ s: s0, D, q, sp: SP })),
        ...st,
        ...sx(st, [s0]),
      })
    ).toThrow(/1%/);
  });
  it('SIM：2回・逆の 順でも 同じ q（本物の business.js）', () => {
    const save = global.window;
    global.window = {};
    delete require.cache[require.resolve(path.join(ROOT, 'js', 'business.js'))];
    const Bz = require(path.join(ROOT, 'js', 'business.js'));
    const ss = TEN.sample.slice(0, 4);
    const run = (arr) => arr.flatMap((s) => [4, 10, 15].map((D) => G3.simQ(Bz, s, D)));
    const a = run(ss);
    const b = run(ss);
    const c = run([...ss].reverse());
    global.window = save;
    // v7：{sp, q}・q は 同じ 呼びの sp の 丸め
    expect(
      a.every(
        (z) =>
          z &&
          Number.isFinite(z.sp.lat) &&
          z.q.la === Math.round(z.sp.lat * 1e5) &&
          z.q.lo === Math.round(z.sp.lng * 1e5)
      )
    ).toBe(true);
    expect(b).toEqual(a);
    const back = [];
    for (let i = ss.length - 1; i >= 0; i--) back.push(...a.slice(i * 3, i * 3 + 3));
    expect(c).toEqual(back);
  });
});

describe('J3b2 データの 頭の 数（[W1]・[V2]）', () => {
  const e = (kind) => ({ kind, path: 'data/x.js', globalKey: 'X' });
  it('点の 束は towns の 数・町の 束は items・細かい 点は 件数', () => {
    expect(
      G3.loadData(
        {},
        e('address-points'),
        '// 号の点 5 / 町 2\nwindow.X={towns:["a","b"],items:[1]};',
        '38'
      )
    ).toBe(2);
    expect(() =>
      G3.loadData({}, e('address-points'), '// 町 1\nwindow.X={towns:["a","b"],items:[1]};', '38')
    ).toThrow(/頭の 数/);
    expect(
      G3.loadData({}, e('addresses-fine'), '// x\n// 件数 1\nwindow.X={items:[1]};', '25')
    ).toBe(1);
    expect(
      G3.loadData(
        {},
        e('town-polygons'),
        '// 市町村 3 / 町 1 / 線 9\nwindow.X={prefCode:25,items:[1]};',
        '25'
      )
    ).toBe(1);
  });
  it('頭の 行が 無い・prefCode が 違う → exit 3', () => {
    expect(() => G3.loadData({}, e('addresses-fine'), 'window.X={items:[1]};', '25')).toThrow(
      /頭の 数の 行/
    );
    expect(() =>
      G3.loadData({}, e('town-polygons'), '// 町 1\nwindow.X={prefCode:26,items:[1]};', '25')
    ).toThrow(/prefCode/);
  });
  it('g3.json の 書き手：pass が 数と 合わない・鍵が 足りない → exit 3', () => {
    const p = {
      n: 3,
      newIn: { 4: 95000, 10: 95000, 15: 95000 },
      newOut: { 4: 95000, 10: 95000, 15: 95000 },
      prod: { 4: 95000, 10: 95000, 15: 95000 },
      devIn: { 4: 95000, 10: 95000, 15: 95000 },
      devOut: { 4: 95000, 10: 95000, 15: 95000 },
      newNullIn: { 4: 0, 10: 0, 15: 0 },
      newNullOut: { 4: 0, 10: 0, 15: 0 },
      prodNull: { 4: 0, 10: 0, 15: 0 },
      fail: { 4: 0, 10: 0, 15: 0 },
      pass: true,
    };
    expect(() => G3.checkG3({ prefs: { 25: p } }, ['25'])).not.toThrow();
    expect(() => G3.checkG3({ prefs: { 25: { ...p, pass: false } } }, ['25'])).toThrow(/pass/);
    expect(() => G3.checkG3({ prefs: { 25: p } }, G3.PREFS)).toThrow(/鍵/);
    expect(() =>
      G3.checkG3({ prefs: { 25: { ...p, newIn: { ...p.newIn, 4: 100001 } } } }, ['25'])
    ).toThrow(/率/);
    const { devOut, ...noDev } = p;
    expect(devOut).toBeTruthy();
    expect(() => G3.checkG3({ prefs: { 25: noDev } }, ['25'])).toThrow(/率/);
    expect(() =>
      G3.checkG3({ prefs: { 25: { ...p, newNullIn: { ...p.newNullIn, 4: 4 } } } }, ['25'])
    ).toThrow(/0〜n/);
  });
});

describe('J3b2 走り（作り物の 本番 repo・滋賀の 本物の 町）', () => {
  it('緑：build の 形（g3.json は DIR の 直下）・全部の 欄', async () => {
    const r = await g3(W0, ['--honban', R0.sha, ...buildOut(W0)], { repo: R0.repo });
    expect(r.code).toBe(0);
    const j = readG3(path.join(W0.tiles, 'g3.json'));
    expect(j.g3v).toBe(8);
    expect(j.kakuBin).toBe(sha(fs.readFileSync(path.join(W0.tiles, 'kaku.bin'))));
    expect(j.kijun).toBe('PROD-only');
    expect(j.mode).toBe('build');
    expect(j.honban).toBe(R0.sha);
    expect(j.cand).toBe(null);
    expect(Object.keys(j.prefs)).toEqual(['25']);
    const p = j.prefs['25'];
    expect(p.n).toBe(TEN.sample.length);
    expect(p.pass).toBe(true);
    expect(p.loadOrder).toEqual(['25']);
    expect(p.newIn[4]).toBe(100000);
    for (const k of ['devIn', 'devOut'])
      for (const D of [4, 10, 15]) expect(Number.isInteger(p[k][D])).toBe(true);
    expect(p.devIn[4]).toBe(100000);
    expect(Object.keys(j.files).sort()).toEqual([
      'data/addresses-fine-shiga.js',
      'data/town-polygons-shiga.js',
    ]);
    expect(j.files['data/town-polygons-shiga.js'].sha256).toBe(sha(POLY));
    expect(Object.keys(j.code).sort()).toEqual([
      'js/business.js',
      'js/data-registry.js',
      'js/jusho-io.js',
      'js/jusho-kotae.js',
      'js/jusho-sochi.js',
      'js/jusho-tile.js',
    ]);
    // J3c-b1 v11b 要件2：木と RUN
    expect(j.tree).toBe(R0.sha);
    expect(Object.keys(j.run).sort()).toEqual([
      'business',
      'io',
      'kotae',
      'registry',
      'sochi',
      'tile',
    ]);
    expect(p.fail).toEqual({ 4: 0, 10: 0, 15: 0 });
    expect(j.ten['25']).toBe(sha(fs.readFileSync(path.join(W0.ten, 'ten-25.json'))));
  }, 120000);
  it('[W2] 手元の business.js が 変わっても 結果は 同じ（本番の 木の business.js で 測る）', async () => {
    const wt = path.join(TMP, 'wt-broken');
    fs.mkdirSync(path.join(wt, 'js'), { recursive: true });
    fs.writeFileSync(path.join(wt, 'js', 'business.js'), 'throw new Error("WT");\n');
    for (const f of ['jusho-tile.js', 'jusho-kotae.js'])
      fs.copyFileSync(path.join(ROOT, 'js', f), path.join(wt, 'js', f));
    const out = path.join(TMP, 'g3-wt.json');
    const r = await g3(W0, ['--honban', R0.sha, '--g3out', out], { repo: R0.repo, wt });
    expect(r.code).toBe(0);
    const a = readG3(out).prefs['25'];
    const b = readG3(path.join(W0.tiles, 'g3.json')).prefs['25'];
    expect(a).toEqual(b);
  }, 120000);
  it('[X1] 見直し：DIR の バイトは 変わらない・mode=recheck', async () => {
    const w = mkWorld('wx');
    const before = Object.fromEntries(
      fs.readdirSync(w.tiles).map((f) => [f, sha(fs.readFileSync(path.join(w.tiles, f)))])
    );
    const out = path.join(w.d, 'g3-recheck.json');
    const r = await g3(w, ['--honban', R0.sha, '--g3out', out], { repo: R0.repo });
    expect(r.code).toBe(0);
    expect(readG3(out).mode).toBe('recheck');
    const after = Object.fromEntries(
      fs.readdirSync(w.tiles).map((f) => [f, sha(fs.readFileSync(path.join(w.tiles, f)))])
    );
    expect(after).toEqual(before);
  }, 120000);
  it('[Z2] --cand（origin/main の commit）＝見直しで 通る・cand が 書かれる／build の 形では exit 3', async () => {
    const out = path.join(TMP, 'g3-cand.json');
    const r = await g3(W0, ['--cand', R0.sha, '--g3out', out], { repo: R0.repo });
    expect(r.code).toBe(0);
    expect(readG3(out).cand).toBe(R0.sha);
    const w = mkWorld('wc');
    const r2 = await g3(w, ['--cand', R0.sha, ...buildOut(w)], { repo: R0.repo });
    expect(r2.code).toBe(3);
  }, 120000);
  it('変異：標本の 3割 以上を 持つ 町の 名を タイルで 替える → 赤（exit 4）・g3.json に 率', async () => {
    const share = TEN.sample.filter((s) => s.t === TEN.big).length / TEN.sample.length;
    expect(share).toBeGreaterThanOrEqual(0.3);
    const w = mkWorld('wm', { tileTowns: (ts) => ts.map((t) => (t === TEN.big ? t + '替' : t)) });
    const r = await g3(w, ['--honban', R0.sha, ...buildOut(w)], { repo: R0.repo });
    expect(r.code).toBe(4);
    const p = readG3(path.join(w.tiles, 'g3.json')).prefs['25'];
    expect(p.pass).toBe(false);
    expect(p.newIn[4]).toBeLessThan(p.prod[4]);
    expect(p.devIn[4]).toBeLessThan(p.prod[4]);
  }, 120000);
});

describe('J3b2 測れない → exit 3（要件3・4・6）', () => {
  const out = () => path.join(TMP, 'g3-x' + Math.random().toString(36).slice(2) + '.json');
  it('--honban も --cand も 無い・両方', async () => {
    expect((await g3(W0, ['--g3out', out()], { repo: R0.repo })).code).toBe(3);
    expect(
      (await g3(W0, ['--honban', R0.sha, '--cand', R0.sha, '--g3out', out()], { repo: R0.repo }))
        .code
    ).toBe(3);
  });
  it('--honban が 短い・honban/main と 違う', async () => {
    expect(
      (await g3(W0, ['--honban', R0.sha.slice(0, 12), '--g3out', out()], { repo: R0.repo })).code
    ).toBe(3);
    const r = await g3(W0, ['--honban', 'a'.repeat(40), '--g3out', out()], { repo: R0.repo });
    expect(r.code).toBe(3);
    expect(r.msg).toMatch(/honban\/main/);
  });
  it('[v11b 要件2] --honban で HEAD ≠ honban/main（手元に 1 commit 先）＝exit 3', async () => {
    const R = mkRepo(BASE_FILES());
    fs.writeFileSync(path.join(R.repo, 'x.txt'), 'x');
    gitc(R.repo, 'add', '-A');
    gitc(R.repo, 'commit', '-q', '-m', 'ahead');
    const r = await g3(W0, ['--honban', R.sha, '--g3out', out()], { repo: R.repo });
    expect(r.code).toBe(3);
    expect(r.msg).toMatch(/HEAD/);
  });
  it('[v11b 要件3] kensa は 自分で 葉を 解かない（decodeLeaf・leavesFor・subarray・TL.need が 無い）', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'jusho-g3-kensa.js'), 'utf8');
    expect(src.match(/decodeLeaf|leavesFor|subarray|TL\.need/g)).toBeNull();
  });
  it('--cand が origin/main に 無い', async () => {
    const r = await g3(W0, ['--cand', 'b'.repeat(40), '--g3out', out()], { repo: R0.repo });
    expect(r.code).toBe(3);
  });
  it('[V2] 表に 在る 隣の 県の 町の 束が 本番の 木に 無い（git show 失敗）', async () => {
    const R = mkRepo({
      ...BASE_FILES(),
      'js/data-registry.js': regText({ polys: ['shiga', 'kyoto'], fine: ['shiga'] }),
    });
    const r = await g3(W0, ['--honban', R.sha, '--g3out', out()], { repo: R.repo });
    expect(r.code).toBe(3);
    expect(r.msg).toMatch(/git show/);
  });
  it('[V2] 表に 在る 点の 束（address-points）が 無い', async () => {
    const R = mkRepo({
      ...BASE_FILES(),
      'js/data-registry.js': regText({ polys: ['shiga'], fine: ['shiga'], points: ['shiga'] }),
    });
    expect((await g3(W0, ['--honban', R.sha, '--g3out', out()], { repo: R.repo })).code).toBe(3);
  });
  it('[V2] 頭の 数の 行を 消す → 子が 落ちる', async () => {
    const R = mkRepo({
      ...BASE_FILES(),
      'data/addresses-fine-shiga.js': FINE.toString('utf8').replace(/^\/\/ 件数 \d+\r?\n/m, ''),
    });
    const r = await g3(W0, ['--honban', R.sha, '--g3out', out()], { repo: R.repo });
    expect(r.code).toBe(3);
    expect(r.msg).toMatch(/測れない 県: 25/);
  }, 120000);
  it('[X2] ten を 差し替える（在り表の sha と 違う）', async () => {
    const w = mkWorld('ws');
    fs.writeFileSync(path.join(w.ten, 'ten-25.json'), tenJson({ ...TEN, pts: TEN.pts.slice(1) }));
    const r = await g3(w, ['--honban', R0.sha, ...buildOut(w)], { repo: R0.repo });
    expect(r.code).toBe(3);
    expect(r.msg).toMatch(/kaku\.srcs/);
  });
  it('S1b v5A：kaku.bin が 無い・壊れた・枡／srcs が kaku.json と 違う → 止め', async () => {
    const go = (w) => g3(w, ['--honban', R0.sha, ...buildOut(w)], { repo: R0.repo });
    const a = mkWorld('wb1');
    fs.unlinkSync(path.join(a.tiles, 'kaku.bin'));
    expect(await go(a)).toMatchObject({ code: 3, msg: expect.stringMatching(/kaku\.bin が 無い/) });
    const b = mkWorld('wb2');
    fs.writeFileSync(path.join(b.tiles, 'kaku.bin'), 'DKK1');
    expect(await go(b)).toMatchObject({ code: 3, msg: expect.stringMatching(/kaku\.bin が 読め/) });
    const c = mkWorld('wb3', { binOf: (k) => ({ ...k, cells: k.cells.slice(1) }) });
    expect(await go(c)).toMatchObject({ code: 3, msg: expect.stringMatching(/1 枡 違う/) });
    const d = mkWorld('wb4', { binOf: (k) => ({ ...k, srcs: { 25: 'x' } }) });
    expect(await go(d)).toMatchObject({ code: 3, msg: expect.stringMatching(/srcs/) });
  }, 120000);
  it('タイルが 無い・葉が 壊れた', async () => {
    const w = mkWorld('wt');
    fs.unlinkSync(path.join(w.tiles, 'tile-25.dkjt'));
    expect((await g3(w, ['--honban', R0.sha, ...buildOut(w)], { repo: R0.repo })).code).toBe(3);
    const w2 = mkWorld('wl');
    const f = path.join(w2.tiles, 'tile-25.dkjt');
    const b = fs.readFileSync(f);
    const hl = b.readUInt32LE(8);
    for (let i = 12 + hl; i < b.length; i++) b[i] = 0xff;
    fs.writeFileSync(f, b);
    const r = await g3(w2, ['--honban', R0.sha, ...buildOut(w2)], { repo: R0.repo });
    expect(r.code).toBe(3);
    expect(r.msg).toMatch(/測れない 県: 25/);
  }, 120000);
  it('CLI：--honban が 無い → exit 3', () => {
    const r = spawnSync(
      process.execPath,
      [G3JS, '--tiles', W0.tiles, '--ten', W0.ten, '--g3out', out()],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/--honban/);
  });
});

describe('J3b2 build の 繋ぎ（要件6 [T1]・赤＝exit 4）', () => {
  // 47県の 小さい ten（build の 読みの 門を 通る だけ）
  let SRC;
  beforeAll(() => {
    SRC = path.join(TMP, 'src47');
    fs.mkdirSync(SRC);
    G3.PREFS.forEach((P, i) => {
      const la = 3000000 + i * 20000;
      fs.writeFileSync(
        path.join(SRC, `ten-${P}.json`),
        JSON.stringify({
          v: 'J3a-v10',
          pref: P,
          mon: { gates: GATES, pref: P, zips: {} },
          towns: ['ア'],
          pts: [[la, 13500000, 0]],
        })
      );
    });
  });
  const argv = (out, hb) => [
    '--src',
    SRC,
    '--out',
    out,
    '--abr',
    TMP,
    ...(hb ? ['--honban', hb] : []),
  ];
  it('CLI：--honban 無し → exit 3・DIR2.tmp を 作らない', () => {
    const out = path.join(TMP, 'b-nohb');
    const r = spawnSync(process.execPath, [BUILD, ...argv(out)], { encoding: 'utf8' });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/--honban/);
    expect(fs.existsSync(out + '.tmp')).toBe(false);
  });
  it('--honban が honban/main と 違う → exit 3・DIR2.tmp を 作らない', () => {
    const out = path.join(TMP, 'b-badhb');
    let code = 0;
    try {
      B.main(argv(out, 'c'.repeat(40)), {
        checkHonban: (s) => G3.checkHonban(R0.repo, s),
        gate: () => 0,
      });
    } catch (e) {
      code = e.code;
    }
    expect(code).toBe(3);
    expect(fs.existsSync(out + '.tmp')).toBe(false);
  });
  it('G3 が 赤（exit 4）→ build も exit 4・名前替え しない・G3 は --honban と DIR.tmp/g3.json で 呼ばれる', () => {
    const out = path.join(TMP, 'b-red');
    const seen = [];
    let code = 0;
    try {
      B.main(argv(out, R0.sha), {
        checkHonban: (s) => G3.checkHonban(R0.repo, s),
        gate: (n, s, a) => {
          seen.push([n, s, a]);
          return n === 'G3' ? 4 : 0;
        },
      });
    } catch (e) {
      code = e.code;
    }
    expect(code).toBe(4);
    expect(fs.existsSync(out)).toBe(false);
    expect(fs.existsSync(out + '.tmp')).toBe(true);
    expect(seen.map((x) => x[0])).toEqual(['G4', 'G1', 'G3']);
    const a = seen[2][2];
    expect(seen[2][1]).toBe('jusho-g3-kensa.js');
    expect(a[a.indexOf('--honban') + 1]).toBe(R0.sha);
    expect(a[a.indexOf('--g3out') + 1]).toBe(path.join(out + '.tmp', 'g3.json'));
    expect(a[a.indexOf('--tiles') + 1]).toBe(out + '.tmp');
  });
  it('runGate は 子の exit を そのまま 返す・gateOk は 4 を 4 で・ほかを 3 で 投げる', () => {
    const f = path.join(TMP, 'exit4.js');
    fs.writeFileSync(f, 'process.exit(4);\n');
    expect(B.runGate('X', path.relative(path.join(ROOT, 'scripts'), f), [])).toBe(4);
    expect(() => B.gateOk('G3', 0)).not.toThrow();
    let c4 = 0;
    try {
      B.gateOk('G3', 4);
    } catch (e) {
      c4 = e.code;
    }
    expect(c4).toBe(4);
    let c3 = 0;
    try {
      B.gateOk('G1', 2);
    } catch (e) {
      c3 = e.code;
    }
    expect(c3).toBe(3);
  });
});
