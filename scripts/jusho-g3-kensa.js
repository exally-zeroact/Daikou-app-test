#!/usr/bin/env node
// ============================================================
// G3 の 門（J3b2・2026-12-20）＝端末で 押した 時の 町（タイル）が 今の 本番の 道に 負けないかを 県ごとに 数える
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3b2_v81_2026-12-20.md（要件1〜9）
//                     ＋ daikome_j3b2_g3json_2026-12-20.md（g3.json の 形・SIM・Load・Tests）
//   1 標本：県 NN の ten の 点で t が "M:" で なく h(la,lo)%150==0 の 物（本当の 町＝ten の t）
//   2 SIM：家から D=4/10/15m 離れた 車・GPS の 片寄り σ5/軸＋白い 揺れ 0.3・15回 1秒ごと → 本番の business.js の stopPoint → q
//   3 NEW：q で need(q) の 県の タイルの 葉の 点 → decide → shown(t)==s.t（字 ぴったり）
//          IN＝タイルの 点 そのまま・OUT＝家 そのものの 点（la,lo が s と 同じ）を 抜いた 点
//   4 PROD：同じ 呼びの sp（丸めない＝端末と 同じ・g3v7）で 本番の chimeiAt → cutChomeSuffix → MAP（標本で 一番 多い t）→ ==s.t
//          本番の 符号と データは `git show 本番の SHA:道` で 取る（手元の business.js は 使わない）
//   5 門（g3v7・紙 daikome_j3b1d_g3v7_2026-12-20.md 要件4）：県ごと・D ごとに dev(IN/OUT)≥PROD・dev≥90000・NEW が null の 数≦15%
//     dev＝NEW が 町を 返せば その 正否・null なら その 標本の PROD の 正否（端末は null で 本番の 道へ）。1県でも 赤＝exit 4
// 使い方: node scripts/jusho-g3-kensa.js --tiles DIR --ten SRC (--honban SHA | --cand SHA) [--workers N] --g3out FILE
//   build の 中＝FILE が DIR の 直下（DIR.tmp/g3.json）・見直し（recheck）＝FILE は DIR の 外・DIR は 読むだけ
//   --cand（テスト線の commit）は 見直しの 時だけ。その時は 符号も データも 全部 cand の 木から
//   exit 0＝全部 緑・4＝赤の 県が 在る・3＝測れない（形・sha・git・数の 合わない 等）
// ============================================================
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const Y = require(path.join(__dirname, 'jusho-ten-yomu.js'));
const MICHI = require(path.join(__dirname, 'jusho-michi.js'));

const PREFS = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, '0'));
const DS = [4, 10, 15];
const KINDS = ['town-polygons', 'addresses-fine', 'address-points'];
const WORD = { 'town-polygons': '町', 'addresses-fine': '件数', 'address-points': '町' };
const HEAD_RE = /(?:^|[ /])(町|件数) (\d+)/;
const MIN_RATE = 90000;
const T0 = 1e12;
const M = 111320;
const G3V = 8; // 8＝端末の 在り表が kaku.bin（g3.kakuBin）
// J3c-b1 v11b 要件2：g3.code＝この 6本（全部 同じ 木から）
const CODE_PATHS = [
  'js/business.js',
  'js/data-registry.js',
  'js/jusho-kotae.js',
  'js/jusho-tile.js',
  'js/jusho-sochi.js',
  'js/jusho-io.js',
];
const NULL_CAP = 15000; // 紙 g3v7 要件4：タイルが 答えない 数は 15% まで（製品の 床）

class Mon extends Error {
  constructor(msg) {
    super(msg);
    this.code = 3;
  }
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const isHex40 = (s) => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s);
const isInt = Number.isInteger;

// ---------- 標本と SIM（紙 ## SIM）----------
function hashPt(la, lo) {
  return (Math.imul(la, 2654435761) ^ Math.imul(lo, 40503)) >>> 0;
}

