// ★県まるごとの 住所の 点（J3a）の 試験★ 2026-12-19
//   定め＝C:/Users/zeroa/reports/ の daikome_j3a1_v10（要件14）・j3a1b_v10（要件9）・j3a2_v10（要件8）・j3a3_yose_v10（試験 x1〜x7・x4 は 手元の 測りで ここに 入れない）
//   v9 の (a)〜(e)(k)＝daikome_j3a1_v9 要件11。(q) J2 緑＝tests/unit/jusho-kotae.test.js
//   試す 物＝scripts/jusho-ken.js（buildPref・hyouChigai）・scripts/build-jusho-ten.js の J3a の CLI・scripts/jusho-kensa.js（別の 読み手）
//   ★期待は 紙から 手で 書いた（build を 走らせた 値を 写さない）。元は 試験の 中で 作る 小さい zip（無圧縮）★
//   ★data/jusho-kazu.json は 書き換えない：CLI の 緑の 道は -r の 前置き（fs.readFileSync の その 1本だけ 差し替え）で 試しの 表を 読ませる★
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..');
const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));
const KEN = require(path.join(ROOT, 'scripts', 'jusho-ken.js'));
const KENSA = require(path.join(ROOT, 'scripts', 'jusho-kensa.js'));
const { H } = require(path.join(ROOT, 'scripts', 'build-jusho-ten.js'));
const iconv = require('iconv-lite');

const BUILD = path.join(ROOT, 'scripts', 'build-jusho-ten.js');
const KENSA_JS = path.join(ROOT, 'scripts', 'jusho-kensa.js');
const H_TOWN_POS =
  'lg_code,machiaza_id,rsdt_addr_flg,rep_lon,rep_lat,rep_srid,rep_scale,rep_src_code,plygn_fname,plygn_kcode,plygn_fmt,plygn_srid,plygn_scale,plygn_src_code,pos_oaza_cho_chome_code,pos_data_mnt_year,cns_bnd_s_area_kcode,cns_bnd_year';

// ---------- zip（無圧縮・crc32 も 自前）----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStored(entries) {
  const parts = [];
  const cent = [];
  let off = 0;
  for (const [name, data] of entries) {
    const nb = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nb.length, 26);
    parts.push(lh, nb, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nb.length, 28);
    ch.writeUInt32LE(off, 42);
    cent.push(ch, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(cent);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(entries.length, 8);
  e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(cd.length, 12);
  e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}

// ---------- 小さい 元（fixture）----------
const PREF = '90';
const LA = '900010'; // 甲市
const LB = '900028'; // 乙市（代表点 無し・地番の zip 無し）
const LC = '900036'; // 丙ケ郡 丁町（parcel_attr だけ 在る）
const s5 = (n) => (n / 1e5).toFixed(5); // 1e-5 度の 整数 → 字（decToInt で 同じ 整数に 戻る）
const P = (i, j) => [3400000 + i * 1000, 13300000 + j * 1000]; // 0.01 度 置きの 升（1.1km 以上 離れる）
// 手で 置いた 座標（距離は 紙の 式で 手で 計算・下の (y) と (r2)）
const R_NISHI = [3360994, 13300000]; // 西の 代表点。P(6,0) から 真南 0.45006 度＝111.32×0.45006＝50.1006792 km
const R_KITA = [3361994, 13300000]; // 北の 代表点
const R_NAKA = [3362174, 13300000]; // 中の 代表点。P(7,0) から 真南 0.44826 度＝49.9003032 km
const M_A = [3404063, 13300157]; // 号 P(4,0) から J の 測りで 160.9041 m（kx＝54303）→ 捨て
const M_B = [3404045, 13302166]; // 号 P(4,2) から 161.1037 m → 残す
const M_REP = [3404866, 13300000]; // 置いた 代表点 P(5,0) から 真南 134＝149.1688 m → 捨て
const M_C = [3406002, 13300002]; // 遠点で 捨てた 西の 点 P(6,0) の そば → 残す
const M_FAR = [3300000, 13310000]; // 甲市の 代表点から 50km 超 → 遠点で 捨て
const OKI = [3300000, 13300000]; // 沖（代表点 無し）→ 市の 代表点から 50km 超 → 捨て → zero
const ENSHIN = [3300000, 13320000]; // shinki の 遠新 → 市の 代表点から 50km 超 → 捨て → zero

