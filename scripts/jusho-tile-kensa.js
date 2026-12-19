#!/usr/bin/env node
// ============================================================
// G4＋在り表の 検算（J3b1b 要件6・J3b1c 要件1・2026-12-20）＝紙から 書いた 物・build の 符号を 使わない
//   読み手＝scripts/jusho-ten-yomu.js（ten）・js/jusho-tile.js（タイル＝端末と 同じ 読み手）
//   県ごと：葉を 全部 ほどき (la, lo, 町の 名) の 多重集合 == ten の 点（差 0）／葉の 塊の sha == 頭の sha
//          ／葉の 枠 == ほどいた 点の ぴったりの 枠／n == ほどいた 数／頭の tenSha256 == ten の sha256
//          ／葉は 塊の 場所を 隙間 無く 順に 埋める（余りの バイト 無し）
//   在り表：ten 47本から 枡を 作り直し kaku.json の cells と 差 0／srcs[NN] == タイル NN の tenSha256 == ten の sha256
// 使い方: node scripts/jusho-tile-kensa.js --src DIR(ten) --dir DIR2.tmp → 赤 0 なら exit 0・赤は exit 3
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const JT = require(path.join(__dirname, '..', 'js', 'jusho-tile.js'));
const Y = require(path.join(__dirname, 'jusho-ten-yomu.js'));

const PREFS = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, '0'));
const inflate = (u8) => zlib.inflateRawSync(u8);

// (la 23bit, lo 24bit, 町 17bit) を 64bit に 詰めて 並べる
function packKeys(n, la, lo, t) {
  const k = new BigUint64Array(n);
  const w = new Uint32Array(k.buffer);
  for (let i = 0; i < n; i++) {
    if (
      la[i] < 0 ||
      la[i] >= 1 << 23 ||
      lo[i] < 0 ||
      lo[i] >= 1 << 24 ||
      t[i] < 0 ||
      t[i] >= 1 << 17
    )
      throw new Error('鍵に 入らない 値');
    w[2 * i] = (((lo[i] & 0x7fff) << 17) | t[i]) >>> 0;
    w[2 * i + 1] = ((la[i] << 9) | (lo[i] >>> 15)) >>> 0;
  }
  k.sort();
  return k;
}

// 県 1つ。返り＝赤の 一覧（空＝緑）
function kensaPref(P, ten, tileBuf) {
  const red = [];
  const r = (m) => red.length < 20 && red.push(`${P}: ${m}`);
  const b = new Uint8Array(tileBuf.buffer, tileBuf.byteOffset, tileBuf.length);
  const hdr = JT.parseHeader(b);
  if (!hdr) return [`${P}: タイルの 頭が 読めない`];
  if (hdr.pref !== P) r(`頭の 県が 違う ${hdr.pref}`);
  if (!hdr.src || hdr.src.tenSha256 !== ten.sha256) r('頭の tenSha256 が ten と 違う');
  // 町の 名 → ten の 番号（タイルの 名が ten に 無ければ 赤）
  const tenIdx = new Map(ten.towns.map((x, i) => [x, i]));
  const map = new Int32Array(hdr.towns.length);
  for (let i = 0; i < hdr.towns.length; i++) {
    const v = tenIdx.get(hdr.towns[i]);
    if (v == null) {
      r(`タイルの 町が ten に 無い: ${i}`);
      map[i] = -1;
    } else map[i] = v;
  }
  let total = 0;
  for (const L of hdr.leaves) total += L[4];
  const la = new Int32Array(total);
  const lo = new Int32Array(total);
  const t = new Int32Array(total);
  let k = 0;
  let want = 0;
  for (let i = 0; i < hdr.leaves.length; i++) {
    const [a0, a1, o0, o1, n, off, len, sha] = hdr.leaves[i];
    if (off !== want) r(`葉 ${i} の 場所に 隙間か 重なり（${off}≠${want}）`);
    want = off + len;
    const s = hdr.base + off;
    if (s + len > b.length) {
      r(`葉 ${i} が ファイルの 外`);
      continue;
    }
    const bytes = b.subarray(s, s + len);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha)
      r(`葉 ${i} の sha が 違う`);
    const d = JT.decodeLeaf(hdr, i, bytes, inflate);
    if (!d) {
      r(`葉 ${i} が ほどけない`);
      continue;
    }
    let m0 = Infinity;
    let m1 = -Infinity;
    let m2 = Infinity;
    let m3 = -Infinity;
    for (let j = 0; j < n; j++) {
      const A = d.la[j];
      const O = d.lo[j];
      if (A < m0) m0 = A;
      if (A > m1) m1 = A;
      if (O < m2) m2 = O;
      if (O > m3) m3 = O;
      la[k] = A;
      lo[k] = O;
      t[k] = map[d.t[j]];
      k++;
    }
    if (m0 !== a0 || m1 !== a1 || m2 !== o0 || m3 !== o1) r(`葉 ${i} の 枠が ぴったりで ない`);
  }
  if (hdr.base + want !== b.length) r(`塊の 後に 余りの バイト（${b.length - hdr.base - want}）`);
  if (k !== ten.n) r(`点の 数が 違う タイル ${k} / ten ${ten.n}`);
  if (red.length) return red;
  const A = packKeys(ten.n, ten.la, ten.lo, ten.t);
  const B = packKeys(k, la, lo, t);
  let diff = 0;
  for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) diff++;
  if (diff) r(`点の 多重集合が 違う（並べた 位置 ${diff} か所）`);
  return red;
}

