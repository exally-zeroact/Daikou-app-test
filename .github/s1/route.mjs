// S1a v6 §3 C1＋C5：道を 先に 組み、葉の 外が 0・新しい葉の バイトが 1.1×S.CAP を 超えるかを node で 数える（倉庫は 読むだけ）
//   使い方: node .github/s1/route.mjs <set16> <出す dir> [ticks=1800]  → route.json（点・新葉の tick・バイト）／exit 1＝赤
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const TL = require('../../js/jusho-tile.js');
const BASE = 'https://khawdrnvssdenumbiwfg.supabase.co/storage/v1/object/public/jusho/';
const CAP_S = 8 * 1024 * 1024, WIN_LA = 1348, MOVE_M = 500; // C5 は 記憶側の S.CAP（jusho-sochi.js:41）。CAP_F 40MB は 一晩で 届かない（全国 223MB・葉 平均 36KB）＝v6 §5 の 2晩目へ
const [set, out, tk] = process.argv.slice(2);
const TICKS = +(tk || 1800);
if (!/^[0-9a-f]{16}$/.test(set || '') || !out) { console.error('使い方: route.mjs <set16> <dir> [ticks]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
async function get(u, h) { const r = await fetch(u, { headers: h || {} }); if (!r.ok) throw new Error(u + ' ' + r.status); return Buffer.from(await r.arrayBuffer()); }
const meta = JSON.parse(await get(BASE + 'sets/' + set + '.json'));
const gi = TL.gridIndex(JSON.parse(await get(BASE + 'f/' + meta.files['kaku.json'])));
const hdrs = {};
async function hdr(p) {
  if (hdrs[p] !== undefined) return hdrs[p];
  const sha = meta.files['tile-' + p + '.dkjt'];
  if (!sha) return (hdrs[p] = null);
  const h12 = await get(BASE + 'f/' + sha, { Range: 'bytes=0-11' });
  const len = TL.hdrEnd(new Uint8Array(h12.buffer, h12.byteOffset, 12));
  const b = await get(BASE + 'f/' + sha, { Range: `bytes=0-${len - 1}` });
  return (hdrs[p] = { h: TL.parseHeader(b), len, sha });
}
function winBox(q) { const c = Math.cos(((q.la / 1e5) * Math.PI) / 180); const d = Math.ceil(WIN_LA / Math.max(c, 0.1)); return [q.la - WIN_LA, q.la + WIN_LA, q.lo - d, q.lo + d]; }
// 道：札幌の 中心 → 札幌 と 東京 の 蛇行（列の 間 = 窓の 幅 3km）→ 先頭へ 戻って 行き来（再訪）
function snake(la0, la1, lo0, lo1, stepM) {
  const pts = []; const dLa = 2696 / 1e5; let row = 0;
  for (let la = la0; la <= la1; la += dLa, row++) {
    const k = Math.cos((la * Math.PI) / 180) * 111320, n = Math.ceil(((lo1 - lo0) * k) / stepM);
    for (let i = 0; i <= n; i++) { const f = row % 2 ? 1 - i / n : i / n; pts.push([la, lo0 + (lo1 - lo0) * f]); }
  }
  return pts;
}
const STEP = +(process.env.S1_STEP || 400);
let path = [...snake(43.00, 43.12, 141.25, 141.45, STEP), ...snake(35.65, 35.78, 139.60, 139.80, STEP), ...snake(34.62, 34.75, 135.45, 135.58, STEP), ...snake(35.10, 35.22, 136.85, 137.00, STEP), ...snake(33.55, 33.65, 130.35, 130.45, STEP), ...snake(38.22, 38.30, 140.82, 140.92, STEP)];
const fwd = path.length;
while (path.length < TICKS) path = path.concat(path.slice(0, fwd).reverse()).concat(path.slice(0, fwd));
path = path.slice(0, TICKS);
const seen = new Set(), newLeaf = []; let bytes = 0, outside = 0, capTick = -1, last = null;
for (let t = 0; t < path.length; t++) {
  const [lat, lng] = path[t]; const q = { la: Math.round(lat * 1e5), lo: Math.round(lng * 1e5) };
  const B = winBox(q); const ps = TL.needBox(gi, B);
  if (!ps.length) { outside++; continue; }
  if (last && Math.hypot((q.la - last.la) * 1.1132, (q.lo - last.lo) * 1.1132 * Math.cos(lat * Math.PI / 180)) < MOVE_M) continue;
  last = q;
  for (const p of ps) {
    const H = await hdr(p); if (!H || !H.h) { outside++; continue; }
    if (!seen.has(p)) { seen.add(p); bytes += H.len; }
    for (const li of TL.leavesBox(H.h, B)) {
      const k = p + ':' + li; if (seen.has(k)) continue; seen.add(k);
      const rg = TL.leafRange(H.h, li); bytes += rg[1]; newLeaf.push({ t, k, b: rg[1], key: 'https://jusho.cache/' + H.sha + '/' + rg[0] + '-' + rg[1] });
    }
  }
  if (capTick < 0 && bytes >= CAP_S) capTick = t;
}
const ok = outside === 0 && bytes > 1.1 * CAP_S && capTick >= 0 && capTick < TICKS - 300;
const res = { set, ticks: TICKS, step_m: STEP, fwd, outside, new_leaves: newLeaf.length, bytes_mb: +(bytes / 1048576).toFixed(1), cap_tick: capTick, ok };
fs.writeFileSync(out + '/route.json', JSON.stringify({ ...res, path, newLeaf }));
console.log(JSON.stringify(res));
process.exit(ok ? 0 : 1);