function kihon(pref = PREF) {
  const sp = {
    pref,
    seq: 0,
    town: [],
    tpos: [],
    rsdt: [],
    rpos: [],
    attr: {},
    ppos: {},
    mlit: [],
    md: 'JGD2000 / (B, L)',
    mlitNames: [pref + '000-24.0a.zip'],
    extra: [],
    extraLine: {},
    dropCol: {},
  };
  const tw = (lg, id, city, oaza, o = {}) =>
    sp.town.push({
      lg_code: lg,
      machiaza_id: id,
      pref: '架空県',
      county: o.county || '',
      city,
      ward: '',
      oaza_cho: oaza,
      chome: o.chome || '',
      chome_number: o.n || '',
      koaza: o.koaza || '',
      ablt_date: o.ablt || '',
    });
  const tp = (lg, id, p, srid = 'EPSG:6668') =>
    sp.tpos.push({
      lg_code: lg,
      machiaza_id: id,
      rsdt_addr_flg: '0',
      rep_lat: s5(p[0]),
      rep_lon: s5(p[1]),
      rep_srid: srid,
    });
  // 号：rsdt の 行 と pos の 行
  const gou = (lg, id, own, p, o = {}) => {
    const blk = String(++sp.seq).padStart(3, '0');
    if (!o.noRsdt)
      sp.rsdt.push({
        lg_code: lg,
        machiaza_id: id,
        blk_id: blk,
        rsdt_id: '001',
        rsdt2_id: '',
        city: own.city,
        ward: '',
        oaza_cho: own.oaza || '',
        chome: '',
        koaza: own.koaza || '',
        ablt_date: o.ablt || '',
      });
    if (!o.noPos)
      sp.rpos.push({
        lg_code: lg,
        machiaza_id: id,
        blk_id: blk,
        rsdt_id: '001',
        rsdt2_id: '',
        rsdt_addr_flg: '1',
        rep_lat: p ? s5(p[0]) : '',
        rep_lon: p ? s5(p[1]) : '',
        rep_srid: 'EPSG:6668',
      });
  };
  // 地番：parcel_attr の 行 と parcel の pos の 行
  const chi = (lg, id, own, p, o = {}) => {
    const prc = String(++sp.seq).padStart(15, '0');
    const a = {
      lg_code: lg,
      machiaza_id: id,
      prc_id: prc,
      city: own.city,
      ward: '',
      oaza_cho: own.oaza || '',
      chome: '',
      koaza: '',
      rsdt_addr_flg: o.flg || '0',
      ablt_date: o.ablt || '',
    };
    if (!o.noAttr) {
      (sp.attr[lg] = sp.attr[lg] || []).push(a);
      if (o.dup) sp.attr[lg].push(Object.assign({}, a));
    }
    if (!o.noPos)
      (sp.ppos[lg] = sp.ppos[lg] || []).push({
        lg_code: lg,
        machiaza_id: id,
        prc_id: prc,
        rep_lat: p ? s5(p[0]) : '',
        rep_lon: p ? s5(p[1]) : '',
        rep_srid: 'EPSG:6668',
      });
  };
  const ml = (city, a, b, p, o = {}) =>
    sp.mlit.push({
      city,
      a,
      b,
      p,
      num: o.num || '1',
      mae: o.mae || '0',
      ato: o.ato || '0',
      cols13: !!o.cols13,
    });
  const K_ = { city: '甲市' };

  // mt_town（甲市）
  tw(LA, '0001001', '甲市', '本町', { koaza: '甲' });
  tw(LA, '0001002', '甲市', '本町', { koaza: '乙' }); // (x6) 2つの machiaza が 同じ townKey「甲市本町」
  tw(LA, '0002000', '甲市', '大字松');
  tw(LA, '0003001', '甲市', '字竹', { koaza: '東' });
  tw(LA, '0003002', '甲市', '大字竹', { koaza: '西' });
  tw(LA, '0004000', '甲市', '梅', { koaza: '谷' });
  tw(LA, '0005000', '甲市', '東大字桃');
  tw(LA, '0006000', '甲市', '岡字柿');
  tw(LA, '0007000', '甲市', '南字栗');
  tw(LA, '0008000', '甲市', '桜町');
  tw(LA, '0009001', '甲市', '東', { chome: '１丁目', n: '1' });
  tw(LA, '0009002', '甲市', '東', { chome: '２丁目', n: '2' });
  tw(LA, '0009003', '甲市', '東', { chome: '３丁目', n: '3' });
  tw(LA, '0010000', '甲市', '南');
  tw(LA, '0011000', '甲市', '西');
  tw(LA, '0012000', '甲市', '北');
  tw(LA, '0013000', '甲市', '中');
  tw(LA, '0014000', '甲市', '沖');
  tw(LA, '0015000', '甲市', '旧町', { ablt: '2020-04-01' });
  tw(LA, '0016000', '甲市', '港');
  tw(LA, '0017000', '甲市', '浜');
  tw(LA, '0018000', '甲市', '岬');
  // 乙市（(j) 甲市と 同じ id 0001001・(x1) 同じ 名「本町」）
  tw(LB, '0001001', '乙市', '本町');
  // 丙ケ郡 丁町（(a) 郡・ヶ）
  tw(LC, '0001000', '丁町', '霞ケ丘', { county: '丙ケ郡' });

  // 代表点
  tp(LA, '0009001', P(5, 0), 'EPSG:4612'); // (d) 代表点の 4612 は 通る
  tp(LA, '0009003', P(5, 0)); // 同じ 整数座標は 1つ
  tp(LA, '0009002', P(5, 1));
  tp(LA, '0011000', R_NISHI);
  tp(LA, '0012000', R_KITA);
  tp(LA, '0013000', R_NAKA);
  tp(LA, '0015000', [3410000, 13300000]); // 廃止の 町の 代表点＝使わない（orphanRep）
  tp(LA, '0099000', [3410000, 13301000]); // mt_town に 無い id の 代表点＝使わない（orphanRep）
  tp(LC, '0001000', [3409000, 13300500]);

  // 号
  gou(LA, '0016000', K_, P(0, 0)); // 港
  gou(LA, '0016000', K_, P(0, 1));
  gou(LA, '0017000', K_, P(0, 1)); // 浜
  gou(LA, '0016000', K_, P(0, 3));
  gou(LA, '0017000', K_, P(0, 3));
  gou(LA, '0016000', K_, P(0, 4));
  gou(LA, '0016000', K_, P(0, 4)); // 同じ 座標に 同じ 町＝点 1つ
  gou(LA, '0016000', K_, null); // 座標が 空＝kara
  gou(LA, '0001001', K_, P(1, 1)); // 本町
  gou(LA, '0001009', { city: '甲市', oaza: '本町' }, P(1, 2)); // mt_town に 無い id・自分の 名＝甲市本町（在る 町＝shinki でない）
  gou(LA, '0020000', { city: '甲市', oaza: '新町' }, P(1, 3)); // (s1) shinki 甲市新町
  gou(LA, '0001001', K_, P(1, 4), { ablt: '2021-01-01' }); // 廃止の 号＝点に しない
  gou(LA, '0001001', K_, null, { noPos: true }); // pos の 無い 号
  gou(LA, '0001001', K_, P(1, 8), { noRsdt: true }); // rsdt の 無い pos＝点に しない
  gou(LA, '0001001', K_, P(4, 0)); // 161m の 相手
  gou(LA, '0001001', K_, P(4, 2));
  gou(LA, '0011000', K_, P(6, 0)); // 西：自分の 代表点から 50.1 km → 捨て
  gou(LA, '0012000', K_, R_NISHI); // 北：西の 代表点と 同じ 座標
  gou(LA, '0013000', K_, P(7, 0)); // 中：49.9 km → 残す（far20）
  gou(LA, '0014000', K_, OKI); // 沖
  gou(LA, '0021000', { city: '甲市', oaza: '遠新' }, ENSHIN); // shinki 遠新・遠い
  gou(LB, '0001001', { city: '乙市' }, P(8, 0)); // 乙市本町（市に 代表点 無し）

  // 地番（甲市）
  chi(LA, '0017000', K_, P(0, 0)); // 浜
  chi(LA, '0018000', K_, P(0, 2)); // 岬
  chi(LA, '0018000', K_, P(0, 3));
  chi(LA, '0018000', K_, P(1, 0));
  chi(LA, '0018000', K_, null); // 座標が 空＝kara
  chi(LA, '0018000', K_, null, { noPos: true, dup: true }); // attrOnly 2 行（同じ 鍵も 行で）
  chi(LA, '0018000', K_, null, { noPos: true }); // attrOnly 1 行
  chi(LA, '0018000', K_, P(1, 5), { flg: '1' }); // rsdt_addr_flg=1＝読まない
  chi(LA, '0018000', K_, P(1, 6), { ablt: '2021-01-01' }); // 廃止＝読まない
  chi(LA, '0018000', K_, P(1, 7), { noAttr: true }); // attr に 無い pos＝読まない
  // 丁町：parcel_attr だけ（pos の zip 無し）＝city だけ・attrOnly に 足さない
  chi(LC, '0001000', { city: '丁町' }, null, { noPos: true });

  // 国交省（行の 順＝yose.txt の 順）
  ml('甲市', '桜町', '', P(0, 2), { num: '1,2' }); // (x2) 段1 X の K(a)・(e) 引用符の 中の ,
  ml('甲市', '松', '', P(2, 0), { mae: '1' }); // 段2 M0 の N(a)・(b) 前=1 は 使う
  ml('甲市', '竹', '東', P(2, 1), { ato: '2' }); // M0 が 2つ → M1 で 1つ・(b) 後=2 は 使う
  ml('甲市', '竹', '北', P(2, 2)); // (r) 2つ以上 → M:甲市竹
  ml('甲市', '（大字なし）', '梅谷', P(2, 3), { mae: '2' }); // 段3 X の K(a+b)
  ml('甲市', '東桃', '', P(2, 4), { ato: '1' }); // 段4 XA の A(a+b)
  ml('甲市', '岡', '柿', P(2, 5)); // 段5 XZ の Z(a+b)
  ml('甲市', '南栗', '奥', P(2, 6)); // 段6 XZ の Z(a)
  ml('甲市', '本町', '', P(2, 7)); // (x6)
  ml('甲市', '無名', '', P(3, 0)); // (r) 寄らない → M:甲市無名
  ml('甲市', '新町', '', P(3, 1)); // (x7) shinki の 町の 名 → 寄らない
  ml('甲市', '無名', '', P(3, 2)); // M: の 同じ 座標（2 行）
  ml('甲市', '謎', '', P(3, 2));
  ml('甲市', '（大字なし）', '', P(3, 3)); // 町名 無し → M:甲市・mnashi
  ml('甲市', '桜町', '', P(3, 5), { ato: '3' }); // (b) 後=3 は 捨てる（yose.txt にも 無い）
  ml('甲市', '無名', '', M_A);
  ml('甲市', '無名', '', M_B);
  ml('甲市', '無名', '', M_REP);
  ml('甲市', '無名', '', M_C);
  ml('甲市', '無名', '', M_FAR);
  ml('乙市', '本町', '', P(8, 1)); // (x1) 乙市の 本町（甲市の 本町で ない）
  ml('乙市', '謎', '', P(8, 3)); // M: で 市に 代表点 無し
  ml('丙ヶ郡丁町', '霞ヶ丘', '', P(9, 1)); // (a) 郡＋市・ヶ→ケ
  ml('丁町', '霞ヶ丘', '', P(9, 2)); // (a) 郡なしで 県内 一意
  return sp;
}

