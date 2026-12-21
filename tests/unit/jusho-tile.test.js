// ★県の 住所の 点の タイル（J3b1b・J3b1c）の 試験★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/ の daikome_j3b1b_v2（要件8）・daikome_j3b1c_v2（要件7）
//   試す 物＝js/jusho-tile.js（読む 側）・scripts/build-jusho-tile.js・build-jusho-kaku.js・jusho-tile-kensa.js（G4）・jusho-g1-kensa.js（G1）
//   ★元は 試験の 中で 作る 小さい 世界（47県・作り物の 町の 名・TMP）。期待は 紙から 手で 書いた★
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));
const JT = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const B = require(path.join(ROOT, 'scripts', 'build-jusho-tile.js'));
const G4 = require(path.join(ROOT, 'scripts', 'jusho-tile-kensa.js'));
const G1 = require(path.join(ROOT, 'scripts', 'jusho-g1-kensa.js'));
const Y = require(path.join(ROOT, 'scripts', 'jusho-ten-yomu.js'));
const G1JS = path.join(ROOT, 'scripts', 'jusho-g1-kensa.js');

const PREFS = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, '0'));
const GATES = ['表', '町0', '遠点', 'G0'];
const inflate = (u8) => zlib.inflateRawSync(u8);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---------- zip（無圧縮）----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStored(name, data) {
  const nb = Buffer.from(name, 'utf8');
  const crc = crc32(data);
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0);
  lh.writeUInt16LE(20, 4);
  lh.writeUInt16LE(0x0800, 6);
  lh.writeUInt32LE(crc, 14);
  lh.writeUInt32LE(data.length, 18);
  lh.writeUInt32LE(data.length, 22);
  lh.writeUInt16LE(nb.length, 26);
  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0);
  ch.writeUInt16LE(20, 4);
  ch.writeUInt16LE(20, 6);
  ch.writeUInt16LE(0x0800, 8);
  ch.writeUInt32LE(crc, 16);
  ch.writeUInt32LE(data.length, 20);
  ch.writeUInt32LE(data.length, 24);
  ch.writeUInt16LE(nb.length, 28);
  ch.writeUInt32LE(0, 42);
  const body = Buffer.concat([lh, nb, data]);
  const cd = Buffer.concat([ch, nb]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(body.length, 16);
  return Buffer.concat([body, cd, end]);
}

// ---------- 小さい 世界 ----------
//   県 P の 基点 la＝3,000,000＋番号×20,000（県どうし 0.2 度 離す）・lo＝13,500,000
//   13 と 11 は 隣（11 の 基点＝13 の 基点＋60＝境目から 60 単位）・同じ 座標に 11 ウ町／13 エ町（重なり）
//   01 の オ町＝組だけ・47 の "M:" 町
const L0 = 13500000;
const city = (P) => `テ${P}市`;
const town = (P, x) => J.townKey(city(P), '', x, '');
function base(P) {
  if (P === '11') return base('13') + 60;
  return 3000000 + (Number(P) - 1) * 20000;
}
const CLASH = [base('13') + 500, L0 + 500];
function tenOf(P) {
  const b = base(P);
  const towns = [town(P, 'ア町'), town(P, 'イ町')];
  const pts = [
    [b, L0, 0],
    [b, L0 + 10, 0],
    [b, L0 + 20, 0],
    [b + 30, L0, 1],
    [b + 31, L0 + 5, 1],
  ];
  if (P === '11' || P === '13') {
    towns.push(town(P, P === '11' ? 'ウ町' : 'エ町'));
    pts.push([CLASH[0], CLASH[1], 2]);
  }
  if (P === '01') {
    towns.push(town(P, 'オ町'));
    pts[0] = [b, L0, 0, [2]];
  }
  if (P === '47') {
    towns.push('M:' + city(P) + 'カ');
    pts.push([b + 200, L0 + 200, 2]);
  }
  return { towns, pts };
}
const live = (P, t) =>
  t.towns.filter((x) => !x.startsWith('M:')).map((x) => x.slice(city(P).length));
