#!/usr/bin/env node
'use strict';
// J3a G0 の別の読み手（kensa）。紙＝reports/daikome_j3a1_v10・j3a1b_v10・j3a2_v10・j3a3_yose_v10（12-19）。
// build-jusho-ten.js を呼ばない・読まない。共有は js/jusho-kotae.js の townKey・decToInt・kxOf だけ。
// 使い方：
//   node scripts/jusho-kensa.js --pref NN --src DIR --ten FILE --yose FILE   → 比べる（同じ exit0・違う/読めない exit3）
//   node scripts/jusho-kensa.js --pref NN --src DIR --dasu FILE             → 自分の結果を FILE と FILE.yose.txt に書く
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const J = require('../js/jusho-kotae.js');
const townKey = J.townKey;
const decToInt = J.decToInt;
const kxOf = J.kxOf;

class Stop extends Error {}
function die(msg) {
  throw new Stop(msg);
}

// ---------- 引数 ----------
function args(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) die('引数が 違う: ' + a);
    const v = argv[i + 1];
    if (v == null || v.startsWith('--')) die('値が 無い: ' + a);
    o[a.slice(2)] = v;
    i++;
  }
  if (!/^\d{2}$/.test(o.pref || '')) die('--pref NN が 要る');
  if (!o.src) die('--src が 要る');
  const cmp = o.ten != null || o.yose != null;
  if (o.dasu != null && cmp) die('--dasu と --ten/--yose は 一緒に 使わない');
  if (o.dasu == null && !(o.ten != null && o.yose != null))
    die('--ten と --yose（か --dasu）が 要る');
  return o;
}

// ---------- zip（中央ディレクトリを 読む・zlib inflateRawSync） ----------
function zipEntries(buf, file) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      e = i;
      break;
    }
  }
  if (e < 0) die('zip が 読めない（終わりの印が 無い）: ' + file);
  let n = buf.readUInt16LE(e + 10);
  let off = buf.readUInt32LE(e + 16);
  if (n === 0xffff || off === 0xffffffff) {
    // zip64
    const l = e - 20;
    if (l < 0 || buf.readUInt32LE(l) !== 0x07064b50) die('zip64 の 印が 無い: ' + file);
    const z = Number(buf.readBigUInt64LE(l + 8));
    if (buf.readUInt32LE(z) !== 0x06064b50) die('zip64 の 終わりが 読めない: ' + file);
    n = Number(buf.readBigUInt64LE(z + 32));
    off = Number(buf.readBigUInt64LE(z + 48));
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) die('zip の 中央ディレクトリが 壊れている: ' + file);
    const method = buf.readUInt16LE(off + 10);
    let cs = buf.readUInt32LE(off + 20);
    let us = buf.readUInt32LE(off + 24);
    const nl = buf.readUInt16LE(off + 28);
    const xl = buf.readUInt16LE(off + 30);
    const cl = buf.readUInt16LE(off + 32);
    let lh = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nl).toString('utf8');
    // zip64 の 追加欄
    let x = off + 46 + nl;
    const xe = x + xl;
    while (x + 4 <= xe) {
      const id = buf.readUInt16LE(x);
      const sz = buf.readUInt16LE(x + 2);
      if (id === 1) {
        let p = x + 4;
        if (us === 0xffffffff) {
          us = Number(buf.readBigUInt64LE(p));
          p += 8;
        }
        if (cs === 0xffffffff) {
          cs = Number(buf.readBigUInt64LE(p));
          p += 8;
        }
        if (lh === 0xffffffff) {
          lh = Number(buf.readBigUInt64LE(p));
          p += 8;
        }
      }
      x += 4 + sz;
    }
    out.push({ name, method, cs, us, lh });
    off += 46 + nl + xl + cl;
  }
  return out;
}
function zipData(buf, en, file) {
  if (buf.readUInt32LE(en.lh) !== 0x04034b50)
    die('zip の 中の 頭が 壊れている: ' + file + ' ' + en.name);
  const nl = buf.readUInt16LE(en.lh + 26);
  const xl = buf.readUInt16LE(en.lh + 28);
  const s = en.lh + 30 + nl + xl;
  const c = buf.subarray(s, s + en.cs);
  let d;
  if (en.method === 0) d = c;
  else if (en.method === 8) {
    try {
      d = zlib.inflateRawSync(c);
    } catch (err) {
      die('zip を 解けない: ' + file + ' ' + en.name + ' ' + err.message);
    }
  } else die('zip の 圧縮の 形が 違う(' + en.method + '): ' + file);
  if (d.length !== en.us) die('zip の 大きさが 合わない: ' + file + ' ' + en.name);
  return d;
}
function readZip(file) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (err) {
    die('読めない: ' + file);
  }
  return { buf, ents: zipEntries(buf, file) };
}
// zip の 中の CSV を 1つだけ 取る
function zipCsv(file) {
  const z = readZip(file);
  const cs = z.ents.filter((e) => /\.csv$/i.test(e.name));
  if (cs.length !== 1) die('zip の 中の CSV が 1つでない(' + cs.length + '): ' + file);
  return zipData(z.buf, cs[0], file);
}

