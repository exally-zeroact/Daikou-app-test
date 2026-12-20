// ★住所タイルの 置き場と 出す／引っ込める／戻す／見る（J3c-a・テスト版だけ）★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_a_v2_2026-12-20.md（要件1〜10）・契約 daikome_j3c_keiyaku_2026-12-20.md
//   まだ アプリには 繋がない（J4）＝運転手への 影響 0。--to prod は miru だけ（他は J4 本番＋J3c-b＋別件の 後）
//   使い方: node scripts/jusho-ban.mjs <junbi|dasu|kesu|modosu|miru> --to test|prod
//            dasu --dir DIR [--g3 FILE] [--kasane] [--stop-after meta] ／ modosu --set SETID
//   鍵＝C:/Users/zeroa/.dk-storage-<test|prod>（repo の 外・表に 出さない）。終わりの 番号 0＝良い・3＝止めた
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const K = require('./jusho-g3-kensa.js');
import { runOfShow, sameRun, RUN_PARTS } from './jusho-run.mjs';

export const BUCKET = 'jusho';
export const CAP = 5 * 1024 * 1024 * 1024; // 要件1：置き場は 5GB まで（使う額の 上限が API で 読めない 代わり）
export const RIREKI_MAX = 50;
// J3c-b0 要件1：向き先の 表（ここだけ）。dk-config の SB_URL と 合わなければ 止める・kesu は 表だけで 動く
export const HOSTS = {
  test: { url: 'https://khawdrnvssdenumbiwfg.supabase.co', repo: 'exally-zeroact/Daikou-app-test' },
  prod: { url: 'https://tnfwipbgfgjaymlszeid.supabase.co', repo: 'exally-zeroact/Daikou-app' },
};
export const trimUrl = (u) =>
  String(u || '')
    .trim()
    .replace(/\/+$/, '');
export const NAMES = [...K.PREFS.map((P) => `tile-${P}.dkjt`), 'kaku.json', 'g3.json'];
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEYDIR = 'C:/Users/zeroa';

export class Mon extends Error {
  constructor(msg) {
    super(msg);
    this.code = 3;
  }
}

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// 鍵を 並べた JSON（SETID が 並びで 変わらない）
export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canon(v[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v);
}

// 要件4b：checkG3 を 先に・g3v7・kijun・pass は 数から 計り直す（旗は 信じない）
export function checkG3Full(g3) {
  if (!g3 || typeof g3 !== 'object') throw new Mon('g3 が 読めない');
  if (g3.g3v !== 7) throw new Mon(`g3v が 7 で ない: ${g3.g3v}`);
  if (g3.kijun !== 'PROD-only') throw new Mon(`kijun が PROD-only で ない: ${g3.kijun}`);
  if (!g3.prefs || typeof g3.prefs !== 'object') throw new Mon('g3.prefs が 無い');
  try {
    K.checkG3(g3, K.PREFS);
  } catch (e) {
    throw new Mon(`g3 の 門: ${e.message}`);
  }
  const red = K.PREFS.filter((P) => !K.passOf(g3.prefs[P]));
  if (red.length) throw new Mon(`計り直すと 赤 ${red.length}県: ${red.join(',')}`);
  return g3;
}

// 要件4a：一式が ちょうど 47枚＋kaku＋g3・sha が g3 の 物と 同じ
export function checkSet(bufs) {
  const names = Object.keys(bufs).sort();
  const want = [...NAMES].sort();
  if (names.join() !== want.join()) {
    const miss = want.filter((n) => !bufs[n]);
    const extra = names.filter((n) => !want.includes(n));
    throw new Mon(`一式が 違う 足りない=${miss.join(',') || '-'} 余分=${extra.join(',') || '-'}`);
  }
  let g3;
  try {
    g3 = JSON.parse(bufs['g3.json'].toString('utf8'));
  } catch (e) {
    throw new Mon('g3.json が 読めない');
  }
  checkG3Full(g3);
  if (!g3.tiles || !g3.code || !g3.files) throw new Mon('g3 に tiles/code/files が 無い');
  for (const P of K.PREFS)
    if (sha256(bufs[`tile-${P}.dkjt`]) !== g3.tiles[P])
      throw new Mon(`tile-${P} の sha が g3 と 違う`);
  if (sha256(bufs['kaku.json']) !== g3.kaku) throw new Mon('kaku.json の sha が g3 と 違う');
  return g3;
}

