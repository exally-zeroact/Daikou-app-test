// ============================================================
// ten-NN.json の 別の 読み手（J3b1・2026-12-20）＝検算（jusho-tile-kensa.js・jusho-g1-kensa.js）だけが 使う
//   ★build（build-jusho-tile.js＝JSON.parse）の 読みを 使わない★ 点は 字を 1字ずつ 見て 型の 配列に 入れる（1,500 万点でも 軽い）
//   ten の 形＝{v, pref, mon, towns:[名], pts:[[la,lo,t(,[組の 町…])]…]}（pts が 最後の 鍵）
//   返り＝{v, pref, mon, towns, n, la, lo, t（Int32Array）, kumi:[[点の 番号, [町の 番号…]]], sha256}。読めない→ throw（code 3）
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function bad(msg) {
  const e = new Error(msg);
  e.code = 3;
  return e;
}

function readTenFile(f) {
  if (!fs.existsSync(f)) throw bad(`ten が 無い: ${f}`);
  const b = fs.readFileSync(f);
  const sha256 = crypto.createHash('sha256').update(b).digest('hex');
  const key = Buffer.from('"pts":', 'latin1');
  const at = b.lastIndexOf(key); // pts の 中は 数と 括弧だけ＝最後の "pts": が 鍵
  if (at < 0) throw bad(`ten に pts が 無い: ${f}`);
  let head;
  try {
    let e = at - 1;
    while (e > 0 && (b[e] === 0x20 || b[e] === 0x0a || b[e] === 0x0d || b[e] === 0x09)) e--;
    if (b[e] !== 0x2c) throw new Error('pts の 前が , で ない');
    head = JSON.parse(b.subarray(0, e).toString('utf8') + '}');
  } catch (err) {
    throw bad(`ten の 頭が 読めない: ${f}`);
  }
  const nt = Array.isArray(head.towns) ? head.towns.length : -1;
  if (nt < 0) throw bad(`ten に towns が 無い: ${f}`);
  // 点を 数えて から 入れる（2回 舐める・1回目は 数だけ）
  const p = at + key.length;
  const scan = (fill) => {
    let i = p;
    const ws = () => {
      while (i < b.length && (b[i] === 0x20 || b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x09))
        i++;
    };
    const num = () => {
      ws();
      let neg = false;
      if (b[i] === 0x2d) {
        neg = true;
        i++;
      }
      const s = i;
      let v = 0;
      while (i < b.length && b[i] >= 0x30 && b[i] <= 0x39) v = v * 10 + (b[i++] - 0x30);
      if (i === s || i - s > 10) throw bad(`ten の 数が 読めない: ${f} @${s}`);
      return neg ? -v : v;
    };
    const ch = (c) => {
      ws();
      if (b[i] !== c) throw bad(`ten の 形が 違う: ${f} @${i}`);
      i++;
    };
    ch(0x5b);
    let n = 0;
    ws();
    if (b[i] === 0x5d) i++;
    else
      for (;;) {
        ch(0x5b);
        const la = num();
        ch(0x2c);
        const lo = num();
        ch(0x2c);
        const t = num();
        if (t < 0 || t >= nt) throw bad(`ten の 町の 番号が 範囲外: ${f}`);
        ws();
        let ku = null;
        if (b[i] === 0x2c) {
          i++;
          ch(0x5b);
          ku = [];
          ws();
          if (b[i] !== 0x5d)
            for (;;) {
              const k = num();
              if (k < 0 || k >= nt) throw bad(`ten の 組の 番号が 範囲外: ${f}`);
              ku.push(k);
              ws();
              if (b[i] === 0x2c) {
                i++;
                continue;
              }
              break;
            }
          ch(0x5d);
        }
        ch(0x5d);
        if (fill) fill(n, la, lo, t, ku);
        n++;
        ws();
        if (b[i] === 0x2c) {
          i++;
          continue;
        }
        ch(0x5d);
        break;
      }
    ch(0x7d);
    ws();
    if (i !== b.length) throw bad(`ten の 終わりの 後に 字が 在る: ${f}`);
    return n;
  };
  const n = scan(null);
  const la = new Int32Array(n);
  const lo = new Int32Array(n);
  const t = new Int32Array(n);
  const kumi = [];
  scan((k, a, o, tt, ku) => {
    la[k] = a;
    lo[k] = o;
    t[k] = tt;
    if (ku && ku.length) kumi.push([k, ku]);
  });
  return {
    v: head.v,
    pref: head.pref,
    mon: head.mon,
    towns: head.towns,
    n,
    la,
    lo,
    t,
    kumi,
    sha256,
  };
}

function readTen(src, P) {
  return readTenFile(path.join(src, `ten-${P}.json`));
}

module.exports = { readTen, readTenFile };
