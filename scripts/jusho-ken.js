// ============================================================
// 県の 住所の 点（J3a・2026-12-19）＝build 側の 芯。CLI は scripts/build-jusho-ten.js（--pref NN --src DIR --out F）
//   出来上がりの定め＝C:/Users/zeroa/reports/ の daikome_j3a1_v10・j3a1b_v10・j3a2_v10・j3a3_yose_v10（2026-12-19）
//   別の読み手＝scripts/jusho-kensa.js（紙から 別に 書いた 物・ここを 呼ばない）。共有は js/jusho-kotae.js の townKey・decToInt・kxOf だけ
//   出典: デジタル庁「アドレス・ベース・レジストリ」（PDL1.0）を加工・「街区レベル位置参照情報 国土交通省」を加工
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const J = require(path.join(__dirname, '..', 'js', 'jusho-kotae.js'));

class Mon extends Error {
  constructor(msg) {
    super(msg);
    this.code = 3;
  }
}

// ---------- zip（外の unzip を 使わない・stored と deflate だけ）----------
function zipEntries(file) {
  const b = fs.readFileSync(file);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Mon(`zip が 読めない: ${file}`);
  const n = b.readUInt16LE(e + 10);
  let p = b.readUInt32LE(e + 16);
  const out = [];
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Mon(`zip の 目次が 壊れている: ${file}`);
    const method = b.readUInt16LE(p + 10);
    const csize = b.readUInt32LE(p + 20);
    const usize = b.readUInt32LE(p + 24);
    const nl = b.readUInt16LE(p + 28);
    const xl = b.readUInt16LE(p + 30);
    const cl = b.readUInt16LE(p + 32);
    const off = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nl);
    if (csize === 0xffffffff || usize === 0xffffffff || off === 0xffffffff)
      throw new Mon(`zip64 は 読まない: ${file} ${name}`);
    out.push({ name, method, csize, off });
    p += 46 + nl + xl + cl;
  }
  return { b, out };
}
function zipRead(z, ent) {
  const b = z.b;
  const p = ent.off;
  if (b.readUInt32LE(p) !== 0x04034b50) throw new Mon(`zip の 中身が 壊れている: ${ent.name}`);
  const s = p + 30 + b.readUInt16LE(p + 26) + b.readUInt16LE(p + 28);
  const raw = b.subarray(s, s + ent.csize);
  if (ent.method === 0) return raw;
  if (ent.method === 8) return zlib.inflateRawSync(raw);
  throw new Mon(`zip の 縮め方 ${ent.method} は 読まない: ${ent.name}`);
}
// 1つの zip の 中の CSV を 1つ（.csv が ちょうど 1つ）
function zipCsvText(file, dec) {
  const z = zipEntries(file);
  const c = z.out.filter((x) => /\.csv$/i.test(x.name));
  if (c.length !== 1) throw new Mon(`zip の 中の CSV が ${c.length} 個: ${file}`);
  const buf = zipRead(z, c[0]);
  return dec ? new TextDecoder(dec).decode(buf) : buf.toString('utf8');
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// ---------- CSV ----------
function splitLines(text) {
  const a = text.replace(/^\uFEFF/, '').split('\n');
  for (let i = 0; i < a.length; i++) if (a[i].endsWith('\r')) a[i] = a[i].slice(0, -1);
  while (a.length && a[a.length - 1] === '') a.pop();
  return a;
}
function csvQ(l) {
  const o = [];
  let cur = '';
  let q = false;
  for (const ch of l) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) {
      o.push(cur);
      cur = '';
    } else cur += ch;
  }
  o.push(cur);
  return o;
}
// ABR（引用符なし）。見出しの 名で 列を 引く。要る 列が 無い→exit3
function abrRows(file, need) {
  const L = splitLines(zipCsvText(file));
  const h = (L[0] || '').split(',');
  const ix = {};
  for (const k of need) {
    ix[k] = h.indexOf(k);
    if (ix[k] < 0) throw new Mon(`列 ${k} が 無い: ${file}`);
  }
  const n = h.length;
  const rows = [];
  for (let i = 1; i < L.length; i++) {
    const c = L[i].split(',');
    if (c.length !== n)
      throw new Mon(`列の 数が ${c.length}（${n} の はず）: ${file} ${i + 1} 行目`);
    rows.push(c);
  }
  return { ix, rows };
}