// 手で 書いた 期待（kihon の 元から）
const EXP_YOSE = [
  '甲市桜町',
  '甲市大字松',
  '甲市字竹',
  'MANY',
  '甲市梅',
  '甲市東大字桃',
  '甲市岡字柿',
  '甲市南字栗',
  '甲市本町',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  'NONE',
  '乙市本町',
  'NONE',
  '丁町霞ケ丘',
  '丁町霞ケ丘',
];
const EXP_PTS = [
  [3360994, 13300000, '甲市北', ['甲市西']], // (s7)(u) 西の 代表点が 北の 点と 同じ 座標 → kumi
  [3400000, 13300000, '甲市港', ['甲市浜']], // (t) 号 ＞ 地番
  [3400000, 13301000, '甲市浜', ['甲市港']], // (t) 同じ 源 → 小さい 鍵（浜 U+6D5C ＜ 港 U+6E2F）
  [3400000, 13302000, '甲市岬', ['甲市桜町']], // (t) 地番 ＞ 寄った 国交省
  [3400000, 13303000, '甲市浜', ['甲市岬', '甲市港']], // (t) 3 町・kumi は 小さい 順
  [3400000, 13304000, '甲市港', []],
  [3401000, 13300000, '甲市岬', []],
  [3401000, 13301000, '甲市本町', []],
  [3401000, 13302000, '甲市本町', []],
  [3401000, 13303000, '甲市新町', []],
  [3402000, 13300000, '甲市大字松', []],
  [3402000, 13301000, '甲市字竹', []],
  [3402000, 13302000, 'M:甲市竹', []],
  [3402000, 13303000, '甲市梅', []],
  [3402000, 13304000, '甲市東大字桃', []],
  [3402000, 13305000, '甲市岡字柿', []],
  [3402000, 13306000, '甲市南字栗', []],
  [3402000, 13307000, '甲市本町', []],
  [3403000, 13300000, 'M:甲市無名', []],
  [3403000, 13301000, 'M:甲市新町', []],
  [3403000, 13302000, 'M:甲市無名', ['M:甲市謎']],
  [3403000, 13303000, 'M:甲市', []],
  [3404000, 13300000, '甲市本町', []],
  [3404000, 13302000, '甲市本町', []],
  [3404045, 13302166, 'M:甲市無名', []], // M_B 161.1 m
  [3405000, 13300000, '甲市東', []], // (o2) 0 点の 町の 代表点（1丁目と 3丁目は 同じ 座標で 1つ）
  [3405000, 13301000, '甲市東', []],
  [3406002, 13300002, 'M:甲市無名', []], // M_C
  [3407000, 13300000, '甲市中', []],
  [3408000, 13300000, '乙市本町', []],
  [3408000, 13301000, '乙市本町', []],
  [3408000, 13303000, 'M:乙市謎', []],
  [3409000, 13301000, '丁町霞ケ丘', []],
  [3409000, 13302000, '丁町霞ケ丘', []],
];
const EXP_HYOU = {
  nashi: ['甲市南', '甲市大字竹'],
  zero: ['甲市沖', '甲市遠新'],
  shinki: { 甲市新町: 1, 甲市遠新: 1 },
  city: { [LB]: { parcel_pos: 'nashi', parcel: 'nashi' }, [LC]: { parcel_pos: 'nashi' } },
  kara: { 甲市岬: 1, 甲市港: 1 },
  mnashi: { [LA]: 1 },
  kazu: {
    attrOnly: 3,
    orphanRep: 2,
    orphanBad: 0,
    cityOrphan: 0,
    cityMed: 3,
    far20: 1,
    far50: 4,
    mDrop: 2,
    mHole80: 2,
    kumiABR: 5,
    kumiM: 1,
    repPlaced: 2,
  },
};

// ---------- 書き出し ----------
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'j3a-zenkoku-'));
let nDir = 0;
function csv(header, rows, drop, extra) {
  let cols = header.split(',');
  if (drop) cols = cols.filter((c) => c !== drop);
  const L = [cols.join(',')];
  for (const r of rows) L.push(cols.map((c) => (r[c] == null ? '' : r[c])).join(','));
  if (extra) L.push(extra);
  return Buffer.from(L.join('\n') + '\n', 'utf8');
}
function mk(sp) {
  const src = path.join(TMP, 's' + ++nDir);
  const pd = path.join(src, 'pref' + sp.pref);
  fs.mkdirSync(path.join(pd, 'parcel'), { recursive: true });
  fs.mkdirSync(path.join(pd, 'parcel_attr'), { recursive: true });
  const z = (file, name, buf) => fs.writeFileSync(file, zipStored([[name, buf]]));
  const f = (k, header, rows, base) =>
    z(path.join(pd, base + '.zip'), base, csv(header, rows, sp.dropCol[k], sp.extraLine[k]));
  f('town', H.mtTown, sp.town, `mt_town_pref${sp.pref}.csv`);
  f('tpos', H_TOWN_POS, sp.tpos, `mt_town_pos_pref${sp.pref}.csv`);
  f('rsdt', H.rsdt, sp.rsdt, `mt_rsdtdsp_rsdt_pref${sp.pref}.csv`);
  f('rpos', H.rsdtPos, sp.rpos, `mt_rsdtdsp_rsdt_pos_pref${sp.pref}.csv`);
  for (const lg of Object.keys(sp.attr))
    z(
      path.join(pd, 'parcel_attr', `mt_parcel_city${lg}.csv.zip`),
      `mt_parcel_city${lg}.csv`,
      csv(H.parcel, sp.attr[lg], null, sp.extraLine['attr' + lg])
    );
  for (const lg of Object.keys(sp.ppos))
    z(
      path.join(pd, 'parcel', `mt_parcel_pos_city${lg}.csv.zip`),
      `mt_parcel_pos_city${lg}.csv`,
      csv(H.parcelPos, sp.ppos[lg], null, sp.extraLine['ppos' + lg])
    );
  // 国交省：Shift_JIS・全部 引用符・\r\n
  const q = (a) => a.map((x) => '"' + x + '"').join(',');
  const L = [q(H.mlit.split(','))];
  for (const r of sp.mlit) {
    const c = [
      '架空県',
      r.city,
      r.a,
      r.b,
      r.num,
      '15',
      '0.0',
      '0.0',
      typeof r.p[0] === 'string' ? r.p[0] : s5(r.p[0]),
      typeof r.p[1] === 'string' ? r.p[1] : s5(r.p[1]),
      '0',
      '1',
      r.mae,
      r.ato,
    ];
    L.push(q(r.cols13 ? c.slice(0, 13) : c));
  }
  const ents = [[sp.pref + '_2025.csv', iconv.encode(L.join('\r\n') + '\r\n', 'Shift_JIS')]];
  if (sp.md != null)
    ents.push([
      'md_' + sp.pref + '_2025.xml',
      iconv.encode(
        `<?xml version="1.0" encoding="shift_jis"?>\r\n<MD_Metadata>\r\n  <referenceSystemInfo>\r\n    <MD_ReferenceSystem>\r\n      <referenceSystemIdentifier>\r\n        <code>${sp.md}</code>\r\n      </referenceSystemIdentifier>\r\n    </MD_ReferenceSystem>\r\n  </referenceSystemInfo>\r\n</MD_Metadata>\r\n`,
        'Shift_JIS'
      ),
    ]);
  for (const n of sp.mlitNames) fs.writeFileSync(path.join(src, n), zipStored(ents));
  for (const n of sp.extra)
    fs.writeFileSync(path.join(src, n), zipStored([['x.csv', Buffer.from('a\n')]]));
  return src;
}

// build の 出し → 点の 集まり（[la,lo,t,kumi] の 字）
function ptsOf(towns, pts) {
  return pts.map((p) => [p[0], p[1], towns[p[2]], p[3] ? p[3].map((i) => towns[i]) : []]);
}
const keyOfPt = (p) => p[0] + ',' + p[1] + '\t' + p[2] + '\t' + p[3].join('|');
const sortPts = (a) => a.map(keyOfPt).sort();
// 点の 集まり → 点の ファイル（kensa の 読む 形）
function tenFile(pref, pts) {
  const ts = new Set();
  for (const p of pts) {
    ts.add(p[2]);
    for (const k of p[3]) ts.add(k);
  }
  const towns = [...ts].sort();
  const ix = new Map(towns.map((t, i) => [t, i]));
  const sorted = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return {
    v: 'J3a-v10',
    pref,
    towns,
    pts: sorted.map((p) =>
      p[3].length
        ? [p[0], p[1], ix.get(p[2]), [...p[3]].sort().map((k) => ix.get(k))]
        : [p[0], p[1], ix.get(p[2])]
    ),
  };
}
function runKensa(src, ten, yose, pref = PREF) {
  const d = path.join(TMP, 'k' + ++nDir);
  fs.mkdirSync(d);
  const tf = path.join(d, 'ten.json');
  const yf = path.join(d, 'yose.txt');
  fs.writeFileSync(tf, typeof ten === 'string' ? ten : JSON.stringify(ten));
  fs.writeFileSync(yf, yose.join('\n') + (yose.length ? '\n' : ''));
  return spawnSync(
    process.execPath,
    [KENSA_JS, '--pref', pref, '--src', src, '--ten', tf, '--yose', yf],
    { encoding: 'utf8', cwd: ROOT }
  );
}
// buildPref と kensa の 両方が 止める（exit3 の 門）
function bothStop(sp, re) {
  const src = mk(sp);
  let e1 = null;
  try {
    KEN.buildPref(sp.pref, src);
  } catch (e) {
    e1 = e;
  }
  expect(e1, 'build が 止めない').not.toBeNull();
  expect(e1.code).toBe(3);
  if (re) expect(e1.message).toMatch(re);
  expect(() => KENSA.make(sp.pref, src), 'kensa が 止めない').toThrow();
}

