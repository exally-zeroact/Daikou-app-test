#!/usr/bin/env node
// ============================================================
// 住所の 点（町を 決める 芯 js/jusho-kotae.js の 材料）を 1つの 市 ぶん 作る（J2・2026-12-17）
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j2_2026-12-17.md（v2）
//   ★J2 は 配らない＝data/ に 書かない（--out が data/ の 中なら exit 2）★ 配るのは J3
//
// 入力（元の CSV・置き場は 引数）:
//   --mt-town        ABR 町字（mt_town_city*.csv）＝町の 母集団・字の 正（廃止日 ありは 捨てる）
//   --abr-rsdt / --abr-rsdt-pos     ABR 住居表示（廃止日 ありは 捨てる・EPSG:6668 だけ）
//   --abr-parcel / --abr-parcel-pos ABR 地番（rsdt_addr_flg=0・廃止日 なし・EPSG:6668 だけ）
//   --mlit           国交省 位置参照情報 街区（市の CSV・Shift_JIS のまま・更新前履歴=1 は 捨てる）
//   --pref ehime     今の 地図（data/town-polygons-{pref}.js）の 県
//   --taiou          対応表 {多角形の字: ABR の字}（tests/fixtures/jusho-machi-taiou.json）
//   --out            出力 JSON（data/ の 外）
// 門（exit 3・何も 書かない）:
//   ①CSV の 見出しが 決めた 一覧と 1つでも 違う ②座標の 系が EPSG:6668 で ない ③多角形の 町が ABR にも 表にも 無い
//   ④表の 左が 多角形に 無い・右が ABR に 無い
// 止めない（数を 出す）: 国交省の 合わない 町（配らない・市ごと「町名：行数」）・ABR だけの 町・同じ 座標の 重なり
// 国交省の 元は JGD2000＝PatchJGD の 県で ずれる。使う 県は 下の 一覧（愛媛・香川）だけ。他の 県は 国交省を 使わず 数を 出す（J3 で 県を 足す 時に 決める）
//
// 出典: デジタル庁「アドレス・ベース・レジストリ」（公共データ利用規約 第1.0版 PDL1.0）を加工して作成・「街区レベル位置参照情報 国土交通省」を加工して作成
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const J = require(path.join(ROOT, 'js', 'jusho-kotae.js'));

const MLIT_PREFS = ['愛媛県', '香川県'];

const H = {
  mtTown:
    'lg_code,machiaza_id,machiaza_type,pref,pref_kana,pref_roma,county,county_kana,county_roma,city,city_kana,city_roma,ward,ward_kana,ward_roma,oaza_cho,oaza_cho_kana,oaza_cho_roma,chome,chome_kana,chome_number,koaza,koaza_kana,koaza_roma,machiaza_dist,rsdt_addr_flg,rsdt_addr_mtd_code,oaza_cho_aka_flg,koaza_aka_code,oaza_cho_gsi_uncmn,koaza_gsi_uncmn,status_flg,wake_num_flg,efct_date,ablt_date,src_code,post_code,remarks',
  rsdt: 'lg_code,machiaza_id,blk_id,rsdt_id,rsdt2_id,city,ward,oaza_cho,chome,koaza,machiaza_dist,blk_num,rsdt_num,rsdt_num2,basic_rsdt_div,rsdt_addr_flg,rsdt_addr_mtd_code,status_flg,efct_date,ablt_date,src_code,remarks',
  rsdtPos:
    'lg_code,machiaza_id,blk_id,rsdt_id,rsdt2_id,rsdt_addr_flg,rsdt_addr_mtd_code,rep_lon,rep_lat,rep_srid,rep_scale,rep_src_code,rsdt_addr_code_rdbl,rsdt_addr_data_mnt_date,basic_rsdt_div',
  parcel:
    'lg_code,machiaza_id,prc_id,city,ward,oaza_cho,chome,koaza,machiaza_dist,prc_num1,prc_num2,prc_num3,rsdt_addr_flg,prc_rec_flg,prc_area_code,efct_date,ablt_date,src_code,remarks,real_prop_num',
  parcelPos:
    'lg_code,machiaza_id,prc_id,rep_lon,rep_lat,rep_srid,rep_scale,rep_src_code,plygn_fname,plygn_kcode,plygn_fmt,plygn_srid,plygn_scale,plygn_src_code,moj_map_city_code,moj_map_oaza_code,moj_map_chome_code,moj_map_koaza_code,moj_map_spare_code,moj_map_brushid',
  mlit: '都道府県名,市区町村名,大字・丁目名,小字・通称名,街区符号・地番,座標系番号,Ｘ座標,Ｙ座標,緯度,経度,住居表示フラグ,代表フラグ,更新前履歴フラグ,更新後履歴フラグ',
};