function rng(seed) {
  let st = seed | 0;
  return () => {
    st = (st + 0x9e3779b9) | 0;
    let z = st;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}

// 標本＝ten の 点の 順（t が "M:" で なく h%150==0）
function sampleOf(ten) {
  const out = [];
  for (let i = 0; i < ten.n; i++) {
    const t = ten.towns[ten.t[i]];
    if (typeof t !== 'string' || t.startsWith('M:')) continue;
    const la = ten.la[i];
    const lo = ten.lo[i];
    if (hashPt(la, lo) % 150 === 0) out.push({ la, lo, t });
  }
  return out;
}

// 1点 × 1距離 → {sp, q} か null。sp＝stopPoint の 物（端末が 使う 丸めない 値）・q＝同じ 呼びの 1e-5 度の 整数（紙 g3v7 要件1・2）。Date.now は 必ず 戻す
function simQ(B, s, D) {
  const F = B.__addressFormatter;
  const u = rng(hashPt(s.la, s.lo) ^ Math.imul(D, 0x9e3779b9));
  const g = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
  const lat = s.la / 1e5;
  const lng = s.lo / 1e5;
  const k = Math.cos((lat * Math.PI) / 180);
  const a = u() * 2 * Math.PI;
  const bx = g() * 5;
  const by = g() * 5;
  const realNow = Date.now;
  try {
    F.resetRawRing();
    for (let f = 0; f < 15; f++) {
      const x = Math.cos(a) * D + bx + g() * 0.3;
      const y = Math.sin(a) * D + by + g() * 0.3;
      Date.now = () => T0 + f * 1000;
      B.notifyRawGps(lat + y / M, lng + x / (M * k), 5, false);
    }
  } finally {
    Date.now = realNow;
  }
  const sp = F.stopPoint(T0 + 14000);
  if (!sp || !Number.isFinite(sp.lat) || !Number.isFinite(sp.lng)) return null;
  return { sp, q: { la: Math.round(sp.lat * 1e5), lo: Math.round(sp.lng * 1e5) } };
}

// ---------- 数える（要件3・4）----------
const rate = (ok, n) => Math.floor((ok * 100000) / n);

// o＝{sample, pre:[{s,D,q,sp}], F, J, TL, S（jusho-sochi）, ready:{gi, prep}}
// J3c-b1 v11b 要件3：主の 数え＝S.answer(sp, ready)（端末と 同じ 符号）。ok:false＝fail（県が 緑に なるには fail 0）
//   OUT（家 そのものの 点を 抜く）は 測る だけ＝S.candsOf ＋ J.decide
// PROD＝chimeiAt(sp) 丸めない（端末と 同じ）・dev＝NEW が null なら その 標本の PROD の 正否（紙 g3v7 要件2・3）
function scorePref(o) {
  const { sample, pre, F, J, TL, S, ready } = o;
  // MAP：本番の 字 X → 標本で 一番 多い 本当の 町（同じ 数は 字の 小さい 方）
  const cnt = new Map();
  for (const s of sample) {
    const c = F.chimeiAt(s.la / 1e5, s.lo / 1e5);
    if (!c) continue;
    const X = F.cutChomeSuffix(c.s);
    let m = cnt.get(X);
    if (!m) cnt.set(X, (m = new Map()));
    m.set(s.t, (m.get(s.t) || 0) + 1);
  }
  const MAP = new Map();
  for (const [X, m] of cnt) {
    let bt = null;
    let bv = -1;
    for (const [t, v] of [...m].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)))
      if (v > bv) {
        bv = v;
        bt = t;
      }
    MAP.set(X, bt);
  }
  const R = {};
  for (const D of DS)
    R[D] = { n: 0, ni: 0, no: 0, p: 0, nni: 0, nno: 0, pn: 0, di: 0, dn: 0, fail: 0, pf: 0 };
  for (const { s, D, q, sp } of pre) {
    const r = R[D];
    r.n++;
    if (!q) {
      r.nni++;
      r.nno++;
      r.pn++;
      continue;
    }
    if (!sp || !Number.isFinite(sp.lat) || !Number.isFinite(sp.lng))
      throw new Mon('q が 在るのに sp が 無い');
    const c = F.chimeiAt(sp.lat, sp.lng);
    const X = c ? F.cutChomeSuffix(c.s) : null;
    let pOk = false;
    if (X == null) r.pn++;
    else if ((MAP.has(X) ? MAP.get(X) : X) === s.t) {
      r.p++;
      pOk = true;
    }
    const a = S.answer(sp, ready);
    // J4b1 要件3（opt3）：箱で 篩った 答え＝篩わない 答え（違う 数は 0 で なければ 測れない）
    if (a.ok) {
      const ca = S.candsOf(ready, q, true);
      const da = ca.ok ? J.decide(q, ca.pts) : null;
      if ((da ? TL.shown(da.t) : null) !== a.town) r.pf++;
    }
    if (!a.ok) {
      r.fail++;
      r.nni++;
      if (pOk) r.di++;
    } else if (a.town == null) {
      r.nni++;
      if (pOk) r.di++;
    } else if (a.town === s.t) {
      r.ni++;
      r.di++;
    }
    const cs = S.candsOf(ready, q);
    const dn = cs.ok
      ? J.decide(
          q,
          cs.pts.filter((x) => !(x.la === s.la && x.lo === s.lo))
        )
      : null;
    if (!dn) {
      r.nno++;
      if (pOk) r.dn++;
    } else if (TL.shown(dn.t) === s.t) {
      r.no++;
      r.dn++;
    }
  }
  const n = sample.length;
  const out = {
    n,
    newIn: {},
    newOut: {},
    prod: {},
    devIn: {},
    devOut: {},
    newNullIn: {},
    newNullOut: {},
    prodNull: {},
    fail: {},
  };
  for (const D of DS) {
    const r = R[D];
    if (r.n !== n) throw new Mon(`D=${D} の 数が 標本と 違う（${r.n}≠${n}）`);
    if (r.pf) throw new Mon(`D=${D} 箱で 篩った 答えが 篩わない 答えと ${r.pf} 件 違う`);
    if (r.pn * 100 > n)
      throw new Mon(`本番の 道が null の 数が 1% を 超えた（D=${D}: ${r.pn}/${n}）`);
    out.newIn[D] = rate(r.ni, n);
    out.newOut[D] = rate(r.no, n);
    out.prod[D] = rate(r.p, n);
    out.devIn[D] = rate(r.di, n);
    out.devOut[D] = rate(r.dn, n);
    out.newNullIn[D] = r.nni;
    out.newNullOut[D] = r.nno;
    out.prodNull[D] = r.pn;
    out.fail[D] = r.fail;
  }
  return out;
}

