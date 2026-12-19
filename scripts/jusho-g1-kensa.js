#!/usr/bin/env node
// ============================================================
// G1 の 検算（J3b1c 要件3〜5・2026-12-20）＝紙から 書いた 物・build の 符号を 使わない
//   読み手＝scripts/jusho-ten-yomu.js（ten）・js/jusho-tile.js（タイル・在り表＝端末と 同じ need／leavesFor）・自前の zip＋CSV（ABR）
//   G1a 拾い：県 P の 全部の 点 × 8方向の ずらし（軸 71・斜め 50/50・lo は round(x×65536÷kx(q.la))）で、
//        「need(q) の 県の タイルの leavesFor(q) の 葉の 点」で decide の 篩を 通る 数 ＝ 「全部の 点（P＋枠が 2,000 内で 掛かる 県の ten）」で 通る 数。違い 1つで 赤
//   G1b 答え：各点の 座標で J.decide(q, タイルから 取った 点) ＝ 自分の 町。表（data/jusho-g1-hyou.json）の 重なりの 座標は 表の 町の どれか（clashHit）
//        重なり（同じ 整数座標・違う 県・違う 町）と 組だけの 町（kumiOnly）は ten から 数え 表と 両向きで 比べる。多い／足りない＝赤
//   本当の 町：T＝ABR mt_town の 生きた 行の townKey − nashi − zero ＋ shinki の 鍵（data/jusho-kazu.json）
//        A＝タイルに 自分の 点が 在る 町 ∪ 組の 町（ten）− "M:"。T と A 両向き 差 0／タイルの towns で 何も 答えない 町＝赤
//        M: の 町＝タイルの 集合 == ten の 集合
// 使い方: node scripts/jusho-g1-kensa.js --src DIR(ten) --dir DIR2.tmp --abr ABRDIR [--workers N] [--kazu F] [--hyou F]
//   赤 0＝exit 0・赤＝exit 3。県は 子の process に 分ける（大きい 県は 点の 番号で 割る）
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));
const JT0 = require(path.join(ROOT, 'js', 'jusho-tile.js'));
const Y = require(path.join(__dirname, 'jusho-ten-yomu.js'));

const PREFS = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, '0'));
const MARGIN = 2000; // 全部の 点に 入れる 県＝枠が これだけ 広げて 掛かる 県（紙 c 要件3）
const DIRS = [
  [71, 0],
  [-71, 0],
  [0, 71],
  [0, -71],
  [50, 50],
  [50, -50],
  [-50, 50],
  [-50, -50],
];
const SHARD_PTS = 3000000; // これより 大きい 県は 点の 番号で 割って 子に 渡す
const R80 = 80;
const K16 = 65536;
const LIM = R80 * K16;
const M_PER_UNIT = 1.1132; // jusho-kotae.js の decide と 同じ（試験 g1-shi で decide と 突き合わせる）
const inflate = (u8) => zlib.inflateRawSync(u8);

// decide の 篩（|dLa|≦80・|dLo×kx|≦80×2^16・d≦80m）
function passes(pla, plo, qla, qlo, kx) {
  const dy = pla - qla;
  if (dy > R80 || dy < -R80) return false;
  const ex = (plo - qlo) * kx;
  if (ex > LIM || ex < -LIM) return false;
  const ey = dy * K16;
  return (Math.sqrt(ex * ex + ey * ey) / K16) * M_PER_UNIT <= R80;
}

// ---------- 自前の zip（stored／deflate）と CSV ----------
function zipCsv(file) {
  const b = fs.readFileSync(file);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (b.readUInt32LE(i) === 0x06054b50) {
      e = i;
      break;
    }
  if (e < 0) throw Object.assign(new Error(`zip が 読めない: ${file}`), { code: 3 });
  const n = b.readUInt16LE(e + 10);
  let p = b.readUInt32LE(e + 16);
  const csv = [];
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50)
      throw Object.assign(new Error(`zip の 目次: ${file}`), { code: 3 });
    const method = b.readUInt16LE(p + 10);
    const csize = b.readUInt32LE(p + 20);
    const nl = b.readUInt16LE(p + 28);
    const xl = b.readUInt16LE(p + 30);
    const cl = b.readUInt16LE(p + 32);
    const lho = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + xl + cl;
    if (!name.toLowerCase().endsWith('.csv')) continue;
    const ds = lho + 30 + b.readUInt16LE(lho + 26) + b.readUInt16LE(lho + 28);
    const raw = b.subarray(ds, ds + csize);
    if (method === 0) csv.push(raw);
    else if (method === 8) csv.push(zlib.inflateRawSync(raw));
    else throw Object.assign(new Error(`zip の 圧縮 ${method}: ${file}`), { code: 3 });
  }
  if (csv.length !== 1)
    throw Object.assign(new Error(`zip の CSV が 1本で ない: ${file}`), { code: 3 });
  return csv[0].toString('utf8').replace(/^\uFEFF/, '');
}

