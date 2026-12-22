// ============================================================
// 端末の io（J3c-b1・2026-12-20）＝jusho-sochi.js の prepare に 渡す {inflate, sha256}
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11a_2026-12-20.md 要件3
//   inflate(u8)→Promise<u8>：raw deflate（RFC1951）を 自前で 1回で ほどく（2026-12-22・紙＝daikome_s1_L2_v1）
//     ★DecompressionStream に 戻すな★＝iOS の Safari で 1回ごとに メモリが 残る（2000回で +67〜90MB・測った）
//     壊れた 塊（途中で 切れ・余り・壊れた 表・手前過ぎる 参照・RAW_MAX 越え）は Promise を 断る
//   sha256(u8)→Promise<16進>：crypto.subtle.digest
//   ほどけない・API が 無い → Promise を 断る → prepare は ok:false（'inflate'／'throw'）＝今の 本番の 道
//   ★J3c-b1 では どこからも 読まない（index.html・sw.js に 載せない）★
// ============================================================
/* global module */
(function (root, factory) {
  'use strict';
  let api;
  if (typeof module !== 'undefined' && module.exports) {
    api = factory();
    module.exports = api;
  } else {
    api = factory();
    root.JushoIo = api;
  }
  api.__src = factory.toString();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RAW_MAX = 1048576; // ほどいた 後の 上限（本物の 葉の 最大は 143384）
  // 長さの 元と 足す ビット（257〜285）・距離の 元と 足す ビット（0〜29）・長さの 表の 並び（RFC1951 3.2.5・3.2.7）
  const LEN_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
    163, 195, 227, 258,
  ];
  const LEN_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
  ];
  const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
    3073, 4097, 6145, 8193, 12289, 16385, 24577,
  ];
  const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
    13,
  ];
  const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  let scratch = null; // 使い回す 作業の 場（ほどきは 途中で 譲らない＝2つが 重ならない）
  let fixedLit = null;
  let fixedDist = null;

  function bad(why) {
    return new Error('jusho-io: ほどけない ' + why);
  }

  // 符号の 長さ lens[from..from+n) → 引く 表。表の 1つ＝記号<<4 | 長さ（0＝無い 符号）
  //   one＝true：符号が 1つ（長さ 1）か 0個 だけなら 埋まり切らなくても 良い（zlib と 同じ）
  function table(lens, from, n, one) {
    const count = new Uint16Array(16);
    let max = 0;
    for (let i = 0; i < n; i++) {
      const l = lens[from + i];
      count[l]++;
      if (l > max) max = l;
    }
    count[0] = 0;
    let left = 1;
    for (let i = 1; i < 16; i++) {
      left = left * 2 - count[i];
      if (left < 0) throw bad('over');
    }
    if (left > 0 && !(one && max <= 1)) throw bad('incomplete');
    if (max === 0) return { t: new Uint16Array(2), bits: 1 };
    const next = new Uint16Array(17);
    for (let i = 1; i < 16; i++) next[i + 1] = (next[i] + count[i]) << 1;
    const t = new Uint16Array(1 << max);
    for (let s = 0; s < n; s++) {
      const l = lens[from + s];
      if (l === 0) continue;
      let code = next[l]++;
      let r = 0;
      for (let i = 0; i < l; i++) {
        r = (r << 1) | (code & 1);
        code >>= 1;
      }
      for (; r < t.length; r += 1 << l) t[r] = (s << 4) | l;
    }
    return { t: t, bits: max };
  }

  function inflateSync(u) {
    const N = u.length;
    let out = scratch || (scratch = new Uint8Array(262144));
    let op = 0;
    let ip = 0;
    let hold = 0;
    let have = 0;

    function bits(n) {
      if (n === 0) return 0;
      while (have < n) {
        if (ip >= N) throw bad('short');
        hold |= u[ip++] << have;
        have += 8;
      }
      const v = hold & ((1 << n) - 1);
      hold >>>= n;
      have -= n;
      return v;
    }
    function sym(T) {
      while (have < T.bits && ip < N) {
        hold |= u[ip++] << have;
        have += 8;
      }
      const e = T.t[hold & (T.t.length - 1)];
      const l = e & 15;
      if (l === 0 || l > have) throw bad('code');
      hold >>>= l;
      have -= l;
      return e >> 4;
    }
    function room(n) {
      if (op + n > RAW_MAX) throw bad('max');
      if (op + n <= out.length) return;
      const q = new Uint8Array(Math.min(RAW_MAX, Math.max(out.length * 2, op + n)));
      q.set(out.subarray(0, op));
      out = scratch = q;
    }

    let last = 0;
    do {
      last = bits(1);
      const type = bits(2);
      if (type === 3) throw bad('type');
      if (type === 0) {
        const drop = have & 7;
        hold >>>= drop;
        have -= drop;
        const n = bits(16);
        if ((n ^ bits(16)) !== 65535) throw bad('stored');
        room(n);
        let k = n;
        for (; k > 0 && have > 0; k--) out[op++] = bits(8);
        if (ip + k > N) throw bad('short');
        out.set(u.subarray(ip, ip + k), op);
        op += k;
        ip += k;
        continue;
      }
      let L;
      let D;
      if (type === 1) {
        if (!fixedLit) {
          const f = new Uint8Array(288);
          f.fill(8, 0, 144);
          f.fill(9, 144, 256);
          f.fill(7, 256, 280);
          f.fill(8, 280);
          fixedLit = table(f, 0, 288, false);
          fixedDist = table(new Uint8Array(32).fill(5), 0, 32, false);
        }
        L = fixedLit;
        D = fixedDist;
      } else {
        const nl = bits(5) + 257;
        const nd = bits(5) + 1;
        const nc = bits(4) + 4;
        if (nl > 286 || nd > 30) throw bad('count');
        const cl = new Uint8Array(19);
        for (let i = 0; i < nc; i++) cl[CL_ORDER[i]] = bits(3);
        const C = table(cl, 0, 19, false);
        const lens = new Uint8Array(nl + nd);
        for (let i = 0; i < nl + nd; ) {
          const s = sym(C);
          if (s < 16) {
            lens[i++] = s;
            continue;
          }
          if (s === 16 && i === 0) throw bad('repeat');
          const v = s === 16 ? lens[i - 1] : 0;
          let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
          if (i + r > nl + nd) throw bad('repeat');
          while (r-- > 0) lens[i++] = v;
        }
        if (lens[256] === 0) throw bad('end');
        L = table(lens, 0, nl, true);
        D = table(lens, nl, nd, true);
      }
      for (;;) {
        const s = sym(L);
        if (s < 256) {
          if (op >= out.length) room(1);
          out[op++] = s;
          continue;
        }
        if (s === 256) break;
        if (s > 285) throw bad('length');
        const n = LEN_BASE[s - 257] + bits(LEN_EXTRA[s - 257]);
        const ds = sym(D);
        if (ds > 29) throw bad('distance');
        const d = DIST_BASE[ds] + bits(DIST_EXTRA[ds]);
        if (d > op) throw bad('distance');
        room(n);
        for (const e = op + n; op < e; op++) out[op] = out[op - d];
      }
    } while (!last);
    if (ip - (have >> 3) !== N) throw bad('left');
    return out.slice(0, op); // 自分だけの ちょうどの 大きさ（作業の 場は 渡さない）
  }

  function inflate(u8) {
    try {
      return Promise.resolve(inflateSync(u8));
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function sha256(u8) {
    try {
      if (typeof crypto === 'undefined' || !crypto.subtle)
        return Promise.reject(new Error('jusho-io: crypto.subtle が 無い'));
      return crypto.subtle.digest('SHA-256', u8).then(function (b) {
        const a = new Uint8Array(b);
        let s = '';
        for (let i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
        return s;
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  return { v: 1, inflate: inflate, sha256: sha256 };
});