// CLI（-r の 前置きで data/jusho-kazu.json の 読みだけ 試しの 表に 差し替える・本物は 触らない）
const HOOK = path.join(TMP, 'hook.cjs');
fs.writeFileSync(
  HOOK,
  `const fs = require('fs'); const path = require('path');
const T = path.resolve(process.env.J3A_ROOT, 'data', 'jusho-kazu.json').toLowerCase();
const real = fs.readFileSync;
fs.readFileSync = function (p, ...a) {
  if (typeof p === 'string' && path.resolve(p).toLowerCase() === T) return real.call(fs, process.env.J3A_KAZU, ...a);
  return real.call(fs, p, ...a);
};
if (process.env.J3A_AKA) {
  const K = require(path.join(process.env.J3A_ROOT, 'scripts', 'jusho-ken.js'));
  const b = K.buildPref;
  K.buildPref = function (...x) {
    const r = b.apply(this, x);
    const i = r.pts.findIndex((p) => p[0] === 3400000 && p[1] === 13304000);
    r.pts[i] = [r.pts[i][0], r.pts[i][1], r.towns.indexOf('甲市浜')];
    return r;
  };
}
`
);
function cli(args, o = {}) {
  const pre = o.kazu ? ['-r', HOOK] : [];
  const env = Object.assign({}, process.env, { J3A_ROOT: ROOT });
  if (o.kazu) {
    const kf = path.join(TMP, 'kazu' + ++nDir + '.json');
    fs.writeFileSync(kf, JSON.stringify(o.kazu));
    env.J3A_KAZU = kf;
  }
  if (o.aka) env.J3A_AKA = '1';
  return spawnSync(process.execPath, [...pre, BUILD, ...args], {
    encoding: 'utf8',
    cwd: o.cwd || ROOT,
    env,
  });
}

const REAL_KAZU = fs.readFileSync(path.join(ROOT, 'data', 'jusho-kazu.json'));
afterAll(() => {
  // 本物の 表を 書き換えて いない
  expect(
    Buffer.compare(fs.readFileSync(path.join(ROOT, 'data', 'jusho-kazu.json')), REAL_KAZU)
  ).toBe(0);
  fs.rmSync(TMP, { recursive: true, force: true });
});

// ================================================================
let SRC;
let R;
beforeAll(() => {
  SRC = mk(kihon());
  R = KEN.buildPref(PREF, SRC);
});

describe('基本の 元：build の 点・寄せ・表＝紙から 手で 書いた 期待', () => {
  it('点の 集まり（34 点）', () => {
    expect(sortPts(ptsOf(R.towns, R.pts))).toEqual(sortPts(EXP_PTS));
  });
  it('点の ファイルの 形：towns は 小さい 順・pts は la,lo の 順・点は {la,lo,t,kumi?}（j3a1 要件13）', () => {
    expect([...R.towns].sort()).toEqual(R.towns);
    for (let i = 1; i < R.pts.length; i++)
      expect(
        R.pts[i - 1][0] < R.pts[i][0] ||
          (R.pts[i - 1][0] === R.pts[i][0] && R.pts[i - 1][1] < R.pts[i][1])
      ).toBe(true);
    for (const p of R.pts) expect(p.length === 3 || (p.length === 4 && p[3].length > 0)).toBe(true);
  });
  it('寄せの 行（後=3 を 除いた 元の 順・23 行）', () => {
    expect(R.yose).toEqual(EXP_YOSE);
  });
  it('表（j3a1b 要件3〜7）', () => {
    expect(R.hyou).toEqual(EXP_HYOU);
    expect(KEN.hyouChigai(EXP_HYOU, R.hyou)).toEqual([]);
  });
  it('kensa（別の 読み手）も 同じ 点と 寄せ', () => {
    const k = KENSA.make(PREF, SRC);
    expect(k.pts.map((p) => keyOfPt([p.la, p.lo, p.t, p.kumi])).sort()).toEqual(sortPts(EXP_PTS));
    expect(k.yoseLines).toEqual(EXP_YOSE);
  });
});

describe('j3a1 v9 (a)〜(e)(k)', () => {
  it('(a) 郡・ヶ：「丙ヶ郡丁町」「丁町」の「霞ヶ丘」→ 丁町霞ケ丘', () => {
    expect(R.yose.slice(21)).toEqual(['丁町霞ケ丘', '丁町霞ケ丘']);
  });
  it('(b) 履歴：後=3 は 捨てる・前=3 → exit3', () => {
    expect(EXP_PTS.some((p) => p[0] === P(3, 5)[0] && p[1] === P(3, 5)[1])).toBe(false);
    expect(sortPts(ptsOf(R.towns, R.pts)).some((k) => k.startsWith(P(3, 5).join(',') + '\t'))).toBe(
      false
    );
    const sp = kihon();
    sp.mlit.push({ city: '甲市', a: '桜町', b: '', p: P(3, 6), num: '1', mae: '3', ato: '0' });
    bothStop(sp, /前.*3|3/);
  });
  it('(c) 列数：国交省 13 列・ABR の 行の 列が 多い・要る 列が 無い → exit3', () => {
    const a = kihon();
    a.mlit.push({
      city: '甲市',
      a: '桜町',
      b: '',
      p: P(3, 6),
      num: '1',
      mae: '0',
      ato: '0',
      cols13: true,
    });
    bothStop(a);
    const b = kihon();
    b.extraLine.rpos = '900010,0001001,999,001,,1,1,133.0,34.0,EPSG:6668,,,,,,x';
    bothStop(b);
    const c = kihon();
    c.dropCol.town = 'koaza';
    bothStop(c);
    const d = kihon();
    d.dropCol.tpos = 'rep_srid';
    bothStop(d);
  });
  it('(d) 号・地番の 4612 → exit3・代表点の 4612 は 通る（基本の 元で 東1丁目）・md の 系が 違う／無い → exit3', () => {
    const a = kihon();
    a.rpos[0].rep_srid = 'EPSG:4612';
    bothStop(a, /系/);
    const b = kihon();
    b.ppos[LA][0].rep_srid = 'EPSG:4612';
    bothStop(b, /系/);
    const c = kihon();
    c.md = 'JGD2011 / (B, L)';
    bothStop(c, /系/);
    const d = kihon();
    d.md = null;
    bothStop(d, /md/);
  });
  it('(e) 引用符：全部 引用符・\\r\\n・引用符の 中の , でも 14 列', () => {
    expect(R.yose[0]).toBe('甲市桜町');
    expect(EXP_PTS[3][3]).toEqual(['甲市桜町']);
  });
  it('(k) 多角形の 県（38）で 多角形の 町が mt_town に 無い → exit3', () => {
    const src = mk(kihon('38'));
    const out = path.join(TMP, 'k38.json');
    const r = cli(['--pref', '38', '--src', src, '--out', out]);
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/多角形の門/);
    expect(fs.existsSync(out)).toBe(false);
  });
});

