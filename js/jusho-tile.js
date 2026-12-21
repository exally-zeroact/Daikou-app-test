// ============================================================
// 県の 住所の 点の タイル（J3b1・2026-12-20）＝読む 側（端末と 検算が 同じ 物を 使う）
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3b1b_v2_2026-12-19.md 要件3・5、daikome_j3b1c_v2 要件1・2
//   ★J3b1 では どこからも 読まない（index.html・sw.js・data-registry に 載せない）＝客の 動きは 変わらない★（繋ぐのは J4）
//
// 形（v1）："DKJT" ＋ u32le 版=1 ＋ u32le 頭の 長さ ＋ 頭（JSON・UTF-8）＋ 葉の 塊
//   頭＝{v:1, pref, src:{tenSha256, jv, zips}, shutten, towns:[名], leaves:[[la0,la1,lo0,lo1,n,off,len,sha]]}
//   off＝葉の 塊の 始まり（頭の 直後＝0）からの 位置。la0..la1・lo0..lo1＝葉の 点の ぴったりの 範囲（両端 含む）
//   塊＝deflate-raw（町, la, lo の 順の 可変長）：(町の 番号, 数, 数×(zigzag dLa, zigzag dLo))…・差は 葉の 中で 0,0 から 続く
// 読めない 物は 全部 null（J4 は「無い」＝今の 本番の 道）
// ============================================================
/* global module, require */
(function (root, factory) {
  'use strict';
  let api;
  if (typeof module !== 'undefined' && module.exports) {
    api = factory(require('./jusho-kotae.js'));
    module.exports = api;
  } else {
    api = factory(root.JushoKotae);
    root.JushoTile = api;
  }
  api.__src = factory.toString(); // J3c-b1 RUN の 部品
})(typeof self !== 'undefined' ? self : this, function (J) {
  'use strict';

  if (!J || typeof J.kxOf !== 'function') throw new Error('jusho-tile: jusho-kotae.js が 無い');

  const R80 = 80;
  const K16 = 65536;
  const MAGIC = [0x44, 0x4b, 0x4a, 0x54]; // "DKJT"

  const isInt = Number.isInteger;

  function u32(b, p) {
    return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16)) + b[p + 3] * 16777216;
  }

  function utf8(bytes) {
    if (typeof TextDecoder !== 'undefined')
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return Buffer.from(bytes).toString('utf8');
  }

  // J4a（daikome_j4b1_v4 要件1）：先頭 12バイト → 頭の 終わり（12＋hl）。hl は 1MB まで・違えば null
  //   meta.hdr（jusho-ban の makeMeta）と 端末の Range GET が 同じ この 関数で 長さを 決める
  const HDR_MAX = 1048576;
  function hdrEnd(first12) {
    try {
      const b = first12 instanceof Uint8Array ? first12 : new Uint8Array(first12);
      if (b.length < 12) return null;
      for (let i = 0; i < 4; i++) if (b[i] !== MAGIC[i]) return null;
      if (u32(b, 4) !== 1) return null;
      const hl = u32(b, 8);
      if (!isInt(hl) || hl < 1 || hl > HDR_MAX) return null;
      return 12 + hl;
    } catch (e) {
      return null;
    }
  }

  // buf＝ファイル 全部か 先頭（頭まで 在れば よい）。返り＝頭（base＝塊の 始まりの 位置 を 足す）か null
  function parseHeader(buf) {
    try {
      const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      if (b.length < 12) return null;
      for (let i = 0; i < 4; i++) if (b[i] !== MAGIC[i]) return null;
      if (u32(b, 4) !== 1) return null;
      const hl = u32(b, 8);
      if (12 + hl > b.length) return null;
      const h = JSON.parse(utf8(b.subarray(12, 12 + hl)));
      if (!h || h.v !== 1 || !Array.isArray(h.towns) || !Array.isArray(h.leaves)) return null;
      for (const t of h.towns) if (typeof t !== 'string') return null;
      for (const L of h.leaves) {
        if (!Array.isArray(L) || L.length !== 8) return null;
        for (let k = 0; k < 7; k++) if (!isInt(L[k])) return null;
        if (typeof L[7] !== 'string') return null;
        if (L[0] > L[1] || L[2] > L[3] || L[4] < 1 || L[5] < 0 || L[6] < 1) return null;
      }
      h.base = 12 + hl;
      return h;
    } catch (e) {
      return null;
    }
  }

  // 葉 i の 塊（len バイト）→ {la, lo, t}（Int32Array）か null。inflateRaw(Uint8Array)→Uint8Array を 外から 渡す
  function decodeLeaf(hdr, i, bytes, inflateRaw) {
    try {
      if (!hdr || hdr.v !== 1 || !isInt(i) || i < 0 || i >= hdr.leaves.length) return null;
      const L = hdr.leaves[i];
      const [la0, la1, lo0, lo1, n] = L;
      const raw = inflateRaw(bytes);
      const b = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      let p = 0;
      const rv = () => {
        let v = 0;
        let m = 1;
        let c;
        do {
          if (p >= b.length) throw new Error('past end');
          c = b[p++];
          v += (c & 127) * m;
          m *= 128;
        } while (c & 128);
        return v;
      };
      const uz = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
      const la = new Int32Array(n);
      const lo = new Int32Array(n);
      const t = new Int32Array(n);
      let k = 0;
      let pa = 0;
      let po = 0;
      const nt = hdr.towns.length;
      while (p < b.length) {
        const ti = rv();
        const c = rv();
        if (ti >= nt || c === 0 || k + c > n) return null;
        for (let j = 0; j < c; j++) {
          pa += uz(rv());
          po += uz(rv());
          if (pa < la0 || pa > la1 || po < lo0 || po > lo1) return null;
          la[k] = pa;
          lo[k] = po;
          t[k] = ti;
          k++;
        }
      }
      if (k !== n) return null;
      return { la, lo, t };
    } catch (e) {
      return null;
    }
  }

  // J.decide の 箱（|dLa|≦80・|dLo|≦ceil(80×2^16÷kx)＝紙 b 要件5）の 範囲（整数）。kx が 無い（日本の 外）→ null
  //   decide の 篩（|dLo×kx|≦80×2^16）は floor で ぴったり＝ceil は 1 単位 広い 側（取りこぼさない 向き）
  function boxOf(q) {
    if (!q || !isInt(q.la) || !isInt(q.lo)) return null;
    const kx = J.kxOf(q.la);
    if (kx == null) return null;
    const d = Math.ceil((R80 * K16) / kx);
    return [q.la - R80, q.la + R80, q.lo - d, q.lo + d];
  }

  // 箱に 掛かる 葉の 番号（J4b1 要件2：箱で 引く leavesBox・leavesFor は その 包み）
  function leavesFor(hdr, q) {
    return leavesBox(hdr, boxOf(q));
  }
  function leavesBox(hdr, B) {
    if (!B || !hdr) return [];
    const out = [];
    for (let i = 0; i < hdr.leaves.length; i++) {
      const L = hdr.leaves[i];
      if (L[0] <= B[1] && L[1] >= B[0] && L[2] <= B[3] && L[3] >= B[2]) out.push(i);
    }
    return out;
  }

  // 葉 i の 置き場の 中の 位置 [始め, 長さ]（端末の Range GET）。読めない → null
  function leafRange(hdr, i) {
    if (!hdr || !isInt(i) || i < 0 || i >= hdr.leaves.length || !isInt(hdr.base)) return null;
    const L = hdr.leaves[i];
    return [hdr.base + L[5], L[6]];
  }

  // 在り表（kaku.json）→ 引きの 表。cells＝[[la1000, lo1000, [県…]]]
  function gridIndex(grid) {
    if (!grid || grid.v !== 1 || !Array.isArray(grid.cells)) return null;
    const m = new Map();
    for (const c of grid.cells) m.set(c[0] + ',' + c[1], c[2]);
    return { srcs: grid.srcs || {}, m };
  }

  // J4b1 要件2：kaku.json の バイトを JSON.parse せずに 読む（端末の 5MB を 文字の 木に しない）
  //   形は 作る 側（build-jusho-kaku）の 通り ぴったり：{"v":1,"srcs":{"NN":"64桁",…},"cells":[[a,o,["NN",…]],…]}
  //   違う 形・同じ 枡 2回・県の 組 65536 以上 → null。返り＝{srcs, m:{get('a,o')}}（gridIndex と 同じ 引き方）
  function giBytes(u8, hashFn) {
    try {
      const b = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
      const n = b.length;
      let p = 0;
      const lit = function (s) {
        for (let i = 0; i < s.length; i++) if (b[p + i] !== s.charCodeAt(i)) return false;
        p += s.length;
        return true;
      };
      const int = function () {
        const s0 = p;
        let neg = false;
        if (b[p] === 45) {
          neg = true;
          p++;
        }
        let v = 0;
        const d0 = p;
        while (p < n && b[p] >= 48 && b[p] <= 57) {
          v = v * 10 + (b[p] - 48);
          p++;
        }
        if (p === d0 || p - d0 > 9 || (b[d0] === 48 && p - d0 > 1)) {
          p = s0;
          return null;
        }
        return neg ? -v : v;
      };
      const str = function () {
        if (b[p] !== 34) return null;
        let s = '';
        p++;
        while (p < n && b[p] !== 34) {
          const c = b[p];
          if (c < 32 || c > 126 || c === 92) return null;
          s += String.fromCharCode(c);
          p++;
        }
        if (p >= n) return null;
        p++;
        return s;
      };
      if (!lit('{"v":1,"srcs":{')) return null;
      const srcs = {};
      if (b[p] !== 125)
        for (;;) {
          const k = str();
          if (k == null || !lit(':')) return null;
          const v = str();
          if (v == null || Object.prototype.hasOwnProperty.call(srcs, k)) return null;
          srcs[k] = v;
          if (b[p] === 44) {
            p++;
            continue;
          }
          break;
        }
      if (!lit('},"cells":[')) return null;
      // 12-22 紙B（reports/daikome_s1b_paperB_kaku_2026-12-22.md）：枡ごとに 字・配列を 作らない（端末の 山 +35〜42MB の 元）
      //   県の 並びは 字に せず バイトの 範囲で 組に 分ける（同じ 組＝バイトが 同じ 時だけ）。新しい 組の 時だけ 字を 作る
      //   枡は key*65536+組 を Float64 に 詰めて 数の 順に 並べる（2^47 未満＝正確）
      let cap = 0;
      for (let i = p; i + 1 < n; i++) if (b[i] === 93 && b[i + 1] === 93) cap++;
      const P = new Float64Array(cap);
      let np = 0;
      const combos = [];
      const cs = [];
      const ce = [];
      const byH = new Map();
      const H =
        typeof hashFn === 'function'
          ? hashFn
          : function (s, e) {
              let h = 0x811c9dc5;
              for (let i = s; i < e; i++) {
                h ^= b[i];
                h = Math.imul(h, 16777619);
              }
              return h >>> 0;
            };
      const skipStr = function () {
        if (b[p] !== 34) return false;
        p++;
        while (p < n && b[p] !== 34) {
          const c = b[p];
          if (c < 32 || c > 126 || c === 92) return false;
          p++;
        }
        if (p >= n) return false;
        p++;
        return true;
      };
      if (b[p] !== 93)
        for (;;) {
          if (!lit('[')) return null;
          const a = int();
          if (a == null || !lit(',')) return null;
          const o = int();
          if (o == null || !lit(',[')) return null;
          if (a < 0 || a > 32767 || o < 0 || o > 65535) return null;
          const s0 = p;
          if (b[p] !== 93)
            for (;;) {
              if (!skipStr()) return null;
              if (b[p] === 44) {
                p++;
                continue;
              }
              break;
            }
          const e0 = p;
          if (!lit(']]')) return null;
          const h = H(s0, e0);
          const L = byH.get(h);
          let ci = -1;
          if (L)
            for (const c of L) {
              if (ce[c] - cs[c] !== e0 - s0) continue;
              let eq = true;
              for (let i = 0; i < e0 - s0; i++)
                if (b[cs[c] + i] !== b[s0 + i]) {
                  eq = false;
                  break;
                }
              if (eq) {
                ci = c;
                break;
              }
            }
          if (ci < 0) {
            ci = combos.length;
            if (ci > 65535) return null;
            const q = p;
            p = s0;
            const ps = [];
            if (b[p] !== 93)
              for (;;) {
                ps.push(str());
                if (b[p] === 44) {
                  p++;
                  continue;
                }
                break;
              }
            p = q;
            combos.push(ps);
            cs.push(s0);
            ce.push(e0);
            if (L) L.push(ci);
            else byH.set(h, [ci]);
          }
          if (np >= cap) return null;
          P[np++] = (a * 65536 + o) * 65536 + ci;
          if (b[p] === 44) {
            p++;
            continue;
          }
          break;
        }
      if (!lit(']}') || p !== n) return null;
      const S = P.subarray(0, np);
      S.sort();
      const K = new Int32Array(np);
      const I = new Uint16Array(np);
      for (let i = 0; i < np; i++) {
        const v = S[i];
        const ci = v % 65536;
        K[i] = (v - ci) / 65536;
        I[i] = ci;
        if (i > 0 && K[i] === K[i - 1]) return null;
      }
      const get = function (key) {
        const m = /^(-?\d+),(-?\d+)$/.exec(String(key));
        if (!m) return void 0;
        const a = +m[1];
        const o = +m[2];
        if (a < 0 || a > 32767 || o < 0 || o > 65535) return void 0;
        const want = a * 65536 + o;
        let lo = 0;
        let hi = K.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (K[mid] === want) return combos[I[mid]];
          if (K[mid] < want) lo = mid + 1;
          else hi = mid - 1;
        }
        return void 0;
      };
      return {
        srcs: srcs,
        m: { get: get },
        size: K.length,
        combos: combos.length,
        bytes: K.byteLength + I.byteLength,
      };
    } catch (e) {
      return null;
    }
  }

  // 箱に 掛かる 枡の 県（小さい 順）。need(gi,q)＝needBox(gi, boxOf(q))
  function need(gi, q) {
    return needBox(gi, boxOf(q));
  }
  function needBox(gi, B) {
    if (!B || !gi) return [];
    const s = new Set();
    for (let a = Math.floor(B[0] / 1000); a <= Math.floor(B[1] / 1000); a++)
      for (let o = Math.floor(B[2] / 1000); o <= Math.floor(B[3] / 1000); o++) {
        const ps = gi.m.get(a + ',' + o);
        if (ps) for (const p of ps) s.add(p);
      }
    return [...s].sort();
  }

  // J3b1c 要件2：要る 県の タイルが 全部 在り、頭の tenSha256 が 在り表と 同じ 時だけ 使える
  function usable(gi, q, hdrs) {
    if (!gi) return false;
    for (const p of need(gi, q)) {
      const h = hdrs && hdrs[p];
      if (!h || !h.src || h.src.tenSha256 !== gi.srcs[p]) return false;
    }
    return true;
  }

  // 客に 見せる 字（紙 c 要件6）："M:" で 始まる→ "M:" を 外す／null（80m に 点が 無い）→ null＝今の 本番の 道
  function shown(t) {
    if (typeof t !== 'string') return null;
    return t.startsWith('M:') ? t.slice(2) : t;
  }

  return {
    v: 1,
    HDR_MAX,
    hdrEnd,
    parseHeader,
    decodeLeaf,
    boxOf,
    leavesFor,
    gridIndex,
    giBytes,
    needBox,
    leavesBox,
    leafRange,
    need,
    usable,
    shown,
  };
});
