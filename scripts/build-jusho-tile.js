#!/usr/bin/env node
// ============================================================
// 県の 住所の 点の タイル（J3b1b・2026-12-20）＝J3a の ten-NN.json 47本 → タイル 47本＋在り表（kaku.json・端末用に 詰めた kaku.bin）
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3b1b_v2_2026-12-19.md（要件2・3）・daikome_j3b1c_v2（要件1）
//   ★J3b1 では どこにも 繋がない（index.html・sw.js・data/ に 置かない）＝客の 動きは 変わらない★（配るのは J3c・繋ぐのは J4）
//
// 使い方: node scripts/build-jusho-tile.js --src DIR --out DIR2 --abr ABRDIR --honban SHA [--workers N] [--kazu F] [--hyou F]
//   --src  J3a の ten-01.json〜ten-47.json の 置き場
//   --out  出す 先（無い 事・repo の data/ の 外）。DIR2.tmp に 書いて 門が 全部 0 の 時だけ 1回の 名前替えで DIR2 に する
//   --abr  ABR の 元（pref01/mt_town_pref01.csv.zip …）＝G1 の 本当の 町の 一覧（jusho-g1-kensa.js が 自分で 読む）
//   --honban 今の 本番の commit（40桁・fetch した honban/main と 同じ 事）＝G3 が 測る 相手（J3b2 要件6 [T1]）
//   --workers G1a の 子の 数（既定 14・紙 c 要件3）・--kazu/--hyou は 試験用（既定＝repo の data/ の 表）
// 門（exit 3）: ten が 欠ける／v が J3a-v10 で ない／mon.gates が {表,町0,遠点,G0} で ない（名前で）／読めない
//   ／DIR2 が data/ の 中（実の 道・大文字小文字 無視）／DIR2 か DIR2.tmp が 既に 在る
//   ／--honban が 無い・違う（DIR2.tmp を 作る 前に 止める）
//   ／G4（jusho-tile-kensa.js）・G1（jusho-g1-kensa.js）・G3（jusho-g3-kensa.js）の どれかが 0 で ない＝DIR2.tmp は 人が 見る ために 残す
//   G3 が 赤（exit 4）＝この build は exit 4 で 返す（名前替え しない・率は DIR2.tmp/g3.json）
// 出典: デジタル庁「アドレス・ベース・レジストリ」（PDL1.0）を加工・「街区レベル位置参照情報 国土交通省」を加工
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const KAKU = require(path.join(__dirname, 'build-jusho-kaku.js'));
const G3 = require(path.join(__dirname, 'jusho-g3-kensa.js'));

const JV = 'J3a-v10';
const GATES = ['表', '町0', '遠点', 'G0'];
const CAP = 50000; // 葉の 点の 上限（紙 b 要件3）
const MIN_SPAN = 300; // la の 幅が これ 未満なら もう 割らない
const SHUTTEN =
  '出典: デジタル庁「アドレス・ベース・レジストリ」（公共データ利用規約 第1.0版 PDL1.0）を加工・「街区レベル位置参照情報 国土交通省」を加工';
const PREFS = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, '0'));

class Mon extends Error {
  constructor(msg) {
    super(msg);
    this.code = 3;
  }
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Mon(`知らない 引数: ${a}`);
    const v = argv[i + 1];
    if (v == null || v.startsWith('--')) throw new Mon(`${a} の 値が 無い`);
    o[a.slice(2)] = v;
    i++;
  }
  return o;
}