function writeWorld(dir, edit) {
  const src = path.join(dir, 'ten');
  const abr = path.join(dir, 'abr');
  fs.mkdirSync(src, { recursive: true });
  for (const P of PREFS) {
    const t = tenOf(P);
    const rows = ['lg_code,machiaza_id,city,ward,oaza_cho,koaza,chome,ablt_date'];
    for (const x of live(P, t)) rows.push(`${P}2010,0001,${city(P)},,${x},,,`);
    rows.push(`${P}2010,0009,${city(P)},,廃止町,,,2020-04-01`);
    let csv = rows.join('\r\n') + '\r\n';
    if (edit && edit.abr) csv = edit.abr(P, csv);
    const rel = `pref${P}/mt_town_pref${P}.csv.zip`;
    fs.mkdirSync(path.join(abr, `pref${P}`), { recursive: true });
    const z = zipStored(`mt_town_pref${P}.csv`, Buffer.from('\uFEFF' + csv, 'utf8'));
    fs.writeFileSync(path.join(abr, rel), z);
    let j = {
      v: 'J3a-v10',
      pref: P,
      mon: { gates: GATES, pref: P, zips: { [rel]: { sha256: sha(z), hi: '2026-12-17' } } },
      ...t,
    };
    if (edit && edit.ten) j = edit.ten(P, j);
    fs.writeFileSync(path.join(src, `ten-${P}.json`), JSON.stringify(j));
  }
  return { src, abr };
}
const HYOU = {
  v: 1,
  clash: [
    {
      at: CLASH,
      towns: [
        ['11', town('11', 'ウ町')],
        ['13', town('13', 'エ町')],
      ],
    },
  ],
  kumiOnly: [['01', town('01', 'オ町')]],
};
const KAZU = Object.fromEntries(PREFS.map((P) => [P, { nashi: [], zero: [], shinki: {} }]));

let TMP;
let W; // 緑の 世界
let OUT; // 緑の build の 出す 先
let hyouF;
let kazuF;
function run(script, argv) {
  return spawnSync(process.execPath, [script, ...argv], { encoding: 'utf8' });
}
// build は 中で 呼ぶ（J3b2 で G3＝本番の 符号と データで 測る 門 が 足された。作り物の 世界では 測れない
//   ので G3 は 0 を 返す 差し替え・--honban の fetch も 差し替え。G3 の 試験は jusho-g3.test.js）
const BUILD_STUB = {
  checkHonban: () => {},
  gate: (n, s, a) => (n === 'G3' ? 0 : B.runGate(n, s, a)),
};
function build(argv) {
  try {
    B.main([...argv, '--honban', 'f'.repeat(40)], BUILD_STUB);
    return { status: 0, stdout: '', stderr: '' };
  } catch (e) {
    return { status: e.code || 1, stdout: '', stderr: String(e && e.stack) };
  }
}
beforeAll(() => {
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jusho-tile-'));
  W = writeWorld(path.join(TMP, 'w'));
  hyouF = path.join(TMP, 'hyou.json');
  kazuF = path.join(TMP, 'kazu.json');
  fs.writeFileSync(hyouF, JSON.stringify(HYOU));
  fs.writeFileSync(kazuF, JSON.stringify(KAZU));
  OUT = path.join(TMP, 'out');
  const r = build([
    '--src',
    W.src,
    '--out',
    OUT,
    '--abr',
    W.abr,
    '--workers',
    '8',
    '--kazu',
    kazuF,
    '--hyou',
    hyouF,
  ]);
  if (r.status !== 0) throw new Error('緑の build が 通らない\n' + r.stdout + r.stderr);
}, 120000);
afterAll(() => {
  if (TMP) fs.rmSync(TMP, { recursive: true, force: true });
});

function tileOf(src, P, editJ) {
  const raw = fs.readFileSync(path.join(src, `ten-${P}.json`));
  let j = JSON.parse(raw.toString('utf8'));
  if (editJ) j = editJ(j);
  return B.buildTile(P, j, sha(raw)).buf;
}
function rewriteHeader(buf, fn) {
  const hl = buf.readUInt32LE(8);
  const h = JSON.parse(buf.subarray(12, 12 + hl).toString('utf8'));
  fn(h);
  const hb = Buffer.from(JSON.stringify(h), 'utf8');
  const head = Buffer.alloc(12);
  buf.copy(head, 0, 0, 8);
  head.writeUInt32LE(hb.length, 8);
  return Buffer.concat([head, hb, buf.subarray(12 + hl)]);
}

