#!/usr/bin/env node
// ============================================================
// 在り表（kaku.json・J3b1c・2026-12-20）＝1000 単位（0.01 度）の 枡ごとに 点の 在る 県
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3b1c_v2_2026-12-19.md 要件1
//   形＝{v:1, srcs:{NN: ten の sha256 ×47}, cells:[[la1000, lo1000, [県…小さい順]]]（枡の 順）}
//   build-jusho-tile.js が 同じ 読みの 中で 使う（ten を 2回 読まない）。1本で 走らせる 時は 下の CLI
//   検算は 別の 読み手（scripts/jusho-tile-kensa.js）が ten から 作り直して 比べる
// packKaku（S1b v5A・2026-12-22・紙 daikome_s1b_v5A_app）＝kaku.json の 中身 → 端末が 読む 詰めた 形 kaku.bin（DKK1・全部 LE）
//   'DKK1' | 頭の 長さ u32 | 枡の 数 n u32 | 頭 JSON {srcs,combos}（4の 倍数まで 空白）| K int32×n＝la1000*65536+lo1000（小さい 順）| I uint16×n＝県の 組の 番号
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Kaku {
  constructor() {
    this.m = new Map(); // la1000*100000+lo1000（lo1000 は 約 12,200〜15,400） → Set(県)
  }
  add(P, pts) {
    for (const a of pts) {
      const k = Math.floor(a[0] / 1000) * 100000 + Math.floor(a[1] / 1000);
      let s = this.m.get(k);
      if (!s) this.m.set(k, (s = new Set()));
      s.add(P);
    }
  }
  toJSON(srcs) {
    const keys = [...this.m.keys()].sort((x, y) => x - y);
    const cells = keys.map((k) => [Math.floor(k / 100000), k % 100000, [...this.m.get(k)].sort()]);
    const s = {};
    for (const P of Object.keys(srcs).sort()) s[P] = srcs[P];
    return { v: 1, srcs: s, cells };
  }
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function packKaku(obj) {
  if (!isObj(obj) || obj.v !== 1 || !Array.isArray(obj.cells)) throw new Error('kaku: 形が 違う');
  if (!isObj(obj.srcs) || Object.values(obj.srcs).some((v) => typeof v !== 'string'))
    throw new Error('kaku: srcs が 字→字 で ない');
  const n = obj.cells.length;
  const kb = Buffer.alloc(n * 4);
  const ib = Buffer.alloc(n * 2);
  const combos = [];
  const by = new Map();
  let prev = -1;
  obj.cells.forEach((c, i) => {
    const [a, o, ps] = Array.isArray(c) ? c : [];
    if (!Number.isInteger(a) || !Number.isInteger(o) || a < 0 || o < 0 || a > 32767 || o > 65535)
      throw new Error(`kaku: 枡 ${i} の 番号が 範囲の 外`);
    const k = a * 65536 + o;
    if (k <= prev) throw new Error(`kaku: 枡 ${i} が 順で ない／2回`);
    prev = k;
    if (
      !Array.isArray(ps) ||
      !ps.length ||
      ps.some((p) => typeof p !== 'string' || !/^\d\d$/.test(p))
    )
      throw new Error(`kaku: 枡 ${i} の 県が 2桁で ない／空`);
    const s = ps.join();
    if (!by.has(s)) {
      if (combos.length > 65535) throw new Error('kaku: 県の 組が 65536 を 越える');
      by.set(s, combos.length);
      combos.push(ps);
    }
    kb.writeInt32LE(k, i * 4);
    ib.writeUInt16LE(by.get(s), i * 2);
  });
  let h = Buffer.from(JSON.stringify({ srcs: obj.srcs, combos }), 'utf8');
  h = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, ' ')]);
  const head = Buffer.alloc(12);
  head.write('DKK1', 0, 'latin1');
  head.writeUInt32LE(h.length, 4);
  head.writeUInt32LE(n, 8);
  return Buffer.concat([head, h, kb, ib]);
}

function packCli(a) {
  const inF = a[a.indexOf('--pack') + 1];
  const out = a[a.indexOf('--out') + 1];
  if (!inF || a.indexOf('--out') < 0 || !out || fs.existsSync(out)) {
    console.error('✗ 使い方: --pack IN --out OUT（OUT は 無い 事）');
    process.exit(3);
  }
  const b = packKaku(JSON.parse(fs.readFileSync(inF, 'utf8')));
  fs.writeFileSync(out, b);
  console.log(`${b.length}B ${crypto.createHash('sha256').update(b).digest('hex')}`);
}

if (require.main === module && process.argv.includes('--pack')) {
  packCli(process.argv.slice(2));
} else if (require.main === module) {
  const a = process.argv.slice(2);
  const src = a[a.indexOf('--src') + 1];
  const out = a[a.indexOf('--out') + 1];
  if (a.indexOf('--src') < 0 || a.indexOf('--out') < 0 || fs.existsSync(out)) {
    console.error('✗ 使い方: --src DIR --out F（F は 無い 事）');
    process.exit(3);
  }
  const K = new Kaku();
  const srcs = {};
  for (let p = 1; p <= 47; p++) {
    const P = String(p).padStart(2, '0');
    const buf = fs.readFileSync(path.join(src, `ten-${P}.json`));
    srcs[P] = crypto.createHash('sha256').update(buf).digest('hex');
    K.add(P, JSON.parse(buf.toString('utf8')).pts);
  }
  fs.writeFileSync(out, JSON.stringify(K.toJSON(srcs)));
}

module.exports = { Kaku, packKaku };