// 要件4c：g3 の code と files の 道が 頭の 木と 同じか（違う 道の 一覧を 返す）
export function headDiff(g3, show) {
  const want = {};
  for (const p of Object.keys(g3.code)) want[p] = g3.code[p];
  for (const p of Object.keys(g3.files)) want[p] = g3.files[p] && g3.files[p].sha256;
  const bad = [];
  for (const p of Object.keys(want).sort()) {
    let got = null;
    try {
      got = sha256(show(p));
    } catch (e) {
      got = null;
    }
    if (!want[p] || got !== want[p]) bad.push(p);
  }
  return bad;
}

// --g3 で 渡す 見直しの g3 は mode recheck で、頭と 全部 同じ 時だけ
export function acceptG3File(g3, bad) {
  if (g3.mode !== 'recheck') throw new Mon('--g3 は 見直し（mode recheck）の g3 だけ');
  if (bad.length) throw new Mon(`--g3 の code/files が 頭と 違う: ${bad.join(',')}`);
}

// J3c-b1 v11b 要件2：g3.code は この 6本 ちょうど（全部 1つの 木から）
export const CODE6 = [
  'js/business.js',
  'js/data-registry.js',
  'js/jusho-io.js',
  'js/jusho-kotae.js',
  'js/jusho-sochi.js',
  'js/jusho-tile.js',
];
export function checkCode6(g3) {
  const ks = Object.keys((g3 && g3.code) || {}).sort();
  if (ks.length !== CODE6.length || ks.some((k, i) => k !== CODE6[i]))
    throw new Mon(`g3.code が 6本で ない（${ks.join(',')}）＝b1 の 見直しを 回す`);
}
const SHA40 = /^[0-9a-f]{40}$/;
const runShape = (r) =>
  !!r &&
  typeof r === 'object' &&
  Object.keys(r).length === RUN_PARTS.length &&
  RUN_PARTS.every((k) => /^[0-9a-f]{64}$/.test(r[k] || ''));

// 要件6：meta は 中身だけ（時刻・頭は 入れない）→ 同じ 中身＝同じ SETID
//   J3c-b1 v11b 要件4：v2＝{v:2, files, g3Sha, code, run, paritySha}
export function makeMeta(bufs, g3, paritySha) {
  checkCode6(g3);
  if (!runShape(g3.run)) throw new Mon('g3.run が 無い／形が 違う＝b1 の 見直しを 回す');
  if (!SHA40.test(paritySha || '')) throw new Mon('paritySha が 40桁で ない');
  const files = {};
  for (const n of [...NAMES].sort()) files[n] = sha256(bufs[n]);
  const code = {};
  for (const p of Object.keys(g3.code).sort()) code[p] = g3.code[p];
  const run = {};
  for (const k of RUN_PARTS) run[k] = g3.run[k];
  return { v: 2, files, g3Sha: files['g3.json'], code, run, paritySha };
}

// 要件4 (b)(c)：g3.run・parity の 木の run が 頭の run と 同じ 時だけ
export function gateRun(g3Run, headRun, parityRun) {
  if (!sameRun(g3Run, headRun)) throw new Mon('g3.run が 頭の run と 違う＝見直しを 回す');
  if (!sameRun(parityRun, headRun)) throw new Mon('parity の commit の run が 頭の run と 違う');
}

// 要件4：dasu/modosu/miru は meta.v==2 かつ meta.run＝頭の run の 時だけ
export function checkMetaRun(meta, headRun) {
  if (!meta || meta.v !== 2) throw new Mon('古い 一式（meta v1）＝出し直す（dasu で 新しい 一式）');
  if (!sameRun(meta.run, headRun))
    throw new Mon('一式の run が 頭の run と 違う＝見直しを 回して 出し直す');
}