// ============================================================
describe('J3b1b 要件3・5 タイルの 形と 読む 側', () => {
  it('行き帰り 2県（13・47）：ほどいた 点の 多重集合が ten と 同じ（G4 緑）', () => {
    for (const P of ['13', '47']) {
      const ten = Y.readTen(W.src, P);
      expect(G4.kensaPref(P, ten, tileOf(W.src, P))).toEqual([]);
    }
  });

  it('同じ la が 続く（dLa=0）・葉の 中で 町が 変わる：手で 書いた 点の 通りに 戻る', () => {
    const j = {
      v: 'J3a-v10',
      towns: ['あ', 'い'],
      pts: [
        [100, 200, 0],
        [100, 210, 0],
        [100, 220, 0],
        [150, 205, 1],
        [100, 190, 1],
      ],
      mon: {},
    };
    const buf = B.buildTile('99', j, 'x').buf;
    const h = JT.parseHeader(new Uint8Array(buf));
    expect(h.leaves.length).toBe(1);
    expect(h.leaves[0].slice(0, 5)).toEqual([100, 150, 190, 220, 5]);
    const L = h.leaves[0];
    const d = JT.decodeLeaf(h, 0, buf.subarray(h.base + L[5], h.base + L[5] + L[6]), inflate);
    const got = [...d.la].map((a, i) => [a, d.lo[i], d.t[i]]);
    // 並び＝(町, la, lo)
    expect(got).toEqual([
      [100, 200, 0],
      [100, 210, 0],
      [100, 220, 0],
      [100, 190, 1],
      [150, 205, 1],
    ]);
  });

  it('箱の 端（北緯45度 kx=46337 → lo の 半幅 ceil(113.15)=114）：dLa 80 は 入る・81 は 入らない／dLo 114 は 入る・115 は 入らない', () => {
    const q = { la: 4500000, lo: 14000000 };
    expect(JT.boxOf(q)).toEqual([4499920, 4500080, 13999886, 14000114]);
    const leaf = (a0, a1, o0, o1) => [a0, a1, o0, o1, 1, 0, 1, 'x'];
    const h = {
      v: 1,
      towns: ['a'],
      leaves: [
        leaf(4500080, 4500090, 14000000, 14000000),
        leaf(4500081, 4500090, 14000000, 14000000),
        leaf(4500000, 4500000, 14000114, 14000200),
        leaf(4500000, 4500000, 14000115, 14000200),
        leaf(4499800, 4499920, 13999000, 13999886),
        leaf(4499800, 4499919, 13999000, 13999886),
        leaf(4499800, 4499920, 13999000, 13999885),
      ],
    };
    expect(JT.leavesFor(h, q)).toEqual([0, 2, 4]);
    expect(JT.boxOf({ la: 100, lo: 100 })).toBe(null); // 日本の 外＝決めない
    expect(JT.leavesFor(h, { la: 100, lo: 100 })).toEqual([]);
  });

  describe('decodeLeaf／parseHeader が null（読めない＝J4 は 今の 本番の 道）', () => {
    const id = (x) => x;
    const hdr = (n, box) => ({
      v: 1,
      towns: ['a'],
      leaves: [[...(box || [100, 100, 200, 200]), n, 0, 9, 'x']],
    });
    // (100,200)＝zz 200 → C8 01・zz 400 → 90 03
    const one = [0, 1, 0xc8, 0x01, 0x90, 0x03];
    it('読める 形（比べの 元）', () => {
      const d = JT.decodeLeaf(hdr(1), 0, Uint8Array.from(one), id);
      expect([d.la[0], d.lo[0], d.t[0]]).toEqual([100, 200, 0]);
    });
    it('magic が 違う・版が 1 で ない・頭が JSON で ない', () => {
      const mk = (m, v, s) => {
        const hb = Buffer.from(s, 'utf8');
        const h = Buffer.alloc(12);
        h.write(m, 0, 'latin1');
        h.writeUInt32LE(v, 4);
        h.writeUInt32LE(hb.length, 8);
        return new Uint8Array(Buffer.concat([h, hb]));
      };
      const ok = JSON.stringify({ v: 1, towns: [], leaves: [] });
      expect(JT.parseHeader(mk('DKJT', 1, ok))).not.toBe(null);
      expect(JT.parseHeader(mk('DKJX', 1, ok))).toBe(null);
      expect(JT.parseHeader(mk('DKJT', 2, ok))).toBe(null);
      expect(JT.parseHeader(mk('DKJT', 1, '{not json'))).toBe(null);
    });
    it('inflate が 投げる', () => {
      expect(JT.decodeLeaf(hdr(1), 0, Uint8Array.from([0xff, 0xff, 0xff]), inflate)).toBe(null);
    });
    it('可変長が 終わりを 越える', () => {
      expect(JT.decodeLeaf(hdr(1), 0, Uint8Array.from([0, 1, 0xc8]), id)).toBe(null);
    });
    it('町の 番号が 範囲外', () => {
      expect(JT.decodeLeaf(hdr(1), 0, Uint8Array.from([1, ...one.slice(1)]), id)).toBe(null);
    });
    it('塊の 数が 0', () => {
      expect(JT.decodeLeaf(hdr(1), 0, Uint8Array.from([0, 0]), id)).toBe(null);
    });
    it('数の 合計 ≠ n', () => {
      expect(JT.decodeLeaf(hdr(2), 0, Uint8Array.from(one), id)).toBe(null);
    });
    it('点が 葉の 枠の 外', () => {
      expect(JT.decodeLeaf(hdr(1, [100, 100, 201, 210]), 0, Uint8Array.from(one), id)).toBe(null);
    });
  });
});