class Mon extends Error {
  constructor(msg) {
    super(msg);
    this.code = 3;
  }
}

// CSV（引用符の 中に , が 無い 形）。見出しが 違えば 門①
function readCsv(text, header, name) {
  const lines = String(text)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const unq = (l) => l.split(',').map((s) => s.replace(/^"(.*)"$/, '$1'));
  const head = unq(lines[0] || '').join(',');
  if (head !== header) throw new Mon(`門①: ${name} の 見出しが 違う: ${head.slice(0, 120)}`);
  const n = header.split(',').length;
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const r = unq(lines[i]);
    if (r.length !== n)
      throw new Mon(`門①: ${name} の ${i + 1} 行目の 列の 数が ${r.length}（${n} の はず）`);
    rows.push(r);
  }
  return rows;
}

// 10進の 字 → 1e-5 度の 整数＝js/jusho-kotae.js（J3a で kensa と 共有）
const decToInt = J.decToInt;

function cmp(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// 材料（字の 中身）から 点を 作る。門は Mon を 投げる
function build(src) {
  const C = {
    mtTown: 0,
    mtTownHaishi: 0,
    rsdt: 0,
    rsdtHaishi: 0,
    rsdtNoPos: 0,
    parcel: 0,
    parcelSute: 0,
    swap: 0,
    mlit: 0,
    mlitRireki: 0,
    mlitAwanai: 0,
    mlitKen: 0,
    kasanariOnaji: 0,
    kasanariChigau: 0,
  };

  // 町の 母集団（mt_town）
  const town = {}; // machiaza_id → 字
  const abr = new Set();
  const prefix = new Set(); // 市＋区
  let pref = null;
  for (const r of readCsv(src.mtTown, H.mtTown, 'mt_town')) {
    if (r[34]) {
      C.mtTownHaishi++;
      continue;
    }
    const k = J.townKey(r[9], r[12], r[15], r[18]);
    town[r[1]] = k;
    abr.add(k);
    prefix.add(r[9] + r[12]);
    pref = r[3];
    C.mtTown++;
  }
  if (!abr.size) throw new Mon('門①: mt_town に 町が 無い');

  // 今の 地図（多角形）と 対応表（門③④）
  const poly = new Set();
  for (const it of src.polygons || [])
    if (prefix.has(it.c || '')) poly.add(J.townKey(it.c, '', it.n, ''));
  const taiou = {};
  for (const [l, r] of Object.entries(src.taiou || {})) {
    if (![...prefix].some((p) => l.startsWith(p))) continue;
    if (!poly.has(l)) throw new Mon(`門④: 表の 左「${l}」が 多角形に 無い`);
    if (!abr.has(r)) throw new Mon(`門④: 表の 右「${r}」が ABR に 無い`);
    taiou[l] = r;
  }
  const polyNai = [...poly].filter((p) => !abr.has(p) && !taiou[p]);
  if (polyNai.length)
    throw new Mon(`門③: 多角形の 町が ABR にも 表にも 無い: ${polyNai.join('・')}`);
  const yoseta = new Set([...poly].map((p) => taiou[p] || p));
  const abrDake = [...abr].filter((a) => !yoseta.has(a)).sort(cmp);

  const pts = []; // [la, lo, 字, 源（0 住居表示・1 地番・2 国交省）]
  const pos = (lonS, latS, srid, name) => {
    if (srid !== 'EPSG:6668') throw new Mon(`門②: ${name} の 座標の 系が ${srid}`);
    let lo = decToInt(lonS);
    let la = decToInt(latS);
    if (lo == null || la == null) return null;
    if (lo < 90 * 100000) {
      C.swap++;
      [lo, la] = [la, lo];
    }
    return [la, lo];
  };

  // 住居表示
  const rs = {};
  for (const r of readCsv(src.rsdt, H.rsdt, 'rsdt')) {
    if (r[19]) {
      C.rsdtHaishi++;
      continue;
    }
    const t = town[r[1]];
    if (t) rs[r[0] + ',' + r[1] + ',' + r[2] + ',' + r[3] + ',' + r[4]] = t;
  }
  for (const r of readCsv(src.rsdtPos, H.rsdtPos, 'rsdt_pos')) {
    const t = rs[r[0] + ',' + r[1] + ',' + r[2] + ',' + r[3] + ',' + r[4]];
    if (!t) continue;
    if (!r[7] || !r[8]) {
      C.rsdtNoPos++;
      continue;
    }
    const p = pos(r[7], r[8], r[9], 'rsdt_pos');
    if (p) {
      pts.push([p[0], p[1], t, 0]);
      C.rsdt++;
    }
  }

  // 地番（住居表示で ない 筆）
  const pc = {};
  for (const r of readCsv(src.parcel, H.parcel, 'parcel')) {
    if (r[12] !== '0' || r[16]) {
      C.parcelSute++;
      continue;
    }
    const t = town[r[1]];
    if (t) pc[r[0] + ',' + r[1] + ',' + r[2]] = t;
  }
  for (const r of readCsv(src.parcelPos, H.parcelPos, 'parcel_pos')) {
    const t = pc[r[0] + ',' + r[1] + ',' + r[2]];
    if (!t || !r[3] || !r[4]) continue;
    const p = pos(r[3], r[4], r[5], 'parcel_pos');
    if (p) {
      pts.push([p[0], p[1], t, 1]);
      C.parcel++;
    }
  }

  // 国交省 街区（Shift_JIS・県は 一覧だけ）
  const awanai = {};
  if (src.mlit != null) {
    let text;
    try {
      text = new TextDecoder('shift_jis', { fatal: true }).decode(src.mlit);
    } catch (e) {
      throw new Mon('門①: mlit が Shift_JIS で 読めない');
    }
    const rows = readCsv(text, H.mlit, 'mlit');
    if (!MLIT_PREFS.includes(pref)) {
      C.mlitKen = rows.length;
    } else {
      for (const r of rows) {
        if (r[12] === '1') {
          C.mlitRireki++;
          continue;
        }
        if (r[0] !== pref || !prefix.has(r[1])) continue;
        const t = J.townKey(r[1], '', r[2], '');
        if (!abr.has(t)) {
          awanai[t] = (awanai[t] || 0) + 1;
          C.mlitAwanai++;
          continue;
        }
        const la = decToInt(r[8]);
        const lo = decToInt(r[9]);
        if (la == null || lo == null) continue;
        pts.push([la, lo, t, 2]);
        C.mlit++;
      }
    }
  }

  // 同じ 座標（S5）：同じ 町→1点・違う 町→住居表示＞地番＞国交省、同じ 源は 町名の 小さい方
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[3] - b[3] || cmp(a[2], b[2]));
  const out = [];
  for (let i = 0; i < pts.length; ) {
    let j = i + 1;
    while (j < pts.length && pts[j][0] === pts[i][0] && pts[j][1] === pts[i][1]) j++;
    if (j - i > 1) {
      const names = new Set(pts.slice(i, j).map((p) => p[2]));
      if (names.size > 1) C.kasanariChigau += j - i - 1;
      else C.kasanariOnaji += j - i - 1;
    }
    out.push(pts[i]);
    i = j;
  }

  const towns = [...new Set(out.map((p) => p[2]))].sort(cmp);
  const ti = new Map(towns.map((t, i) => [t, i]));
  return {
    v: 1,
    precision: 100000,
    pref,
    towns,
    pts: out.map((p) => [p[0], p[1], ti.get(p[2])]),
    counts: C,
    awanai,
    abrDake,
    taiou,
  };
}