// 要件4 (c) [S7-2]：parity の commit で test.yml の job "parity" が success か（gh(args)→字）
export function parityOk(sha, repo, gh) {
  if (!SHA40.test(sha || '')) throw new Mon('--parity は 40桁');
  let runs;
  try {
    runs = JSON.parse(
      gh([
        'run',
        'list',
        '-R',
        repo,
        '--commit',
        sha,
        '--workflow',
        'test.yml',
        '--json',
        'databaseId',
      ])
    );
  } catch (e) {
    throw new Mon(`gh run list が 読めない: ${e.message}`);
  }
  if (!Array.isArray(runs) || !runs.length)
    throw new Mon(`parity の commit ${sha.slice(0, 12)} に test.yml の 走りが 無い`);
  for (const r of runs) {
    let v;
    try {
      v = JSON.parse(gh(['run', 'view', String(r.databaseId), '-R', repo, '--json', 'jobs']));
    } catch (e) {
      throw new Mon(`gh run view が 読めない: ${e.message}`);
    }
    if ((v.jobs || []).some((j) => j.name === 'parity' && j.conclusion === 'success')) return true;
  }
  throw new Mon(`parity の commit ${sha.slice(0, 12)} の job parity が success で ない`);
}
export const metaBytes = (meta) => Buffer.from(canon(meta), 'utf8');
export const setIdOf = (meta) => sha256(metaBytes(meta)).slice(0, 16);

export function nextBan(prev, { state, set, metaSha, head, at }) {
  const rireki = [...((prev && prev.rireki) || []), { set, state, head, at }].slice(-RIREKI_MAX);
  return { v: 1, state, set, metaSha, head, at, rireki };
}

export function parseBan(st, buf) {
  if (st === 404) return null;
  if (st !== 200) throw new Mon(`ban.json が 読めない（${st}）`);
  let b;
  try {
    b = JSON.parse(buf.toString('utf8'));
  } catch (e) {
    throw new Mon('ban.json が JSON で ない');
  }
  if (!b || b.v !== 1 || !Array.isArray(b.rireki)) throw new Mon('ban.json の v が 1 で ない');
  return b;
}

// 要件3 [S2]：2回目の 公開は J3c2 まで 止める（--kasane は テストだけ）
export function secondPub(ban, setId, kasane, to) {
  // J3c-b0 要件5b：set が 無い 行は 数えない（守り・今は null を 書く 道が 無い）
  const other = ban && ban.rireki.some((r) => r.set != null && r.set !== setId);
  if (!other) return;
  if (kasane && to === 'test') return;
  throw new Mon('別の 一式が もう 出ている＝2回目の 公開は J3c2（OLD 線）の 後');
}

export function parseArgs(argv) {
  const o = { cmd: argv[0] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--kasane') o.kasane = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
    else throw new Mon(`知らない 引数: ${a}`);
  }
  if (!['junbi', 'dasu', 'kesu', 'modosu', 'miru'].includes(o.cmd))
    throw new Mon(`知らない 命令: ${o.cmd}`);
  if (o.to !== 'test' && o.to !== 'prod') throw new Mon('--to test|prod が 要る');
  if (o.to === 'prod' && o.cmd !== 'miru')
    throw new Mon('本番は J4 本番＋J3c-b＋別件の 後（J3c-a は miru だけ）');
  if (o.cmd === 'junbi' && o.to !== 'test') throw new Mon('junbi は テストだけ');
  if (o.cmd === 'dasu' && !o.dir) throw new Mon('dasu は --dir が 要る');
  if (o.cmd === 'dasu' && !/^[0-9a-f]{40}$/.test(o.parity || ''))
    throw new Mon('dasu は --parity <40桁>（job parity が 緑の commit）が 要る');
  if (o.cmd === 'modosu' && !/^[0-9a-f]{16}$/.test(o.set || ''))
    throw new Mon('modosu は --set <16桁> が 要る');
  if (o['stop-after'] && o['stop-after'] !== 'meta') throw new Mon('--stop-after は meta だけ');
  return o;
}