describe('J3b1b 要件6 G4 が 赤に なる', () => {
  const P = '13';
  let ten;
  beforeAll(() => {
    ten = Y.readTen(W.src, P);
  });
  it('1 バイト 反転', () => {
    const b = Buffer.from(tileOf(W.src, P));
    b[b.length - 1] ^= 1;
    expect(G4.kensaPref(P, ten, b).length).toBeGreaterThan(0);
  });
  it('町の 入れ替え', () => {
    const b = tileOf(W.src, P, (j) => ({
      ...j,
      towns: [j.towns[1], j.towns[0], ...j.towns.slice(2)],
    }));
    expect(G4.kensaPref(P, ten, b).join()).toMatch(/多重集合/);
  });
  it('点を 1つ 落とす', () => {
    const b = tileOf(W.src, P, (j) => ({ ...j, pts: j.pts.slice(1) }));
    expect(G4.kensaPref(P, ten, b).join()).toMatch(/点の 数/);
  });
  it('葉の 枠を 広げる', () => {
    const b = rewriteHeader(tileOf(W.src, P), (h) => {
      h.leaves[0][0] -= 1;
    });
    expect(G4.kensaPref(P, ten, b).join()).toMatch(/ぴったり/);
  });
});

describe('J3b1b 要件2 build の 門（exit 3）', () => {
  const argv = (src, out, abr) => [
    '--src',
    src,
    '--out',
    out,
    '--abr',
    abr,
    '--workers',
    '8',
    '--kazu',
    kazuF,
    '--hyou',
    hyouF,
  ];
  it('緑の build：タイル 47本＋在り表・DIR2.tmp は 残らない', () => {
    expect(fs.readdirSync(OUT).filter((f) => f.endsWith('.dkjt')).length).toBe(47);
    const kj = JSON.parse(fs.readFileSync(path.join(OUT, 'kaku.json'), 'utf8'));
    const g = JT.giBin(new Uint8Array(fs.readFileSync(path.join(OUT, 'kaku.bin'))));
    expect(g.srcs).toEqual(kj.srcs);
    expect(g.size).toBe(kj.cells.length);
    for (const c of kj.cells) expect(g.m.get(c[0] + ',' + c[1])).toEqual(c[2]);
    expect(fs.existsSync(OUT + '.tmp')).toBe(false);
  });
  it('mon.gates に 1つ 足りない → exit 3・何も 作らない', () => {
    const d = path.join(TMP, 'g');
    const w = writeWorld(d, {
      ten: (P, j) => (P === '20' ? { ...j, mon: { ...j.mon, gates: ['表', '町0', '遠点'] } } : j),
    });
    const out = path.join(d, 'out');
    const r = build(argv(w.src, out, w.abr));
    expect(r.status).toBe(3);
    expect(fs.existsSync(out) || fs.existsSync(out + '.tmp')).toBe(false);
  });
  it('出す 先が repo の data/ の 中 → exit 3', () => {
    const out = path.join(ROOT, 'data', 'jusho-tile-shiken-' + process.pid);
    const r = build(argv(W.src, out, W.abr));
    expect(r.status).toBe(3);
    expect(fs.existsSync(out) || fs.existsSync(out + '.tmp')).toBe(false);
  });
  it('出す 先が 既に 在る → exit 3', () => {
    expect(build(argv(W.src, OUT, W.abr)).status).toBe(3);
  });
  it('門が 赤（表に 行が 多い）→ exit 3・名前替え しない（DIR2.tmp は 人が 見る ため 残る）', () => {
    const f = path.join(TMP, 'hyou-ooi.json');
    fs.writeFileSync(
      f,
      JSON.stringify({ ...HYOU, kumiOnly: [...HYOU.kumiOnly, ['02', town('02', 'ア町')]] })
    );
    const out = path.join(TMP, 'out-aka');
    const r = build([
      '--src',
      W.src,
      '--out',
      out,
      '--abr',
      W.abr,
      '--workers',
      '8',
      '--kazu',
      kazuF,
      '--hyou',
      f,
    ]);
    expect(r.status).toBe(3);
    expect(fs.existsSync(out)).toBe(false);
    expect(fs.existsSync(out + '.tmp')).toBe(true);
  });
});