// ---------- J3a（県まるごと・--src）：daikome_j3a1_v10 要件1〜4・j3a1b_v10 の門 ----------
const MON4 = ['表', '町0', '遠点', 'G0'];
const POLY_PREF = { 38: 'ehime', 37: 'kagawa' };

function j3aDie(msg) {
  console.error(msg);
  process.exit(3);
}

// 多角形の門（j3a1 要件4・J2 の 門③④ と 同じ 形）
function polyMon(pref, r) {
  const name = POLY_PREF[pref];
  if (!name) return null;
  const pf = path.join(ROOT, 'data', 'town-polygons-' + name + '.js');
  const tf = path.join(ROOT, 'tests', 'fixtures', 'jusho-machi-taiou.json');
  const tk = path.join(ROOT, 'tests', 'fixtures', 'jusho-machi-taiou-ken.json'); // 県まるごと（daikome_j3a4）：右＝字・[字…]・null（点も ABR の町も無い）
  let B;
  let taiouAll;
  try {
    const w = {};
    new Function('window', fs.readFileSync(pf, 'utf8'))(w);
    B = w['TOWN_POLYGONS_' + name.toUpperCase()];
    taiouAll = Object.assign(
      JSON.parse(fs.readFileSync(tf, 'utf8')),
      JSON.parse(fs.readFileSync(tk, 'utf8'))
    );
  } catch (e) {
    throw new Mon('多角形の門: 読めない ' + e.message);
  }
  if (!B || !Array.isArray(B.items) || !B.items.length)
    throw new Mon('多角形の門: ' + pf + ' に 町が 無い');
  const poly = new Set(B.items.map((it) => J.townKey(it.c, '', it.n, '')));
  const prefixes = [...new Set(B.items.map((it) => it.c || ''))];
  const taiou = {};
  for (const [l, rr] of Object.entries(taiouAll)) {
    if (!prefixes.some((p) => l.startsWith(p))) continue;
    if (!poly.has(l)) throw new Mon(`多角形の門④: 表の 左「${l}」が 多角形に 無い`);
    if (
      rr !== null &&
      typeof rr !== 'string' &&
      !(Array.isArray(rr) && rr.length && rr.every((x) => typeof x === 'string'))
    )
      throw new Mon(`多角形の門④: 表の 右の 形が 違う「${l}」`);
    for (const x of rr === null ? [] : [].concat(rr))
      if (!r.liveT.has(x)) throw new Mon(`多角形の門④: 表の 右「${x}」が mt_town に 無い`);
    taiou[l] = rr === null ? [] : [].concat(rr);
  }
  const nai = [...poly].filter(
    (p) => !r.liveT.has(p) && !Object.prototype.hasOwnProperty.call(taiou, p)
  );
  if (nai.length)
    throw new Mon(
      `多角形の門③: 多角形の 町が mt_town にも 表にも 無い（${nai.length}）: ${nai.slice(0, 10).join('・')}`
    );
  return {
    poly: poly.size,
    taiou: Object.keys(taiou).length,
    nashi: Object.keys(taiou)
      .filter((k) => !taiou[k].length)
      .sort(),
  };
}