// ---------- CSV ----------
function splitCsv(line) {
  if (line.indexOf('"') < 0) return line.split(',');
  const out = [];
  let i = 0;
  const n = line.length;
  for (;;) {
    if (line[i] === '"') {
      let v = '';
      i++;
      for (;;) {
        const q = line.indexOf('"', i);
        if (q < 0) die('CSV の 引用符が 閉じない: ' + line.slice(0, 80));
        v += line.slice(i, q);
        if (line[q + 1] === '"') {
          v += '"';
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
      out.push(v);
      if (i >= n) break;
      if (line[i] !== ',') die('CSV の 形が 違う: ' + line.slice(0, 80));
      i++;
      if (i === n) {
        out.push('');
        break;
      }
    } else {
      const c = line.indexOf(',', i);
      if (c < 0) {
        out.push(line.slice(i));
        break;
      }
      out.push(line.slice(i, c));
      i = c + 1;
      if (i === n) {
        out.push('');
        break;
      }
    }
  }
  return out;
}
// UTF-8 の Buffer を 行ごとに（見出しで 列を 引く）。fn(cols, lineNo, rawLine)
function eachRow(buf, file, need, fn, decode) {
  const dec = decode || ((b, s, e) => b.toString('utf8', s, e));
  let pos = 0;
  const len = buf.length;
  let head = null;
  let ix = null;
  let no = 0;
  while (pos < len) {
    let e = buf.indexOf(10, pos);
    if (e < 0) e = len;
    let end = e;
    if (end > pos && buf[end - 1] === 13) end--;
    let line = dec(buf, pos, end);
    pos = e + 1;
    no++;
    if (head == null) {
      if (line.charCodeAt(0) === 0xfeff) line = line.slice(1);
      head = splitCsv(line);
      ix = {};
      for (const k of need) {
        const j = head.indexOf(k);
        if (j < 0) die('見出しに ' + k + ' が 無い: ' + file);
        ix[k] = j;
      }
      continue;
    }
    if (line === '') continue;
    const c = splitCsv(line);
    if (c.length !== head.length)
      die('列の 数が 見出しと 違う(' + c.length + '/' + head.length + ') ' + file + ':' + no);
    fn(c, ix, no, line);
  }
  if (head == null) die('空の CSV: ' + file);
  return head;
}

// ---------- 座標 ----------
const LA_MIN = 2000000;
const LA_MAX = 4600000;
const LO_MIN = 12200000;
const LO_MAX = 15400000;
// 空→null（呼ぶ側が kara）・字/負/範囲外→exit3
function coord(sLa, sLo, where) {
  const a = String(sLa).trim();
  const o = String(sLo).trim();
  if (a === '' && o === '') return null;
  const la = decToInt(a);
  const lo = decToInt(o);
  if (la == null || lo == null)
    die('座標が 字・負・形違い: ' + where + ' (' + sLa + ',' + sLo + ')');
  if (la < LA_MIN || la > LA_MAX || lo < LO_MIN || lo > LO_MAX)
    die('座標が 範囲外: ' + where + ' (' + sLa + ',' + sLo + ')');
  return [la, lo];
}
// j3a1b 要件1：度の 式（km）
function distKm(la1, lo1, la2, lo2) {
  const dla = (la1 - la2) / 1e5;
  const dlo = (lo1 - lo2) / 1e5;
  const m = ((la1 + la2) / 2 / 1e5) * (Math.PI / 180);
  const x = dlo * Math.cos(m);
  return 111.32 * Math.sqrt(x * x + dla * dla);
}
// j3a2 要件3：J の 測り（m）・kx＝M: の la
function distJ(mla, mlo, la, lo, kx) {
  const ex = (lo - mlo) * kx;
  const ey = (la - mla) * 65536;
  return (Math.sqrt(ex * ex + ey * ey) / 65536) * 1.1132;
}

// ---------- 寄せの 字の 直し（j3a3） ----------
const KAN = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function kanNum(s) {
  if (s.indexOf('十') < 0) {
    let v = '';
    for (const ch of s) v += String(KAN[ch]);
    return String(Number(v));
  }
  let total = 0;
  let cur = 0;
  for (const ch of s) {
    if (ch === '十') {
      total += (cur || 1) * 10;
      cur = 0;
    } else cur = cur * 10 + KAN[ch];
  }
  return String(total + cur);
}
function K(s) {
  s = String(s || '');
  s = s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  s = s.replace(/[〇一二三四五六七八九十]+(?=条|丁目|丁|線|号|番|区|地割)/g, kanNum);
  s = s.replace(/[ヶヵ]/g, 'ケ');
  s = s.replace(/[\s\u3000]/g, '');
  return s;
}
function N(s) {
  s = K(s);
  if (s.startsWith('大字')) return s.slice(2);
  if (s.startsWith('字')) return s.slice(1);
  return s;
}
function A(s) {
  return K(s).split('大字').join('');
}
function Z(s) {
  return K(s).split('大字').join('').split('字').join('');
}
// 異体字（j3a3）：互換の 漢字 U+F900〜FAFF は NFKC・ほかは 表の 11組。寄らない 行の 2回目だけ
const ITAI_HYOU = [
  ['萊', '莱'],
  ['德', '徳'],
  ['屛', '屏'],
  ['驒', '騨'],
  ['薮', '藪'],
  ['鷗', '鴎'],
  ['藏', '蔵'],
  ['菟', '莵'],
  ['條', '条'],
  ['劔', '剣'],
  ['搔', '掻'],
];
function itai(s) {
  let out = '';
  for (const ch of String(s || '')) {
    const cp = ch.codePointAt(0);
    let c = cp >= 0xf900 && cp <= 0xfaff ? ch.normalize('NFKC') : ch;
    for (const [from, to] of ITAI_HYOU) if (c === from) c = to;
    out += c;
  }
  return out;
}
function kenCity(s) {
  return String(s || '').replace(/[ヶヵ]/g, 'ケ');
}

// ---------- 読み ----------
function readPref(pref, src) {
  const dir = path.join(src, 'pref' + pref);
  const f = (n) => path.join(dir, n);

  // mt_town（廃止の日が 空）
  const town = new Map(); // lg+mz → {tk, lg}
  const cityRows = new Map(); // lg → {county, city, ward}
  const tkSet = new Set();
  const T = []; // 寄せの 引き名の 元
  eachRow(
    zipCsv(f('mt_town_pref' + pref + '.csv.zip')),
    'mt_town',
    [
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
    ],
    (c, ix) => {
      const lg = c[ix.lg_code];
      if (!cityRows.has(lg))
        cityRows.set(lg, { county: c[ix.county], city: c[ix.city], ward: c[ix.ward] });
      if (c[ix.ablt_date] !== '') return;
      const O = c[ix.oaza_cho];
      const S = c[ix.koaza];
      const tk = townKey(c[ix.city], c[ix.ward], O !== '' ? O : S, c[ix.chome]);
      town.set(lg + '_' + c[ix.machiaza_id], { tk, lg });
      tkSet.add(tk);
      T.push({ lg, O, C: c[ix.chome], n: c[ix.chome_number], S, tk });
    }
  );
  if (!town.size) die('mt_town に 生きた 町が 無い');

  // 町の 鍵（j3a1 要件10）
  const shinki = new Map();
  function keyOf(lg, mz, own) {
    const t = town.get(lg + '_' + mz);
    if (t) return t.tk;
    const tk = townKey(own[0], own[1], own[2] !== '' ? own[2] : own[4], own[3]);
    if (!tkSet.has(tk)) shinki.set(tk, (shinki.get(tk) || 0) + 1);
    return tk;
  }

  // 点（代表点以外）：la, lo, t, src(0 号 1 地番 2 国交省 3 M:), lg
  const P = { la: [], lo: [], t: [], src: [], lg: [] };
  function add(la, lo, t, s, lg) {
    P.la.push(la);
    P.lo.push(lo);
    P.t.push(t);
    P.src.push(s);
    P.lg.push(lg);
  }
  const kara = new Map();
  let attrOnly = 0;
  let rsdtNoPos = 0;

  // 号
  {
    const alive = new Map(); // key → own name か null（mt_town に 在る）
    eachRow(
      zipCsv(f('mt_rsdtdsp_rsdt_pref' + pref + '.csv.zip')),
      'mt_rsdtdsp_rsdt',
      [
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
      ],
      (c, ix) => {
        if (c[ix.ablt_date] !== '') return;
        const lg = c[ix.lg_code];
        const mz = c[ix.machiaza_id];
        const k = lg + '_' + mz + '_' + c[ix.blk_id] + '_' + c[ix.rsdt_id] + '_' + c[ix.rsdt2_id];
        const own = town.has(lg + '_' + mz)
          ? null
          : [c[ix.city], c[ix.ward], c[ix.oaza_cho], c[ix.chome], c[ix.koaza]];
        alive.set(k, { own, used: false });
      }
    );
    eachRow(
      zipCsv(f('mt_rsdtdsp_rsdt_pos_pref' + pref + '.csv.zip')),
      'mt_rsdtdsp_rsdt_pos',
      ['lg_code', 'machiaza_id', 'blk_id', 'rsdt_id', 'rsdt2_id', 'rep_lon', 'rep_lat', 'rep_srid'],
      (c, ix, no) => {
        const lg = c[ix.lg_code];
        const mz = c[ix.machiaza_id];
        const k = lg + '_' + mz + '_' + c[ix.blk_id] + '_' + c[ix.rsdt_id] + '_' + c[ix.rsdt2_id];
        const r = alive.get(k);
        if (!r) return;
        r.used = true;
        const tk = keyOf(lg, mz, r.own || []);
        const p = coord(c[ix.rep_lat], c[ix.rep_lon], 'rsdt_pos:' + no);
        if (!p) {
          kara.set(tk, (kara.get(tk) || 0) + 1);
          return;
        }
        if (c[ix.rep_srid] !== 'EPSG:6668')
          die('号の 系が EPSG:6668 でない(' + c[ix.rep_srid] + ') rsdt_pos:' + no);
        add(p[0], p[1], tk, 0, lg);
      }
    );
    for (const r of alive.values()) if (!r.used) rsdtNoPos++;
  }

  // 地番（parcel_attr の rsdt_addr_flg=0・廃止の日が 空）
  {
    const adir = path.join(dir, 'parcel_attr');
    const pdir = path.join(dir, 'parcel');
    let files = [];
    try {
      files = fs.readdirSync(adir).filter((x) => /^mt_parcel_city\d+\.csv\.zip$/.test(x));
    } catch (e) {
      files = [];
    }
    files.sort();
    for (const fn of files) {
      const lgc = fn.match(/city(\d+)/)[1];
      const alive = new Map();
      eachRow(
        zipCsv(path.join(adir, fn)),
        fn,
        [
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
        ],
        (c, ix) => {
          if (c[ix.rsdt_addr_flg] !== '0' || c[ix.ablt_date] !== '') return;
          const lg = c[ix.lg_code];
          const mz = c[ix.machiaza_id];
          const own = town.has(lg + '_' + mz)
            ? null
            : [c[ix.city], c[ix.ward], c[ix.oaza_cho], c[ix.chome], c[ix.koaza]];
          alive.set(lg + '_' + mz + '_' + c[ix.prc_id], { own, used: false });
        }
      );
      const pf = path.join(pdir, 'mt_parcel_pos_city' + lgc + '.csv.zip');
      if (fs.existsSync(pf)) {
        eachRow(
          zipCsv(pf),
          path.basename(pf),
          ['lg_code', 'machiaza_id', 'prc_id', 'rep_lon', 'rep_lat', 'rep_srid'],
          (c, ix, no) => {
            const lg = c[ix.lg_code];
            const mz = c[ix.machiaza_id];
            const r = alive.get(lg + '_' + mz + '_' + c[ix.prc_id]);
            if (!r) return;
            r.used = true;
            const tk = keyOf(lg, mz, r.own || []);
            const p = coord(c[ix.rep_lat], c[ix.rep_lon], path.basename(pf) + ':' + no);
            if (!p) {
              kara.set(tk, (kara.get(tk) || 0) + 1);
              return;
            }
            if (c[ix.rep_srid] !== 'EPSG:6668')
              die(
                '地番の 系が EPSG:6668 でない(' +
                  c[ix.rep_srid] +
                  ') ' +
                  path.basename(pf) +
                  ':' +
                  no
              );
            add(p[0], p[1], tk, 1, lg);
          }
        );
      }
      // pos のファイルが無い市は city の表だけ（j3a1b 要件4）・attrOnly には足さない（proto と同じ）
      if (fs.existsSync(pf)) for (const r of alive.values()) if (!r.used) attrOnly++;
    }
  }

  // 代表点（mt_town_pos・mt_town に 在る machiaza だけ）
  const reps = []; // {la, lo, tk, lg}
  const orphans = []; // {la, lo, lg}（J3b1a：市の 比べ先に だけ・点に しない）
  let orphanRep = 0;
  eachRow(
    zipCsv(f('mt_town_pos_pref' + pref + '.csv.zip')),
    'mt_town_pos',
    ['lg_code', 'machiaza_id', 'rep_lon', 'rep_lat', 'rep_srid'],
    (c, ix, no) => {
      const t = town.get(c[ix.lg_code] + '_' + c[ix.machiaza_id]);
      if (!t) {
        orphanRep++;
        // J3b1a 要件1：系 6668/4612・緯度経度 両方 読めて 範囲内 だけ 使う（読めない 物は 捨てて 止めない）
        const sr0 = c[ix.rep_srid];
        if (sr0 !== 'EPSG:6668' && sr0 !== 'EPSG:4612') return;
        const a0 = decToInt(String(c[ix.rep_lat]).trim());
        const o0 = decToInt(String(c[ix.rep_lon]).trim());
        if (a0 == null || o0 == null) return;
        if (a0 < LA_MIN || a0 > LA_MAX || o0 < LO_MIN || o0 > LO_MAX) return;
        orphans.push({ la: a0, lo: o0, lg: c[ix.lg_code] });
        return;
      }
      const p = coord(c[ix.rep_lat], c[ix.rep_lon], 'mt_town_pos:' + no);
      if (!p) return;
      const sr = c[ix.rep_srid];
      if (sr !== 'EPSG:6668' && sr !== 'EPSG:4612')
        die('代表点の 系が 6668/4612 でない(' + sr + ') mt_town_pos:' + no);
      reps.push({ la: p[0], lo: p[1], tk: t.tk, lg: c[ix.lg_code] });
    }
  );

  // 国交省（NN000-*.zip）
  const kz = fs.readdirSync(src).filter((x) => x.startsWith(pref + '000-') && /\.zip$/i.test(x));
  if (kz.length !== 1) die('国交省の zip（' + pref + '000-*.zip）が 1つでない: ' + kz.length);
  const kfile = path.join(src, kz[0]);
  const z = readZip(kfile);
  const md = z.ents.filter((e) => /^md_.*\.xml$/i.test(path.basename(e.name)));
  if (md.length !== 1) die('国交省の md が 1つでない: ' + md.length);
  const mdText = new TextDecoder('shift_jis').decode(zipData(z.buf, md[0], kfile));
  const crs = mdText.match(/JGD[^<]*/g) || [];
  if (!crs.length || crs.some((x) => x.trim() !== 'JGD2000 / (B, L)'))
    die('国交省の 系が JGD2000 / (B, L) でない: ' + JSON.stringify(crs));
  const kc = z.ents.filter((e) => /\.csv$/i.test(e.name));
  if (kc.length !== 1) die('国交省の zip の CSV が 1つでない: ' + kc.length);
  const sj = new TextDecoder('shift_jis');
  const KH = [
    '都道府県名',
    '市区町村名',
    '大字・丁目名',
    '小字・通称名',
    '街区符号・地番',
    '座標系番号',
    'Ｘ座標',
    'Ｙ座標',
    '緯度',
    '経度',
    '住居表示フラグ',
    '代表フラグ',
    '更新前履歴フラグ',
    '更新後履歴フラグ',
  ];
  const krows = [];
  const khead = eachRow(
    zipData(z.buf, kc[0], kfile),
    kz[0],
    KH,
    (c, ix, no, raw) => {
      const mae = c[ix['更新前履歴フラグ']];
      const ato = c[ix['更新後履歴フラグ']];
      if (mae === '3') die('国交省 前=3 の 行: ' + no);
      if (ato === '3') return;
      const p = coord(c[ix['緯度']], c[ix['経度']], kz[0] + ':' + no);
      if (!p) die('国交省の 座標が 空: ' + kz[0] + ':' + no);
      krows.push({
        no,
        raw,
        city: c[ix['市区町村名']],
        a: c[ix['大字・丁目名']],
        b: c[ix['小字・通称名']],
        la: p[0],
        lo: p[1],
      });
    },
    (b, s, e) => sj.decode(b.subarray(s, e))
  );
  if (khead.length !== 14) die('国交省の 列が 14 でない: ' + khead.length);

  return {
    town,
    cityRows,
    tkSet,
    T,
    P,
    add,
    reps,
    orphans,
    krows,
    shinki,
    kara,
    attrOnly,
    rsdtNoPos,
    orphanRep,
  };
}

// ---------- 寄せ（j3a3） ----------
function buildYose(R) {
  const { T, cityRows } = R;
  // 市：郡＋市＋区（ヶヵ→ケ）→ lg。無ければ 市＋区 が 県内で 一意
  const full = new Map();
  const noCounty = new Map();
  for (const [lg, r] of cityRows) {
    const a = kenCity(r.county + r.city + r.ward);
    const b = kenCity(r.city + r.ward);
    if (!full.has(a)) full.set(a, new Set());
    full.get(a).add(lg);
    if (!noCounty.has(b)) noCounty.set(b, new Set());
    noCounty.get(b).add(lg);
  }
  function cityOf(s) {
    const k = kenCity(s);
    let x = full.get(k);
    if (x && x.size === 1) return [...x][0];
    if (x && x.size > 1) return null;
    x = noCounty.get(k);
    if (x && x.size === 1) return [...x][0];
    return null;
  }
  const mk = () => ({ X: new Map(), XA: new Map(), XZ: new Map(), M0: new Map(), M1: new Map() });
  const H = mk(); // そのままの 字
  const HF = mk(); // 異体字を 寄せた 字
  const put = (m, lg, name, tk) => {
    const k = lg + '\t' + name;
    let s = m.get(k);
    if (!s) m.set(k, (s = new Set()));
    s.add(tk);
  };
  for (const t of T) {
    for (const [h, f] of [
      [H, (v) => v],
      [HF, itai],
    ]) {
      const lg = t.lg;
      const tk = t.tk;
      const O = f(t.O);
      const C = f(t.C);
      const S = f(t.S);
      const n = t.n;
      const c = C !== '' ? (n !== '' ? n + '丁目' : N(C)) : '';
      const B = O !== '' ? O + c : S;
      put(h.X, lg, K(B), tk);
      if (C !== '') put(h.X, lg, K(O + C), tk);
      if (O !== '' && S !== '') put(h.X, lg, K(O + S), tk);
      if (O.indexOf('大字') >= 0) put(h.XA, lg, A(O + C), tk);
      if (O.indexOf('字') >= 0) put(h.XZ, lg, Z(O + c), tk);
      put(h.M0, lg, N(B), tk);
      put(h.M1, lg, N(B) + '|' + N(O !== '' ? S : ''), tk);
    }
  }
  const get = (m, lg, name) => m.get(lg + '\t' + name);
  const one = (s) => (s && s.size === 1 ? [...s][0] : null);
  function yose(r, lg) {
    const y = yose1(H, r.a === '（大字なし）' ? '' : r.a, r.b, lg);
    if (y !== 'NONE') return y;
    return yose1(HF, itai(r.a === '（大字なし）' ? '' : r.a), itai(r.b), lg);
  }
  function yose1(h, a, b, lg) {
    const { X, XA, XZ, M0, M1 } = h;
    let x = one(get(X, lg, K(a)));
    if (x != null) return x;
    let s = get(M0, lg, N(a));
    if (s && s.size >= 2) {
      const s1 = get(M1, lg, N(a) + '|' + N(b));
      if (s1) s = s1;
    }
    if (s && s.size === 1) return [...s][0];
    if (s && s.size >= 2) return 'MANY';
    if (b !== '') {
      x = one(get(X, lg, K(a + b)));
      if (x != null) return x;
    }
    x = one(get(XA, lg, A(a + b)));
    if (x != null) return x;
    x = one(get(XZ, lg, Z(a + b)));
    if (x != null) return x;
    x = one(get(XZ, lg, Z(a)));
    if (x != null) return x;
    return 'NONE';
  }
  return { cityOf, yose };
}

// ---------- 組み立て（j3a1 要件12 の 順） ----------
function make(pref, src) {
  const R = readPref(pref, src);
  const { P, add, reps, orphans, krows, cityRows } = R;

  // 寄せ
  const Y = buildYose(R);
  const yoseLines = [];
  const mRows = [];
  for (const r of krows) {
    const lg = Y.cityOf(r.city);
    if (lg == null) die('国交省の 市が 寄らない: ' + r.city + ' 行' + r.no);
    const y = Y.yose(r, lg);
    yoseLines.push(y);
    if (y !== 'NONE' && y !== 'MANY') add(r.la, r.lo, y, 2, lg);
    else {
      const cr = cityRows.get(lg);
      const a = r.a === '（大字なし）' ? '' : r.a;
      const t = 'M:' + townKey(cr.city, cr.ward, a !== '' ? a : r.b, '');
      mRows.push({ la: r.la, lo: r.lo, t, lg });
    }
  }
  const nYose = P.la.length;

  // 遠点（代表点以外の 全点・50km 超を 捨てる）
  const repByTown = new Map();
  const repByCity = new Map();
  for (const p of reps) {
    if (!repByTown.has(p.tk)) repByTown.set(p.tk, []);
    repByTown.get(p.tk).push(p);
    if (!repByCity.has(p.lg)) repByCity.set(p.lg, []);
    repByCity.get(p.lg).push(p);
  }
  // J3b1a：市の 比べ先＝生きた 代表点＋孤立した 代表点。それも 無い 市＝市の 全点（遠点の 前）の 中央値（la・lo 別・下の 真ん中）
  for (const p of orphans) {
    if (!repByCity.has(p.lg)) repByCity.set(p.lg, []);
    repByCity.get(p.lg).push(p);
  }
  const medSrc = new Map();
  const medAdd = (lg, la, lo) => {
    if (repByCity.has(lg)) return;
    if (!medSrc.has(lg)) medSrc.set(lg, { la: [], lo: [] });
    medSrc.get(lg).la.push(la);
    medSrc.get(lg).lo.push(lo);
  };
  for (let i = 0; i < nYose; i++) medAdd(P.lg[i], P.la[i], P.lo[i]);
  for (const m of mRows) medAdd(m.lg, m.la, m.lo);
  const lower = (xs) => {
    const s = xs.slice().sort((a, b) => a - b);
    return s[Math.floor((s.length - 1) / 2)];
  };
  for (const [lg, v] of medSrc) repByCity.set(lg, [{ la: lower(v.la), lo: lower(v.lo), lg }]);
  function near(la, lo, list) {
    for (const q of list) if (distKm(la, lo, q.la, q.lo) <= 50) return true;
    return false;
  }
  function keep(la, lo, tk, lg, isM) {
    const own = isM ? null : repByTown.get(tk);
    const list = own && own.length ? own : repByCity.get(lg);
    if (!list || !list.length) return true; // 市に 代表点が 無い→捨てず
    return near(la, lo, list);
  }
  const live = [];
  let far50 = 0;
  for (let i = 0; i < nYose; i++) {
    if (keep(P.la[i], P.lo[i], P.t[i], P.lg[i], false)) live.push(i);
    else far50++;
  }
  const mLive = [];
  for (const m of mRows) {
    if (keep(m.la, m.lo, m.t, m.lg, true)) mLive.push(m);
    else far50++;
  }

  // ABR の 同じ座標（源の順・小さい鍵・kumi）
  live.sort((i, j) => P.la[i] - P.la[j] || P.lo[i] - P.lo[j]);
  const out = new Map(); // "la,lo" → {la, lo, t, kumi:Set}
  const ord = [];
  for (let s = 0; s < live.length; ) {
    let e = s;
    const la = P.la[live[s]];
    const lo = P.lo[live[s]];
    while (e < live.length && P.la[live[e]] === la && P.lo[live[e]] === lo) e++;
    let w = live[s];
    const ts = new Set();
    for (let k = s; k < e; k++) {
      const i = live[k];
      ts.add(P.t[i]);
      if (P.src[i] < P.src[w] || (P.src[i] === P.src[w] && P.t[i] < P.t[w])) w = i;
    }
    ts.delete(P.t[w]);
    const o = { la, lo, t: P.t[w], kumi: ts };
    out.set(la + ',' + lo, o);
    ord.push(o);
    s = e;
  }

  // 代表点（点が 0 の 町だけ）
  const hasPt = new Set();
  for (const o of ord) hasPt.add(o.t);
  const placeTowns = [...repByTown.keys()].filter((tk) => !hasPt.has(tk)).sort();
  // 同じ座標の 新しい 代表点どうしは 小さい鍵が 勝つ（tk の 小さい順に 置く）
  let repPlaced = 0;
  let repKumi = 0;
  for (const tk of placeTowns) {
    const seen = new Set();
    for (const r of repByTown.get(tk)) {
      const k = r.la + ',' + r.lo;
      if (seen.has(k)) continue;
      seen.add(k);
      const o = out.get(k);
      if (o) {
        if (o.t !== tk) {
          o.kumi.add(tk);
          repKumi++;
        }
      } else {
        const n = { la: r.la, lo: r.lo, t: tk, kumi: new Set() };
        out.set(k, n);
        ord.push(n);
        repPlaced++;
      }
    }
  }

  // M: の 161m（ここまでに 残った 出す点 と 比べる）
  const G = 256;
  const grid = new Map();
  for (const o of ord) {
    const k = Math.floor(o.la / G) + ',' + Math.floor(o.lo / G);
    let a = grid.get(k);
    if (!a) grid.set(k, (a = []));
    a.push(o);
  }
  const mKeep = [];
  let mDrop = 0;
  for (const m of mLive) {
    const kx = kxOf(m.la);
    if (kx == null) die('M: の la が kx の 表の 外: ' + m.la);
    const gy = Math.floor(m.la / G);
    const gx = Math.floor(m.lo / G);
    let hit = false;
    for (let dy = -1; dy <= 1 && !hit; dy++)
      for (let dx = -1; dx <= 1 && !hit; dx++) {
        const a = grid.get(gy + dy + ',' + (gx + dx));
        if (!a) continue;
        for (const o of a)
          if (distJ(m.la, m.lo, o.la, o.lo, kx) <= 161) {
            hit = true;
            break;
          }
      }
    if (hit) mDrop++;
    else mKeep.push(m);
  }

  // M: の 同じ座標（小さい鍵・kumi）
  const mOut = new Map();
  for (const m of mKeep) {
    const k = m.la + ',' + m.lo;
    if (out.has(k)) die('M: と ABR が 同じ座標（紙では 起きない）: ' + k);
    let o = mOut.get(k);
    if (!o) mOut.set(k, (o = { la: m.la, lo: m.lo, ts: new Set() }));
    o.ts.add(m.t);
  }
  let mPts = 0;
  for (const o of mOut.values()) {
    const ts = [...o.ts].sort();
    const n = { la: o.la, lo: o.lo, t: ts[0], kumi: new Set(ts.slice(1)) };
    ord.push(n);
    mPts++;
  }

  const pts = ord.map((o) => ({ la: o.la, lo: o.lo, t: o.t, kumi: [...o.kumi].sort() }));
  pts.sort((a, b) => a.la - b.la || a.lo - b.lo);
  const info = {
    pts: pts.length,
    mPts,
    mRows: mRows.length,
    mDrop,
    far50,
    repPlaced,
    repKumi,
    kumiPts: pts.filter((p) => p.kumi.length).length,
    yose: {
      rows: yoseLines.length,
      NONE: yoseLines.filter((x) => x === 'NONE').length,
      MANY: yoseLines.filter((x) => x === 'MANY').length,
    },
    shinki: R.shinki.size,
    shinkiPts: [...R.shinki.values()].reduce((a, b) => a + b, 0),
    attrOnly: R.attrOnly,
    rsdtNoPos: R.rsdtNoPos,
    orphanRep: R.orphanRep,
    karaRows: [...R.kara.values()].reduce((a, b) => a + b, 0),
  };
  info.yose.yotta = info.yose.rows - info.yose.NONE - info.yose.MANY;
  return { pts, yoseLines, krows, info };
}

function toFile(pref, pts) {
  const ts = new Set();
  for (const p of pts) {
    ts.add(p.t);
    for (const k of p.kumi) ts.add(k);
  }
  const towns = [...ts].sort();
  const ix = new Map(towns.map((t, i) => [t, i]));
  return {
    v: 'J3a-v10',
    pref,
    mon: { kensa: true },
    towns,
    pts: pts.map((p) =>
      p.kumi.length
        ? [p.la, p.lo, ix.get(p.t), p.kumi.map((k) => ix.get(k))]
        : [p.la, p.lo, ix.get(p.t)]
    ),
  };
}

// build の 点の ファイルを 読んで 形を 確かめ、点の 字の 集まりに する
function readTen(file, pref) {
  let j;
  try {
    j = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    die('点の ファイルが 読めない: ' + file + ' ' + e.message);
  }
  if (!j || j.v !== 'J3a-v10') die('点の ファイルの v が J3a-v10 でない');
  if (j.pref !== pref) die('点の ファイルの pref が 違う: ' + j.pref);
  if (!Array.isArray(j.towns) || !Array.isArray(j.pts)) die('towns/pts が 無い');
  for (let i = 0; i < j.towns.length; i++) {
    if (typeof j.towns[i] !== 'string') die('towns に 字でない物: ' + i);
    if (i && !(j.towns[i - 1] < j.towns[i])) die('towns が 小さい順でない・重なり: ' + i);
  }
  const used = new Uint8Array(j.towns.length);
  const set = new Map();
  let pla = -Infinity;
  let plo = -Infinity;
  for (let i = 0; i < j.pts.length; i++) {
    const p = j.pts[i];
    if (!Array.isArray(p) || (p.length !== 3 && p.length !== 4)) die('pts の 形が 違う: ' + i);
    const [la, lo, ti, ki] = p;
    if (!Number.isInteger(la) || !Number.isInteger(lo) || !Number.isInteger(ti))
      die('pts に 整数でない物: ' + i);
    if (!(ti >= 0 && ti < j.towns.length)) die('pts の ti が 外: ' + i);
    if (la < pla || (la === pla && lo < plo)) die('pts が la,lo の 小さい順でない: ' + i);
    if (la === pla && lo === plo) die('pts に 同じ座標が 2つ: ' + i);
    pla = la;
    plo = lo;
    used[ti] = 1;
    let kumi = [];
    if (p.length === 4) {
      if (!Array.isArray(ki) || !ki.length) die('kumi が 空・配列でない: ' + i);
      for (let k = 0; k < ki.length; k++) {
        if (!Number.isInteger(ki[k]) || !(ki[k] >= 0 && ki[k] < j.towns.length))
          die('kumi の 添字が 外: ' + i);
        if (ki[k] === ti) die('kumi に 自分の 町: ' + i);
        if (k && !(ki[k - 1] < ki[k])) die('kumi が 小さい順でない・重なり: ' + i);
        used[ki[k]] = 1;
      }
      kumi = ki.map((k) => j.towns[k]);
    }
    set.set(la + ',' + lo + '\t' + j.towns[ti] + '\t' + kumi.join('|'), 1);
  }
  for (let i = 0; i < used.length; i++) if (!used[i]) die('towns に 使われない 町: ' + j.towns[i]);
  return set;
}

function main() {
  const t0 = Date.now();
  const o = args(process.argv);
  const res = make(o.pref, o.src);
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  const mem = Math.round(process.memoryUsage().rss / 1048576);
  if (o.dasu != null) {
    fs.writeFileSync(o.dasu, JSON.stringify(toFile(o.pref, res.pts)));
    fs.writeFileSync(o.dasu + '.yose.txt', res.yoseLines.join('\n') + '\n');
    console.log('dasu ' + JSON.stringify(res.info) + ' sec=' + sec + ' rssMB=' + mem);
    return 0;
  }
  // 比べ：点
  const b = readTen(o.ten, o.pref);
  const k = new Map();
  for (const p of res.pts) k.set(p.la + ',' + p.lo + '\t' + p.t + '\t' + p.kumi.join('|'), 1);
  const onlyB = [];
  const onlyK = [];
  for (const s of b.keys()) if (!k.has(s)) onlyB.push(s);
  for (const s of k.keys()) if (!b.has(s)) onlyK.push(s);
  // 比べ：寄せ
  let yl;
  try {
    yl = fs.readFileSync(o.yose, 'utf8').split('\n');
  } catch (e) {
    die('yose が 読めない: ' + o.yose);
  }
  if (yl.length && yl[yl.length - 1] === '') yl.pop();
  yl = yl.map((x) => x.replace(/\r$/, ''));
  const ydiff = [];
  const n = Math.max(yl.length, res.yoseLines.length);
  for (let i = 0; i < n; i++) if (yl[i] !== res.yoseLines[i]) ydiff.push(i);
  if (!onlyB.length && !onlyK.length && !ydiff.length) {
    console.log(
      'G0 ok pts=' +
        res.pts.length +
        ' rows=' +
        res.yoseLines.length +
        ' sec=' +
        sec +
        ' rssMB=' +
        mem
    );
    return 0;
  }
  console.log(
    'G0: 赤 点 build だけ=' +
      onlyB.length +
      ' kensa だけ=' +
      onlyK.length +
      ' 寄せの 違う行=' +
      ydiff.length +
      (yl.length !== res.yoseLines.length
        ? '（行数 build ' + yl.length + '/kensa ' + res.yoseLines.length + '）'
        : '')
  );
  const show = (s, who) => {
    const [ll, t, kumi] = s.split('\t');
    console.log('  ' + who + 'だけ la,lo=' + ll + ' t=' + t + ' kumi=[' + kumi + ']');
  };
  // 例は 合わせて 10 まで（両側に 在れば 両側から）
  const nk = Math.min(onlyK.length, Math.max(5, 10 - onlyB.length));
  const nb = Math.min(onlyB.length, 10 - nk);
  onlyB.slice(0, nb).forEach((s) => show(s, 'build '));
  onlyK.slice(0, nk).forEach((s) => show(s, 'kensa '));
  for (const i of ydiff.slice(0, 10)) {
    const r = res.krows[i];
    console.log(
      '  寄せ 行' +
        (i + 1) +
        ' 元(' +
        (r ? r.no + ':' + r.raw : '無し') +
        ') build=' +
        (yl[i] == null ? '無し' : yl[i]) +
        ' kensa=' +
        (res.yoseLines[i] == null ? '無し' : res.yoseLines[i])
    );
  }
  return 3;
}

if (require.main === module) {
  let code;
  try {
    code = main();
  } catch (e) {
    if (e instanceof Stop) {
      console.error('G0: 読めない・形が 違う: ' + e.message);
      code = 3;
    } else {
      console.error(e && e.stack ? e.stack : e);
      code = 3;
    }
  }
  process.exitCode = code;
}

module.exports = { K, N, A, Z, kanNum, distKm, distJ, splitCsv, make, readPref };
