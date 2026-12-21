// S1 STEP I：kaku.json（倉庫は 読むだけ）から 詰めた 形を 作り、読み手 2つ（分けた 形・詰めた 形）が JSON.parse と 全部の 枡で 同じかを 見る。違えば exit 1
//   使い方: node .github/s1/mkbin.mjs <meta dir | kaku.json> <出す file>
import fs from 'fs';
import crypto from 'crypto';
const [src, out] = process.argv.slice(2);
let u8;
if (src.endsWith('.json')) u8 = fs.readFileSync(src);
else {
  const ban = JSON.parse(fs.readFileSync(src + '/ban.json'));
  const sha = JSON.parse(fs.readFileSync(`${src}/sets/${ban.set}.json`)).files['kaku.json'];
  const r = await fetch('https://khawdrnvssdenumbiwfg.supabase.co/storage/v1/object/public/jusho/f/' + sha);
  u8 = Buffer.from(await r.arrayBuffer());
  if (crypto.createHash('sha256').update(u8).digest('hex') !== sha) throw new Error('kaku sha');
}
u8 = new Uint8Array(u8);
const code = fs.readFileSync(new URL('./bun.js', import.meta.url), 'utf8');
const { bunRead, binRead } = new Function(code + '\n;return{bunRead:bunRead,binRead:binRead}')();
const J = JSON.parse(Buffer.from(u8).toString());
const combos = [], by = new Map(), n = J.cells.length;
const K = new Int32Array(n), I = new Uint16Array(n);
J.cells.forEach((c, i) => {
  const s = c[2].join();
  if (!by.has(s)) { by.set(s, combos.length); combos.push(c[2]); }
  K[i] = c[0] * 65536 + c[1]; I[i] = by.get(s);
});
let h = JSON.stringify({ srcs: J.srcs, combos });
while (Buffer.byteLength(h) % 4) h += ' ';
const head = Buffer.alloc(12); head.write('DKK1'); head.writeUInt32LE(Buffer.byteLength(h), 4); head.writeUInt32LE(n, 8);
const bin = Buffer.concat([head, Buffer.from(h), Buffer.from(K.buffer), Buffer.from(I.buffer)]);
fs.writeFileSync(out, bin);
let ng = 0;
for (const [nm, g] of [['bun', bunRead(u8)], ['bin', binRead(new Uint8Array(bin))]]) {
  let bad = !g || g.size !== n || JSON.stringify(g.srcs) !== JSON.stringify(J.srcs) ? 1 : 0;
  if (g) for (const c of J.cells) if ((g.m.get(c[0] + ',' + c[1]) || []).join() !== c[2].join()) bad++;
  if (g && g.m.get('0,0') !== undefined) bad++;
  console.log(nm, 'cells', n, 'diff', bad); ng += bad;
}
const E = (s) => new TextEncoder().encode('{"v":1,"srcs":{},"cells":[' + s + ']}');
for (const [s, want] of [['', 0], ['[1,2,["01"]]', 1], ['[1,2,["01"]],[1,2,["01"]]', null], ['[1,3,["01"]],[1,2,["01"]]', null], ['[0,65535,["01"]],[1,0,["02","03"]]', 2], ['[1,2,["01"]', null], ['[1,2,[]]', 1]]) {
  const g = bunRead(E(s)); const v = g && g.size;
  if (v !== want) { ng++; console.log('NG', s, v, want); }
}
const sw = new Uint8Array(bin); const o = 12 + Buffer.byteLength(h); sw.copyWithin(o + 4, o, o + 4);
if (binRead(sw) !== null || binRead(new Uint8Array(bin).slice(0, -2)) !== null) { ng++; console.log('NG bin broken accepted'); }
console.log('bin bytes', bin.length, 'json bytes', u8.length, 'ng', ng);
process.exit(ng ? 1 : 0);
