#!/usr/bin/env node
// ============================================================
// 住所の 点（町名の 精度を 上げる 証拠）を 作る  2026-12-17
//   司さん「住所が隣の町名の時ある・もっと厳密に」「郷桜井の 家が 長沢に なる（司さんの 例）」
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_jusho_teigi_2026-12-17.md（v4）
//
// 入力（元の zip を 解いた CSV・置き場は 引数で 渡す）:
//   --abr-rsdt / --abr-rsdt-pos  デジタル庁 アドレス・ベース・レジストリ 住居表示（mt_rsdtdsp_rsdt_city*.csv と _pos_）＝候補に 使う（kind 1）
//           廃止日 ありは 捨てる・同じ 座標と 町の 行は 1つに（2026-12-17 J1＝国土地理院の 点を 外す・測量法の 承認が 要らない 出どころへ）
//   --mlit  国交省「位置参照情報 街区・地番」 市の CSV（更新前の 履歴 c[12]=='1' は 捨てる）＝反証にだけ 使う
//   --abr-parcel / --abr-pos  デジタル庁 アドレス・ベース・レジストリ 地番（mt_parcel_city*.csv と _pos_）
//           住居表示でない 筆（rsdt_addr_flg=0・廃止日 なし）で、名の 違う 号の 点から 70m 以内の 物だけ＝反証にだけ 使う
//   --city 今治市  --pref ehime  [--fixture tests/fixtures/address-points-imabari-gou.json]
// 出力: data/address-points-{pref}.js（window.ADDRESS_POINTS_{PREF}）
//
// schema (v 1):
//   { v:1, precision:100000, prefecture, cities:[市], towns:[町（境データの 字）],
//     g:[町, 緯度, 経度, …]（ABR 住居表示の 号・候補）, e:[町, 緯度, 経度, …]（国交省＋筆・反証）}
//   緯度・経度は 1e5 倍の 整数で、1つ前の 点からの 差（各配列の 最初の 点は そのまま）
//
// 出典: デジタル庁「アドレス・ベース・レジストリ」（公共データ利用規約 第1.0版 PDL1.0・CC BY 4.0）を加工して作成・法務省「登記所備付地図データ」（同 地番マスター位置参照）を加工して作成・「街区レベル位置参照情報 国土交通省」を加工して作成
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) args[a.slice(2)] = process.argv[++i];
}
for (const k of ['abr-rsdt', 'abr-rsdt-pos', 'mlit', 'abr-parcel', 'abr-pos', 'city', 'pref']) {
  if (!args[k]) {
    console.error('引数が 足りない: --' + k);
    process.exit(2);
  }
}
const CITY = args.city;
const PREF = args.pref;
const SC = 100000;
const ABR_NEAR_M = 70;

const F = require(path.join(ROOT, 'js', 'business.js')).__addressFormatter;
const norm = (s) => String(s || '').replace(/ヶ/g, 'ケ');

// 境データの 字（市＋町・丁目 切り）に 合わせる
global.window = {};
const polyKey = 'TOWN_POLYGONS_' + PREF.toUpperCase();
new Function(
  'window',
  fs.readFileSync(path.join(ROOT, 'data', 'town-polygons-' + PREF + '.js'), 'utf8')
)(global.window);
const B = global.window[polyKey];
const polyName = {};
for (const it of B.items) {
  if (it.c !== CITY) continue;
  const s = (it.c || '') + F.cutChomeSuffix(it.n || '');
  polyName[norm(s)] = s;
}
const town = (rest) => {
  const s = CITY + F.cutChomeSuffix(rest);
  return polyName[norm(s)] || s;
};

const lines = (f) =>
  fs
    .readFileSync(f, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.length);