describe('j3a1 v10 (l)(m)(n)(o2)(s1)(s7)', () => {
  it('(l) 門 4つ 通る → mon:{門 4つ・県・各 zip の sha256 と 日・数}・一時名は 残らない', () => {
    const out = path.join(TMP, 'l-green.json');
    const r = cli(['--pref', PREF, '--src', SRC, '--out', out], { kazu: { [PREF]: EXP_HYOU } });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const j = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(j.mon.gates).toEqual(['表', '町0', '遠点', 'G0']);
    expect(j.mon.pref).toBe(PREF);
    expect(j.mon.hyou).toEqual(EXP_HYOU);
    expect(j.mon.others).toEqual([]);
    const want = [
      '90000-24.0a.zip',
      'pref90/mt_town_pref90.csv.zip',
      'pref90/mt_town_pos_pref90.csv.zip',
      'pref90/mt_rsdtdsp_rsdt_pref90.csv.zip',
      'pref90/mt_rsdtdsp_rsdt_pos_pref90.csv.zip',
      'pref90/parcel_attr/mt_parcel_city900010.csv.zip',
      'pref90/parcel/mt_parcel_pos_city900010.csv.zip',
    ];
    expect(Object.keys(j.mon.zips).sort()).toEqual(want.sort());
    for (const k of want) {
      expect(j.mon.zips[k].sha256).toBe(
        crypto
          .createHash('sha256')
          .update(fs.readFileSync(path.join(SRC, k)))
          .digest('hex')
      );
      expect(j.mon.zips[k].hi).toMatch(/^\d{4}-\d\d-\d\d$/);
    }
    expect(sortPts(ptsOf(j.towns, j.pts))).toEqual(sortPts(EXP_PTS));
    for (const x of ['.tmp', '.yose.txt', '.kazu.json']) expect(fs.existsSync(out + x)).toBe(false);
  });
  it('(l) 表の 門で 赤 → exit3・名前替えしない（前の 版の まま）・<out>.kazu.json に 案', () => {
    const out = path.join(TMP, 'l-hyou.json');
    fs.writeFileSync(out, 'OLD');
    const bad = JSON.parse(JSON.stringify(EXP_HYOU));
    bad.kazu.far20 = 2;
    const r = cli(['--pref', PREF, '--src', SRC, '--out', out], { kazu: { [PREF]: bad } });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/遠点/);
    expect(fs.readFileSync(out, 'utf8')).toBe('OLD');
    expect(JSON.parse(fs.readFileSync(out + '.kazu.json', 'utf8'))[PREF]).toEqual(EXP_HYOU);
    expect(fs.existsSync(out + '.tmp')).toBe(false);
    expect(fs.existsSync(out + '.yose.txt')).toBe(false);
  });
  it('(l) 表に 県が 無い（本物の 表の まま）→ exit3・名前替えしない', () => {
    const out = path.join(TMP, 'l-nai.json');
    const r = cli(['--pref', PREF, '--src', SRC, '--out', out]);
    expect(r.status).toBe(3);
    expect(fs.existsSync(out)).toBe(false);
    expect(fs.existsSync(out + '.kazu.json')).toBe(true);
  });
  it('(l) 門 G0 で 赤 → exit3・名前替えしない', () => {
    const out = path.join(TMP, 'l-g0.json');
    fs.writeFileSync(out, 'OLD');
    const r = cli(['--pref', PREF, '--src', SRC, '--out', out], {
      kazu: { [PREF]: EXP_HYOU },
      aka: true,
    });
    expect(r.status).toBe(3);
    expect(r.stdout + r.stderr).toMatch(/G0/);
    expect(fs.readFileSync(out, 'utf8')).toBe('OLD');
    expect(fs.existsSync(out + '.tmp')).toBe(false);
    expect(fs.existsSync(out + '.yose.txt')).toBe(false);
  });
  it('(l) --city と --out が 一緒 → exit3・--out 無し → exit3・--out が data/ の 下 → exit3', () => {
    const out = path.join(TMP, 'l-city.json');
    let r = cli(['--pref', PREF, '--src', SRC, '--out', out, '--city', LA]);
    expect(r.status).toBe(3);
    expect(fs.existsSync(out)).toBe(false);
    r = cli(['--pref', PREF, '--src', SRC]);
    expect(r.status).toBe(3);
    const dataOut = path.join(ROOT, 'data', '__j3a_shiken_nai.json');
    r = cli(['--pref', PREF, '--src', SRC, '--out', dataOut]);
    expect(r.status).toBe(3);
    expect(fs.existsSync(dataOut)).toBe(false);
  });
  it('(l) --city だけ → *.city.json だけ（mon 無し）', () => {
    const d = path.join(TMP, 'citycwd');
    fs.mkdirSync(d);
    const r = cli(['--pref', PREF, '--src', SRC, '--city', LA], { cwd: d });
    expect(r.status, r.stderr).toBe(0);
    const files = fs.readdirSync(d);
    expect(files).toEqual(['jusho-ten-90-900010.city.json']);
    const j = JSON.parse(fs.readFileSync(path.join(d, files[0]), 'utf8'));
    expect(j.mon).toBeUndefined();
  });
  it('(m) NN000-*.zip が 0・2つ → exit3・他の zip は 読まず 名を mon に', () => {
    const a = kihon();
    a.mlitNames = [];
    bothStop(a);
    const b = kihon();
    b.mlitNames = ['90000-24.0a.zip', '90000-23.0a.zip'];
    bothStop(b);
    const c = kihon();
    c.extra = ['90202.zip'];
    const r = KEN.buildPref(PREF, mk(c));
    expect(r.others).toEqual(['90202.zip']);
    expect(Object.keys(r.zips)).not.toContain('90202.zip');
  });
  it('(n) 範囲外・負・字・入れ替え → exit3', () => {
    for (const [la, lo] of [
      ['19.99999', '133.00000'],
      ['34.00000', '154.00001'],
      ['34.00000', '-133.00000'],
      ['abc', '133.00000'],
      ['133.00000', '34.00000'],
    ]) {
      const a = kihon();
      a.rpos[0].rep_lat = la;
      a.rpos[0].rep_lon = lo;
      bothStop(a, /座標/);
    }
    const b = kihon();
    b.ppos[LA][0].rep_lat = '46.00001';
    bothStop(b, /座標/);
    const c = kihon();
    c.mlit[0].p = ['34.00000', '-133.00000'];
    bothStop(c, /座標/);
  });
  it('(n) 空は kara に 町ごと・attrOnly は 行で（重なりも）・pos の 無い 市は city だけ', () => {
    expect(R.hyou.kara).toEqual({ 甲市岬: 1, 甲市港: 1 });
    expect(R.hyou.kazu.attrOnly).toBe(3);
    expect(R.hyou.city[LC]).toEqual({ parcel_pos: 'nashi' });
  });
  it('(o2) 代表点は 0 点の 町だけ・その 町の 全 machiaza・同じ 整数座標は 1つ・mt_town に 無い id は 使わない', () => {
    const got = sortPts(ptsOf(R.towns, R.pts));
    // 点の 在る 北・中・丁町霞ケ丘 の 代表点は 置かない
    for (const p of [R_KITA, R_NAKA, [3409000, 13300500], [3410000, 13300000], [3410000, 13301000]])
      expect(got.some((k) => k.startsWith(p.join(',') + '\t'))).toBe(false);
    expect(got.filter((k) => k.split('\t')[1] === '甲市東')).toEqual([
      '3405000,13300000\t甲市東\t',
      '3405000,13301000\t甲市東\t',
    ]);
    expect(R.hyou.kazu.repPlaced).toBe(2);
    expect(R.hyou.kazu.orphanRep).toBe(2);
  });
  it('(s1) mt_town に 無い id の 点 → 自分の 名の 町・shinki に 載る（在る 名なら mt_town の 町）', () => {
    expect(R.hyou.shinki).toEqual({ 甲市新町: 1, 甲市遠新: 1 });
    const got = sortPts(ptsOf(R.towns, R.pts));
    expect(got).toContain('3401000,13303000\t甲市新町\t');
    expect(got).toContain('3401000,13302000\t甲市本町\t');
  });
  it('(s7) 順：遠くて 捨てた 点の 町に 代表点・代表点と 同じ 座標の 点 → kumi', () => {
    const got = sortPts(ptsOf(R.towns, R.pts));
    expect(got).not.toContain(P(6, 0).join(',') + '\t甲市西\t');
    expect(got).toContain(R_NISHI.join(',') + '\t甲市北\t甲市西');
  });
});

describe('j3a3 異体字：寄らない 行だけ 2回目に 字を 寄せる（莱/萊・互換の 漢字）', () => {
  const tw2 = (sp, id, oaza) =>
    sp.town.push({
      lg_code: LA,
      machiaza_id: id,
      pref: '架空県',
      county: '',
      city: '甲市',
      ward: '',
      oaza_cho: oaza,
      chome: '',
      chome_number: '',
      koaza: '',
      ablt_date: '',
    });
  const ml2 = (sp, a, p) =>
    sp.mlit.push({ city: '甲市', a, b: '', p, num: '1', mae: '0', ato: '0', cols13: false });
  const HAKO = '箱\uFA10丘'; // 互換の 塚
  let sp;
  let src;
  let r;
  beforeAll(() => {
    sp = kihon();
    tw2(sp, '0030000', '萊丘'); // ABR は 萊
    tw2(sp, '0031000', '鳥塚丘'); // ABR は 普通の 塚
    tw2(sp, '0032000', '箱塚丘'); // ABR に 両方 在る（寄せると 2つ）
    tw2(sp, '0033000', HAKO);
    ml2(sp, '莱丘', P(2, 8)); // 1回目 寄らない → 2回目で 萊丘
    ml2(sp, '鳥\uFA10丘', P(2, 9)); // 1回目 寄らない → 2回目で 鳥塚丘
    ml2(sp, '箱塚丘', P(2, 10)); // 1回目で ちょうど1つ（寄せない＝2つ以上に しない）
    ml2(sp, HAKO, P(2, 11));
    ml2(sp, '萊無', P(2, 12)); // 2回目も 寄らない → M:
    src = mk(sp);
    r = KEN.buildPref(PREF, src);
  });
  it('build：4 行が 寄り・寄らない 行は NONE', () => {
    expect(r.yose.slice(-5)).toEqual([
      '甲市萊丘',
      '甲市鳥塚丘',
      '甲市箱塚丘',
      '甲市' + HAKO,
      'NONE',
    ]);
    expect(r.yose.slice(0, EXP_YOSE.length)).toEqual(EXP_YOSE);
  });
  it('kensa も 同じ 寄せ・G0 0 差', () => {
    expect(KENSA.make(PREF, src).yoseLines).toEqual(r.yose);
    const k = runKensa(src, tenFile(PREF, ptsOf(r.towns, r.pts)), r.yose);
    expect(k.status, k.stdout + k.stderr).toBe(0);
    expect(k.stdout).toMatch(/G0 ok/);
  });
  it('build の 2回目を 消すと 赤（kensa が 見つける）', () => {
    const y = r.yose.slice();
    y[y.length - 5] = 'NONE';
    const k = runKensa(src, tenFile(PREF, ptsOf(r.towns, r.pts)), y);
    expect(k.status).toBe(3);
  });
});