function parseCsv(s) {
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(f);
      f = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f);
      f = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else f += c;
  }
  if (f !== '' || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

// 生きた 町の 鍵（ablt_date が 空）
function liveTowns(abr, P, mon) {
  const rel = `pref${P}/mt_town_pref${P}.csv.zip`;
  const file = path.join(abr, rel);
  const z = mon && mon.zips && mon.zips[rel];
  if (!z || !z.sha256) throw Object.assign(new Error(`ten の mon に ${rel} が 無い`), { code: 3 });
  const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (sha !== z.sha256)
    throw Object.assign(new Error(`ABR の zip が ten の 元と 違う: ${rel}`), { code: 3 });
  const rows = parseCsv(zipCsv(file));
  const h = rows[0];
  const col = (k) => {
    const i = h.indexOf(k);
    if (i < 0) throw Object.assign(new Error(`mt_town に 列 ${k} が 無い: ${rel}`), { code: 3 });
    return i;
  };
  const [ci, wi, oi, ki, chi, ai] = ['city', 'ward', 'oaza_cho', 'koaza', 'chome', 'ablt_date'].map(
    col
  );
  const s = new Set();
  for (let r = 1; r < rows.length; r++) {
    const x = rows[r];
    if (x[ai]) continue;
    s.add(J.townKey(x[ci], x[wi], x[oi] || x[ki], x[chi]));
  }
  return s;
}

// ---------- 枡の 引き（72×100 単位）----------
const CL = 72;
const CO = 100;
const ckey = (la, lo) => Math.floor(la / CL) * 200000 + Math.floor(lo / CO);
function hashOf(n, la, lo) {
  const id = new Map();
  const cell = new Int32Array(n);
  const cnt = [];
  for (let i = 0; i < n; i++) {
    const k = ckey(la[i], lo[i]);
    let c = id.get(k);
    if (c === undefined) {
      c = cnt.length;
      id.set(k, c);
      cnt.push(0);
    }
    cell[i] = c;
    cnt[c]++;
  }
  const start = new Int32Array(cnt.length + 1);
  for (let c = 0; c < cnt.length; c++) start[c + 1] = start[c] + cnt[c];
  const pos = start.slice(0, cnt.length);
  const idx = new Int32Array(n);
  for (let i = 0; i < n; i++) idx[pos[cell[i]]++] = i;
  return { id, start, idx };
}
function gather(h, a0, a1, o0, o1, out) {
  out.length = 0;
  for (let y = Math.floor(a0 / CL); y <= Math.floor(a1 / CL); y++)
    for (let x = Math.floor(o0 / CO); x <= Math.floor(o1 / CO); x++) {
      const c = h.id.get(y * 200000 + x);
      if (c === undefined) continue;
      for (let k = h.start[c]; k < h.start[c + 1]; k++) out.push(h.idx[k]);
    }
  return out;
}

// ---------- 子：県 P（の 一部）の G1a・G1b ----------
//   o＝{P, nb:[県], src, dir, shard, shards, clash:[{at:[la,lo], towns:[[県,町]]}], jt（試験で 差し替え）}
function g1Pref(o) {
  const jt = o.jt || JT0;
  const prefs = [o.P, ...o.nb];
  const grid = jt.gridIndex(JSON.parse(fs.readFileSync(path.join(o.dir, 'kaku.json'), 'utf8')));
  if (!grid) return { P: o.P, red: 1, ex: ['在り表が 読めない'] };
  // P の 点（ten）と 窓（P の 枠＋2,000）
  const tp = Y.readTen(o.src, o.P);
  let w0 = Infinity;
  let w1 = -Infinity;
  let w2 = Infinity;
  let w3 = -Infinity;
  for (let i = 0; i < tp.n; i++) {
    if (tp.la[i] < w0) w0 = tp.la[i];
    if (tp.la[i] > w1) w1 = tp.la[i];
    if (tp.lo[i] < w2) w2 = tp.lo[i];
    if (tp.lo[i] > w3) w3 = tp.lo[i];
  }
  w0 -= MARGIN;
  w1 += MARGIN;
  w2 -= MARGIN;
  w3 += MARGIN;
  const inW = (a, b) => a >= w0 && a <= w1 && b >= w2 && b <= w3;
  // 全部の 点（ten・窓の 中）
  const F = { la: [], lo: [] };
  for (const X of prefs) {
    const t = X === o.P ? tp : Y.readTen(o.src, X);
    for (let i = 0; i < t.n; i++)
      if (inW(t.la[i], t.lo[i])) {
        F.la.push(t.la[i]);
        F.lo.push(t.lo[i]);
      }
  }
  const FLa = Int32Array.from(F.la);
  const FLo = Int32Array.from(F.lo);
  F.la = F.lo = null;
  const FH = hashOf(FLa.length, FLa, FLo);
  // タイルの 点（この 回の タイルを ほどく・窓の 中）
  const names = [];
  const nameId = new Map();
  const hdrs = {};
  const S = { la: [], lo: [], t: [], pr: [], lf: [] };
  const ownTowns = new Set();
  const red = [];
  const rr = (m) => red.length < 20 && red.push(`${o.P}: ${m}`);
  for (let pi = 0; pi < prefs.length; pi++) {
    const X = prefs[pi];
    const buf = fs.readFileSync(path.join(o.dir, `tile-${X}.dkjt`));
    const b = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
    const h = jt.parseHeader(b);
    if (!h) {
      rr(`タイル ${X} が 読めない`);
      continue;
    }
    hdrs[X] = h;
    const gid = h.towns.map((nm) => {
      let g = nameId.get(nm);
      if (g === undefined) {
        g = names.length;
        names.push(nm);
        nameId.set(nm, g);
      }
      return g;
    });
    for (let li = 0; li < h.leaves.length; li++) {
      const L = h.leaves[li];
      const d = jt.decodeLeaf(h, li, b.subarray(h.base + L[5], h.base + L[5] + L[6]), inflate);
      if (!d) {
        rr(`タイル ${X} 葉 ${li} が ほどけない`);
        continue;
      }
      for (let j = 0; j < d.la.length; j++) {
        if (X === o.P) ownTowns.add(h.towns[d.t[j]]);
        if (!inW(d.la[j], d.lo[j])) continue;
        S.la.push(d.la[j]);
        S.lo.push(d.lo[j]);
        S.t.push(gid[d.t[j]]);
        S.pr.push(pi);
        S.lf.push(li);
      }
    }
  }
  if (red.length) return { P: o.P, red: red.length, ex: red, ownTowns: [...ownTowns] };
  const SLa = Int32Array.from(S.la);
  const SLo = Int32Array.from(S.lo);
  const ST = Int32Array.from(S.t);
  const SPr = Int32Array.from(S.pr);
  const SLf = Int32Array.from(S.lf);
  S.la = S.lo = S.t = S.pr = S.lf = null;
  const SH = hashOf(SLa.length, SLa, SLo);
  const prefIdx = new Map(prefs.map((x, i) => [x, i]));
  const prefStamp = new Int32Array(prefs.length).fill(-1);
  const leafStamp = prefs.map((X) => new Int32Array(hdrs[X] ? hdrs[X].leaves.length : 0).fill(-1));
  const clashAt = new Map();
  for (const c of o.clash || [])
    clashAt.set(c.at[0] + ',' + c.at[1], new Set(c.towns.filter((x) => x).map((x) => x[1])));
  const ownName = tp.towns;
  let qn = 0;
  let qid = 0;
  let skipKx = 0;
  let diffA = 0;
  let needOut = 0;
  const b1 = { n: 0, ok: 0, clashHit: 0, red: 0 };
  const fc = [];
  const sc = [];
  const ex = [];
  const qs = new Array(9);
  const setQ = (qla, qlo) => {
    qid++;
    const need = jt.need(grid, { la: qla, lo: qlo });
    for (const X of need) {
      const pi = prefIdx.get(X);
      if (pi === undefined) {
        needOut++;
        if (ex.length < 10) ex.push(`need が 読んで いない 県 ${X} @${qla},${qlo}`);
        continue;
      }
      prefStamp[pi] = qid;
      for (const li of jt.leavesFor(hdrs[X], { la: qla, lo: qlo })) leafStamp[pi][li] = qid;
    }
  };
  const selOK = (k) => prefStamp[SPr[k]] === qid && leafStamp[SPr[k]][SLf[k]] === qid;
  for (let i = o.shard; i < tp.n; i += o.shards) {
    const pla = tp.la[i];
    const plo = tp.lo[i];
    // 9つの q（8方向＋その 座標）の 箱を 合わせた 枠で 候補を 1回 集める
    let a0 = Infinity;
    let a1 = -Infinity;
    let o0 = Infinity;
    let o1 = -Infinity;
    let m = 0;
    for (let d = 0; d <= 8; d++) {
      const qla = d < 8 ? pla + DIRS[d][0] : pla;
      const kx = J.kxOf(qla);
      if (kx == null) {
        if (d < 8) skipKx++;
        continue;
      }
      const qlo = d < 8 ? plo + Math.round((DIRS[d][1] * K16) / kx) : plo;
      const D = Math.ceil(LIM / kx);
      qs[m++] = [qla, qlo, kx, d];
      if (qla - R80 < a0) a0 = qla - R80;
      if (qla + R80 > a1) a1 = qla + R80;
      if (qlo - D < o0) o0 = qlo - D;
      if (qlo + D > o1) o1 = qlo + D;
    }
    if (!m) continue;
    gather(FH, a0, a1, o0, o1, fc);
    gather(SH, a0, a1, o0, o1, sc);
    for (let z = 0; z < m; z++) {
      const [qla, qlo, kx, d] = qs[z];
      setQ(qla, qlo);
      if (d < 8) {
        qn++;
        let cf = 0;
        for (const k of fc) if (passes(FLa[k], FLo[k], qla, qlo, kx)) cf++;
        let cs = 0;
        for (const k of sc) if (selOK(k) && passes(SLa[k], SLo[k], qla, qlo, kx)) cs++;
        if (cf !== cs) {
          diffA++;
          if (ex.length < 10) ex.push(`G1a ${qla},${qlo} 全部 ${cf} タイル ${cs}`);
        }
      } else {
        b1.n++;
        const sel = [];
        for (const k of sc) if (selOK(k)) sel.push({ la: SLa[k], lo: SLo[k], t: names[ST[k]] });
        const r = J.decide({ la: qla, lo: qlo }, sel);
        const want = ownName[tp.t[i]];
        const row = clashAt.get(qla + ',' + qlo);
        if (row) {
          if (r && row.has(r.t)) b1.clashHit++;
          else {
            b1.red++;
            if (ex.length < 10) ex.push(`G1b 重なり ${qla},${qlo} 答え ${r ? r.t : null}`);
          }
        } else if (r && r.t === want) b1.ok++;
        else {
          b1.red++;
          if (ex.length < 10) ex.push(`G1b ${qla},${qlo} 答え ${r ? r.t : null}（${i} 番）`);
        }
      }
    }
  }
  return {
    P: o.P,
    shard: o.shard,
    q: qn,
    skipKx,
    diffA,
    needOut,
    b: b1,
    red: diffA + needOut + b1.red,
    ex,
    ownTowns: [...ownTowns],
  };
}

// ---------- 親：表・本当の 町・子の 割り振り ----------
function clashesOf(cellsByPref, src) {
  // 2県 以上 在る 1000 枡の 座標だけ 集める
  const cnt = new Map();
  for (const P of Object.keys(cellsByPref))
    for (const c of cellsByPref[P]) cnt.set(c, (cnt.get(c) || 0) + 1);
  const multi = new Set([...cnt].filter(([, v]) => v > 1).map(([k]) => k));
  const at = new Map();
  for (const P of Object.keys(cellsByPref)) {
    if (![...cellsByPref[P]].some((c) => multi.has(c))) continue;
    const t = Y.readTen(src, P);
    for (let i = 0; i < t.n; i++) {
      const c = Math.floor(t.la[i] / 1000) * 100000 + Math.floor(t.lo[i] / 1000);
      if (!multi.has(c)) continue;
      const k = t.la[i] + ',' + t.lo[i];
      let l = at.get(k);
      if (!l) at.set(k, (l = []));
      l.push([P, t.towns[t.t[i]]]);
    }
  }
  const out = [];
  for (const [k, l] of at) {
    if (new Set(l.map((x) => x[0])).size < 2 || new Set(l.map((x) => x[1])).size < 2) continue;
    const u = [...new Set(l.map((x) => x[0] + '\t' + x[1]))].sort().map((s) => s.split('\t'));
    out.push({ at: k.split(',').map(Number), towns: u });
  }
  return out.sort((x, y) => x.at[0] - y.at[0] || x.at[1] - y.at[1]);
}

const rowKey = (c) => c.at.join(',') + '|' + c.towns.map((x) => x.join(':')).join('|');

function bothWays(name, found, table, red) {
  const f = new Set(found);
  const t = new Set(table);
  for (const x of f) if (!t.has(x)) red.push(`${name}: 表に 無い ${x}`);
  for (const x of t) if (!f.has(x)) red.push(`${name}: 表に 多い ${x}`);
}

// 子の 出しを 字に する（★かたまりごとに 字へ 直すと、全角の 字が 切れ目で 壊れる＝12-20 本走りで 町の 名前 11本が 壊れ G1 が 赤★）
function collectUtf8(stream) {
  const parts = [];
  stream.on('data', (d) => parts.push(Buffer.isBuffer(d) ? d : Buffer.from(d)));
  return { text: () => Buffer.concat(parts).toString('utf8') };
}

function runChild(task, common) {
  return new Promise((resolve) => {
    const a = [
      '--max-old-space-size=8000',
      __filename,
      '--child',
      JSON.stringify({ ...common, P: task.P, nb: task.nb, shard: task.shard, shards: task.shards }),
    ];
    const c = spawn(process.execPath, a, { stdio: ['ignore', 'pipe', 'inherit'] });
    const s = collectUtf8(c.stdout);
    c.on('close', (code) => {
      try {
        resolve(JSON.parse(s.text().trim().split('\n').pop()));
      } catch (e) {
        resolve({
          P: task.P,
          shard: task.shard,
          red: 1,
          ex: [`子が 落ちた（exit ${code}）`],
          ownTowns: [],
        });
      }
    });
  });
}

async function main(argv) {
  const g = (k) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : null);
  const src = g('--src');
  const dir = g('--dir');
  const abr = g('--abr');
  if (!src || !dir || !abr) {
    console.error(
      '✗ 使い方: --src DIR --dir DIR2.tmp --abr ABRDIR [--workers N] [--kazu F] [--hyou F]'
    );
    return 3;
  }
  const workers = Math.max(1, parseInt(g('--workers') || '14', 10));
  const kazu = JSON.parse(
    fs.readFileSync(g('--kazu') || path.join(ROOT, 'data', 'jusho-kazu.json'), 'utf8')
  );
  const hyou = JSON.parse(
    fs.readFileSync(g('--hyou') || path.join(ROOT, 'data', 'jusho-g1-hyou.json'), 'utf8')
  );
  const red = [];
  const t0 = Date.now();
  // 1回目：ten 47本 → 枠・数・枡・町・組・本当の 町
  const info = {};
  const cellsByPref = {};
  const T = {};
  for (const P of PREFS) {
    const t = Y.readTen(src, P);
    let a0 = Infinity;
    let a1 = -Infinity;
    let o0 = Infinity;
    let o1 = -Infinity;
    const cells = new Set();
    const own = new Set();
    for (let i = 0; i < t.n; i++) {
      const a = t.la[i];
      const b = t.lo[i];
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < o0) o0 = b;
      if (b > o1) o1 = b;
      cells.add(Math.floor(a / 1000) * 100000 + Math.floor(b / 1000));
      own.add(t.towns[t.t[i]]);
    }
    const kumi = new Set();
    for (const [, ku] of t.kumi) for (const k of ku) kumi.add(t.towns[k]);
    cellsByPref[P] = cells;
    info[P] = { n: t.n, box: [a0, a1, o0, o1], towns: t.towns, ownTen: own, kumi };
    const k = kazu[P] || {};
    const live = liveTowns(abr, P, t.mon);
    for (const x of k.nashi || []) live.delete(x);
    for (const x of k.zero || []) live.delete(x);
    for (const x of Object.keys(k.shinki || {})) live.add(x);
    T[P] = live;
    process.stderr.write(`G1 読み ${P} n=${t.n} ${((Date.now() - t0) / 1000) | 0}s\n`);
  }
  // 表：重なり・組だけの 町（ten から 数えて 両向き）
  const clash = clashesOf(cellsByPref, src);
  bothWays('重なり', clash.map(rowKey), (hyou.clash || []).map(rowKey), red);
  const kumiOnly = [];
  for (const P of PREFS)
    for (const x of info[P].kumi) if (!info[P].ownTen.has(x)) kumiOnly.push(P + ':' + x);
  bothWays(
    '組だけ',
    kumiOnly,
    (hyou.kumiOnly || []).map((x) => x.join(':')),
    red
  );
  // 子：県ごと（枠＋2,000 で 掛かる 県を 添える・大きい 県は 割る）
  const meets = (a, b) =>
    a[0] - MARGIN <= b[1] &&
    a[1] + MARGIN >= b[0] &&
    a[2] - MARGIN <= b[3] &&
    a[3] + MARGIN >= b[2];
  const tasks = [];
  for (const P of PREFS) {
    const nb = PREFS.filter(
      (X) => X !== P && info[X].n && info[P].n && meets(info[P].box, info[X].box)
    );
    const shards = Math.max(1, Math.ceil(info[P].n / SHARD_PTS));
    for (let s = 0; s < shards; s++)
      tasks.push({ P, nb, shard: s, shards, w: info[P].n / shards + nb.length });
  }
  tasks.sort((x, y) => y.w - x.w);
  const common = { src: path.resolve(src), dir: path.resolve(dir), clash: hyou.clash || [] };
  const res = [];
  let next = 0;
  const one = async () => {
    while (next < tasks.length) {
      const tk = tasks[next++];
      const r = await runChild(tk, common);
      res.push(r);
      process.stderr.write(
        `G1 子 ${tk.P}/${tk.shard} q=${r.q} 赤=${r.red} 残り=${tasks.length - res.length} ${((Date.now() - t0) / 1000) | 0}s\n`
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, tasks.length) }, one));
  const sum = { q: 0, skipKx: 0, diffA: 0, needOut: 0, b: { n: 0, ok: 0, clashHit: 0, red: 0 } };
  const ownTile = {};
  for (const r of res) {
    sum.q += r.q || 0;
    sum.skipKx += r.skipKx || 0;
    sum.diffA += r.diffA || 0;
    sum.needOut += r.needOut || 0;
    if (r.b) for (const k of Object.keys(sum.b)) sum.b[k] += r.b[k];
    if (r.red)
      red.push(
        ...(r.ex || []).map((x) => `${r.P}/${r.shard}: ${x}`),
        ...(r.ex && r.ex.length ? [] : [`${r.P}: 赤 ${r.red}`])
      );
    const s = ownTile[r.P] || (ownTile[r.P] = new Set());
    for (const x of r.ownTowns || []) s.add(x);
  }
  // 本当の 町
  const truth = { T: 0, A: 0, onlyT: 0, onlyA: 0, unused: 0, m: 0 };
  for (const P of PREFS) {
    const own = ownTile[P] || new Set();
    const kumi = info[P].kumi;
    const A = new Set([...own, ...kumi].filter((x) => !x.startsWith('M:')));
    truth.T += T[P].size;
    truth.A += A.size;
    for (const x of T[P])
      if (!A.has(x)) (red.push(`本当の 町 ${P}: タイルが 答えない ${x}`), truth.onlyT++);
    for (const x of A)
      if (!T[P].has(x)) (red.push(`本当の 町 ${P}: 一覧に 無い 町を 答える ${x}`), truth.onlyA++);
    for (const x of info[P].towns)
      if (!own.has(x) && !kumi.has(x)) (red.push(`${P}: 何も 答えない 町 ${x}`), truth.unused++);
    const mt = [...own]
      .filter((x) => x.startsWith('M:'))
      .sort()
      .join('|');
    const mn = [...info[P].ownTen]
      .filter((x) => x.startsWith('M:'))
      .sort()
      .join('|');
    truth.m += [...own].filter((x) => x.startsWith('M:')).length;
    if (mt !== mn) red.push(`${P}: M: の 町が タイルと ten で 違う`);
  }
  console.log(
    JSON.stringify({
      gate: 'G1',
      sec: (Date.now() - t0) / 1000,
      tasks: tasks.length,
      ...sum,
      clash: clash.length,
      kumiOnly: kumiOnly.length,
      truth,
      red: red.length,
      ex: red.slice(0, 30),
    })
  );
  return red.length ? 3 : 0;
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--child') {
    const r = g1Pref(JSON.parse(argv[1]));
    process.stdout.write(JSON.stringify(r) + '\n');
  } else
    main(argv).then(
      (c) => process.exit(c),
      (e) => {
        console.error(e && e.code === 3 ? `✗ ${e.message}` : e);
        process.exit(3);
      }
    );
}

module.exports = { collectUtf8, g1Pref, passes, clashesOf, liveTowns, zipCsv, parseCsv, main };
