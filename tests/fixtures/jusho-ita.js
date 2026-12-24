// 作り物の 住所の タイル（DKJT）を 作る＝jusho-tsunagu の 試験（j4b2・p2a）が 使う
const zlib = require('zlib');
const crypto = require('crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function varint(out, v) {
  do {
    let c = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) c |= 128;
    out.push(c);
  } while (v > 0);
}
const zz = (v) => (v >= 0 ? 2 * v : -2 * v - 1);
function makeTile(pref, towns, leaves, tenSha) {
  const blobs = [];
  const L = [];
  let off = 0;
  for (const pts of leaves) {
    const raw = [];
    let pa = 0;
    let po = 0;
    let i = 0;
    while (i < pts.length) {
      let j = i;
      while (j < pts.length && pts[j].ti === pts[i].ti) j++;
      varint(raw, pts[i].ti);
      varint(raw, j - i);
      for (let k = i; k < j; k++) {
        varint(raw, zz(pts[k].la - pa));
        varint(raw, zz(pts[k].lo - po));
        pa = pts[k].la;
        po = pts[k].lo;
      }
      i = j;
    }
    const z = zlib.deflateRawSync(Buffer.from(raw));
    const las = pts.map((p) => p.la);
    const los = pts.map((p) => p.lo);
    L.push([
      Math.min(...las),
      Math.max(...las),
      Math.min(...los),
      Math.max(...los),
      pts.length,
      off,
      z.length,
      sha(z),
    ]);
    blobs.push(z);
    off += z.length;
  }
  const h = Buffer.from(
    JSON.stringify({ v: 1, pref, src: { tenSha256: tenSha }, towns, leaves: L }),
    'utf8'
  );
  const head = Buffer.alloc(12);
  head.write('DKJT', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(h.length, 8);
  return new Uint8Array(Buffer.concat([head, h, ...blobs]));
}

module.exports = { makeTile };