// 在る 所まで 実の 道に して 残りを 足す（DIR2 は まだ 無い）
function realish(p) {
  let cur = path.resolve(p);
  const rest = [];
  while (!fs.existsSync(cur)) {
    rest.unshift(path.basename(cur));
    const up = path.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return path.join(fs.realpathSync.native(cur), ...rest);
}

function underData(out) {
  const d = fs.realpathSync.native(path.join(ROOT, 'data')).toLowerCase();
  const o = realish(out).toLowerCase();
  return o === d || o.startsWith(d + path.sep);
}

const isInt = Number.isInteger;

// ten を 読む（門つき）。返り＝{j, sha}
function readTen(src, P) {
  const f = path.join(src, `ten-${P}.json`);
  if (!fs.existsSync(f)) throw new Mon(`ten が 無い: ${f}`);
  const buf = fs.readFileSync(f);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  let j;
  try {
    j = JSON.parse(buf.toString('utf8'));
  } catch (e) {
    throw new Mon(`ten が 読めない: ${f}`);
  }
  if (!j || j.v !== JV) throw new Mon(`ten の 版が ${JV} で ない: ${f}`);
  if (j.pref !== P) throw new Mon(`ten の 県が 違う: ${f}`);
  const g = j.mon && Array.isArray(j.mon.gates) ? j.mon.gates : null;
  const gs = new Set(g || []);
  if (!g || g.length !== GATES.length || gs.size !== GATES.length || !GATES.every((x) => gs.has(x)))
    throw new Mon(`ten の 門が ${GATES.join(',')} で ない: ${f}`);
  if (!Array.isArray(j.towns) || !Array.isArray(j.pts)) throw new Mon(`ten の 形が 違う: ${f}`);
  for (const t of j.towns) if (typeof t !== 'string') throw new Mon(`ten の 町が 字で ない: ${f}`);
  const nt = j.towns.length;
  for (const a of j.pts) {
    if (
      !Array.isArray(a) ||
      a.length < 3 ||
      !isInt(a[0]) ||
      !isInt(a[1]) ||
      !isInt(a[2]) ||
      a[2] < 0 ||
      a[2] >= nt
    )
      throw new Mon(`ten の 点が 読めない: ${f}`);
    if (a[0] < 0 || a[1] < 0) throw new Mon(`ten の 点が 負: ${f}`);
  }
  return { j, sha };
}

// 葉に 割る（紙 b 要件3：県の 枠を 半分ずつ・floor・CAP 以下か la 幅 MIN_SPAN 未満で 止める）
function splitLeaves(A) {
  let la0 = Infinity;
  let la1 = -Infinity;
  let lo0 = Infinity;
  let lo1 = -Infinity;
  for (const a of A) {
    if (a[0] < la0) la0 = a[0];
    if (a[0] + 1 > la1) la1 = a[0] + 1;
    if (a[1] < lo0) lo0 = a[1];
    if (a[1] + 1 > lo1) lo1 = a[1] + 1;
  }
  const leaves = [];
  const rec = (ix, a0, a1, o0, o1) => {
    if (ix.length <= CAP || a1 - a0 < MIN_SPAN) {
      if (ix.length) leaves.push(ix);
      return;
    }
    const lm = Math.floor((a0 + a1) / 2);
    const om = Math.floor((o0 + o1) / 2);
    const q = [[], [], [], []];
    for (const i of ix) {
      const a = A[i];
      q[(a[0] >= lm ? 2 : 0) + (a[1] >= om ? 1 : 0)].push(i);
    }
    rec(q[0], a0, lm, o0, om);
    rec(q[1], a0, lm, om, o1);
    rec(q[2], lm, a1, o0, om);
    rec(q[3], lm, a1, om, o1);
  };
  if (A.length)
    rec(
      A.map((_, i) => i),
      la0,
      la1,
      lo0,
      lo1
    );
  return leaves;
}

// 葉 1枚 → 塊（町, la, lo の 順・(町, 数, 数×(zz dLa, zz dLo))・差は 0,0 から 葉の 中で 続く）
function encodeLeaf(A, ix) {
  const out = [];
  const vi = (v) => {
    while (v >= 128) {
      out.push((v & 127) | 128);
      v = Math.floor(v / 128);
    }
    out.push(v);
  };
  const zz = (v) => (v < 0 ? -v * 2 - 1 : v * 2);
  const s = ix.slice().sort((x, y) => A[x][2] - A[y][2] || A[x][0] - A[y][0] || A[x][1] - A[y][1]);
  let pa = 0;
  let po = 0;
  const box = [Infinity, -Infinity, Infinity, -Infinity];
  for (let k = 0; k < s.length; ) {
    const t = A[s[k]][2];
    let e = k;
    while (e < s.length && A[s[e]][2] === t) e++;
    vi(t);
    vi(e - k);
    for (; k < e; k++) {
      const a = A[s[k]];
      vi(zz(a[0] - pa));
      vi(zz(a[1] - po));
      pa = a[0];
      po = a[1];
      if (a[0] < box[0]) box[0] = a[0];
      if (a[0] > box[1]) box[1] = a[0];
      if (a[1] < box[2]) box[2] = a[1];
      if (a[1] > box[3]) box[3] = a[1];
    }
  }
  return { raw: Buffer.from(out), box, n: s.length };
}

// ten 1本 → タイルの バイト列
function buildTile(P, j, sha) {
  const A = j.pts;
  const leaves = [];
  const blobs = [];
  let off = 0;
  for (const ix of splitLeaves(A)) {
    const { raw, box, n } = encodeLeaf(A, ix);
    const blob = zlib.deflateRawSync(raw, { level: 9 });
    const h = crypto.createHash('sha256').update(blob).digest('hex');
    leaves.push([box[0], box[1], box[2], box[3], n, off, blob.length, h]);
    blobs.push(blob);
    off += blob.length;
  }
  const hdr = {
    v: 1,
    pref: P,
    src: { tenSha256: sha, jv: j.v, zips: (j.mon && j.mon.zips) || {} },
    shutten: SHUTTEN,
    towns: j.towns,
    leaves,
  };
  const hb = Buffer.from(JSON.stringify(hdr), 'utf8');
  const head = Buffer.alloc(12);
  head.write('DKJT', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(hb.length, 8);
  return { buf: Buffer.concat([head, hb, ...blobs]), leaves: leaves.length, pts: A.length };
}

function runGate(name, script, argv) {
  const r = spawnSync(
    process.execPath,
    ['--max-old-space-size=12000', path.join(__dirname, script), ...argv],
    {
      stdio: 'inherit',
    }
  );
  return r.status;
}

// 門の 結果 → 0 は 通す・4 は 4 の まま（G3 の 赤）・ほか は 3
function gateOk(name, status) {
  if (status === 0) return;
  const e = new Mon(`門 ${name} が 赤（exit ${status}）＝出す 先は 名前替え しない`);
  if (status === 4) e.code = 4;
  throw e;
}

// opts（試験だけ・CLI からは 渡らない）＝{gate(name, script, argv)→status, checkHonban(sha)}
function main(argv, opts) {
  const op = opts || {};
  const gate = op.gate || runGate;
  const o = args(argv);
  if (!o.src || !o.out || !o.abr) throw new Mon('--src・--out・--abr は 要る');
  if (!o.honban) throw new Mon('--honban は 要る（G3 が 測る 本番の commit）');
  const out = path.resolve(o.out);
  const tmp = out + '.tmp';
  if (underData(out) || underData(tmp)) throw new Mon('--out が repo の data/ の 中＝出さない');
  if (fs.existsSync(out)) throw new Mon(`--out が 既に 在る: ${out}`);
  if (fs.existsSync(tmp)) throw new Mon(`前の 途中が 残っている（人が 見て 消す）: ${tmp}`);
  // 先に 47本 全部の 門を 見る（1本でも 欠けたら 何も 書かない）
  const shas = {};
  for (const P of PREFS) shas[P] = readTen(o.src, P).sha;
  (op.checkHonban || ((sha) => G3.checkHonban(ROOT, sha)))(o.honban);
  fs.mkdirSync(tmp);
  const kaku = new KAKU.Kaku();
  const t0 = Date.now();
  for (const P of PREFS) {
    const { j, sha } = readTen(o.src, P);
    if (sha !== shas[P]) throw new Mon(`作る 間に ten が 変わった: ${P}`);
    const t = buildTile(P, j, sha);
    fs.writeFileSync(path.join(tmp, `tile-${P}.dkjt`), t.buf);
    kaku.add(P, j.pts);
    process.stderr.write(
      `${P} pts=${t.pts} leaves=${t.leaves} bytes=${t.buf.length} ${((Date.now() - t0) / 1000) | 0}s\n`
    );
  }
  const kj = kaku.toJSON(shas);
  fs.writeFileSync(path.join(tmp, 'kaku.json'), JSON.stringify(kj));
  fs.writeFileSync(path.join(tmp, 'kaku.bin'), KAKU.packKaku(kj)); // 端末が 読む 詰めた 形（S1b v5A）
  const common = ['--src', o.src, '--dir', tmp];
  gateOk('G4', gate('G4', 'jusho-tile-kensa.js', common));
  const g1 = [...common, '--abr', o.abr, '--workers', o.workers || '14'];
  if (o.kazu) g1.push('--kazu', o.kazu);
  if (o.hyou) g1.push('--hyou', o.hyou);
  gateOk('G1', gate('G1', 'jusho-g1-kensa.js', g1));
  const g3 = [
    '--tiles',
    tmp,
    '--ten',
    o.src,
    '--honban',
    o.honban,
    '--workers',
    o.g3workers || '6',
    '--g3out',
    path.join(tmp, 'g3.json'),
  ];
  gateOk('G3', gate('G3', 'jusho-g3-kensa.js', g3));
  fs.renameSync(tmp, out);
  console.log(
    JSON.stringify({
      out,
      prefs: PREFS.length,
      sec: (Date.now() - t0) / 1000,
      gates: ['G4', '在り表', 'G1', 'G3'],
    })
  );
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    const c = e && (e.code === 3 || e.code === 4) ? e.code : 1;
    console.error(c === 1 ? e : `✗ ${e.message}`);
    process.exit(c);
  }
}

module.exports = {
  splitLeaves,
  encodeLeaf,
  buildTile,
  readTen,
  underData,
  runGate,
  gateOk,
  main,
  CAP,
  MIN_SPAN,
  SHUTTEN,
};