// ---------- 座標（j3a1 要件8）----------
function coord(latS, lonS, where) {
  const la = J.decToInt(latS);
  const lo = J.decToInt(lonS);
  if (la == null || lo == null)
    throw new Mon(`座標が 読めない（字・負）: ${where} ${latS},${lonS}`);
  if (la < 2000000 || la > 4600000 || lo < 12200000 || lo > 15400000)
    throw new Mon(`座標が 範囲の 外: ${where} ${latS},${lonS}`);
  return [la, lo];
}

// ---------- 寄せの 字の 直し（j3a3）----------
const zen2n = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
const KN = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function kan2n(t) {
  if (!t.includes('十')) return String(Number([...t].map((c) => KN[c]).join('')));
  let n = 0;
  let cur = 0;
  for (const ch of t) {
    if (ch === '十') {
      n += (cur || 1) * 10;
      cur = 0;
    } else cur = KN[ch];
  }
  return String(n + cur);
}
const K = (s) =>
  zen2n(s)
    .replace(/[〇一二三四五六七八九十]+(?=(条|丁目|丁|線|号|番|区|地割))/g, kan2n)
    .replace(/[ヶヵ]/g, 'ケ')
    .replace(/\s/g, '');
const N = (s) => K(s).replace(/^大?字/, '');
const A = (s) => K(s).replace(/大字/g, '');
const Z = (s) => K(s).replace(/大?字/g, '');
const ke = (s) => s.replace(/[ヶヵ]/g, 'ケ');
// 異体字の 寄せ（j3a3：寄らない 行だけ 2回目に 使う）＝互換の 漢字（U+F900〜FAFF）は NFKC・ほかは 測った 11組
const ITAI = {
  萊: '莱',
  德: '徳',
  屛: '屏',
  驒: '騨',
  薮: '藪',
  鷗: '鴎',
  藏: '蔵',
  菟: '莵',
  條: '条',
  劔: '剣',
  搔: '掻',
};
const F = (s) =>
  String(s)
    .replace(/[\uF900-\uFAFF]/g, (c) => c.normalize('NFKC'))
    .replace(/[萊德屛驒薮鷗藏菟條劔搔]/g, (c) => ITAI[c]);
const I = (s) => s;

// ---------- 距離 ----------
// 遠点（j3a1b 要件1）km・度
function kmDeg(la1, lo1, la2, lo2) {
  const a1 = la1 / 1e5;
  const a2 = la2 / 1e5;
  const c = Math.cos((((a1 + a2) / 2) * Math.PI) / 180);
  return 111.32 * Math.sqrt((((lo1 - lo2) / 1e5) * c) ** 2 + (a1 - a2) ** 2);
}
// M: の 161m（j3a2 要件3）＝J の 測り・kx は M: の la
function mJ(qa, qo, a, o) {
  const kx = J.kxOf(qa);
  const dx = (o - qo) * kx;
  const dy = (a - qa) * 65536;
  return (Math.sqrt(dx * dx + dy * dy) / 65536) * 1.1132;
}
const cmpS = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---------- 本体 ----------
// 源の 順（j3a2 要件5）
const S_GOU = 0;
const S_CHI = 1;
const S_MLIT = 2;
const S_REP = 3;