// 倉庫は「無い」を 400＋statusCode 404 で 返す 版が 在る
// ban は CDN の 写しを 読まない：中身の md5 が 一覧（倉庫の 表）の eTag と 同じ 時だけ 今の 物（12-20 通しで 古い 写しが 履歴を 消した）
export function freshOk(etag, st, buf) {
  if (etag == null) return st === 404;
  if (st !== 200) return false;
  return crypto.createHash('md5').update(buf).digest('hex') === String(etag).replace(/"/g, '');
}

export function notFound(st, buf) {
  if (st === 404) return true;
  if (st !== 400) return false;
  const t = buf.toString('utf8');
  return /"statusCode":"404"|not_found|Object not found/i.test(t);
}

// ---------- git と 倉庫（ここから 下は 外に 触る）----------
const git = (args) => execFileSync('git', ['-C', REPO, ...args], { maxBuffer: 1 << 30 });
const gh = (args) => String(execFileSync('gh', args, { maxBuffer: 1 << 26 }));
const runAt = (rev) => runOfShow((p) => git(['show', `${rev}:${p}`]));
function headOf(to) {
  const rem = to === 'test' ? 'origin' : 'honban';
  git(['fetch', '-q', rem, 'main']);
  return String(git(['rev-parse', '--verify', `${rem}/main`])).trim();
}
// J3c-b0 要件2：頭の dk-config（git の 中身）の SB_URL が 表の 向き先と 同じ 時だけ 通す
export function checkHost(to, url) {
  const want = HOSTS[to] && trimUrl(HOSTS[to].url);
  if (!want || trimUrl(url) !== want)
    throw new Mon(
      `向き先が 表と 違う（${to}: 表 ${want || '無し'} ／ 頭の dk-config ${trimUrl(url)}）`
    );
}
function targetOf(head, to) {
  const cfg = String(git(['show', `${head}:js/dk-config.js`]));
  const url = (/const SB_URL = '([^']+)'/.exec(cfg) || [])[1];
  const anon = (/const ANON_KEY =\s*'([^']+)'/.exec(cfg) || [])[1];
  if (!url || !anon) throw new Mon('頭の js/dk-config.js に SB_URL／ANON_KEY が 無い');
  checkHost(to, url);
  return { url: trimUrl(url), anon };
}
function keyOf(to) {
  const f = `${KEYDIR}/.dk-storage-${to}`;
  if (!fs.existsSync(f)) throw new Mon(`鍵の 紙が 無い: ${f}`);
  const k = fs.readFileSync(f, 'utf8').trim();
  if (!k) throw new Mon('鍵の 紙が 空');
  return k;
}

