// ★端末と node の 答え合わせ（parity）の 点 300 を 作る（J3c-b1 v11b 要件6・2026-12-20）★
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11b_2026-12-20.md 要件6
//   使い方: node scripts/parity-points.mjs --tiles DIR --ten DIR [--out tests/parity/points.json]
//     DIR（tiles）＝tests/parity/fixture.json の 4つ（tile-18/26/29.dkjt・kaku.json）と kaku.bin（kakuBinSha）。sha が 違えば 止める
//     DIR（ten）＝ten-18/26/29.json（G3 の 標本を 取る 元・repo の 外）
//   点：edge 100（葉の 箱の 縁）・border 100（要る 県が 2つ 以上＝県境の 80m 以内）・g3 100（G3 の 標本・答え null を 含む）
//   乱数・時刻を 使わない＝同じ 入力なら 同じ ファイル（回し直し＝同じ 中身）
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TL = require(path.join(REPO, 'js', 'jusho-tile.js'));
const S = require(path.join(REPO, 'js', 'jusho-sochi.js'));
const K = require(path.join(REPO, 'scripts', 'jusho-g3-kensa.js'));
const Y = require(path.join(REPO, 'scripts', 'jusho-ten-yomu.js'));
const MICHI = require(path.join(REPO, 'scripts', 'jusho-michi.js'));

export const PREFS3 = ['18', '26', '29'];
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
export const nodeIo = {
  inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
  sha256: async (u) => sha(u),
};

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : null;
}

// n 個を 等間隔で（並びは 保つ）
export function pick(arr, n) {
  if (arr.length < n) throw new Error(`点が 足りない: ${arr.length} < ${n}`);
  const out = [];
  for (let i = 0; i < n; i++) out.push(arr[Math.floor((i * arr.length) / n)]);
  return out;
}

export async function ready(dir, fixture) {
  const buf = {};
  for (const [n, want] of Object.entries(fixture.files)) {
    const b = fs.readFileSync(path.join(dir, n));
    if (sha(b) !== want) throw new Error(`${n} の sha が fixture と 違う`);
    buf[n] = b;
  }
  // J4b1 要件5：端末の 道（prepGi・頭 [0,len)・葉は leafRange で 切る）。gi＝点 選びの 枡 回し用（JSON の 引き）
  const gi = TL.gridIndex(JSON.parse(buf['kaku.json'].toString('utf8')));
  const ks = fixture.kakuBinSha;
  const bin = fs.readFileSync(path.join(dir, 'kaku.bin'));
  if (sha(bin) !== ks) throw new Error('kaku.bin の sha が fixture と 違う');
  const tl = {};
  for (const p of PREFS3) tl[p] = new Uint8Array(buf[`tile-${p}.dkjt`]);
  const ld = await MICHI.loadAll(
    S,
    TL,
    nodeIo,
    { set: ks.slice(0, 16), gen: 1 },
    new Uint8Array(bin),
    ks,
    tl
  );
  if (!ld.ok) throw new Error(`loadAll ${ld.p || 'kaku'}: ${ld.why}`);
  return { gi, prep: ld.ready.prep, ready: ld.ready };
}

const sp = (q) => ({ lat: q.la / 1e5, lng: q.lo / 1e5 });

async function main() {
  const tiles = arg('tiles');
  const ten = arg('ten');
  const out = arg('out') || path.join(REPO, 'tests', 'parity', 'points.json');
  if (!tiles || !ten) throw new Error('--tiles と --ten が 要る');
  const fixture = JSON.parse(
    fs.readFileSync(path.join(REPO, 'tests', 'parity', 'fixture.json'), 'utf8')
  );
  const rd = await ready(tiles, fixture);
  const inSet = (ps) => ps.length > 0 && ps.every((p) => PREFS3.includes(p));

  // edge：3県の 葉 全部 → 100 枚 → 縁の 4辺を 順に
  const leaves = [];
  for (const p of PREFS3) rd.prep[p].h.leaves.forEach((L, li) => leaves.push({ p, li, L }));
  const edge = pick(leaves, 100).map(({ p, L }, i) => {
    const mla = Math.floor((L[0] + L[1]) / 2);
    const mlo = Math.floor((L[2] + L[3]) / 2);
    const q = [
      { la: L[0], lo: mlo },
      { la: L[1], lo: mlo },
      { la: mla, lo: L[2] },
      { la: mla, lo: L[3] },
    ][i % 4];
    return { g: 'edge', p, ...q };
  });

  // border：在り表の 枡で 2県 以上（3県の 中だけ）→ 枡の 中を 10×10 で 見て need が 2県 以上の 点
  const cells = [];
  for (const [k, ps] of rd.gi.m) if (ps.length >= 2 && inSet(ps)) cells.push(k);
  cells.sort();
  const bc = [];
  for (const k of cells) {
    const [a, o] = k.split(',').map(Number);
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 10; j++) {
        const q = { la: a * 1000 + i * 100 + 50, lo: o * 1000 + j * 100 + 50 };
        const ps = TL.need(rd.gi, q);
        if (ps.length >= 2 && inSet(ps)) bc.push({ g: 'border', p: ps.join('+'), ...q });
      }
  }
  const border = pick(bc, 100);

  // g3：各県の G3 標本（sampleOf）から 答えが 町の 点と、ずらして 答え null に なる 点
  const g3 = [];
  const want = { 18: 34, 26: 33, 29: 33 };
  const tenSha = {};
  for (const p of PREFS3) {
    const t = Y.readTenFile(path.join(ten, `ten-${p}.json`));
    tenSha[p] = t.sha256;
    const smp = K.sampleOf(t).filter((s) => inSet(TL.need(rd.gi, s)));
    const nNull = 10;
    for (const s of pick(smp, want[p] - nNull)) g3.push({ g: 'g3', p, la: s.la, lo: s.lo });
    const nulls = [];
    for (const s of smp) {
      if (nulls.length >= 400) break;
      for (const d of [150, 300, 600]) {
        const q = { la: s.la + d, lo: s.lo };
        if (!inSet(TL.need(rd.gi, q))) continue;
        const r = S.answer(sp(q), rd.ready);
        if (r.ok && r.town === null) {
          nulls.push({ g: 'g3', p, ...q });
          break;
        }
      }
    }
    for (const q of pick(nulls, nNull)) g3.push(q);
  }
  const pts = [...edge, ...border, ...g3];
  if (pts.length !== 300) throw new Error(`点が 300 で ない: ${pts.length}`);
  const doc = { v: 1, fixture: fixture.files, tenSha, n: pts.length, pts };
  fs.writeFileSync(out, JSON.stringify(doc, null, 0) + '\n');
  const cnt = { ok: 0, town: 0, null: 0, ng: 0 };
  for (const q of pts) {
    const r = S.answer(sp(q), rd.ready);
    if (!r.ok) cnt.ng++;
    else if (r.town === null) cnt.null++;
    else cnt.town++;
  }
  console.log(JSON.stringify({ out: path.relative(REPO, out), n: pts.length, answers: cnt }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