describe('j3a1b (g)〜(j)(o)(p)(y)', () => {
  const base = () => ptsOf(R.towns, R.pts);
  it('G0 の 基本：build の 出しを kensa が 読み直して 0 差', () => {
    const r = runKensa(SRC, tenFile(PREF, base()), R.yose);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toMatch(/G0 ok/);
  });
  it('(g) 町ずらし・市落とし・kumi 1つ 落とし → 赤', () => {
    const a = base().map((p) =>
      p[0] === 3400000 && p[1] === 13304000 ? [p[0], p[1], '甲市浜', []] : p
    );
    let r = runKensa(SRC, tenFile(PREF, a), R.yose);
    expect(r.status).toBe(3);
    expect(r.stdout).toMatch(/G0: 赤/);
    const b = base().filter((p) => !p[2].startsWith('乙市') && !p[2].startsWith('M:乙市'));
    r = runKensa(SRC, tenFile(PREF, b), R.yose);
    expect(r.status).toBe(3);
    expect(r.stdout).toMatch(/G0: 赤/);
    const c = base().map((p) =>
      p[0] === 3400000 && p[1] === 13303000 ? [p[0], p[1], p[2], ['甲市港']] : p
    );
    r = runKensa(SRC, tenFile(PREF, c), R.yose);
    expect(r.status).toBe(3);
    expect(r.stdout).toMatch(/G0: 赤/);
  });
  it('(h) 表の 各欄を 1つ 増やす／減らす → 赤（両向き）', () => {
    const muts = [
      (h) => h.nashi.push('甲市空'),
      (h) => h.nashi.pop(),
      (h) => h.zero.push('甲市空'),
      (h) => h.zero.pop(),
      (h) => (h.shinki['甲市新町'] += 1),
      (h) => (h.shinki['甲市新町'] -= 1),
      (h) => (h.shinki['甲市空'] = 1),
      (h) => delete h.shinki['甲市遠新'],
      (h) => (h.city['900044'] = { parcel: 'nashi' }),
      (h) => delete h.city[LB],
      (h) => (h.city[LC] = { parcel_pos: 'nashi', parcel: 'nashi' }),
      (h) => (h.kara['甲市岬'] += 1),
      (h) => (h.kara['甲市岬'] -= 1),
      (h) => delete h.kara['甲市港'],
      (h) => (h.mnashi[LA] += 1),
      (h) => (h.mnashi[LA] -= 1),
      (h) => (h.mnashi[LB] = 1),
    ];
    for (const k of Object.keys(EXP_HYOU.kazu)) {
      muts.push((h) => (h.kazu[k] += 1));
      muts.push((h) => (h.kazu[k] -= 1));
    }
    for (const m of muts) {
      const h = JSON.parse(JSON.stringify(EXP_HYOU));
      m(h);
      expect(KEN.hyouChigai(h, R.hyou).length, m.toString()).toBeGreaterThan(0);
    }
    expect(KEN.hyouChigai(undefined, R.hyou).length).toBeGreaterThan(0);
  });
  it('(i) nashi の 町に 点・zero の 町が 点を 取り戻す・zero に 無い 町が 点 0 → 赤', () => {
    const a = kihon();
    a.rsdt.push({
      lg_code: LA,
      machiaza_id: '0010000',
      blk_id: '900',
      rsdt_id: '001',
      rsdt2_id: '',
      city: '甲市',
      ward: '',
      oaza_cho: '',
      chome: '',
      koaza: '',
      ablt_date: '',
    });
    a.rpos.push({
      lg_code: LA,
      machiaza_id: '0010000',
      blk_id: '900',
      rsdt_id: '001',
      rsdt2_id: '',
      rsdt_addr_flg: '1',
      rep_lat: s5(P(1, 9)[0]),
      rep_lon: s5(P(1, 9)[1]),
      rep_srid: 'EPSG:6668',
    });
    expect(KEN.hyouChigai(EXP_HYOU, KEN.buildPref(PREF, mk(a)).hyou)).toContainEqual([
      'nashi',
      '消えた 甲市南',
    ]);
    const b = kihon();
    b.rpos.find((r) => r.rep_lat === s5(OKI[0]) && r.rep_lon === s5(OKI[1])).rep_lat = s5(
      P(1, 9)[0]
    );
    expect(KEN.hyouChigai(EXP_HYOU, KEN.buildPref(PREF, mk(b)).hyou)).toContainEqual([
      'zero',
      '消えた 甲市沖',
    ]);
    const c = kihon();
    c.mlit.find((r) => r.b === '梅谷').p = [3300000, 13306000];
    expect(KEN.hyouChigai(EXP_HYOU, KEN.buildPref(PREF, mk(c)).hyou)).toContainEqual([
      'zero',
      '増えた 甲市梅',
    ]);
  });
  it('(j) 市を 跨ぐ id：乙市の 0001001 は 乙市本町（甲市本町で ない）', () => {
    const got = sortPts(ptsOf(R.towns, R.pts));
    expect(got).toContain('3408000,13300000\t乙市本町\t');
    expect(R.lgOfT.get('乙市本町')).toBe(LB);
    expect(R.lgOfT.get('甲市本町')).toBe(LA);
  });
  it('(o) 50.1km 捨て・49.9km 残す（far20）・市に 代表点 無し → 残す・M: と shinki は 市の 代表点と 比べる', () => {
    const got = sortPts(ptsOf(R.towns, R.pts));
    expect(got.some((k) => k.startsWith(P(6, 0).join(',') + '\t'))).toBe(false); // 50.1
    expect(got).toContain(P(7, 0).join(',') + '\t甲市中\t'); // 49.9
    expect(got).toContain(P(8, 3).join(',') + '\tM:乙市謎\t'); // 市に 代表点 無し
    for (const p of [OKI, ENSHIN, M_FAR])
      expect(got.some((k) => k.startsWith(p.join(',') + '\t'))).toBe(false);
    expect(got).toContain(P(1, 3).join(',') + '\t甲市新町\t'); // shinki・市の 代表点の 近く
    expect(R.hyou.kazu.far50).toBe(4);
    expect(R.hyou.kazu.far20).toBe(1);
    expect(R.hyou.kazu.cityMed).toBe(3); // J3b1a：乙市は 代表点も 孤立も 無い → 市の 中央値と 比べて 残る
  });
  it('(p) shinki の 町が 増えた → 赤', () => {
    const a = kihon();
    a.rsdt.push({
      lg_code: LA,
      machiaza_id: '0022000',
      blk_id: '901',
      rsdt_id: '001',
      rsdt2_id: '',
      city: '甲市',
      ward: '',
      oaza_cho: '増町',
      chome: '',
      koaza: '',
      ablt_date: '',
    });
    a.rpos.push({
      lg_code: LA,
      machiaza_id: '0022000',
      blk_id: '901',
      rsdt_id: '001',
      rsdt2_id: '',
      rsdt_addr_flg: '1',
      rep_lat: s5(P(1, 9)[0]),
      rep_lon: s5(P(1, 9)[1]),
      rep_srid: 'EPSG:6668',
    });
    const d = KEN.hyouChigai(EXP_HYOU, KEN.buildPref(PREF, mk(a)).hyou);
    expect(d.some((x) => x[0] === 'shinki' && x[1].startsWith('甲市増町'))).toBe(true);
  });
  it('(y) 距離の 期待値（手で 計算した 3 点・d=111.32×√((Δ経度×cos 平均緯度)²+Δ緯度²)）', () => {
    // 真南 0.45006 度：111.32×0.45006＝50.1006792／真南 0.44826 度：111.32×0.44826＝49.9003032
    // 34 度で 真東 0.1 度：111.32×0.1×cos34°＝11.132×0.8290375726＝9.2288463
    const pts = [
      [[3406000, 13300000, 3360994, 13300000], 50.1006792],
      [[3407000, 13300000, 3362174, 13300000], 49.9003032],
      [[3400000, 13300000, 3400000, 13310000], 9.2288463],
    ];
    for (const [a, km] of pts) {
      expect(KEN.kmDeg(...a)).toBeCloseTo(km, 6);
      expect(KENSA.distKm(...a)).toBeCloseTo(km, 6);
    }
  });
});