class Store {
  constructor(url, key) {
    this.base = url + '/storage/v1';
    this.key = key;
  }
  h(extra) {
    return { authorization: `Bearer ${this.key}`, apikey: this.key, ...extra };
  }
  async req(method, p, { body, headers } = {}) {
    let r;
    for (let i = 0; i < 3; i++) {
      try {
        r = await fetch(this.base + p, { method, headers: this.h(headers), body });
        break;
      } catch (e) {
        if (i === 2) throw new Mon(`倉庫に 届かない: ${e.message}`);
      }
    }
    return { st: r.status, buf: Buffer.from(await r.arrayBuffer()) };
  }
  async get(name) {
    const r = await this.req('GET', `/object/authenticated/${BUCKET}/${name}`, {
      headers: { 'cache-control': 'no-cache' },
    });
    return { st: notFound(r.st, r.buf) ? 404 : r.st, buf: r.buf };
  }
  put(name, buf, { upsert, cache, type }) {
    return this.req('POST', `/object/${BUCKET}/${name}`, {
      body: buf,
      headers: {
        'x-upsert': upsert ? 'true' : 'false',
        'cache-control': `max-age=${cache}`,
        'content-type': type,
      },
    });
  }
  async getFresh(name, tries = 13, waitMs = 10000, sleep) {
    const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
    const base = name.slice(dir ? dir.length + 1 : 0);
    for (let i = 0; i < tries; i++) {
      const hit = (await this.list(dir)).find((x) => x.name === base);
      const etag = hit ? (hit.metadata && hit.metadata.eTag) || '' : null;
      const r = await this.get(name);
      if (freshOk(etag, r.st, r.buf)) return r;
      if (i < tries - 1)
        await (sleep ? sleep(waitMs) : new Promise((ok) => setTimeout(ok, waitMs)));
    }
    throw new Mon(`${name} の 今の 中身が 読めない（CDN の 写しが 古いまま）`);
  }
  async list(prefix) {
    const out = [];
    for (let off = 0; ; off += 1000) {
      const r = await this.req('POST', `/object/list/${BUCKET}`, {
        body: JSON.stringify({ prefix, limit: 1000, offset: off }),
        headers: { 'content-type': 'application/json' },
      });
      if (r.st !== 200) throw new Mon(`一覧が 読めない（${r.st}）`);
      const a = JSON.parse(r.buf.toString('utf8'));
      out.push(...a.filter((x) => x.id));
      if (a.length < 1000) return out;
    }
  }
}

