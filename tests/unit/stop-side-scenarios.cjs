// ★RSLOG-B 試験 g の 20本の 道（止め7）★ 2026-12-17
//   押した 時の 町名（_addrAtPress）が RSLOG-B の 前後で 1字も 変わらない事を 見る 道。
//   正解は 6c2662280 の js/business.js（RSLOG-B を 入れる 前）で 固めた tests/fixtures/stop-side-addr-20.json。
//   道＝今治の 例の 家（境の 道）の 周りで、来る 向き 8つ × 止まる 所・止まり方・道に 合わせた 点の 違い。
'use strict';
const M = 111320;
const K = Math.cos((34 * Math.PI) / 180);
const C0 = { lat: 34.008427, lng: 133.03714 };
const off = (p, n, e) => ({ lat: p.lat + n / M, lng: p.lng + e / (M * K) });

// 1本＝{ name, pts:[{dt, n, e, acc, syn}], snap:{n,e}|null, snapAge, press, at:{n,e} }
//   n・e は C0 からの 北・東 の m。dt は 前の 点からの 秒。
function approach(deg, stopAt, opts) {
  const o = opts || {};
  const pts = [];
  const r = (deg * Math.PI) / 180;
  for (let i = 5; i >= 1; i--) pts.push({ dt: 1, n: stopAt.n + Math.cos(r) * i * 10, e: stopAt.e + Math.sin(r) * i * 10, acc: 5 });
  for (let i = 0; i < (o.stopN == null ? 8 : o.stopN); i++) {
    const j = ((i % 3) - 1) * 0.3;
    pts.push({ dt: i === 0 && o.gap ? o.gap : 1, n: stopAt.n + j, e: stopAt.e, acc: o.acc == null ? 5 : o.acc, syn: !!o.syn });
  }
  return pts;
}
const S = [];
const spots = [{ n: 0, e: 0 }, { n: 12, e: 0 }, { n: -12, e: 0 }, { n: 0, e: 14 }, { n: 0, e: -14 }];
for (let k = 0; k < 8; k++) {
  const deg = k * 45;
  const at = spots[k % spots.length];
  S.push({ name: `向き${deg}・所${k % spots.length}`, pts: approach(deg, at), snap: { n: at.n + 6, e: at.e - 3 }, snapAge: 0, press: ['start', 'way', 'end'][k % 3], at });
}
S.push({ name: '止まり 2点＝点が 足りない', pts: approach(90, spots[0], { stopN: 2 }), snap: { n: 5, e: 0 }, snapAge: 0, press: 'start', at: spots[0] });
S.push({ name: '精度 50m', pts: approach(90, spots[1], { acc: 50 }), snap: { n: 18, e: 0 }, snapAge: 0, press: 'way', at: spots[1] });
S.push({ name: '合成点だけ', pts: approach(180, spots[2], { syn: true }), snap: { n: -6, e: 0 }, snapAge: 0, press: 'end', at: spots[2] });
S.push({ name: '止まる 前に 30秒 穴', pts: approach(270, spots[3], { gap: 30 }), snap: { n: 0, e: 20 }, snapAge: 0, press: 'start', at: spots[3] });
S.push({ name: '道に 合わせた 点が 無い', pts: approach(0, spots[4]), snap: null, snapAge: 0, press: 'way', at: spots[4] });
S.push({ name: '道に 合わせた 点が 90秒 古い', pts: approach(45, spots[0]), snap: { n: 4, e: 4 }, snapAge: 90, press: 'end', at: spots[0] });
S.push({ name: '最後の 点が 8秒 古い', pts: approach(135, spots[1]), snap: { n: 12, e: 6 }, snapAge: 0, press: 'start', at: spots[1], lastAge: 8 });
S.push({ name: '点 無し', pts: [], snap: { n: 0, e: 0 }, snapAge: 0, press: 'way', at: spots[0] });
S.push({ name: '遠い 道（80m 北）', pts: approach(225, { n: 80, e: 0 }), snap: { n: 86, e: 0 }, snapAge: 0, press: 'end', at: { n: 80, e: 0 } });
S.push({ name: '遠い 道（60m 西）', pts: approach(315, { n: 0, e: -60 }), snap: { n: 0, e: -52 }, snapAge: 0, press: 'start', at: { n: 0, e: -60 } });
S.push({ name: '止まり 長い（30点）', pts: approach(90, spots[2], { stopN: 30 }), snap: { n: -12, e: 5 }, snapAge: 0, press: 'way', at: spots[2] });
S.push({ name: '揺れ 大（精度 25m）', pts: approach(0, spots[3], { acc: 25 }), snap: { n: 7, e: 14 }, snapAge: 0, press: 'end', at: spots[3] });

// 1本を 走らせて 押した 時の 町名を 返す（B＝読み込んだ business.js・vi＝vitest の vi）
function run(B, vi, sc) {
  let t = 1e12;
  for (const p of sc.pts) {
    t += p.dt * 1000;
    vi.setSystemTime(t);
    const q = off(C0, p.n, p.e);
    B.notifyRawGps(q.lat, q.lng, p.acc, p.syn === true);
  }
  if (sc.snap) {
    vi.setSystemTime(t - sc.snapAge * 1000);
    const s = off(C0, sc.snap.n, sc.snap.e);
    B.notifyMMSnap(s.lat, s.lng);
  }
  t += (sc.lastAge || 0) * 1000 + 200;
  vi.setSystemTime(t);
  const a = off(C0, sc.at.n, sc.at.e);
  if (sc.press === 'start') return B.onTripStart(a.lat, a.lng, 5);
  B.onTripStart(a.lat, a.lng, 5);
  if (sc.press === 'way') return B.onWaypoint(a.lat, a.lng, 5);
  return B.setEndAddress(a.lat, a.lng, 5);
}
module.exports = { S, run, C0, off, M, K };