// 列の 並びを 見出しの 名で 確かめる（ABR が 並びを 変えた・別の CSV を 渡した 時に 黙って ずれた 点で 上書きしない）
const mustHead = (f, want) => {
  const h = lines(f)[0]
    .replace(/^\uFEFF/, '')
    .split(',');
  for (const [i, name] of Object.entries(want))
    if (h[i] !== name) {
      console.error(
        '列が 違う: ' + f + ' の ' + i + ' 番目は ' + name + ' の はず（今 ' + h[i] + '）'
      );
      process.exit(3);
    }
};
mustHead(args['abr-rsdt'], {
  1: 'machiaza_id',
  2: 'blk_id',
  3: 'rsdt_id',
  4: 'rsdt2_id',
  5: 'city',
  7: 'oaza_cho',
  8: 'chome',
  9: 'koaza',
  11: 'blk_num',
  12: 'rsdt_num',
  19: 'ablt_date',
});
mustHead(args['abr-rsdt-pos'], {
  1: 'machiaza_id',
  2: 'blk_id',
  3: 'rsdt_id',
  4: 'rsdt2_id',
  7: 'rep_lon',
  8: 'rep_lat',
  9: 'rep_srid',
});

// 住居表示の 号（候補）＝ABR 住居表示（町字・街区・住居・住居2 の 番号で 位置と つなぐ）
const rsdt = {};
lines(args['abr-rsdt'])
  .slice(1)
  .forEach((l) => {
    const c = l.split(',');
    if (c.length < 20 || c[5] !== CITY || c[19]) return; // 廃止日 あり＝捨てる
    const machi = (c[7] || '') + (c[8] || '') + (c[9] || '');
    rsdt[c[1] + '_' + c[2] + '_' + c[3] + '_' + c[4]] = {
      t: town(machi),
      bk: machi + '-' + c[11],
      no: +c[12],
    };
  });
const gSeen = new Set();
const G = [];
lines(args['abr-rsdt-pos'])
  .slice(1)
  .forEach((l) => {
    const c = l.split(',');
    const r = rsdt[c[1] + '_' + c[2] + '_' + c[3] + '_' + c[4]];
    if (!r || !isFinite(+c[7]) || !isFinite(+c[8]) || !c[7] || !c[8]) return;
    if (c[9] !== 'EPSG:6668') {
      console.error('座標の 系が 違う（EPSG:6668 で ない）: ' + c[9]);
      process.exit(3);
    }
    const key = c[7] + '_' + c[8] + '_' + r.t; // 同じ 座標と 町＝1つ
    if (gSeen.has(key)) return;
    gSeen.add(key);
    G.push({ t: r.t, lat: +c[8], lng: +c[7], bk: r.bk, no: r.no });
  });

// 号の 点が 足りない＝入力の 取り違え。data を 上書きせずに 止める（住居表示の 行の 9割 未満）
const nRsdt = Object.keys(rsdt).length;
if (!nRsdt || G.length < nRsdt * 0.9) {
  console.error(
    '号の 点が 足りない: 住居表示 ' +
      nRsdt +
      ' 行 → 点 ' +
      G.length +
      '（市の 名・CSV を 確かめる）'
  );
  process.exit(3);
}