// 紙 g3v7 要件4：dev（端末の 道）で 比べる・タイルが 答えない 数は 15% まで
function passOf(p) {
  for (const D of DS) {
    const a = p.devIn[D];
    const b = p.devOut[D];
    const c = p.prod[D];
    if (!(a >= c && b >= c && a >= MIN_RATE && b >= MIN_RATE)) return false;
    if (!p.fail || p.fail[D] !== 0) return false;
    if (p.newNullIn[D] * 100000 > NULL_CAP * p.n) return false;
    if (p.newNullOut[D] * 100000 > NULL_CAP * p.n) return false;
  }
  return true;
}

// ---------- データの 頭の 数（紙 ## Load・[W1]）----------
function headCount(text, kind) {
  const w = WORD[kind];
  for (const line of text.split('\n')) {
    if (!line.startsWith('//')) break;
    const m = HEAD_RE.exec(line);
    if (m && m[1] === w) return Number(m[2]);
    // 同じ 行の 後ろに 在る 時（「市町村 69 / 町 14653」）
    const all = line.match(new RegExp(HEAD_RE.source, 'g')) || [];
    for (const x of all) {
      const mm = HEAD_RE.exec(x);
      if (mm && mm[1] === w) return Number(mm[2]);
    }
  }
  return null;
}

function itemsOf(kind, obj) {
  if (!obj) return null;
  const a = kind === 'address-points' ? obj.towns : obj.items;
  return Array.isArray(a) ? a.length : null;
}