// 表の違いを 門ごとに 分ける（町0＝nashi・zero／遠点＝far20・far50／表＝残り）
function monWake(diffs) {
  const g = { 表: [], 町0: [], 遠点: [] };
  for (const d of diffs) {
    if (d[0] === 'nashi' || d[0] === 'zero') g['町0'].push(d);
    else if (d[0] === 'kazu' && /^far(20|50):/.test(d[1])) g['遠点'].push(d);
    else g['表'].push(d);
  }
  return g;
}

function underData(p) {
  const d = path.join(ROOT, 'data').toLowerCase() + path.sep;
  return (path.resolve(p).toLowerCase() + path.sep).startsWith(d);
}

function mainJ3a(args) {
  const KEN = require(path.join(__dirname, 'jusho-ken.js'));
  const pref = args.pref || '';
  if (!/^\d\d$/.test(pref)) j3aDie('--pref は 2 桁（J3a）');
  if (args.city != null && args.out != null)
    j3aDie('--city と --out は 一緒に 使わない（--city は 試しだけ）');
  if (args.city == null && args.out == null) j3aDie('--out が 要る');
  if (args.city != null && !/^\d{6}$/.test(args.city)) j3aDie('--city は 6 桁');
  const src = path.resolve(args.src);
  let r;
  let pm;
  try {
    r = KEN.buildPref(pref, src);
    pm = polyMon(pref, r);
  } catch (e) {
    if (e instanceof KEN.Mon || e instanceof Mon) j3aDie(e.message);
    throw e;
  }
  const body = (extra) =>
    JSON.stringify(Object.assign({ v: 'J3a-v10', pref }, extra, { towns: r.towns, pts: r.pts }));

  if (args.city != null) {
    // 試し：その市の 町の 点だけ・mon 無し・*.city.json だけ 書く
    const lg = args.city;
    const keep = r.towns.map((t) => (t.startsWith('M:') ? r.lgOfM.get(t) : r.lgOfT.get(t)) === lg);
    const pts = r.pts.filter((p) => keep[p[2]]);
    const used = new Set();
    for (const p of pts) {
      used.add(p[2]);
      if (p[3]) for (const x of p[3]) used.add(x);
    }
    const towns = r.towns.filter((_, i) => used.has(i));
    const nix = new Map(towns.map((t) => [t, r.towns.indexOf(t)]));
    const back = new Map([...nix].map(([_t, i], j) => [i, j]));
    const out2 = pts.map((p) =>
      p[3]
        ? [p[0], p[1], back.get(p[2]), p[3].map((x) => back.get(x))]
        : [p[0], p[1], back.get(p[2])]
    );
    const file = path.resolve('jusho-ten-' + pref + '-' + lg + '.city.json');
    if (underData(file)) j3aDie('data/ に 書かない: ' + file);
    fs.writeFileSync(file, JSON.stringify({ v: 'J3a-v10', pref, city: lg, towns, pts: out2 }));
    console.log(JSON.stringify({ city: file, towns: towns.length, pts: out2.length }));
    return;
  }

  const out = path.resolve(args.out);
  if (underData(out)) j3aDie('data/ に 置かない: ' + out);
  const tmp = out + '.tmp';
  const yf = out + '.yose.txt';
  const kazuF = out + '.kazu.json';
  const owari = (msg) => {
    for (const f of [tmp, yf]) {
      try {
        fs.unlinkSync(f);
      } catch (e) {}
    }
    j3aDie(msg);
  };

  // 表・町0・遠点（j3a1b 要件3〜7）
  let table;
  try {
    table = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'jusho-kazu.json'), 'utf8'));
  } catch (e) {
    table = null;
  }
  const diffs = table
    ? KEN.hyouChigai(table[pref], r.hyou)
    : [['表 data/jusho-kazu.json が 無い・読めない', '']];
  if (diffs.length) {
    fs.writeFileSync(kazuF, JSON.stringify({ [pref]: r.hyou }, null, 1));
    const g = monWake(diffs);
    const lines = [];
    for (const k of Object.keys(g))
      if (g[k].length)
        lines.push(
          `門 ${k}: 赤 ${g[k].length}` +
            g[k]
              .slice(0, 10)
              .map((d) => '\n  ' + d[0] + ' ' + d[1])
              .join('')
        );
    if (!lines.length) lines.push('門 表: 赤 ' + diffs[0].join(' '));
    owari(lines.join('\n') + '\n案＝' + kazuF + '（人が 見て data/jusho-kazu.json に commit）');
  }
  try {
    fs.unlinkSync(kazuF);
  } catch (e) {}

  // G0（別の 読み手）：一時名と yose.txt を 渡す
  fs.writeFileSync(tmp, body({}));
  fs.writeFileSync(yf, r.yose.join('\n') + (r.yose.length ? '\n' : ''));
  const meta = { gates: MON4, pref, zips: r.zips, others: r.others, hyou: r.hyou, poly: pm };
  r.pts = null;
  r.yose = null;
  const cp = require('child_process').spawnSync(
    process.execPath,
    [
      '--max-old-space-size=12000',
      path.join(__dirname, 'jusho-kensa.js'),
      '--pref',
      pref,
      '--src',
      src,
      '--ten',
      tmp,
      '--yose',
      yf,
    ],
    { stdio: 'inherit' }
  );
  if (cp.status !== 0) owari('門 G0: 赤（kensa exit ' + cp.status + '）');

  // 門 4つ 通った → mon を 入れて 名前替え
  const j = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  fs.writeFileSync(
    tmp,
    JSON.stringify({ v: j.v, pref: j.pref, mon: meta, towns: j.towns, pts: j.pts })
  );
  fs.renameSync(tmp, out);
  try {
    fs.unlinkSync(yf);
  } catch (e) {}
  console.log(JSON.stringify({ out, towns: j.towns.length, pts: j.pts.length, gates: MON4 }));
}

