#!/usr/bin/env node
// ============================================================
// 在り表（kaku.json・J3b1c・2026-12-20）＝1000 単位（0.01 度）の 枡ごとに 点の 在る 県
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3b1c_v2_2026-12-19.md 要件1
//   形＝{v:1, srcs:{NN: ten の sha256 ×47}, cells:[[la1000, lo1000, [県…小さい順]]]（枡の 順）}
//   build-jusho-tile.js が 同じ 読みの 中で 使う（ten を 2回 読まない）。1本で 走らせる 時は 下の CLI
//   検算は 別の 読み手（scripts/jusho-tile-kensa.js）が ten から 作り直して 比べる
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

if (require.main === module) {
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

module.exports = { Kaku };