describe('j3a2 (r)(r2)(t)(u)(v)(w)', () => {
  const base = () => ptsOf(R.towns, R.pts);
  it('(r) 寄らない 行・2つに 寄る 行 → M: の 鍵（市＋国交省の 大字／小字・町名 無し は 市）', () => {
    expect(R.yose[3]).toBe('MANY');
    const got = sortPts(base());
    expect(got).toContain(P(2, 2).join(',') + '\tM:甲市竹\t');
    expect(got).toContain(P(3, 0).join(',') + '\tM:甲市無名\t');
    expect(got).toContain(P(3, 3).join(',') + '\tM:甲市\t');
    expect(R.hyou.mnashi).toEqual({ [LA]: 1 });
  });
  it('(r2) J の 測り：号から 160.9m → 捨て・161.1m → 残す・置いた 代表点から 150m → 捨て・遠点で 捨てた 点の そば → 残す', () => {
    // kx＝J.kxOf(34.04)＝54303。d＝√((Δlo×kx)²+(Δla×65536)²)/65536×1.1132
    // M_A：Δla 63・Δlo 157 → √(130.0911²+63²)×1.1132＝144.5401×1.1132＝160.9041
    // M_B：Δla 45・Δlo 166 → √(137.5487²+45²)×1.1132＝144.7228×1.1132＝161.1037
    expect(J.kxOf(M_A[0])).toBe(54303);
    expect(KEN.mJ(M_A[0], M_A[1], ...P(4, 0))).toBeCloseTo(160.9041, 3);
    expect(KENSA.distJ(M_A[0], M_A[1], ...P(4, 0), J.kxOf(M_A[0]))).toBeCloseTo(160.9041, 3);
    expect(KEN.mJ(M_B[0], M_B[1], ...P(4, 2))).toBeCloseTo(161.1037, 3);
    expect(KEN.mJ(M_REP[0], M_REP[1], ...P(5, 0))).toBeCloseTo(149.1688, 3); // 134×1.1132
    const got = sortPts(base());
    expect(got.some((k) => k.startsWith(M_A.join(',') + '\t'))).toBe(false);
    expect(got).toContain(M_B.join(',') + '\tM:甲市無名\t');
    expect(got.some((k) => k.startsWith(M_REP.join(',') + '\t'))).toBe(false);
    expect(got).toContain(M_C.join(',') + '\tM:甲市無名\t');
    expect(R.hyou.kazu.mDrop).toBe(2);
    expect(R.hyou.kazu.mHole80).toBe(2);
  });
  it('(t) 同じ 座標の 2 町 → 点 1つ・源の 順・小さい 鍵・kumi', () => {
    const got = sortPts(base());
    expect(got.filter((k) => k.startsWith('3400000,'))).toEqual(
      sortPts(EXP_PTS.filter((p) => p[0] === 3400000))
    );
    expect(R.hyou.kazu.kumiABR).toBe(5);
    expect(R.hyou.kazu.kumiM).toBe(1);
    expect(got).toContain(P(3, 2).join(',') + '\tM:甲市無名\tM:甲市謎');
  });
  it('(u) 代表点が 他の 町の 点と 同じ 座標 → その 点の kumi に 入る（置かない）', () => {
    const got = sortPts(base());
    expect(got.filter((k) => k.startsWith(R_NISHI.join(',') + '\t'))).toEqual([
      R_NISHI.join(',') + '\t甲市北\t甲市西',
    ]);
  });
  it('(v) G0：町の 付け替え・M: の 字 1字・kumi の 順 → 赤', () => {
    const a = base().map((p) =>
      p[0] === P(7, 0)[0] && p[1] === P(7, 0)[1] ? [p[0], p[1], '甲市本町', []] : p
    );
    let r = runKensa(SRC, tenFile(PREF, a), R.yose);
    expect(r.status).toBe(3);
    const b = base().map((p) =>
      p[0] === P(3, 0)[0] && p[1] === P(3, 0)[1] ? [p[0], p[1], 'M:甲市無明', []] : p
    );
    r = runKensa(SRC, tenFile(PREF, b), R.yose);
    expect(r.status).toBe(3);
    expect(r.stdout).toMatch(/G0: 赤/);
    const f = tenFile(PREF, base());
    const i = f.pts.findIndex((p) => p[0] === 3400000 && p[1] === 13303000);
    f.pts[i] = [f.pts[i][0], f.pts[i][1], f.pts[i][2], [...f.pts[i][3]].reverse()];
    r = runKensa(SRC, f, R.yose);
    expect(r.status).toBe(3);
  });
  it('(w) 端末の 引き：M: の 近く → M: の 字・ABR の 点の そば → ABR・捨てた M: の 座標で 80m に 点 無し → null', () => {
    const pts = base().map((p) => ({ la: p[0], lo: p[1], t: p[2] }));
    expect(J.decide({ la: M_B[0], lo: M_B[1] + 3 }, pts).t).toBe('M:甲市無名');
    expect(J.decide({ la: P(4, 0)[0] + 5, lo: P(4, 0)[1] }, pts).t).toBe('甲市本町');
    expect(J.decide({ la: M_A[0], lo: M_A[1] }, pts)).toBeNull();
    expect(J.decide({ la: M_REP[0], lo: M_REP[1] }, pts)).toBeNull();
  });
});

describe('j3a3 寄せ (x1)(x2)(x3)(x5)(x6)(x7)', () => {
  const base = () => ptsOf(R.towns, R.pts);
  it('(x1) 同じ 名の 町が 2つの 市：乙市の 行を 甲市の 本町に 付けた → 赤', () => {
    expect(R.yose[19]).toBe('乙市本町');
    const y = [...R.yose];
    y[19] = '甲市本町';
    const a = base().map((p) =>
      p[0] === P(8, 1)[0] && p[1] === P(8, 1)[1] ? [p[0], p[1], '甲市本町', []] : p
    );
    const r = runKensa(SRC, tenFile(PREF, a), y);
    expect(r.status).toBe(3);
    expect(r.stdout).toMatch(/G0: 赤/);
  });
  it('(x2) 段ごとに 1本ずつ 寄る（X・M0・M1・K(a+b)・XA・XZ(a+b)・XZ(a)）', () => {
    expect(R.yose.slice(0, 8)).toEqual([
      '甲市桜町',
      '甲市大字松',
      '甲市字竹',
      'MANY',
      '甲市梅',
      '甲市東大字桃',
      '甲市岡字柿',
      '甲市南字栗',
    ]);
  });
  it('(x3) 決まらない 行に 町が 付いた・yose.txt の 1行を 変える／1行 消す → 赤', () => {
    const ten = tenFile(PREF, base());
    let y = [...R.yose];
    y[9] = '甲市桜町';
    let r = runKensa(SRC, ten, y);
    expect(r.status).toBe(3);
    expect(r.stdout).toMatch(/寄せ/);
    y = [...R.yose];
    y[1] = '甲市大字竹';
    r = runKensa(SRC, ten, y);
    expect(r.status).toBe(3);
    y = [...R.yose];
    y.splice(5, 1);
    r = runKensa(SRC, ten, y);
    expect(r.status).toBe(3);
  });
  it('(x5) 漢数字（〇 は 位取り・十 は 足し算）・全角数字・ヶ・空白', () => {
    for (const K of [KEN.K, KENSA.K]) {
      expect(K('一〇条')).toBe('10条');
      expect(K('十一条')).toBe('11条');
      expect(K('二十三丁目')).toBe('23丁目');
      expect(K('一二線')).toBe('12線');
      expect(K('二〇地割')).toBe('20地割');
      expect(K('１２番')).toBe('12番');
      expect(K('霞ヶ丘 東')).toBe('霞ケ丘東');
      expect(K('一の谷')).toBe('一の谷');
    }
    for (const M of [KEN, KENSA]) {
      expect(M.N('大字松')).toBe('松');
      expect(M.N('字竹')).toBe('竹');
      expect(M.A('東大字桃')).toBe('東桃');
      expect(M.Z('岡大字字柿')).toBe('岡柿');
    }
  });
  it('(x6) machiaza 2つが 同じ townKey → ちょうど 1つ', () => {
    expect(R.yose[8]).toBe('甲市本町');
  });
  it('(x7) shinki の 町の 名の 行は 寄らない（M:）', () => {
    expect(R.yose[10]).toBe('NONE');
    expect(sortPts(base())).toContain(P(3, 1).join(',') + '\tM:甲市新町\t');
  });
});