// 在り表（ten から 作り直し）
function cellsOf(tens) {
  const m = new Map();
  for (const [P, ten] of tens) {
    for (let i = 0; i < ten.n; i++) {
      const key = Math.floor(ten.la[i] / 1000) + ',' + Math.floor(ten.lo[i] / 1000);
      let s = m.get(key);
      if (!s) m.set(key, (s = new Set()));
      s.add(P);
    }
  }
  return m;
}

function kensaKaku(kaku, cellMap, shas, hdrShas) {
  const red = [];
  const r = (x) => red.length < 20 && red.push(`在り表: ${x}`);
  if (!kaku || kaku.v !== 1 || !Array.isArray(kaku.cells) || !kaku.srcs)
    return ['在り表: 形が 違う'];
  const seen = new Set();
  for (const c of kaku.cells) {
    const key = c[0] + ',' + c[1];
    if (seen.has(key)) r(`枡が 2回: ${key}`);
    seen.add(key);
    const s = cellMap.get(key);
    const want = s ? [...s].sort().join(',') : '(無い)';
    const got = Array.isArray(c[2]) ? c[2].join(',') : '?';
    if (want !== got) r(`枡 ${key} の 県 ${got} ≠ ten ${want}`);
  }
  for (const key of cellMap.keys()) if (!seen.has(key)) r(`枡 ${key} が 在り表に 無い`);
  for (const P of Object.keys(shas)) {
    if (kaku.srcs[P] !== shas[P]) r(`srcs ${P} が ten の sha と 違う`);
    if (hdrShas[P] !== shas[P]) r(`タイル ${P} の tenSha256 が ten と 違う`);
  }
  if (Object.keys(kaku.srcs).length !== Object.keys(shas).length) r('srcs の 県の 数が 違う');
  return red;
}

function main(argv) {
  const src = argv[argv.indexOf('--src') + 1];
  const dir = argv[argv.indexOf('--dir') + 1];
  if (argv.indexOf('--src') < 0 || argv.indexOf('--dir') < 0) {
    console.error('✗ 使い方: --src DIR --dir DIR2.tmp');
    return 3;
  }
  const red = [];
  const cm = new Map();
  const shas = {};
  const hdrShas = {};
  const t0 = Date.now();
  let pts = 0;
  for (const P of PREFS) {
    const ten = Y.readTen(src, P);
    shas[P] = ten.sha256;
    const f = path.join(dir, `tile-${P}.dkjt`);
    if (!fs.existsSync(f)) {
      red.push(`${P}: タイルが 無い`);
      continue;
    }
    const buf = fs.readFileSync(f);
    const h = JT.parseHeader(new Uint8Array(buf.buffer, buf.byteOffset, buf.length));
    hdrShas[P] = h && h.src ? h.src.tenSha256 : null;
    red.push(...kensaPref(P, ten, buf));
    // 枡は 県ごとに 足して ten を 捨てる
    const one = cellsOf([[P, ten]]);
    for (const [k, s] of one) {
      let g = cm.get(k);
      if (!g) cm.set(k, (g = new Set()));
      for (const x of s) g.add(x);
    }
    pts += ten.n;
    process.stderr.write(
      `G4 ${P} n=${ten.n} red=${red.length} ${((Date.now() - t0) / 1000) | 0}s\n`
    );
  }
  let kaku = null;
  try {
    kaku = JSON.parse(fs.readFileSync(path.join(dir, 'kaku.json'), 'utf8'));
  } catch (e) {
    red.push('在り表: 読めない');
  }
  if (kaku) red.push(...kensaKaku(kaku, cm, shas, hdrShas));
  console.log(
    JSON.stringify({
      gate: 'G4+在り表',
      pts,
      cells: cm.size,
      red: red.length,
      ex: red.slice(0, 20),
    })
  );
  return red.length ? 3 : 0;
}

if (require.main === module) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (e) {
    console.error(e && e.code === 3 ? `✗ ${e.message}` : e);
    process.exit(3);
  }
}

module.exports = { kensaPref, kensaKaku, cellsOf, packKeys };