function buildPref(pref, src) {
  if (!/^\d\d$/.test(pref)) throw new Mon('--pref は 2 桁');
  const d = path.join(src, 'pref' + pref);
  const zips = {};
  const reg = (f) => {
    if (!fs.existsSync(f)) throw new Mon(`元が 無い: ${f}`);
    const st = fs.statSync(f);
    zips[path.relative(src, f).replace(/\\/g, '/')] = {
      sha256: sha256(f),
      hi: st.mtime.toISOString().slice(0, 10),
    };
    return f;
  };
  const kazu = {
    attrOnly: 0,
    orphanRep: 0,
    orphanBad: 0,
    cityOrphan: 0,
    cityMed: 0,
    far20: 0,
    far50: 0,
    mDrop: 0,
    mHole80: 0,
    kumiABR: 0,
    kumiM: 0,
    repPlaced: 0,
  };
  const kara = {};
  const shinki = {};
  const city = {};
  const mnashi = {};

  // 町（mt_town・廃止の日が 空）
  const T = abrRows(reg(path.join(d, `mt_town_pref${pref}.csv.zip`)), [
    'lg_code',
    'machiaza_id',
    'county',
    'city',
    'ward',
    'oaza_cho',
    'chome',
    'chome_number',
    'koaza',
    'ablt_date',
  ]);
  const ti = T.ix;
  const live = new Map(); // lg+id → townKey
  const lgOfT = new Map();
  const lgOfM = new Map(); // M: の 町 → 市（--city の 試しだけ）
  const cityOf = new Map(); // ke(郡+市+区) → {city, ward, lg}
  const noCounty = new Map(); // ke(市+区) → Set(ke(郡+市+区))
  const X = new Map();
  const M0 = new Map();
  const M1 = new Map();
  const put = (m, k, v) => (m.get(k) || m.set(k, new Set()).get(k)).add(v);
  const lgs = new Set();
  for (const c of T.rows) {
    if (c[ti.ablt_date]) continue;
    const O = c[ti.oaza_cho];
    const C = c[ti.chome];
    const S = c[ti.koaza];
    const t = J.townKey(c[ti.city], c[ti.ward], O || S, C);
    live.set(c[ti.lg_code] + c[ti.machiaza_id], t);
    lgOfT.set(t, c[ti.lg_code]);
    lgs.add(c[ti.lg_code]);
    const ck = ke(c[ti.county] + c[ti.city] + c[ti.ward]);
    if (!cityOf.has(ck)) cityOf.set(ck, { city: c[ti.city], ward: c[ti.ward], lg: c[ti.lg_code] });
    put(noCounty, ke(c[ti.city] + c[ti.ward]), ck);
    // 引き名（j3a3）
    const n = c[ti.chome_number];
    const cc = C ? (n ? zen2n(n) + '丁目' : N(C)) : '';
    const B = O ? O + cc : S;
    for (const [p, f] of [
      ['', I],
      ['f', F],
    ]) {
      put(X, p + ck + '|' + K(f(B)), t);
      if (C) put(X, p + ck + '|' + K(f(O + C)), t);
      if (O && S) put(X, p + ck + '|' + K(f(O + S)), t);
      if (O.includes('大字')) put(X, p + ck + '|A|' + A(f(O + C)), t);
      if (O.includes('字')) put(X, p + ck + '|Z|' + Z(f(O + cc)), t);
      put(M0, p + ck + '|' + N(f(B)), t);
      put(M1, p + ck + '|' + N(f(B)) + '|' + N(f(O ? S : '')), t);
    }
  }
  const liveT = new Set(live.values());

  // 点の 置き場（並びの 配列）
  const PLa = [];
  const PLo = [];
  const PT = [];
  const PS = [];
  const PLg = [];
  const hasCoord = new Set();
  const add = (la, lo, t, s, lg) => {
    PLa.push(la);
    PLo.push(lo);
    PT.push(t);
    PS.push(s);
    PLg.push(lg);
    hasCoord.add(t);
  };
  const ownT = (lg, mid, ownKey) => {
    const lv = live.get(lg + mid);
    if (lv !== undefined) return lv;
    return ownKey;
  };
  const srid = (v, ok, where) => {
    if (!ok.includes(v)) throw new Mon(`座標の 系が ${v}: ${where}`);
  };

  // 号（j3a1 要件6）
  const R = abrRows(reg(path.join(d, `mt_rsdtdsp_rsdt_pref${pref}.csv.zip`)), [
    'lg_code',
    'machiaza_id',
    'blk_id',
    'rsdt_id',
    'rsdt2_id',
    'city',
    'ward',
    'oaza_cho',
    'chome',
    'koaza',
    'ablt_date',
  ]);
  const ri = R.ix;
  const rT = new Map();
  for (const c of R.rows) {
    if (c[ri.ablt_date]) continue;
    const k = [c[ri.lg_code], c[ri.machiaza_id], c[ri.blk_id], c[ri.rsdt_id], c[ri.rsdt2_id]].join(
      ','
    );
    rT.set(k, [
      ownT(
        c[ri.lg_code],
        c[ri.machiaza_id],
        J.townKey(c[ri.city], c[ri.ward], c[ri.oaza_cho] || c[ri.koaza], c[ri.chome])
      ),
      c[ri.lg_code],
    ]);
  }
  R.rows = null;
  const RP = abrRows(reg(path.join(d, `mt_rsdtdsp_rsdt_pos_pref${pref}.csv.zip`)), [
    'lg_code',
    'machiaza_id',
    'blk_id',
    'rsdt_id',
    'rsdt2_id',
    'rep_lon',
    'rep_lat',
    'rep_srid',
  ]);
  const pi = RP.ix;
  for (const c of RP.rows) {
    const k = [c[pi.lg_code], c[pi.machiaza_id], c[pi.blk_id], c[pi.rsdt_id], c[pi.rsdt2_id]].join(
      ','
    );
    const v = rT.get(k);
    if (!v) continue;
    const t = v[0];
    if (!c[pi.rep_lat] && !c[pi.rep_lon]) {
      kara[t] = (kara[t] || 0) + 1;
      continue;
    }
    srid(c[pi.rep_srid], ['EPSG:6668'], '号 ' + k);
    const [la, lo] = coord(c[pi.rep_lat], c[pi.rep_lon], '号 ' + k);
    if (!liveT.has(t)) shinki[t] = (shinki[t] || 0) + 1;
    add(la, lo, t, S_GOU, v[1]);
  }
  RP.rows = null;
  rT.clear();

  // 地番（rsdt_addr_flg=0・廃止の日が 空）
  const pd = path.join(d, 'parcel');
  const ad = path.join(d, 'parcel_attr');
  const posF = new Set(
    fs.existsSync(pd)
      ? fs.readdirSync(pd).filter((x) => /^mt_parcel_pos_city\d+\.csv\.zip$/.test(x))
      : []
  );
  const attrF = new Set(
    fs.existsSync(ad)
      ? fs.readdirSync(ad).filter((x) => /^mt_parcel_city\d+\.csv\.zip$/.test(x))
      : []
  );
  const plgs = new Set([...lgs, ...[...posF, ...attrF].map((x) => x.match(/city(\d+)/)[1])]);
  for (const lg of [...plgs].sort()) {
    const pf = `mt_parcel_pos_city${lg}.csv.zip`;
    const af = `mt_parcel_city${lg}.csv.zip`;
    const hp = posF.has(pf);
    const ha = attrF.has(af);
    if (!hp || !ha) {
      city[lg] = {};
      if (!hp) city[lg].parcel_pos = 'nashi';
      if (!ha) city[lg].parcel = 'nashi';
      continue;
    }
    const PA = abrRows(reg(path.join(ad, af)), [
      'lg_code',
      'machiaza_id',
      'prc_id',
      'city',
      'ward',
      'oaza_cho',
      'chome',
      'koaza',
      'rsdt_addr_flg',
      'ablt_date',
    ]);
    const ai = PA.ix;
    const nm = new Map();
    const nmRows = new Map(); // 同じ鍵の行も1行ずつ数える（j3a1 v10 9b＝行で数える）
    for (const c of PA.rows) {
      if (c[ai.rsdt_addr_flg] !== '0' || c[ai.ablt_date]) continue;
      const k0 = c[ai.lg_code] + ',' + c[ai.machiaza_id] + ',' + c[ai.prc_id];
      nmRows.set(k0, (nmRows.get(k0) || 0) + 1);
      nm.set(k0, [
        ownT(
          c[ai.lg_code],
          c[ai.machiaza_id],
          J.townKey(c[ai.city], c[ai.ward], c[ai.oaza_cho] || c[ai.koaza], c[ai.chome])
        ),
        c[ai.lg_code],
      ]);
    }
    PA.rows = null;
    const PP = abrRows(reg(path.join(pd, pf)), [
      'lg_code',
      'machiaza_id',
      'prc_id',
      'rep_lon',
      'rep_lat',
      'rep_srid',
    ]);
    const qi = PP.ix;
    const seen = new Set();
    for (const c of PP.rows) {
      const k = c[qi.lg_code] + ',' + c[qi.machiaza_id] + ',' + c[qi.prc_id];
      const v = nm.get(k);
      if (!v) continue;
      seen.add(k);
      const t = v[0];
      if (!c[qi.rep_lat] && !c[qi.rep_lon]) {
        kara[t] = (kara[t] || 0) + 1;
        continue;
      }
      srid(c[qi.rep_srid], ['EPSG:6668'], '地番 ' + k);
      const [la, lo] = coord(c[qi.rep_lat], c[qi.rep_lon], '地番 ' + k);
      if (!liveT.has(t)) shinki[t] = (shinki[t] || 0) + 1;
      add(la, lo, t, S_CHI, v[1]);
    }
    for (const [k, n] of nmRows) if (!seen.has(k)) kazu.attrOnly += n;
  }

  // 国交省（j3a1 要件3・5・7・j3a3）
  const cand = fs.readdirSync(src).filter((x) => x.startsWith(pref + '000-') && x.endsWith('.zip'));
  if (cand.length !== 1) throw new Mon(`国交省の ${pref}000-*.zip が ${cand.length} 個`);
  const others = fs
    .readdirSync(src)
    .filter((x) => x.endsWith('.zip') && x.startsWith(pref) && x !== cand[0])
    .sort();
  const mz = zipEntries(reg(path.join(src, cand[0])));
  const md = mz.out.filter((x) => new RegExp(`^(.*/)?md_${pref}_.*\\.xml$`).test(x.name));
  if (md.length !== 1) throw new Mon(`国交省の md が ${md.length} 個`);
  const mdTxt = zipRead(mz, md[0]).toString('utf8');
  const sys = mdTxt.match(
    /referenceSystemIdentifier[\s\S]*?<[^>]*code[^>]*>\s*(?:<[^>]*>\s*)*([^<]+?)\s*</
  );
  if (!sys || sys[1].trim() !== 'JGD2000 / (B, L)')
    throw new Mon(`国交省の 系が ${sys ? sys[1] : '無い'}`);
  const mc = mz.out.filter((x) => /\.csv$/i.test(x.name));
  if (mc.length !== 1) throw new Mon(`国交省の CSV が ${mc.length} 個`);
  const ML = splitLines(new TextDecoder('shift_jis').decode(zipRead(mz, mc[0])));
  const MH =
    '都道府県名,市区町村名,大字・丁目名,小字・通称名,街区符号・地番,座標系番号,Ｘ座標,Ｙ座標,緯度,経度,住居表示フラグ,代表フラグ,更新前履歴フラグ,更新後履歴フラグ';
  if (csvQ(ML[0]).join(',') !== MH) throw new Mon('国交省の 見出しが 違う');
  const yose = [];
  const M = []; // {la,lo,t,lg}
  const one = (s) => (s && s.size === 1 ? s : null);
  for (let i = 1; i < ML.length; i++) {
    const c = csvQ(ML[i]);
    if (c.length !== 14) throw new Mon(`国交省の ${i + 1} 行目の 列が ${c.length}`);
    if (c[12] === '3') throw new Mon(`国交省の ${i + 1} 行目 更新前履歴=3`);
    if (c[13] === '3') continue;
    let ck = ke(c[1]);
    if (!cityOf.has(ck)) {
      const s = noCounty.get(ck);
      if (s && s.size === 1) ck = [...s][0];
    }
    const ci = cityOf.get(ck);
    if (!ci) throw new Mon(`国交省の 市が 寄らない: ${i + 1} 行目 ${c[1]}`);
    const a = c[2] === '（大字なし）' ? '' : c[2];
    const b = c[3];
    const find = (p, f) => {
      const k = p + ck;
      let s = one(X.get(k + '|' + K(f(a))));
      if (!s) {
        s = M0.get(k + '|' + N(f(a))) || null;
        if (s && s.size > 1) s = M1.get(k + '|' + N(f(a)) + '|' + N(f(b))) || s;
        if (!s) {
          if (b) s = one(X.get(k + '|' + K(f(a + b))));
          if (!s) s = one(X.get(k + '|A|' + A(f(a + b))));
          if (!s) s = one(X.get(k + '|Z|' + Z(f(a + b))));
          if (!s) s = one(X.get(k + '|Z|' + Z(f(a))));
        }
      }
      return s;
    };
    // 寄らない（0個）時だけ 異体字を 寄せて 1〜6 を もう1回（2つ以上は そこで 終わり）
    const s = find('', I) || find('f', F);
    const [la, lo] = coord(c[8], c[9], `国交省 ${i + 1} 行目`);
    if (s && s.size === 1) {
      const t = [...s][0];
      yose.push(t);
      add(la, lo, t, S_MLIT, lgOfT.get(t));
    } else {
      yose.push(s ? 'MANY' : 'NONE');
      const nm = a || b;
      if (!nm) mnashi[ci.lg] = (mnashi[ci.lg] || 0) + 1;
      const mt = 'M:' + J.townKey(ci.city, ci.ward, nm, '');
      lgOfM.set(mt, ci.lg);
      M.push({ la, lo, t: mt, lg: ci.lg });
    }
  }
  ML.length = 0;

  // 代表点（mt_town に 在る id だけ・j3a1 要件11）
  const TP = abrRows(reg(path.join(d, `mt_town_pos_pref${pref}.csv.zip`)), [
    'lg_code',
    'machiaza_id',
    'rep_lon',
    'rep_lat',
    'rep_srid',
  ]);
  const xi = TP.ix;
  const rep = new Map();
  const cityRep = new Map();
  for (const c of TP.rows) {
    const t = live.get(c[xi.lg_code] + c[xi.machiaza_id]);
    if (t === undefined) {
      kazu.orphanRep++;
      // J3b1a 要件1：孤立した 代表点（mt_town に 生きた 町が 無い id）は 市の 比べ先に だけ 使う（点には 置かない）
      const olg = c[xi.lg_code];
      const ola = J.decToInt(c[xi.rep_lat] || '');
      const olo = J.decToInt(c[xi.rep_lon] || '');
      const osr = c[xi.rep_srid];
      if (
        (osr === 'EPSG:6668' || osr === 'EPSG:4612') &&
        ola != null &&
        olo != null &&
        ola >= 2000000 &&
        ola <= 4600000 &&
        olo >= 12200000 &&
        olo <= 15400000
      )
        (cityRep.get(olg) || cityRep.set(olg, []).get(olg)).push([ola, olo, 1]);
      else kazu.orphanBad++;
      continue;
    }
    if (!c[xi.rep_lat] && !c[xi.rep_lon]) continue;
    srid(c[xi.rep_srid], ['EPSG:6668', 'EPSG:4612'], '代表点 ' + c[xi.lg_code] + c[xi.machiaza_id]);
    const p = coord(c[xi.rep_lat], c[xi.rep_lon], '代表点 ' + c[xi.lg_code] + c[xi.machiaza_id]);
    (rep.get(t) || rep.set(t, []).get(t)).push(p);
    (cityRep.get(c[xi.lg_code]) || cityRep.set(c[xi.lg_code], []).get(c[xi.lg_code])).push(p);
  }

  // 遠点（j3a1b 要件2）。市の 代表点は 0.1 度の 枡・50km の 箱を 全部 見る（箱の 外は 50km 超）
  const G = 10000;
  const cg = new Map();
  for (const [lg, arr] of cityRep)
    for (const p of arr) {
      const k = lg + '|' + Math.floor(p[0] / G) + '|' + Math.floor(p[1] / G);
      (cg.get(k) || cg.set(k, []).get(k)).push(p);
    }
  // J3b1a 要件2：市に 代表点が 1つも 無い（孤立も 無い）→ 市の 全点（号・地番・寄った 国交省・M:、遠点の 前）の 中央値
  //   la・lo を 別々に 整数で 並べ、下の 真ん中（偶数は n/2-1 番目）
  const medPts = new Map();
  const medPush = (lg, la, lo) => {
    if (cityRep.has(lg)) return;
    (medPts.get(lg) || medPts.set(lg, { a: [], o: [] }).get(lg)).a.push(la);
    medPts.get(lg).o.push(lo);
  };
  for (let i = 0; i < PLa.length; i++) medPush(PLg[i], PLa[i], PLo[i]);
  for (const m of M) medPush(m.lg, m.la, m.lo);
  const cityMedOf = new Map();
  const lowMid = (arr) => {
    const s = Int32Array.from(arr).sort();
    return s[(s.length - 1) >> 1];
  };
  for (const [lg, v] of medPts) cityMedOf.set(lg, [lowMid(v.a), lowMid(v.o)]);
  medPts.clear();
  const nearCity = (lg, la, lo) => {
    const dLa = 50 / 111.32 + 0.01;
    const cosMin = Math.cos((Math.min(46.5, la / 1e5 + dLa) * Math.PI) / 180);
    const dLo = 50 / (111.32 * cosMin) + 0.01;
    let best = Infinity;
    let bestOrphan = false;
    const a0 = Math.floor((la - dLa * 1e5) / G);
    const a1 = Math.floor((la + dLa * 1e5) / G);
    const b0 = Math.floor((lo - dLo * 1e5) / G);
    const b1 = Math.floor((lo + dLo * 1e5) / G);
    for (let a = a0; a <= a1; a++)
      for (let b = b0; b <= b1; b++) {
        const arr = cg.get(lg + '|' + a + '|' + b);
        if (arr)
          for (const p of arr) {
            const x = kmDeg(la, lo, p[0], p[1]);
            if (x < best || (x === best && !p[2])) {
              best = x;
              bestOrphan = !!p[2];
            }
          }
      }
    if (bestOrphan) kazu.cityOrphan++;
    return best;
  };
  const tooi = (la, lo, t, lg, isM) => {
    let dd = Infinity;
    const own = isM ? null : rep.get(t);
    if (own) {
      for (const p of own) {
        const x = kmDeg(la, lo, p[0], p[1]);
        if (x < dd) dd = x;
      }
    } else {
      const med = cityRep.has(lg) ? null : cityMedOf.get(lg);
      if (med) {
        kazu.cityMed++;
        dd = kmDeg(la, lo, med[0], med[1]);
      } else dd = nearCity(lg, la, lo);
    }
    if (dd > 50) {
      kazu.far50++;
      return true;
    }
    if (dd > 20) kazu.far20++;
    return false;
  };

  // ABR の 同じ 座標（j3a2 要件5）：座標 → {towns: Map(t→一番 良い 源)}
  const W = new Map();
  const key = (la, lo) => la * 16777216 + lo;
  for (let i = 0; i < PLa.length; i++) {
    if (tooi(PLa[i], PLo[i], PT[i], PLg[i], false)) continue;
    const k = key(PLa[i], PLo[i]);
    let w = W.get(k);
    if (!w) W.set(k, (w = { la: PLa[i], lo: PLo[i], m: new Map() }));
    const o = w.m.get(PT[i]);
    if (o === undefined || PS[i] < o) w.m.set(PT[i], PS[i]);
  }
  PLa.length = PLo.length = PT.length = PS.length = PLg.length = 0;
  const present = new Set();
  for (const w of W.values()) for (const t of w.m.keys()) present.add(t);

  // 代表点（点が 0 の 町だけ・町は 鍵の 小さい 順）
  for (const t of [...liveT].sort(cmpS)) {
    if (present.has(t)) continue;
    const arr = rep.get(t);
    if (!arr) continue;
    for (const p of arr) {
      const k = key(p[0], p[1]);
      const w = W.get(k);
      if (!w) {
        W.set(k, { la: p[0], lo: p[1], m: new Map([[t, S_REP]]) });
        kazu.repPlaced++;
      } else if (!w.m.has(t)) w.m.set(t, S_REP);
    }
    present.add(t);
  }
  const fin = (w) => {
    const ts = [...w.m].sort((x, y) => x[1] - y[1] || cmpS(x[0], y[0]));
    return {
      la: w.la,
      lo: w.lo,
      t: ts[0][0],
      kumi: ts
        .slice(1)
        .map((x) => x[0])
        .sort(cmpS),
    };
  };
  const OUT = [];
  for (const w of W.values()) {
    const p = fin(w);
    if (p.kumi.length) kazu.kumiABR++;
    OUT.push(p);
  }
  W.clear();

  // M: の 遠点 → 161m（出す 点と・J の 測り）→ M: の 同じ 座標
  const C = 200;
  const og = new Map();
  for (const p of OUT) {
    const k = Math.floor(p.la / C) + '|' + Math.floor(p.lo / C);
    (og.get(k) || og.set(k, []).get(k)).push(p);
  }
  const MW = new Map();
  for (const m of M) {
    if (tooi(m.la, m.lo, m.t, m.lg, true)) continue;
    const a = Math.floor(m.la / C);
    const b = Math.floor(m.lo / C);
    let best = Infinity;
    for (let i = -2; i <= 2; i++)
      for (let j = -3; j <= 3; j++) {
        const arr = og.get(a + i + '|' + (b + j));
        if (arr)
          for (const p of arr) {
            const x = mJ(m.la, m.lo, p.la, p.lo);
            if (x < best) best = x;
          }
      }
    if (best <= 161) {
      kazu.mDrop++;
      if (best > 80) kazu.mHole80++;
      continue;
    }
    const k = key(m.la, m.lo);
    let w = MW.get(k);
    if (!w) MW.set(k, (w = { la: m.la, lo: m.lo, m: new Map() }));
    w.m.set(m.t, 0);
  }
  for (const w of MW.values()) {
    const p = fin(w);
    if (p.kumi.length) kazu.kumiM++;
    OUT.push(p);
  }

  // 町0・nashi（j3a1b 要件5・6）
  const zero = [];
  for (const t of hasCoord) if (!present.has(t)) zero.push(t);
  const nashi = [];
  for (const t of liveT) if (!hasCoord.has(t) && !rep.has(t)) nashi.push(t);

  OUT.sort((x, y) => x.la - y.la || x.lo - y.lo);
  const tset = new Set();
  for (const p of OUT) {
    tset.add(p.t);
    for (const x of p.kumi) tset.add(x);
  }
  const towns = [...tset].sort(cmpS);
  const tix = new Map(towns.map((t, i) => [t, i]));
  const pts = OUT.map((p) =>
    p.kumi.length
      ? [p.la, p.lo, tix.get(p.t), p.kumi.map((x) => tix.get(x))]
      : [p.la, p.lo, tix.get(p.t)]
  );
  const sortObj = (o) =>
    Object.fromEntries(
      Object.keys(o)
        .sort(cmpS)
        .map((k) => [k, o[k]])
    );
  const hyou = {
    nashi: nashi.sort(cmpS),
    zero: zero.sort(cmpS),
    shinki: sortObj(shinki),
    city: sortObj(city),
    kara: sortObj(kara),
    mnashi: sortObj(mnashi),
    kazu,
  };
  return { towns, pts, yose, hyou, zips, others, liveT, lgOfT, lgOfM };
}

// 表（data/jusho-kazu.json の 県）と 両向きで 比べる（j3a1b 要件3〜7）。違い＝[欄, 例] の 並び
function hyouChigai(want, got) {
  const out = [];
  if (!want) return [['県が 表に 無い', '']];
  const lst = (k) => {
    const a = new Set(want[k] || []);
    const b = new Set(got[k] || []);
    for (const x of b) if (!a.has(x)) out.push([k, '増えた ' + x]);
    for (const x of a) if (!b.has(x)) out.push([k, '消えた ' + x]);
  };
  const obj = (k) => {
    const a = want[k] || {};
    const b = got[k] || {};
    for (const x of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const va = JSON.stringify(a[x]);
      const vb = JSON.stringify(b[x]);
      if (va !== vb)
        out.push([
          k,
          `${x}: 表 ${va === undefined ? '無い' : va} → 今 ${vb === undefined ? '無い' : vb}`,
        ]);
    }
  };
  lst('nashi');
  lst('zero');
  obj('shinki');
  obj('city');
  obj('kara');
  obj('mnashi');
  obj('kazu');
  return out;
}

module.exports = { buildPref, hyouChigai, Mon, zipEntries, zipRead, K, N, A, Z, kmDeg, mJ };
