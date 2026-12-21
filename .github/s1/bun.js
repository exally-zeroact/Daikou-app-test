// S1 STEP I の 試し（見るだけ・アプリの ファイルでは ない）：枡の 読みを 小さい 関数に 分けた 形。決まりは kaku-asc と 同じ（順に 並んで いない・同じ 枡 → null）
function bunInt(b, p, st, at) {
  var v = 0,
    d = p,
    c = b[p];
  while (c >= 48 && c <= 57) {
    v = v * 10 + c - 48;
    c = b[++p];
  }
  if (p === d || p - d > 9 || (b[d] === 48 && p - d > 1)) return -1;
  st[at] = v;
  return p;
}
function bunStrs(b, p) {
  if (b[p] === 93) return p;
  for (;;) {
    if (b[p++] !== 34) return -1;
    var c = b[p];
    while (c !== 34) {
      if (!(c >= 32 && c <= 126) || c === 92) return -1;
      c = b[++p];
    }
    if (b[++p] !== 44) return p;
    p++;
  }
}
function bunCell(b, p, st) {
  if (b[p] !== 91 || (p = bunInt(b, p + 1, st, 0)) < 0 || b[p] !== 44) return -1;
  if ((p = bunInt(b, p + 1, st, 1)) < 0 || b[p] !== 44 || b[p + 1] !== 91) return -1;
  st[2] = p += 2;
  if ((p = bunStrs(b, p)) < 0 || b[p] !== 93 || b[p + 1] !== 93) return -1;
  st[3] = p;
  return p + 2;
}
function bunHash(b, s, e) {
  var h = 0x811c9dc5;
  for (var i = s; i < e; i++) h = Math.imul(h ^ b[i], 16777619);
  return h >>> 0;
}
function bunSame(b, x, s, n) {
  for (var i = 0; i < n; i++) if (b[x + i] !== b[s + i]) return false;
  return true;
}
function bunCombo(b, s, e, T) {
  var h = bunHash(b, s, e),
    L = T.by.get(h);
  if (L)
    for (var i = 0; i < L.length; i++) {
      var c = L[i];
      if (T.ce[c] - T.cs[c] === e - s && bunSame(b, T.cs[c], s, e - s)) return c;
    }
  var ci = T.combos.length;
  if (ci > 65535) return -1;
  T.combos.push(JSON.parse('[' + String.fromCharCode.apply(null, b.subarray(s, e)) + ']'));
  T.cs.push(s);
  T.ce.push(e);
  if (L) L.push(ci);
  else T.by.set(h, [ci]);
  return ci;
}
function bunCount(b, p) {
  var c = 0;
  for (var i = p; i + 1 < b.length; i++) if (b[i] === 93 && b[i + 1] === 93) c++;
  return c;
}
function bunPut(b, st, K, I, np, T) {
  var k = st[0] * 65536 + st[1],
    ci;
  if (st[0] > 32767 || st[1] > 65535 || np >= K.length || (np > 0 && k <= K[np - 1])) return false;
  if ((ci = bunCombo(b, st[2], st[3], T)) < 0) return false;
  K[np] = k;
  I[np] = ci;
  return true;
}
function kakuOut(srcs, K, I, np, combos) {
  return {
    srcs: srcs,
    size: np,
    bytes: np * 6,
    combos: combos.length,
    m: {
      get: function (key) {
        var q = /^(\d+),(\d+)$/.exec(String(key));
        if (!q || +q[1] > 32767 || +q[2] > 65535) return void 0;
        var w = +q[1] * 65536 + +q[2],
          lo = 0,
          hi = np - 1;
        while (lo <= hi) {
          var m = (lo + hi) >> 1;
          if (K[m] === w) return combos[I[m]];
          if (K[m] < w) lo = m + 1;
          else hi = m - 1;
        }
        return void 0;
      },
    },
  };
}
function bunRead(b) {
  var i = 0,
    mark = '},"cells":[',
    head;
  while (i < 65536 && !(b[i] === 125 && b[i + 1] === 44)) i++; // srcs の 終わり
  head = String.fromCharCode.apply(null, b.subarray(0, i + mark.length));
  if (head.slice(0, 15) !== '{"v":1,"srcs":{' || head.slice(-mark.length) !== mark) return null;
  var srcs = JSON.parse(head + ']}').srcs,
    p = i + mark.length,
    cap = bunCount(b, p);
  var K = new Int32Array(cap),
    I = new Uint16Array(cap),
    st = new Int32Array(4),
    np = 0;
  var T = { by: new Map(), cs: [], ce: [], combos: [] };
  if (b[p] !== 93)
    for (;;) {
      if ((p = bunCell(b, p, st)) < 0 || !bunPut(b, st, K, I, np, T)) return null;
      np++;
      if (b[p] !== 44) break;
      p++;
    }
  return b[p] === 93 && b[p + 1] === 125 && p + 2 === b.length
    ? kakuOut(srcs, K, I, np, T.combos)
    : null;
}
// 詰めた 形：'DKK1' | 頭の 長さ u32 | 枡の 数 u32 | 頭 JSON {srcs,combos}（4 の 倍数まで 空白）| K int32×n | I uint16×n（どれも LE）
function binOrder(K, I, n, nc) {
  for (var i = 0; i < n; i++)
    if (I[i] >= nc || K[i] < 0 || (i > 0 && K[i] <= K[i - 1])) return false;
  return true;
}
function binRead(b) {
  if (b.byteOffset % 4 || b.length < 12 || b[0] !== 68 || b[1] !== 75 || b[2] !== 75 || b[3] !== 49)
    return null;
  var w = new DataView(b.buffer, b.byteOffset, 12),
    h = w.getUint32(4, true),
    n = w.getUint32(8, true);
  if (h % 4 || 12 + h + n * 6 !== b.length) return null;
  var j = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + h)));
  var K = new Int32Array(b.buffer, b.byteOffset + 12 + h, n),
    I = new Uint16Array(b.buffer, b.byteOffset + 12 + h + n * 4, n);
  return binOrder(K, I, n, j.combos.length) ? kakuOut(j.srcs, K, I, n, j.combos) : null;
}