// 1本 読み込む（window に 載せる）＋ 門。返り＝items の 数
function loadData(win, e, text, NN) {
  const want = headCount(text, e.kind);
  if (want == null) throw new Mon(`頭の 数の 行が 無い: ${e.path}`);
  try {
    new Function('window', text)(win);
  } catch (err) {
    throw new Mon(`データが 読めない: ${e.path}（${err.message}）`);
  }
  const obj = win[e.globalKey];
  const n = itemsOf(e.kind, obj);
  if (n == null) throw new Mon(`データの 形が 違う: ${e.path}`);
  if (n !== want) throw new Mon(`頭の 数 ${want} ≠ 中身 ${n}: ${e.path}`);
  if (e.kind === 'town-polygons' && obj.prefCode !== Number(NN))
    throw new Mon(`prefCode ${obj.prefCode} ≠ ${NN}: ${e.path}`);
  return n;
}

// ---------- 子（県 1つ）----------
async function child(task) {
  const P = task.P;
  const tmp = task.tmp;
  global.window = {};
  const B = require(path.join(tmp, 'js', 'business.js'));
  const F = B && B.__addressFormatter;
  if (!F || typeof F.chimeiAt !== 'function' || typeof F.stopPoint !== 'function')
    throw new Mon('本番の business.js に __addressFormatter が 無い');
  const TL = require(path.join(tmp, 'js', 'jusho-tile.js'));
  const J = require(path.join(tmp, 'js', 'jusho-kotae.js'));
  const S = require(path.join(tmp, 'js', 'jusho-sochi.js'));
  if (!S || typeof S.answer !== 'function' || typeof S.prepGi !== 'function')
    throw new Mon('木の jusho-sochi.js に answer／prepGi が 無い');
  const kb = fs.readFileSync(task.kaku);
  if (sha256(kb) !== task.kakuSha) throw new Mon('kaku.bin が 途中で 変わった');
  const gi = TL.giBin(new Uint8Array(kb));
  if (!gi) throw new Mon('kaku.bin が 読めない');
  const ten = Y.readTenFile(path.join(task.ten, `ten-${P}.json`));
  if (ten.sha256 !== task.tenSha) throw new Mon(`ten-${P} が 途中で 変わった`);
  const sample = sampleOf(ten);
  if (!sample.length) throw new Mon(`標本が 0: ${P}`);
  // SIM（本番の business.js・データ 無しで stopPoint は 決まる）
  const pre = [];
  const L = [P];
  const Ls = new Set(L);
  for (const s of sample)
    for (const D of DS) {
      const z = simQ(B, s, D);
      const q = z ? z.q : null;
      pre.push({ s, D, q, sp: z ? z.sp : null });
      if (q)
        for (const p of S.need(gi, q))
          if (!Ls.has(p)) {
            Ls.add(p);
            L.push(p);
          }
    }
  // PROD の データ（L の 順・県ごと 3種・表に 在る 物だけ）
  const items = {};
  for (const p of L)
    for (const kind of KINDS)
      for (const e of (task.files[p] || []).filter((x) => x.kind === kind)) {
        const f = path.join(tmp, e.path);
        if (!fs.existsSync(f)) throw new Mon(`データが 無い: ${e.path}`);
        items[e.path] = loadData(global.window, e, fs.readFileSync(f, 'utf8'), p);
      }
  // NEW の タイル（同じ L）＝端末の 道（J4b1 要件5：prepGi・頭は [0,len)・葉は leafRange で 切る）。1つでも 読めない＝測れない
  const nodeIo = {
    inflate: async (u) => new Uint8Array(zlib.inflateRawSync(u)),
    sha256: async (u) => sha256(u),
  };
  const tl = {};
  for (const p of L) {
    const f = path.join(task.tiles, `tile-${p}.dkjt`);
    if (!fs.existsSync(f)) throw new Mon(`タイルが 無い: tile-${p}.dkjt`);
    tl[p] = new Uint8Array(fs.readFileSync(f));
  }
  const tag = { set: task.kakuSha.slice(0, 16), gen: 1 };
  const ld = await MICHI.loadAll(S, TL, nodeIo, tag, new Uint8Array(kb), task.kakuSha, tl);
  if (!ld.ok)
    throw new Mon(
      `タイルが 読めない（${ld.why}）: ${ld.p ? `tile-${ld.p}.dkjt` : 'kaku.bin'}${ld.li != null ? ` 葉 ${ld.li}` : ''}`
    );
  const sc = scorePref({ sample, pre, F, J, TL, S, ready: ld.ready });
  return { P, ok: true, ...sc, loadOrder: L, items };
}