describe('J3b1c 要件1・2 在り表と 使える 条件', () => {
  const gi = JT.gridIndex({
    v: 1,
    srcs: {},
    cells: [
      [2999, 13500, ['A']],
      [3000, 13500, ['B']],
      [3001, 13500, ['C']],
    ],
  });
  it('need()：枡の 角（la%1000 が 0／999）で 隣の 枡に 掛かる', () => {
    expect(JT.need(gi, { la: 3000000, lo: 13500500 })).toEqual(['A', 'B']);
    expect(JT.need(gi, { la: 3000999, lo: 13500500 })).toEqual(['B', 'C']);
    expect(JT.need(gi, { la: 3000500, lo: 13500500 })).toEqual(['B']);
  });
  it('在り表の 検算：県を 1つ 落とす・srcs の sha を 変える → 赤', () => {
    const kaku = JSON.parse(fs.readFileSync(path.join(OUT, 'kaku.json'), 'utf8'));
    const tens = PREFS.map((P) => [P, Y.readTen(W.src, P)]);
    const cm = G4.cellsOf(tens);
    const shas = Object.fromEntries(tens.map(([P, t]) => [P, t.sha256]));
    expect(G4.kensaKaku(kaku, cm, shas, shas)).toEqual([]);
    const k1 = JSON.parse(JSON.stringify(kaku));
    const c = k1.cells.find((x) => x[2].length === 2);
    c[2] = c[2].slice(1);
    expect(G4.kensaKaku(k1, cm, shas, shas).length).toBeGreaterThan(0);
    const k2 = JSON.parse(JSON.stringify(kaku));
    k2.srcs['05'] = '0'.repeat(64);
    expect(G4.kensaKaku(k2, cm, shas, shas).length).toBeGreaterThan(0);
  });
  it('使える 条件：need() の 県の タイル 1つの sha が 違う → 使わない（無い＝本番の 道）', () => {
    const kaku = JSON.parse(fs.readFileSync(path.join(OUT, 'kaku.json'), 'utf8'));
    const g = JT.gridIndex(kaku);
    const q = { la: base('13') + 30, lo: L0 };
    expect(JT.need(g, q)).toEqual(['11', '13']);
    const hdrs = {};
    for (const P of ['11', '13'])
      hdrs[P] = JT.parseHeader(new Uint8Array(fs.readFileSync(path.join(OUT, `tile-${P}.dkjt`))));
    expect(JT.usable(g, q, hdrs)).toBe(true);
    expect(
      JT.usable(g, q, {
        ...hdrs,
        11: { ...hdrs['11'], src: { ...hdrs['11'].src, tenSha256: 'x' } },
      })
    ).toBe(false);
    expect(JT.usable(g, q, { 13: hdrs['13'] })).toBe(false);
  });
});