// ---------- 多角形の門の 県まるごとの表（daikome_j3a4 要件5）----------
describe('j3a4 多角形の門（県まるごとの表）', () => {
  const { polyMon } = require(path.join(ROOT, 'scripts', 'build-jusho-ten.js'));
  const fsx = require('fs');
  const polyTowns = (name) => {
    const w = {};
    new Function(
      'window',
      fsx.readFileSync(path.join(ROOT, 'data', 'town-polygons-' + name + '.js'), 'utf8')
    )(w);
    return w['TOWN_POLYGONS_' + name.toUpperCase()].items.map((it) =>
      J.townKey(it.c, '', it.n, '')
    );
  };
  const tables = () => ({
    ...JSON.parse(
      fsx.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'jusho-machi-taiou.json'), 'utf8')
    ),
    ...JSON.parse(
      fsx.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'jusho-machi-taiou-ken.json'), 'utf8')
    ),
  });
  // 表に 在る 左は mt_town に 無い 物として、それ以外の 多角形の 町と 右の 町を 全部 mt_town に 置く
  const fakeLive = (name) => {
    const t = tables();
    const s = new Set(polyTowns(name).filter((p) => !(p in t)));
    for (const v of Object.values(t)) for (const x of v === null ? [] : [].concat(v)) s.add(x);
    return s;
  };
  const kiru = (fn) => {
    try {
      fn();
    } catch (e) {
      return e;
    }
    return null;
  };

  it('(k3) null の左は 門③ を 通り mon.poly.nashi に 載る・配列の右も 通る', () => {
    const m38 = polyMon('38', { liveT: fakeLive('ehime') });
    expect(m38.nashi).toEqual(
      [
        '上島町えびす',
        '上島町因幡',
        '上島町大木',
        '上島町新川',
        '上島町春日',
        '上島町東',
        '上島町江の島',
        '上島町西',
        '上島町高井神島',
      ].sort()
    );
    const m37 = polyMon('37', { liveT: fakeLive('kagawa') });
    expect(m37.nashi).toEqual([]);
  });

  it('(k2) 右の 配列の 1つが mt_town に 無い → exit3（門④）', () => {
    const live = fakeLive('kagawa');
    live.delete('土庄町淵崎甲');
    const e = kiru(() => polyMon('37', { liveT: live }));
    expect(e && e.code).toBe(3);
    expect(e.message).toContain('土庄町淵崎甲');
  });

  it('(k2b) 表に 無い 多角形の 町 → exit3（門③）', () => {
    const live = fakeLive('ehime');
    const t = tables();
    const one = polyTowns('ehime').find((p) => !(p in t));
    live.delete(one);
    const e = kiru(() => polyMon('38', { liveT: live }));
    expect(e && e.code).toBe(3);
    expect(e.message).toContain('門③');
  });

  it('(k4) 右が 数 → exit3（門④ の 形）', () => {
    const live = fakeLive('kagawa');
    const orig = fsx.readFileSync;
    const spy = vi.spyOn(fsx, 'readFileSync').mockImplementation((f, ...a) => {
      if (String(f).endsWith('jusho-machi-taiou-ken.json'))
        return JSON.stringify({ ...JSON.parse(orig(f, 'utf8')), 土庄町小部: 5 });
      return orig(f, ...a);
    });
    try {
      const e = kiru(() => polyMon('37', { liveT: live }));
      expect(e && e.code).toBe(3);
      expect(e.message).toContain('形が 違う');
    } finally {
      spy.mockRestore();
    }
  });
});

// ---------- J3b1a 遠点の 市の 比べ先（孤立した 代表点・市の 中央値）＝daikome_j3b1a_v2 要件1〜5 ----------
describe('J3b1a 市の 比べ先（孤立した 代表点・中央値）', () => {
  // 乙市（LB）の 点＝号 P(8,0)・寄った 国交省 P(8,1)・M: P(8,3)。距離は 紙の 式で 手で 計算（真南 0.45006 度＝50.1006792 km・0.44826 度＝49.9003032 km）
  const run = (a) => {
    const src = mk(a);
    const r = KEN.buildPref(PREF, src);
    const got = sortPts(ptsOf(r.towns, r.pts));
    const k = KENSA.make(PREF, src);
    expect(k.pts.map((p) => keyOfPt([p.la, p.lo, p.t, p.kumi])).sort(), 'kensa も 同じ 点').toEqual(
      got
    );
    return { r, got };
  };
  const has = (got, p) => got.some((k) => k.startsWith(p.join(',') + '\t'));
  // 乙市本町（LB 0001001）の 号を 1つ 足す（(p) と 同じ 行の 形）
  const addGou = (sp, p) => {
    const blk = '9' + String(++sp.seq).padStart(2, '0');
    sp.rsdt.push({
      lg_code: LB,
      machiaza_id: '0001001',
      blk_id: blk,
      rsdt_id: '001',
      rsdt2_id: '',
      city: '乙市',
      ward: '',
      oaza_cho: '本町',
      chome: '',
      koaza: '',
      ablt_date: '',
    });
    sp.rpos.push({
      lg_code: LB,
      machiaza_id: '0001001',
      blk_id: blk,
      rsdt_id: '001',
      rsdt2_id: '',
      rsdt_addr_flg: '1',
      rep_lat: s5(p[0]),
      rep_lon: s5(p[1]),
      rep_srid: 'EPSG:6668',
    });
  };
  it('(f1) 市に 孤立した 代表点だけ → それと 比べる：50.1006792 km → 3点 捨て・cityOrphan 3', () => {
    const a = kihon();
    a.tpos.push({
      lg_code: LB,
      machiaza_id: '0050000',
      rsdt_addr_flg: '0',
      rep_lat: s5(3362994),
      rep_lon: s5(13300000),
      rep_srid: 'EPSG:6668',
    });
    const { r, got } = run(a);
    for (const p of [P(8, 0), P(8, 1), P(8, 3)]) expect(has(got, p)).toBe(false);
    expect(r.hyou.kazu.cityOrphan).toBe(3);
    expect(r.hyou.kazu.cityMed).toBe(0);
    expect(r.hyou.kazu.far50).toBe(4 + 3);
    expect(r.hyou.kazu.orphanRep).toBe(3);
  });
  it('(f1b)(f5) 孤立した 代表点から 49.9003032 km → 残す（far20）・孤立した 代表点は 点に ならない', () => {
    const a = kihon();
    a.tpos.push({
      lg_code: LB,
      machiaza_id: '0050000',
      rsdt_addr_flg: '0',
      rep_lat: s5(3363174),
      rep_lon: s5(13300000),
      rep_srid: 'EPSG:6668',
    });
    const { r, got } = run(a);
    expect(got).toContain(P(8, 0).join(',') + '\t乙市本町\t');
    expect(has(got, [3363174, 13300000])).toBe(false);
    expect(r.hyou.kazu.cityOrphan).toBe(3);
    expect(r.hyou.kazu.far20).toBe(1 + 3);
  });
  it('(f2) 他の 市（甲市）の 孤立した 代表点は 乙市の 比べ先に ならない（乙市は 中央値のまま）', () => {
    const a = kihon();
    a.tpos.push({
      lg_code: LA,
      machiaza_id: '0098000',
      rsdt_addr_flg: '0',
      rep_lat: s5(3362994),
      rep_lon: s5(13300000),
      rep_srid: 'EPSG:6668',
    });
    const { r, got } = run(a);
    expect(got).toContain(P(8, 0).join(',') + '\t乙市本町\t');
    expect(r.hyou.kazu.cityMed).toBe(3);
    expect(r.hyou.kazu.cityOrphan).toBe(0);
  });
  it('(f3)(f4) 中央値＝下の 真ん中（4点・1番目）＝(3408000,13300000)：50.1006792 km → 捨て・49.9003032 km → 残す', () => {
    const a = kihon();
    // 乙市の 点 la [3362994,3408000,3408000,3408000]・lo [13300000,13300000,13301000,13303000] → 下の 真ん中 (3408000,13300000)
    addGou(a, [3362994, 13300000]);
    let { r, got } = run(a);
    expect(has(got, [3362994, 13300000])).toBe(false);
    expect(got).toContain(P(8, 0).join(',') + '\t乙市本町\t');
    expect(r.hyou.kazu.cityMed).toBe(4);
    expect(r.hyou.kazu.far50).toBe(4 + 1);
    const b = kihon();
    addGou(b, [3363174, 13300000]);
    ({ r, got } = run(b));
    expect(got).toContain('3363174,13300000\t乙市本町\t');
    expect(r.hyou.kazu.far20).toBe(1 + 1);
  });
  it('孤立した 代表点の 座標が 空・系が 違う → 使わず orphanBad に 数える（止めない）', () => {
    const a = kihon();
    a.tpos.push({
      lg_code: LB,
      machiaza_id: '0050000',
      rsdt_addr_flg: '0',
      rep_lat: '',
      rep_lon: '',
      rep_srid: 'EPSG:6668',
    });
    a.tpos.push({
      lg_code: LB,
      machiaza_id: '0051000',
      rsdt_addr_flg: '0',
      rep_lat: s5(3362994),
      rep_lon: s5(13300000),
      rep_srid: 'EPSG:4326',
    });
    const { r, got } = run(a);
    expect(r.hyou.kazu.orphanBad).toBe(2);
    expect(r.hyou.kazu.cityMed).toBe(3);
    expect(got).toContain(P(8, 0).join(',') + '\t乙市本町\t');
  });
  it('(f6) 表の cityOrphan・cityMed・orphanBad を ±1 → 赤', () => {
    const r = KEN.buildPref(PREF, mk(kihon()));
    for (const k of ['cityOrphan', 'cityMed', 'orphanBad'])
      for (const d of [1, -1]) {
        const e = JSON.parse(JSON.stringify(EXP_HYOU));
        e.kazu[k] += d;
        expect(KEN.hyouChigai(e, r.hyou).length, k + d).toBeGreaterThan(0);
      }
  });
});