// ---------- git（本番の 木）----------
// GIT_* は 外す（push の 門の 中では GIT_DIR が 渡り、-C の repo で なく 押して いる repo を 触る）
function gitEnv() {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) e[k] = v;
  return e;
}

function git(repo, args, enc) {
  try {
    return execFileSync('git', ['-C', repo, ...args], {
      maxBuffer: 1 << 30,
      env: gitEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: enc === 'buf' ? 'buffer' : 'utf8',
    });
  } catch (e) {
    throw new Mon(`git ${args.join(' ')} が 失敗`);
  }
}

// [T2] --honban＝40桁 かつ fetch した 後の honban/main と 同じ
function checkHonban(repo, sha) {
  if (!isHex40(sha)) throw new Mon('--honban は 40桁の 16進');
  git(repo, ['fetch', '-q', 'honban', 'main']);
  const hb = String(git(repo, ['rev-parse', '--verify', 'honban/main'])).trim();
  if (hb !== sha) throw new Mon(`--honban ${sha} ≠ honban/main ${hb}`);
  return hb;
}

// [Z2] --cand＝40桁 かつ fetch した 後の origin/main の 祖先（同じ 含む）
function checkCand(repo, sha) {
  if (!isHex40(sha)) throw new Mon('--cand は 40桁の 16進');
  git(repo, ['fetch', '-q', 'origin', 'main']);
  try {
    execFileSync('git', ['-C', repo, 'merge-base', '--is-ancestor', sha, 'origin/main'], {
      env: gitEnv(),
      stdio: 'ignore',
    });
  } catch (e) {
    throw new Mon(`--cand ${sha} が origin/main に 無い`);
  }
  return sha;
}

function show(repo, tree, p) {
  return git(repo, ['show', `${tree}:${p}`], 'buf');
}