// 要件1 [S8]：客の 鍵（anon）で 書けない 事を 確かめる（403/RLS だけ 良い・404＝置き場が 無い）
async function probe(url, anon) {
  const r = await fetch(`${url}/storage/v1/object/${BUCKET}/probe`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${anon}`,
      apikey: anon,
      'x-upsert': 'true',
      'content-type': 'text/plain',
    },
    body: 'x',
  });
  const t = await r.text();
  const rls = /row-level security|"statusCode":"403"|Unauthorized/i.test(t);
  if (r.status === 404 || /Bucket not found/i.test(t))
    throw new Mon('置き場 jusho が 無い（probe 404）');
  if (!((r.status === 403 || r.status === 400) && rls))
    throw new Mon(`客の 鍵で 書けて しまう／訳が 分からない（probe ${r.status}）`);
  return r.status;
}

// ban が 無い 時に 通すのは sets/ が 空か、今 出す 一式 だけ（最初の 公開が meta の 後で 止まった 続き）
export function orphanOk(names, allowId) {
  if (!names.length) return true;
  return !!allowId && names.length === 1 && names[0] === `${allowId}.json`;
}

async function readBan(store, allowId) {
  const r = await store.getFresh('ban.json');
  const ban = parseBan(r.st, r.buf);
  if (
    !ban &&
    !orphanOk(
      (await store.list('sets')).map((x) => x.name),
      allowId
    )
  )
    throw new Mon('ban.json が 無いのに sets/ に 物が 在る');
  return { ban, sha: r.st === 200 ? sha256(r.buf) : null };
}

// 要件7 [S5]：読み直して 同じ・頭が 動いていない 時だけ 書き、読み戻して 同じ 中身か
//   J3c-b0 要件5：頭（git fetch・数秒）を 先に 見る＝読み直しと 書く の 間に git を 挟まない（kesu と 競らない）
async function writeBan(store, first, to, head, nb) {
  if (headOf(to) !== head) throw new Mon('頭が 途中で 動いた');
  const again = await readBan(store, first.ban ? null : nb.set);
  if (again.sha !== first.sha) throw new Mon('ban.json が 途中で 変わった');
  const buf = Buffer.from(JSON.stringify(nb), 'utf8');
  const w = await store.put('ban.json', buf, { upsert: true, cache: 0, type: 'application/json' });
  if (w.st !== 200) throw new Mon(`ban.json を 書けない（${w.st}）`);
  const back = await store.getFresh('ban.json');
  if (back.st !== 200 || !back.buf.equals(buf)) throw new Mon('ban.json を 読み戻すと 違う');
  console.log(
    JSON.stringify({
      ban: nb.state,
      set: nb.set,
      head: head.slice(0, 12),
      rireki: nb.rireki.length,
    })
  );
}

// 1つ 置く：在れば sha を 比べて 飛ばす・無ければ 置いて 読み戻す
async function putOnce(store, name, buf, type) {
  const want = sha256(buf);
  const w = await store.put(name, buf, { upsert: false, cache: 31536000, type });
  if (w.st !== 200 && !/Duplicate|already exists/i.test(w.buf.toString('utf8')))
    throw new Mon(`置けない ${name}（${w.st}）`);
  const back = await store.get(name);
  if (back.st !== 200 || sha256(back.buf) !== want) throw new Mon(`読み戻すと 違う ${name}`);
  return w.st === 200;
}

async function junbi(o) {
  const head = headOf(o.to);
  const { url, anon } = targetOf(head, o.to);
  const store = new Store(url, keyOf(o.to));
  const r = await store.req('POST', '/bucket', {
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 52428800 }),
    headers: { 'content-type': 'application/json' },
  });
  if (r.st !== 200 && !/already exists|Duplicate/i.test(r.buf.toString('utf8')))
    throw new Mon(`置き場を 作れない（${r.st}）`);
  const g = await store.req('GET', `/bucket/${BUCKET}`);
  const b = JSON.parse(g.buf.toString('utf8'));
  if (g.st !== 200 || b.public !== true) throw new Mon('置き場が 公開読みで ない');
  const p = await probe(url, anon);
  console.log(JSON.stringify({ junbi: 'ok', bucket: BUCKET, public: true, probe: p }));
}

async function dasu(o) {
  const dir = path.resolve(o.dir);
  const data = path.resolve(REPO, 'data') + path.sep;
  if ((dir + path.sep).toLowerCase().startsWith(data.toLowerCase()))
    throw new Mon('DIR が repo の data/ の 下');
  // 1回だけ 読む・同じ 中身を 計って 送る（要件4d）
  const bufs = {};
  for (const n of fs.readdirSync(dir)) {
    if (n === 'g3.json' && o.g3) continue;
    bufs[n] = fs.readFileSync(path.join(dir, n));
  }
  if (o.g3) bufs['g3.json'] = fs.readFileSync(path.resolve(o.g3));
  const g3 = checkSet(bufs);
  checkCode6(g3);
  const head = headOf(o.to);
  const show = (p) => git(['show', `${head}:${p}`]);
  const bad = headDiff(g3, show);
  if (o.g3) acceptG3File(g3, bad);
  else if (bad.length) {
    console.error(`✗ 頭 ${head.slice(0, 12)} と 違う 道: ${bad.join(',')}`);
    console.error(
      `  見直し: node scripts/jusho-g3-kensa.js --tiles ${dir} --cand ${head} --g3out <DIRの外>/g3-recheck-${head.slice(0, 12)}.json → dasu --g3 その紙`
    );
    throw new Mon('頭と 合わない（見直しを 回す）');
  }
  // 要件4 (b)(c)：書く 前に 全部の 門（止めたら 0 書き）
  const headRun = runAt(head);
  gateRun(g3.run, headRun, runAt(o.parity));
  parityOk(o.parity, HOSTS.test.repo, gh);
  const meta = makeMeta(bufs, g3, o.parity);
  const mb = metaBytes(meta);
  const id = setIdOf(meta);
  const { url, anon } = targetOf(head, o.to);
  const store = new Store(url, keyOf(o.to));
  await probe(url, anon);
  const first = await readBan(store, id);
  secondPub(first.ban, id, o.kasane, o.to);
  // 要件1：置く 前に 5GB を 見る
  const have = new Map(
    (await store.list('f')).map((x) => [x.name, (x.metadata && x.metadata.size) || 0])
  );
  let total = 0;
  for (const v of have.values()) total += v;
  let add = 0;
  for (const n of NAMES) if (!have.has(meta.files[n])) add += bufs[n].length;
  if (total + add > CAP) throw new Mon(`置き場が 5GB を 越える（今 ${total} ＋ ${add}）`);
  let up = 0;
  for (const n of NAMES)
    if (
      await putOnce(
        store,
        `f/${meta.files[n]}`,
        bufs[n],
        n.endsWith('.json') ? 'application/json' : 'application/octet-stream'
      )
    )
      up++;
  await putOnce(store, `sets/${id}.json`, mb, 'application/json');
  console.log(
    JSON.stringify({ set: id, uploaded: up, skipped: NAMES.length - up, bytesAdded: add })
  );
  if (o['stop-after'] === 'meta') return console.log('stop-after meta（ban は そのまま）');
  if (first.ban && first.ban.state === 'on' && first.ban.set === id)
    return console.log('もう この 一式が on');
  await writeBan(
    store,
    first,
    o.to,
    head,
    nextBan(first.ban, {
      state: 'on',
      set: id,
      metaSha: sha256(mb),
      head,
      at: new Date().toISOString(),
    })
  );
}

// J3c-b0 要件4：版に 縛られない 非常の off。git も 頭も parseBan も 使わない（表と 鍵だけ）
//   404＝書かない／もう off＝書かない／壊れた＝書かずに 大きく 止める／書いたら すぐと 15秒後に 読み戻す
export const KESU_RECHECK_MS = 15000;
const SET_RE = /^[0-9a-f]{16}$/;
export function kesuPlan(st, buf, at) {
  if (st === 404) return { skip: 'ban.json が 無い（引っ込める 物が 無い）' };
  let b;
  try {
    b = JSON.parse(buf.toString('utf8'));
  } catch (e) {
    throw new Mon('ban.json が 壊れている（JSON で ない）＝OFF NOT DONE・ban.json を 手で 消す');
  }
  if (!b || typeof b !== 'object' || Array.isArray(b))
    throw new Mon('ban.json が 壊れている（物で ない）＝OFF NOT DONE・ban.json を 手で 消す');
  if (b.state === 'off') return { skip: 'もう off' };
  if (typeof b.set !== 'string' || !SET_RE.test(b.set) || !Array.isArray(b.rireki))
    throw new Mon('ban.json が 壊れている（set／rireki）＝OFF NOT DONE・ban.json を 手で 消す');
  const v = Number.isInteger(b.v) && b.v >= 1 ? b.v : 1;
  const rireki = [...b.rireki, { set: b.set, state: 'off', head: 'nogit', at }].slice(-RIREKI_MAX);
  return {
    ban: { v, state: 'off', set: b.set, metaSha: b.metaSha, head: 'nogit', at, rireki },
  };
}
export async function kesu(o, deps = {}) {
  try {
    return await kesuBody(o, deps);
  } catch (e) {
    const m = (e && e.message) || String(e);
    throw new Mon(/OFF NOT DONE/.test(m) ? m : `OFF NOT DONE（${m}）`);
  }
}
async function kesuBody(o, deps) {
  const sleep = deps.sleep || ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  const store = deps.store || new Store(trimUrl(HOSTS[o.to].url), keyOf(o.to));
  const log = deps.log || console.log;
  const r = await store.getFresh('ban.json', 13, 10000, sleep);
  const plan = kesuPlan(r.st, r.buf, new Date().toISOString());
  if (plan.skip) return log(plan.skip);
  const buf = Buffer.from(JSON.stringify(plan.ban), 'utf8');
  const w = await store.put('ban.json', buf, { upsert: true, cache: 0, type: 'application/json' });
  if (w.st !== 200) throw new Mon(`OFF NOT DONE（ban.json を 書けない ${w.st}）`);
  for (const wait of [0, KESU_RECHECK_MS]) {
    if (wait) await sleep(wait);
    const back = await store.getFresh('ban.json', 13, 10000, sleep);
    if (back.st !== 200 || !back.buf.equals(buf)) {
      let st = '?';
      try {
        st = JSON.parse(back.buf.toString('utf8')).state;
      } catch (e) {
        /* 読めない まま 名前だけ */
      }
      throw new Mon(`OFF NOT DONE（kesu の 後で ban が 変わった: ${st}）`);
    }
  }
  log(
    JSON.stringify({ ban: 'off', set: plan.ban.set, head: 'nogit', rireki: plan.ban.rireki.length })
  );
}

async function loadSet(get, id) {
  const m = await get(`sets/${id}.json`);
  if (m.st !== 200) throw new Mon(`sets/${id}.json が 読めない（${m.st}）`);
  const meta = JSON.parse(m.buf.toString('utf8'));
  if (!m.buf.equals(metaBytes(meta)) || setIdOf(meta) !== id)
    throw new Mon(`sets/${id}.json の 中身が SETID と 合わない`);
  const bufs = {};
  for (const n of NAMES) {
    const f = await get(`f/${meta.files[n]}`);
    if (f.st !== 200 || sha256(f.buf) !== meta.files[n])
      throw new Mon(`${n} の sha が meta と 違う`);
    bufs[n] = f.buf;
  }
  return { meta, metaSha: sha256(m.buf), bufs };
}

async function modosu(o) {
  const head = headOf(o.to);
  const { url } = targetOf(head, o.to);
  const store = new Store(url, keyOf(o.to));
  const first = await readBan(store);
  if (!first.ban || !first.ban.rireki.some((r) => r.set === o.set))
    throw new Mon(`${o.set} は 履歴に 無い`);
  const s = await loadSet((n) => store.get(n), o.set);
  checkMetaRun(s.meta, runAt(head));
  const g3 = checkSet(s.bufs);
  const bad = headDiff(g3, (p) => git(['show', `${head}:${p}`]));
  if (bad.length)
    throw new Mon(`頭が 動いた（${bad.join(',')}）＝見直しを 回して dasu --g3（新しい SETID）`);
  await writeBan(
    store,
    first,
    o.to,
    head,
    nextBan(first.ban, {
      state: 'on',
      set: o.set,
      metaSha: s.metaSha,
      head,
      at: new Date().toISOString(),
    })
  );
}

// 要件9：読むだけ（公開の 道で 読む＝鍵 要らない）。probe は テストだけ（本番に 書きに 行かない）
async function miru(o) {
  const head = headOf(o.to);
  const { url, anon } = targetOf(head, o.to);
  if (o.to === 'test') await probe(url, anon);
  const get = async (n) => {
    const r = await fetch(`${url}/storage/v1/object/public/${BUCKET}/${n}?t=${Date.now()}`);
    const buf = Buffer.from(await r.arrayBuffer());
    return { st: notFound(r.status, buf) ? 404 : r.status, buf };
  };
  const r = await get('ban.json');
  if (r.st === 404) return console.log(JSON.stringify({ to: o.to, ban: 'none', status: r.st }));
  const ban = parseBan(r.st, r.buf);
  const s = await loadSet(get, ban.set);
  if (s.metaSha !== ban.metaSha) throw new Mon('ban の metaSha が sets と 違う');
  checkSet(s.bufs);
  // 要件7：一式の run と 配って いる 線の 頭の run を 並べる
  const servedRun = runAt(head);
  console.log(
    JSON.stringify({
      to: o.to,
      ban: ban.state,
      set: ban.set,
      head: ban.head && ban.head.slice(0, 12),
      rireki: ban.rireki.length,
      files: 'sha ok',
      metaV: s.meta.v,
      metaRun: s.meta.run || null,
      servedRun,
      runSame: sameRun(s.meta.run, servedRun),
    })
  );
  checkMetaRun(s.meta, servedRun);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (async () => {
    const o = parseArgs(process.argv.slice(2));
    await { junbi, dasu, kesu, modosu, miru }[o.cmd](o);
  })().then(
    () => (process.exitCode = 0),
    (e) => {
      console.error(e && e.code === 3 ? `✗ ${e.message}` : e);
      process.exitCode = 3;
    }
  );
}