describe('J3b1c 要件3・4 G1a／G1b', () => {
  const o = (jt) => ({
    P: '11',
    nb: ['13'],
    src: W.src,
    dir: OUT,
    shard: 0,
    shards: 1,
    clash: HYOU.clash,
    jt,
  });
  it('緑：境目から 60 単位の 2県・重なりの 座標は clashHit', () => {
    const r = G1.g1Pref(o());
    expect(r.red).toBe(0);
    expect(r.q).toBe(6 * 8);
    expect(r.b).toEqual({ n: 6, ok: 5, clashHit: 1, red: 0 });
  });
  it('G1a 赤：leavesFor が q を 含む 自分の 葉だけ を 返す', () => {
    const lf = (h, q) =>
      JT.leavesFor(h, q).filter((i) => {
        const L = h.leaves[i];
        return h.pref === '11' && L[0] <= q.la && L[1] >= q.la && L[2] <= q.lo && L[3] >= q.lo;
      });
    expect(G1.g1Pref(o({ ...JT, leavesFor: lf })).diffA).toBeGreaterThan(0);
  });
  it('G1a 赤：need() が 自分の 県だけ を 返す', () => {
    expect(G1.g1Pref(o({ ...JT, need: () => ['11'] })).diffA).toBeGreaterThan(0);
  });
  it('G1b 赤：タイルの 町を 入れ替える', () => {
    const d = path.join(TMP, 'swap');
    fs.mkdirSync(d);
    for (const f of fs.readdirSync(OUT)) fs.copyFileSync(path.join(OUT, f), path.join(d, f));
    const b = rewriteHeader(fs.readFileSync(path.join(OUT, 'tile-11.dkjt')), (h) => {
      h.towns = [h.towns[1], h.towns[0], ...h.towns.slice(2)];
    });
    fs.writeFileSync(path.join(d, 'tile-11.dkjt'), b);
    const r = G1.g1Pref({ ...o(), dir: d });
    expect(r.b.red).toBeGreaterThan(0);
  });
  it('篩（passes）は decide と 同じ：80m ちょうど 前後', () => {
    const q = { la: 3000000, lo: 13500000 };
    const kx = J.kxOf(q.la);
    for (let dla = 60; dla <= 80; dla++) {
      const p = { la: q.la + dla, lo: q.lo + 40, t: 'a' };
      expect(G1.passes(p.la, p.lo, q.la, q.lo, kx)).toBe(J.decide(q, [p]) !== null);
    }
  });
});

describe('J3b1c 要件4・5 表と 本当の 町（CLI）', () => {
  const g1 = (src, abr, hyou, kazu) =>
    run(G1JS, [
      '--src',
      src,
      '--dir',
      OUT,
      '--abr',
      abr,
      '--workers',
      '8',
      '--hyou',
      hyou || hyouF,
      '--kazu',
      kazu || kazuF,
    ]);
  it('緑（重なり 1・組だけ 1・M: 1）', () => {
    const r = g1(W.src, W.abr);
    expect(r.status).toBe(0);
    const s = JSON.parse(r.stdout.trim().split('\n').pop());
    expect([s.clash, s.kumiOnly, s.truth.onlyT, s.truth.onlyA, s.truth.unused, s.truth.m]).toEqual([
      1, 1, 0, 0, 0, 1,
    ]);
  });
  it('表の 行が 足りない（重なり 0行）→ 赤', () => {
    const f = path.join(TMP, 'hyou-tarinai.json');
    fs.writeFileSync(f, JSON.stringify({ ...HYOU, clash: [] }));
    expect(g1(W.src, W.abr, f).status).toBe(3);
  });
  it('生きた 町が タイルに 無い（ABR に 1行 足す）→ 赤', () => {
    const d = path.join(TMP, 'abr-plus');
    const w = writeWorld(d, {
      abr: (P, csv) => (P === '30' ? csv + `302010,0002,${city('30')},,キ町,,,\r\n` : csv),
    });
    expect(g1(w.src, w.abr).status).toBe(3);
  });
  it('nashi の 町が タイルに 在る → 赤', () => {
    const f = path.join(TMP, 'kazu-nashi.json');
    fs.writeFileSync(
      f,
      JSON.stringify({ ...KAZU, 30: { nashi: [town('30', 'ア町')], zero: [], shinki: {} } })
    );
    expect(g1(W.src, W.abr, null, f).status).toBe(3);
  });
});

describe('J3b1c 要件6 客に 見せる 字', () => {
  it('"M:" は 外して 見せる・null は 無い（今の 本番の 道）', () => {
    expect(JT.shown('M:テ47市カ')).toBe('テ47市カ');
    expect(JT.shown('テ01市ア町')).toBe('テ01市ア町');
    expect(JT.shown(null)).toBe(null);
  });
});

describe('J3b1c G1 の 子の 出しを 字に する', () => {
  it('全角の 字が かたまりの 切れ目を またいでも 壊れない（12-20 本走りの 赤 11町）', async () => {
    const { PassThrough } = await import('stream');
    const st = new PassThrough();
    const c = G1.collectUtf8(st);
    const b = Buffer.from('{"ex":["札幌市東区北４７条東"]}\n', 'utf8');
    const cut = b.indexOf(Buffer.from('４')) + 1; // 「４」の 1バイト目の 後で 切る
    st.write(b.subarray(0, cut));
    st.write(b.subarray(cut));
    st.end();
    await new Promise((r) => st.on('end', r));
    expect(JSON.parse(c.text().trim()).ex[0]).toBe('札幌市東区北４７条東');
  });
});