// 表（data-registry.js）→ {NN:[{kind,path,globalKey}]}（3種だけ）
function filesOf(regText) {
  const win = {};
  try {
    vm.runInNewContext(regText, { window: win });
  } catch (e) {
    throw new Mon('data-registry.js が 読めない');
  }
  const R = win.DataRegistry;
  if (!R || !Array.isArray(R.PREFECTURES_47) || R.PREFECTURES_47.length !== 47)
    throw new Mon('data-registry.js の 県の 表が 47 で ない');
  const out = {};
  for (const def of (R.DATA_REGISTRY && R.DATA_REGISTRY.perPref) || []) {
    if (!KINDS.includes(def.kind)) continue;
    for (const e of R.expandPerPref(def)) {
      const i = R.PREFECTURES_47.indexOf(e.pref);
      if (i < 0) throw new Mon(`表の 県 ${e.pref} が 47 に 無い`);
      const NN = String(i + 1).padStart(2, '0');
      (out[NN] = out[NN] || []).push({
        kind: e.kind,
        path: String(e.url).replace(/^\//, ''),
        globalKey: e.globalKey,
      });
    }
  }
  return out;
}

// ---------- g3.json の 書き手の 門 ----------
function checkG3(g3, prefs) {
  const keys = Object.keys(g3.prefs).sort();
  if (keys.join() !== [...prefs].sort().join())
    throw new Mon('g3.json の 県の 鍵が 足りない／多い');
  for (const P of keys) {
    const p = g3.prefs[P];
    if (!isInt(p.n) || p.n <= 0) throw new Mon(`n が 正の 整数で ない: ${P}`);
    for (const k of ['newIn', 'newOut', 'prod', 'devIn', 'devOut'])
      for (const D of DS)
        if (!p[k] || !isInt(p[k][D]) || p[k][D] < 0 || p[k][D] > 100000)
          throw new Mon(`率が 0〜100000 の 整数で ない: ${P} ${k} ${D}`);
    for (const k of ['newNullIn', 'newNullOut', 'prodNull', 'fail'])
      for (const D of DS)
        if (!p[k] || !isInt(p[k][D]) || p[k][D] < 0 || p[k][D] > p.n)
          throw new Mon(`数が 0〜n の 整数で ない: ${P} ${k} ${D}`);
    if (p.pass !== passOf(p)) throw new Mon(`pass が 数と 合わない: ${P}`);
  }
}

function collectUtf8(stream) {
  const parts = [];
  stream.on('data', (d) => parts.push(Buffer.isBuffer(d) ? d : Buffer.from(d)));
  return { text: () => Buffer.concat(parts).toString('utf8') };
}

function runChild(task) {
  return new Promise((resolve) => {
    const c = spawn(
      process.execPath,
      ['--max-old-space-size=6000', __filename, '--child', JSON.stringify(task)],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    );
    const s = collectUtf8(c.stdout);
    c.on('close', (code) => {
      let r = null;
      try {
        r = JSON.parse(s.text().trim().split('\n').pop());
      } catch (e) {
        r = null;
      }
      resolve(code === 0 && r && r.ok ? r : { P: task.P, ok: false, code });
    });
  });
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Mon(`知らない 引数: ${a}`);
    const v = argv[i + 1];
    if (v == null || v.startsWith('--')) throw new Mon(`${a} の 値が 無い`);
    o[a.slice(2)] = v;
    i++;
  }
  return o;
}

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
function inside(dir, f) {
  const d = path.resolve(dir).toLowerCase();
  const x = path.resolve(f).toLowerCase();
  return x === d || x.startsWith(d + path.sep);
}