// 国交省（反証）
const MP = lines(args.mlit)
  .slice(1)
  .map((l) => l.replace(/"/g, '').split(','))
  .filter(
    (c) => c.length >= 13 && c[1] === CITY && c[12] !== '1' && isFinite(+c[8]) && isFinite(+c[9])
  )
  .map((c) => ({ t: town(c[2]), lat: +c[8], lng: +c[9] }));

// 筆（反証）＝住居表示でない・廃止日 なし
const body = {};
lines(args['abr-parcel'])
  .slice(1)
  .forEach((l) => {
    const c = l.split(',');
    if (c.length < 14 || c[16] || c[12] !== '0') return;
    body[c[2]] = town((c[5] || '') + (c[6] || ''));
  });
const PRall = [];
lines(args['abr-pos'])
  .slice(1)
  .forEach((l) => {
    const c = l.split(',');
    const t = body[c[2]];
    if (t && c[4] && isFinite(+c[3]) && isFinite(+c[4])) PRall.push({ t, lat: +c[4], lng: +c[3] });
  });
const k = Math.cos(((G[0] ? G[0].lat : 34) * Math.PI) / 180);
const M = 111320;
const cell = (a) => Math.floor(a * 1000);
const gGrid = {};
G.forEach((p) => {
  const key = cell(p.lat) + '_' + cell(p.lng);
  (gGrid[key] = gGrid[key] || []).push(p);
});
const PR = PRall.filter((p) => {
  const a = cell(p.lat);
  const b = cell(p.lng);
  for (let x = a - 1; x <= a + 1; x++)
    for (let y = b - 1; y <= b + 1; y++)
      for (const q of gGrid[x + '_' + y] || [])
        if (q.t !== p.t && Math.hypot(q.lat - p.lat, (q.lng - p.lng) * k) * M <= ABR_NEAR_M)
          return true;
  return false;
});

const towns = [];
const ti = {};
const idx = (t) => (ti[t] === undefined ? ((ti[t] = towns.length), towns.push(t), ti[t]) : ti[t]);
function pack(pts) {
  const s = pts
    .map((p) => ({ t: idx(p.t), la: Math.round(p.lat * SC), ln: Math.round(p.lng * SC), src: p }))
    .sort((a, b) => a.la - b.la || a.ln - b.ln || a.t - b.t);
  const out = [];
  let pla = 0;
  let pln = 0;
  for (const p of s) {
    out.push(p.t, p.la - pla, p.ln - pln);
    pla = p.la;
    pln = p.ln;
  }
  pack.last = s;
  return out;
}
const g = pack(G);
const gOrder = pack.last;
const e = pack(MP.concat(PR));
const out = { v: 1, precision: SC, prefecture: PREF, cities: [CITY], towns, g, e };
const outFile = path.join(ROOT, 'data', 'address-points-' + PREF + '.js');
const header =
  '// Auto-generated by scripts/build-address-points.js (v 1)\n' +
  '// 出典: デジタル庁「アドレス・ベース・レジストリ」（公共データ利用規約 第1.0版 PDL1.0・CC BY 4.0）を加工して作成・法務省「登記所備付地図データ」（同 地番マスター位置参照）を加工して作成・「街区レベル位置参照情報　国土交通省」を加工して作成\n' +
  '// ' +
  CITY +
  ' 号の点 ' +
  G.length +
  ' / 国交省 ' +
  MP.length +
  ' / 筆 ' +
  PR.length +
  '（全 ' +
  PRall.length +
  '）/ 町 ' +
  towns.length +
  '\n';
fs.writeFileSync(
  outFile,
  header + 'window.ADDRESS_POINTS_' + PREF.toUpperCase() + ' = ' + JSON.stringify(out) + ';\n'
);
// 試験の 種（--fixture）：g の 並びと 同じ 順の 街区と 号（家の 前の 作りで 道の 向きを 出す）
if (args.fixture) {
  const bks = [];
  const bki = {};
  const blk = gOrder.map((p) =>
    bki[p.src.bk] === undefined
      ? ((bki[p.src.bk] = bks.length), bks.push(p.src.bk), bki[p.src.bk])
      : bki[p.src.bk]
  );
  fs.writeFileSync(
    args.fixture,
    JSON.stringify({ city: CITY, n: gOrder.length, blk: blk, no: gOrder.map((p) => p.src.no) })
  );
  console.log('fixture', args.fixture, fs.statSync(args.fixture).size);
}
const zlib = require('zlib');
const buf = fs.readFileSync(outFile);
console.log(
  outFile,
  '号',
  G.length,
  '国交省',
  MP.length,
  '筆',
  PR.length + '/' + PRall.length,
  '町',
  towns.length,
  '大きさ',
  buf.length,
  'gz',
  zlib.gzipSync(buf).length
);