function main() {
  const args = {};
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a.startsWith('--')) args[a.slice(2)] = process.argv[++i];
  }
  if (args.src != null) return mainJ3a(args);
  for (const k of [
    'mt-town',
    'abr-rsdt',
    'abr-rsdt-pos',
    'abr-parcel',
    'abr-parcel-pos',
    'pref',
    'taiou',
    'out',
  ]) {
    if (!args[k]) {
      console.error('引数が 足りない: --' + k);
      process.exit(2);
    }
  }
  const out = path.resolve(args.out);
  if (out.toLowerCase().startsWith(path.join(ROOT, 'data').toLowerCase() + path.sep)) {
    console.error('J2 は 配らない＝data/ に 書かない: ' + out);
    process.exit(2);
  }
  global.window = global.window || {};
  new Function(
    'window',
    fs.readFileSync(path.join(ROOT, 'data', 'town-polygons-' + args.pref + '.js'), 'utf8')
  )(global.window);
  const B = global.window['TOWN_POLYGONS_' + args.pref.toUpperCase()];
  const rd = (f) => fs.readFileSync(f, 'utf8');
  let res;
  try {
    res = build({
      mtTown: rd(args['mt-town']),
      rsdt: rd(args['abr-rsdt']),
      rsdtPos: rd(args['abr-rsdt-pos']),
      parcel: rd(args['abr-parcel']),
      parcelPos: rd(args['abr-parcel-pos']),
      mlit: args.mlit ? fs.readFileSync(args.mlit) : null,
      polygons: (B && B.items) || [],
      taiou: JSON.parse(rd(args.taiou)),
    });
  } catch (e) {
    if (e instanceof Mon) {
      console.error(e.message);
      process.exit(3);
    }
    throw e;
  }
  fs.writeFileSync(out, JSON.stringify(res));
  console.log(
    JSON.stringify({
      towns: res.towns.length,
      pts: res.pts.length,
      counts: res.counts,
      awanai: res.awanai,
      abrDake: res.abrDake,
    })
  );
}

if (require.main === module) main();
module.exports = { build, decToInt, readCsv, H, MLIT_PREFS, polyMon };