// opts（試験だけ・CLI からは 渡らない）＝{repo, wt, prefs}
async function main(argv, opts) {
  const op = opts || {};
  const o = args(argv);
  const repo = op.repo || ROOT;
  const prefs = op.prefs || PREFS;
  if (!o.tiles || !o.ten || !o.g3out) throw new Mon('--tiles・--ten・--g3out は 要る');
  if (!!o.honban === !!o.cand) throw new Mon('--honban か --cand の どちらか 1つ');
  const tiles = path.resolve(o.tiles);
  const g3out = path.resolve(o.g3out);
  if (!fs.existsSync(tiles)) throw new Mon(`--tiles が 無い: ${tiles}`);
  const mode = same(path.dirname(g3out), tiles) ? 'build' : 'recheck';
  if (mode === 'recheck' && inside(tiles, g3out)) throw new Mon('見直しの g3out は DIR の 外');
  if (o.cand && mode !== 'recheck')
    throw new Mon('--cand は 見直し（g3out が DIR の 外）の 時だけ');
  if (fs.existsSync(g3out)) throw new Mon(`g3out が 既に 在る: ${g3out}`);
  const workers = Math.max(1, parseInt(o.workers || '6', 10));
  // 本番の 木
  let honban;
  let cand = null;
  let tree;
  if (o.honban) {
    honban = checkHonban(repo, o.honban);
    // J3c-b1 v11b 要件2：--honban の 時の 木＝HEAD（HEAD＝honban/main も 要る）
    tree = String(git(repo, ['rev-parse', '--verify', 'HEAD'])).trim();
    if (tree !== honban)
      throw new Mon(`HEAD ${tree} ≠ honban/main ${honban}（--honban は 本番の 頭で 動かす）`);
  } else {
    cand = checkCand(repo, o.cand);
    git(repo, ['fetch', '-q', 'honban', 'main']);
    honban = String(git(repo, ['rev-parse', '--verify', 'honban/main'])).trim();
  }
  if (cand) tree = cand;
  // ten・在り表・タイルの sha（[X2]）
  const kakuF = path.join(tiles, 'kaku.json');
  if (!fs.existsSync(kakuF)) throw new Mon('kaku.json が 無い');
  const kakuBuf = fs.readFileSync(kakuF);
  const kakuSha = sha256(kakuBuf);
  const binF = path.join(tiles, 'kaku.bin');
  if (!fs.existsSync(binF)) throw new Mon('kaku.bin が 無い');
  const binBuf = fs.readFileSync(binF);
  const binSha = sha256(binBuf);
  let kaku;
  try {
    kaku = JSON.parse(kakuBuf.toString('utf8'));
  } catch (e) {
    throw new Mon('kaku.json が 読めない');
  }
  const tenShas = {};
  const tileShas = {};
  for (const P of prefs) {
    const tf = path.join(o.ten, `ten-${P}.json`);
    if (!fs.existsSync(tf)) throw new Mon(`ten が 無い: ${tf}`);
    tenShas[P] = sha256(fs.readFileSync(tf));
    if (!kaku.srcs || kaku.srcs[P] !== tenShas[P])
      throw new Mon(`ten-${P} の sha が 在り表（kaku.srcs）と 違う`);
    const lf = path.join(tiles, `tile-${P}.dkjt`);
    if (!fs.existsSync(lf)) throw new Mon(`タイルが 無い: tile-${P}.dkjt`);
    tileShas[P] = sha256(fs.readFileSync(lf));
  }
  // 測る 符号と データを TMP へ（[W2] require は TMP からだけ）
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-g3-'));
  try {
    fs.mkdirSync(path.join(tmp, 'js'));
    fs.mkdirSync(path.join(tmp, 'data'));
    const code = {};
    const put = (p, buf) => {
      fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true });
      fs.writeFileSync(path.join(tmp, p), buf);
      code[p] = sha256(buf);
    };
    // J3c-b1 v11b 要件2：符号は 全部 1つの 木から（作業木は 読まない）
    const srcs = {};
    for (const p of CODE_PATHS) {
      const b = show(repo, tree, p);
      put(p, b);
      srcs[p] = b.toString('utf8');
    }
    const regBuf = Buffer.from(srcs['js/data-registry.js'], 'utf8');
    const RUN = await import(
      require('url').pathToFileURL(path.join(__dirname, 'jusho-run.mjs')).href
    );
    const run = RUN.runOfSrcs({
      registry: srcs['js/data-registry.js'],
      business: srcs['js/business.js'],
      kotae: srcs['js/jusho-kotae.js'],
      tile: srcs['js/jusho-tile.js'],
      sochi: srcs['js/jusho-sochi.js'],
      io: srcs['js/jusho-io.js'],
    });
    const files = filesOf(regBuf.toString('utf8'));
    const fileSha = {};
    for (const NN of Object.keys(files))
      for (const e of files[NN]) {
        const b = show(repo, tree, e.path);
        fs.mkdirSync(path.dirname(path.join(tmp, e.path)), { recursive: true });
        fs.writeFileSync(path.join(tmp, e.path), b);
        fileSha[e.path] = sha256(b);
      }
    // J4b1 要件5：一式ごとに 端末の 在り表（kaku.bin を giBin）＝JSON.parse の 引き（gridIndex）を 全部の 枡で
    {
      const TLt = require(path.join(tmp, 'js', 'jusho-tile.js'));
      if (typeof TLt.giBin !== 'function') throw new Mon('木の jusho-tile.js に giBin が 無い');
      const ga = TLt.gridIndex(kaku);
      const gb = TLt.giBin(new Uint8Array(binBuf));
      if (!ga) throw new Mon('kaku.json が 読めない（gridIndex）');
      if (!gb) throw new Mon('kaku.bin が 読めない（giBin）');
      if (JSON.stringify(ga.srcs) !== JSON.stringify(gb.srcs))
        throw new Mon('kaku.bin の srcs が kaku.json と 違う');
      let nd = 0;
      for (const [k, v] of ga.m) {
        const w = gb.m.get(k);
        if (!w || w.length !== v.length || w.some((x, i) => x !== v[i])) nd++;
      }
      if (nd || gb.size !== ga.m.size)
        throw new Mon(`kaku.bin が kaku.json と ${nd} 枡 違う（${gb.size}／${ga.m.size}）`);
      // 12-22 紙B T1：組の 数＝JSON の 県の 並びの 違う 物の 数
      const nc = new Set(kaku.cells.map((c) => JSON.stringify(c[2]))).size;
      if (gb.combos !== nc) throw new Mon(`kaku.bin の 組 ${gb.combos} が JSON の ${nc} と 違う`);
    }
    // 子
    const t0 = Date.now();
    const queue = [...prefs];
    const res = {};
    const one = async () => {
      while (queue.length) {
        const P = queue.shift();
        const r = await runChild({
          P,
          tmp,
          tiles,
          ten: path.resolve(o.ten),
          tenSha: tenShas[P],
          kaku: binF,
          kakuSha: binSha,
          files,
        });
        res[P] = r;
        process.stderr.write(
          `G3 ${P} ${r.ok ? `n=${r.n} IN ${DS.map((D) => r.newIn[D]).join('/')} OUT ${DS.map((D) => r.newOut[D]).join('/')} dIN ${DS.map((D) => r.devIn[D]).join('/')} dOUT ${DS.map((D) => r.devOut[D]).join('/')} PROD ${DS.map((D) => r.prod[D]).join('/')}` : `落ちた exit ${r.code}`} ${((Date.now() - t0) / 1000) | 0}s\n`
        );
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, prefs.length) }, one));
    const bad = prefs.filter((P) => !res[P] || !res[P].ok);
    if (bad.length) throw new Mon(`測れない 県: ${bad.join(',')}`);
    // files：表の 道 全部（sha と items）
    const filesOut = {};
    for (const p of Object.keys(fileSha).sort()) {
      let items = null;
      for (const P of prefs) if (res[P].items[p] != null) items = res[P].items[p];
      if (items == null) throw new Mon(`表の データが どの 県でも 読まれて いない: ${p}`);
      filesOut[p] = { sha256: fileSha[p], items };
    }
    const g3 = {
      g3v: G3V,
      kijun: 'PROD-only',
      mode,
      honban,
      cand,
      tree,
      run,
      ten: tenShas,
      tiles: tileShas,
      kaku: kakuSha,
      kakuBin: binSha,
      code,
      files: filesOut,
      prefs: {},
    };
    for (const P of prefs) {
      const r = res[P];
      const p = {
        n: r.n,
        newIn: r.newIn,
        newOut: r.newOut,
        prod: r.prod,
        devIn: r.devIn,
        devOut: r.devOut,
        newNullIn: r.newNullIn,
        newNullOut: r.newNullOut,
        prodNull: r.prodNull,
        fail: r.fail,
        loadOrder: r.loadOrder,
      };
      p.pass = passOf(p);
      g3.prefs[P] = p;
    }
    checkG3(g3, prefs);
    fs.writeFileSync(g3out, JSON.stringify(g3, null, 1));
    const red = prefs.filter((P) => !g3.prefs[P].pass);
    if (red.length) {
      console.error(`✗ G3 赤 ${red.length}県: ${red.join(',')}（g3.json に 率）`);
      return 4;
    }
    console.log(JSON.stringify({ g3: 'green', prefs: prefs.length, mode, honban, cand }));
    return 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--child') {
    Promise.resolve()
      .then(() => child(JSON.parse(argv[1])))
      .then(
        (r) => {
          process.stdout.write(JSON.stringify(r) + '\n');
          process.exit(0);
        },
        (e) => {
          console.error(`✗ G3 子: ${e && e.message}`);
          process.exit(3);
        }
      );
  } else {
    main(argv).then(
      (c) => process.exit(c),
      (e) => {
        console.error(e && e.code === 3 ? `✗ ${e.message}` : e);
        process.exit(3);
      }
    );
  }
}

module.exports = {
  Mon,
  PREFS,
  DS,
  hashPt,
  rng,
  sampleOf,
  simQ,
  rate,
  scorePref,
  passOf,
  headCount,
  loadData,
  filesOf,
  checkG3,
  checkHonban,
  checkCand,
  child,
  main,
};
