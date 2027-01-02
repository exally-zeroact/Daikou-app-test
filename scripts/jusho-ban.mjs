// ★住所タイルの 置き場と 出す／引っ込める／戻す／見る（J3c-a・テスト版だけ）★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_a_v2_2026-12-20.md（要件1〜10）・契約 daikome_j3c_keiyaku_2026-12-20.md
//   J4a（12-21）：--to prod は miru・kesu・junbi・dasu（--g3 要る・shadow だけ）。tsukau・modosu の 本番は まだ 閉じる
//   使い方: node scripts/jusho-ban.mjs <junbi|dasu|kesu|modosu|miru|kazu|souji> --to test|prod
//            dasu --dir DIR [--g3 FILE] [--kasane] [--stop-after meta] ／ modosu --set SETID
//   鍵＝C:/Users/zeroa/.dk-storage-<test|prod>（repo の 外・表に 出さない）。終わりの 番号 0＝良い・3＝止めた
//   kazu（P2b・12-25）＝裏の 比べの 数を 読むだけ（[--at 時刻]・同じ 鍵で 倉庫の 表から）。0 今は 何も 無い／4 止める／5 見る／3 読めない
//     判定の 前に 毎回 1行「材料 揃った」か「材料 まだ：足りない 物」（K1c-2・終わりの 番号は 変えない）
//     一番 初めに 終わりの 知らせ（30日 たった・切った 後も 数が 残って いる）。在れば 0 で なく 5（K1c-3）
//     続けて 期限の 消し（倉庫の 定時・80日で 自分で 消す）の 様子。動いて いなければ 0 で なく 5・読めなければ 3（K1d）
//     前の 公開（出し直しで 替わった 裏）も 止める 線だけ 見る。立てば 0 で なく 5（4に しない）・読めなければ 3・--at の 時は 見ない（A2c）
//   souji（K1c-3）＝裏の 数を 倉庫から 消す。無印は 見るだけ・--yaru で 消す。裏が 出て いる 間は 断る。0 残り 無し／5 まだ 在る／3 止めた
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const K = require('./jusho-g3-kensa.js');
const TL = require('../js/jusho-tile.js'); // J4a：meta.hdr の 長さは 端末と 同じ TL.hdrEnd
import { runOfShow, sameRun, RUN_PARTS } from './jusho-run.mjs';
import { kigenAu } from './jusho-kigen.mjs';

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
export const NAMES = [...K.PREFS.map((P) => `tile-${P}.dkjt`), 'kaku.json', 'kaku.bin', 'g3.json'];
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

// 要件4b：checkG3 を 先に・g3v8・kijun・pass は 数から 計り直す（旗は 信じない）
export function checkG3Full(g3) {
  if (!g3 || typeof g3 !== 'object') throw new Mon('g3 が 読めない');
  if (g3.g3v !== 8) throw new Mon(`g3v が 8 で ない: ${g3.g3v}`);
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

// 要件4a：一式が ちょうど 47枚＋kaku.json＋kaku.bin＋g3・sha が g3 の 物と 同じ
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
  if (sha256(bufs['kaku.bin']) !== g3.kakuBin) throw new Mon('kaku.bin の sha が g3 と 違う');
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
//   J4a v2 要件1：v3＝v2 ＋ hdr{tile名:{sha,len}}（len＝TL.hdrEnd・sha＝頭の バイト [0,len) の sha256）・run は 6部品
export function hdrOf(bufs) {
  const hdr = {};
  for (const n of NAMES.filter((x) => x.endsWith('.dkjt')).sort()) {
    const b = bufs[n];
    const len = b && TL.hdrEnd(new Uint8Array(b.buffer, b.byteOffset, Math.min(12, b.length)));
    if (!len || len > b.length) throw new Mon(`${n} の 頭の 長さが 読めない（hdrEnd）`);
    hdr[n] = { sha: sha256(b.subarray(0, len)), len };
  }
  return hdr;
}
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
  return { v: 3, files, hdr: hdrOf(bufs), g3Sha: files['g3.json'], code, run, paritySha };
}

// 要件4 (b)(c)：g3.run・parity の 木の run が 頭の run と 同じ 時だけ
export function gateRun(g3Run, headRun, parityRun) {
  if (!sameRun(g3Run, headRun)) throw new Mon('g3.run が 頭の run と 違う＝見直しを 回す');
  if (!sameRun(parityRun, headRun)) throw new Mon('parity の commit の run が 頭の run と 違う');
}

// 要件4：dasu/modosu/miru は meta.v==3（J4a 要件2：v1/v2 は 古い）かつ meta.run＝頭の run の 時だけ
export function checkMetaRun(meta, headRun) {
  if (!meta || meta.v !== 3)
    throw new Mon(`古い 一式（meta v${meta && meta.v}）＝出し直す（dasu で 新しい 一式）`);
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

// J3c-b2a v2 要件1：ban v2＝state off|shadow|on・履歴の 行に by（dasu|tsukau|modosu）
export const STATES = ['off', 'shadow', 'on'];
export function nextBan(prev, { state, set, metaSha, head, at, by }) {
  const row = { set, state, head, at };
  if (by) row.by = by;
  const rireki = [...((prev && prev.rireki) || []), row].slice(-RIREKI_MAX);
  // v4（P1n-2・12-26）：中身は 同じ。数を 自分の 倉庫へ 送る 形（K1b〜K1d）が 揃わない 版に 裏を 始めさせない
  // v3（P2a・12-25）：中身は v2 と 同じ。自分で 止まる 仕組みの 無い 版（v2 だけ 読む）に 裏を 始めさせない
  return { v: 4, state, set, metaSha, head, at, rireki };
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
  if (!b || !Array.isArray(b.rireki)) throw new Mon('ban.json の 形が 違う');
  const okState =
    (b.v === 1 && (b.state === 'on' || b.state === 'off')) ||
    ((b.v === 2 || b.v === 3 || b.v === 4) && STATES.includes(b.state));
  if (!okState) throw new Mon(`ban.json の v/state が 知らない 物（v ${b.v}・${b.state}）`);
  return b;
}

// 要件2：dasu は shadow を 書く。書かないのは 同じ 一式が shadow の 時と、tsukau が 測って on に した 時だけ
export function lastRowOf(ban, set) {
  const rows = ((ban && ban.rireki) || []).filter((r) => r.set === set);
  return rows.length ? rows[rows.length - 1] : null;
}
export function dasuWrites(ban, id) {
  if (!ban || ban.set !== id) return true;
  if (ban.state === 'shadow') return ban.v !== 4; // v2・v3 の 裏は 今の 端末が 読まない＝v4 で 書き直す
  if (ban.state === 'on' && ban.v === 4) {
    const r = lastRowOf(ban, id);
    if (r && r.state === 'on' && r.by === 'tsukau') return false;
  }
  return true;
}

// ---------- J3c-b2a 要件3 tsukau（shadow → on）の 門（全部 書く 前）----------
export function tsukauBanGate(ban, id) {
  if (!ban) throw new Mon('ban.json が 無い');
  if (ban.v !== 4 || ban.state !== 'shadow' || ban.set !== id)
    throw new Mon(`ban が この 一式の shadow で ない（v ${ban.v}・${ban.state}・${ban.set}）`);
}
// (c)：一式の 道（g3.code ＋ g3.files）＝端末で 町を 決める 道 全部
export function tilePaths(g3) {
  return [...new Set([...Object.keys(g3.code || {}), ...Object.keys(g3.files || {})])].sort();
}
// (c)：shadow を 書いた 頭から 今の 頭まで、道に 1本も commit が 無い（変えて 戻した 物も 拾う）
export function codeStill(banHead, head, paths, gitFn) {
  if (!SHA40.test(banHead || '')) throw new Mon('ban.head が 40桁で ない');
  if (!paths.length) throw new Mon('見る 道が 0本');
  try {
    gitFn(['merge-base', '--is-ancestor', banHead, head]);
  } catch (e) {
    throw new Mon(`shadow の 頭 ${banHead.slice(0, 12)} が 今の 頭の 先祖で ない`);
  }
  const out = String(gitFn(['log', '--format=%H', `${banHead}..${head}`, '--', ...paths])).trim();
  if (out)
    throw new Mon(
      `shadow の 間に 道が 動いた（${out.split(/\s+/).length}本）＝kesu → 見直し → dasu`
    );
}
export const SHADOW_MAX_MS = 30 * 24 * 3600 * 1000;
export function atGate(at, now) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) throw new Mon('ban.at が 読めない');
  if (now.getTime() - t > SHADOW_MAX_MS)
    throw new Mon('shadow が 30日より 古い＝kesu then dasu（新しい at）');
}

// (d)：裏の 比べの 数（K1c-1・12-25）。自分の 倉庫の 表 2つ（supabase/apply-jusho-kage.sql）から 読む
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1c1_v2_2026-12-25.md。誤りは 番号だけ 出す（本文・鍵は 出さない）
export const MSG_START = 'start';
export const MSG_SUM = 'sum';
export const MSG_WHY = 'why';
export const SUM_N_MIN = 20;
export const HOUR_MS = 3600 * 1000;
export const YOMI_GYOU = 1000;
export const YOMI_KAI = 3;
const T_KOU = 'dk_jusho_kage_kou';
const T_KAGE = 'dk_jusho_kage';
const KAGE_RETSU = 'set,at,run,dev,msg,why,os,n,throw,diff,town,hajime';
export const runTag = (run) => sha256(Buffer.from(canon(run), 'utf8'));
const str = (v) => typeof v === 'string' && v !== '';

// kura＝{ url, key（倉庫の 鍵）, anon（客の 鍵・関数だけ）, fetch }
async function kuraReq(kura, p, init, kai = 3) {
  for (let i = 1; ; i++) {
    try {
      return await kura.fetch(`${kura.url}/rest/v1/${p}`, init);
    } catch (e) {
      if (i >= kai) throw new Mon('数の 倉庫に 届かない');
    }
  }
}
const kagiH = (k) => ({ apikey: k, authorization: `Bearer ${k}` });
async function kuraJson(r, na) {
  let t;
  try {
    t = await r.text();
    return JSON.parse(t);
  } catch (e) {
    throw new Mon(`数の 倉庫の 返しが 読めない（${na}）`);
  }
}
async function kuraGet(kura, table, q) {
  const r = await kuraReq(kura, `${table}?${new URLSearchParams(q)}`, {
    method: 'GET',
    headers: { ...kagiH(kura.key), 'accept-profile': 'daikome', prefer: 'count=exact' },
  });
  // 206＝総数より 少ない 頁（続きが 在る）
  if (r.status !== 200 && r.status !== 206)
    throw new Mon(`数の 倉庫が 読めない（${table} ${r.status}）`);
  const rows = await kuraJson(r, table);
  const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
  if (!Array.isArray(rows) || !m) throw new Mon(`数の 倉庫の 返しの 形が 違う（${table}）`);
  return { rows, total: Number(m[1]) };
}
// 受け付ける 公開の 行（在って 同じ run の 時だけ 返す）
export async function kouYomu(kura, { set, at, run }) {
  const { rows } = await kuraGet(kura, T_KOU, {
    select: 'set,at,run,afure',
    set: `eq.${set}`,
    at: `eq.${at}`,
  });
  const k = rows[0];
  if (rows.length !== 1 || !k || k.set !== set || k.at !== at || k.run !== run)
    throw new Mon(`受け付ける 公開（kou）が 倉庫に 無い／違う: ${set} ${at}`);
  if (!Number.isInteger(k.afure) || k.afure < 0) throw new Mon('kou の afure が 数で ない');
  return k;
}
// 受け付ける 公開を 全部（知らせと 掃除が 使う）。総数と 合わなければ 読めない
export async function kouZen(kura) {
  const m = new Map();
  let off = 0;
  let p;
  do {
    p = await kuraGet(kura, T_KOU, {
      select: 'set,at,run',
      order: 'set,at',
      limit: String(YOMI_GYOU),
      offset: String(off),
    });
    for (const r of p.rows) {
      if (!r) throw new Mon('kou の 行の 形が 違う');
      m.set(JSON.stringify([r.set, r.at]), { set: r.set, at: r.at, run: r.run });
    }
    off += p.rows.length;
  } while (p.rows.length && off < p.total);
  if (m.size !== p.total) throw new Mon('kou の 行が 総数と 合わない');
  return [...m.values()];
}
// 1つの 公開を 消す（数の 行は 外部鍵で 一緒に 消える）。set と at の 両方で 指す・もう 無くても 良い
async function kouKesu(kura, { set, at }) {
  const q = new URLSearchParams({ set: `eq.${set}`, at: `eq.${at}` });
  const r = await kuraReq(kura, `${T_KOU}?${q}`, {
    method: 'DELETE',
    headers: { ...kagiH(kura.key), 'content-profile': 'daikome', prefer: 'return=minimal' },
  });
  if (r.status !== 204) throw new Mon(`kou を 消せない（${r.status}）: ${set} ${at}`);
}
// 1行 入れて 読み戻す。送り直しは しない（入った 後の 2通目は 409 に 見える）
export async function kouIreru(kura, { set, at, run }) {
  const r = await kuraReq(
    kura,
    T_KOU,
    {
      method: 'POST',
      headers: {
        ...kagiH(kura.key),
        'content-profile': 'daikome',
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify({ set, at, run }),
    },
    1
  );
  if (r.status !== 201) throw new Mon(`受け付ける 公開（kou）を 入れられない（${r.status}）`);
  await kouYomu(kura, { set, at, run });
}
// K1d（12-25）：倉庫が 期限で 自分で 消す 定時の 様子（supabase/apply-jusho-kage.sql の mihari）。GET＝読むだけ
//   返し { hon, active, meirei, jikoku, seikou 最後の 成功, shippai 最後の 失敗, furui 一番 古い 公開の 時刻 }（時刻は 無ければ null）
export async function kigenYomu(kura) {
  const r = await kuraReq(kura, 'rpc/dk_jusho_kage_mihari', {
    method: 'GET',
    headers: kagiH(kura.key),
  });
  if (r.status !== 200) throw new Mon(`期限の 消しの 様子が 読めない（${r.status}）`);
  const m = await kuraJson(r, '期限の 消し');
  const toki = (v) => v === null || Number.isFinite(tsOf(v));
  if (!m || !Number.isInteger(m.hon) || !['seikou', 'shippai', 'furui'].every((k) => toki(m[k])))
    throw new Mon('期限の 消しの 様子の 形が 違う');
  return m;
}
// 門：書く 前に、表 2つが 読めて、期限の 消しの 定時が 決めた 通りで、端末の 送り口（関数）が 正しい 形に 返す 事（kou に 無い 番号＝行は 増えない）
export async function kageMon(kura, now) {
  for (const t of [T_KOU, T_KAGE]) await kuraGet(kura, t, { select: 'set', limit: '1' });
  if (!kigenAu(await kigenYomu(kura)))
    throw new Mon('期限の 消しが 動いて いない＝scripts/apply-jusho-kage.mjs で 当て直す');
  const hex = (n) => crypto.randomBytes(n).toString('hex');
  const r = await kuraReq(kura, 'rpc/dk_jusho_kage_ireru', {
    method: 'POST',
    headers: { ...kagiH(kura.anon), 'content-type': 'application/json' },
    body: JSON.stringify({
      p_set: hex(8),
      p_at: now.toISOString(),
      p_run: hex(32),
      p_dev: hex(8),
      p_os: 'other',
      p_msg: MSG_START,
      p_why: '',
      p_n: null,
      p_throw: null,
      p_diff: null,
      p_town: null,
    }),
  });
  if (r.status !== 200) throw new Mon(`数の 送り口が 使えない（${r.status}）`);
  if ((await kuraJson(r, '送り口')) !== false)
    throw new Mon('数の 送り口が 知らない 公開を 断らない');
}
// 1つの 公開の 行を 全部。返し dame＝読み切れない 訳（その 時も 読めた 行は 返す＝止める 線を 先に 見る）
export async function kageYomu(kura, { set, at }) {
  const mita = new Map();
  try {
    for (let kai = 0; kai < YOMI_KAI; kai++) {
      const ima = new Map();
      let off = 0;
      let p;
      do {
        p = await kuraGet(kura, T_KAGE, {
          select: KAGE_RETSU,
          set: `eq.${set}`,
          at: `eq.${at}`,
          order: 'run,dev,msg,why',
          limit: String(YOMI_GYOU),
          offset: String(off),
        });
        for (const r of p.rows) {
          const kagi = JSON.stringify(r && [r.run, r.dev, r.msg, r.why]);
          ima.set(kagi, r);
          mita.set(kagi, r);
        }
        off += p.rows.length;
      } while (p.rows.length && off < p.total);
      if (ima.size === p.total) return { rows: [...ima.values()], dame: null };
    }
    throw new Mon(`数の 行が 総数と 合わない（${YOMI_KAI}回 読み直した）`);
  } catch (e) {
    if (!(e instanceof Mon)) throw e;
    return { rows: [...mita.values()], dame: e };
  }
}
// 行の 時刻：時差の 字が 無い 物は UTC と 読む
const tsOf = (v) =>
  str(v) ? Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(v) ? v : `${v.replace(' ', 'T')}Z`) : NaN;
// 行ごとに 形を 見直す（違う 行は 数えず katachi に 足す）・端末は dev で 1台・on の 門（deviceGate）は ios/android だけ 見る
//   etc＝ios/android で ない 端末（来ない はず・止める 線には 入れる）／hokaRun＝run だけ 違う 端末（版違いの 元）
//   数は 端末の 中の 積み上げ（同じ 端末が 何回も 送る）＝倉庫が 大きい 方を 1行で 持つ
//   small＝SUM_N_MIN より 少なく 投げて いない 数（A2a N4b）：端末は 1押しでも 送る。どの 線・門にも「来て いない」と 同じ＝出す 合計だけに 足す
const OSES = ['ios', 'android', 'etc'];
const HEX16 = /^[0-9a-f]{16}$/;
const kazuOk = (r) =>
  Number.isInteger(r.n) &&
  r.n >= 1 &&
  [r.throw, r.diff, r.town].every((v) => Number.isInteger(v) && v >= 0 && v <= r.n);
function katachiOk(r, { id, at }) {
  if (!r || r.set !== id || r.at !== at || !str(r.run) || !HEX16.test(r.dev)) return false;
  if (!['ios', 'android', 'other'].includes(r.os)) return false;
  if (r.msg === MSG_START) return Number.isFinite(tsOf(r.hajime));
  if (r.msg === MSG_WHY) return str(r.why);
  return r.msg === MSG_SUM && kazuOk(r);
}
export function countDevices(rows, { id, at, run }) {
  const c = { ignored: 0, other: 0, katachi: 0, hokaRun: new Set() };
  for (const os of OSES)
    c[os] = { started: new Map(), sums: new Map(), small: new Map(), whys: new Map() };
  for (const r of rows) {
    if (!katachiOk(r, { id, at })) {
      c.katachi++;
      continue;
    }
    if (r.run !== run) {
      c.ignored++;
      c.hokaRun.add(r.dev);
      continue;
    }
    if (r.os === 'other') c.other++;
    const hako = c[r.os === 'other' ? 'etc' : r.os];
    if (r.msg === MSG_START) hako.started.set(r.dev, tsOf(r.hajime));
    else if (r.msg === MSG_SUM)
      (r.n < SUM_N_MIN && r.throw === 0 ? hako.small : hako.sums).set(r.dev, {
        n: r.n,
        throw: r.throw,
        diff: r.diff,
        town: r.town,
      });
    else {
      if (!hako.whys.has(r.why)) hako.whys.set(r.why, new Set());
      hako.whys.get(r.why).add(r.dev);
    }
  }
  return c;
}
// 数が 全部 揃って 読めた 事（読み切れた・形の 違う 行 0・kou が 在る）。だめ＝投げる・良ければ kou
async function sorotta(kura, y, c, kou) {
  if (y.dame) throw y.dame;
  if (c.katachi) throw new Mon(`形の 違う 行が ${c.katachi}行`);
  return kouYomu(kura, kou);
}
export function summaryOf(c) {
  const o = { ignored: c.ignored, other: c.other, throw: 0, diff: 0 };
  for (const os of ['ios', 'android']) {
    const sums = [...c[os].sums.values()];
    const noSum = [...c[os].started.keys()].filter((d) => !c[os].sums.has(d)).length;
    o[os] = {
      devs: new Set([...c[os].started.keys(), ...c[os].sums.keys()]).size,
      started: c[os].started.size,
      summed: sums.length,
      // J4a 要件6：町を 1つ 以上 出した 端末だけ（town>=1）
      good: sums.filter((s) => s.n >= SUM_N_MIN && s.throw === 0 && s.town >= 1).length,
      noSum,
    };
    for (const s of sums) {
      o.throw += s.throw;
      o.diff += s.diff;
    }
  }
  return o;
}
export function deviceGate(sm) {
  for (const os of ['ios', 'android']) {
    if (sm[os].noSum > 0)
      throw new Mon(
        `${os}: prepare-start の 後に sum が 来ない 端末 ${sm[os].noSum}台（落ちた／殺された）`
      );
    if (sm[os].good < 1) throw new Mon(`${os}: n>=${SUM_N_MIN}・throw 0・town>=1 の 端末が 0台`);
  }
  if (sm.throw > 0) throw new Mon(`throw が ${sm.throw}件`);
}

// ---------- P2b-2：裏の 比べを 止める 線・見る 線 ----------
const devsOf = (c, os) => new Set([...c[os].started.keys(), ...c[os].sums.keys()]);
const whyDevs = (c, w) => new Set(OSES.flatMap((os) => [...(c[os].whys.get(w) || [])]));
const throwDevs = (c) =>
  new Set([
    ...whyDevs(c, 'throw'),
    ...OSES.flatMap((os) => [...c[os].sums].filter(([, s]) => s.throw > 0).map(([d]) => d)),
  ]);
export const TOME_1 = ['throw'];
export const TOME_2 = ['killed', 'sha', 'hdr', 'kaku', 'inflate'];
// 止める 線は ここ 1つ（kazu と tsukau の 両方が 使う）
export function tomeSen(c) {
  const out = [];
  const t = throwDevs(c).size;
  if (t >= 1) out.push(`throw ${t}台`);
  for (const w of TOME_2) {
    const n = whyDevs(c, w).size;
    if (n >= 2) out.push(`${w} ${n}台`);
  }
  return out;
}
export const hajimeta = (c) => OSES.reduce((n, os) => n + devsOf(c, os).size, 0);
// 版違い＝run だけ 違う 行が 在り、今の run の start も sum も 無い 端末
export const hanChigai = (c) =>
  [...c.hokaRun].filter((d) => !OSES.some((os) => devsOf(c, os).has(d))).length;
export const OS_MS = 24 * HOUR_MS;
export const NOSUM_MS = 72 * HOUR_MS;
export function miruSen(c, { at, now, runSame, afure }) {
  const out = [];
  const t = now.getTime();
  const whys = new Set(OSES.flatMap((os) => [...c[os].whys.keys()]));
  for (const w of [...whys].sort()) {
    const n = whyDevs(c, w).size;
    if (!TOME_1.includes(w) && !(TOME_2.includes(w) && n >= 2)) out.push(`ア ${w} ${n}台`);
  }
  const sums = OSES.flatMap((os) => [...c[os].sums.values()]);
  const town0 = sums.filter((s) => s.town === 0).length;
  if (town0) out.push(`イ 比べが 1回も 出来て いない 端末 ${town0}台`);
  const noSum = OSES.flatMap((os) =>
    [...c[os].started].filter(([d, ts]) => !c[os].sums.has(d) && t - ts >= NOSUM_MS)
  ).length;
  if (noSum) out.push(`ウ 始めて 72時間 たっても 数の 来ない 端末 ${noSum}台`);
  if (t - Date.parse(at) >= OS_MS)
    for (const os of ['ios', 'android'])
      if (!devsOf(c, os).size) out.push(`エ 24時間 たって ${os} が 0台`);
  const han = hanChigai(c);
  if (han >= 1 && han >= hajimeta(c)) out.push(`オ 版違い ${han}台（始めた ${hajimeta(c)}台）`);
  if (!runSame) out.push('カ 配って いる 頭の run が 一式の run と 違う');
  if (afure >= 1) out.push(`キ 入り切らず 断った 数 ${afure}`);
  return out;
}
// K1c-2（12-25）：客に 出す 件（on）を 始める 材料。返し＝足りない 物の 名前（空＝揃った）
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1c2_v5_2026-12-25.md。見る 線の 字は 読まず 元の 値で 判じる
//   見る 線の ア・ウ・エ・オは 妨げに しない（1度の 電波切れで ずっと 立つ）。箱＝端末の 番号（1台の スマホに 2つ 在り得る）
export const ZAI_MS = 7 * 24 * HOUR_MS;
export const ZAI_N = 60;
export const ZAI_TOWN = 30;
export const ZAI_HAKO = 2;
export const ZAI_YOMENAI = '材料 まだ：読めない';
export function zairyou(c, { ban, set, at, now, runSame, afure }) {
  const out = [];
  if (!(ban.state === 'shadow' && ban.set === set && ban.at === at))
    out.push('今 出て いる 裏の 公開で ない');
  if (!(now.getTime() - Date.parse(at) >= ZAI_MS)) out.push('7日 たって いない');
  const x = new Set(
    ['ios', 'android'].flatMap((os) =>
      [...c[os].sums]
        .filter(([, v]) => v.n >= ZAI_N && v.town >= ZAI_TOWN && v.throw === 0)
        .map(([d]) => d)
    )
  ).size;
  if (x < ZAI_HAKO)
    out.push(`${ZAI_N}回・町 ${ZAI_TOWN}回 比べた 箱が ${x}つ（${ZAI_HAKO}つ 要る）`);
  if (tomeSen(c).length) out.push('異常の 線が 立って いる');
  if (OSES.some((os) => [...c[os].sums.values()].some((v) => v.town === 0)))
    out.push('町が 1回も 出ない 箱が 在る');
  if (runSame !== true) out.push('配って いる 版が 一式と 違う');
  if (afure !== 0) out.push('断った 数が 在る');
  return out;
}
export function kazuHyou(c) {
  const o = {};
  for (const os of OSES) {
    const sums = [...c[os].sums.values(), ...c[os].small.values()];
    const tasu = (k) => sums.reduce((n, s) => n + s[k], 0);
    o[os === 'etc' ? 'other' : os] = {
      hajimeta: devsOf(c, os).size,
      sum: sums.length,
      n: tasu('n'),
      town: tasu('town'),
      diff: tasu('diff'),
      throw: tasu('throw'),
      why: Object.fromEntries([...c[os].whys].map(([w, d]) => [w, d.size])),
    };
  }
  return o;
}
// ---------- K1c-3（12-25）：終わりの 知らせと 掃除 ----------
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1c3_v2_2026-12-25.md・終わり方 daikome_shadow_p4c_owari_v6_2026-12-25.md
// ban の 状態：shadow・on・off・nai（404）・koware（読めたが 形が 違う）・yomenai（届かない・他の 番号）。後の 3つは e も 返す
export async function banJotai(yomu) {
  let r;
  try {
    r = await yomu();
  } catch (e) {
    return { jotai: 'yomenai', e };
  }
  if (r.st === 404) return { jotai: 'nai', e: new Mon('ban.json が 無い') };
  if (r.st !== 200) return { jotai: 'yomenai', e: new Mon(`ban.json が 読めない（${r.st}）`) };
  let ban;
  try {
    ban = parseBan(r.st, r.buf);
  } catch (e) {
    return { jotai: 'koware', e };
  }
  if (ban.state === 'on' && !(str(ban.set) && str(ban.at)))
    return { jotai: 'koware', e: new Mon('ban.json の set／at が 字で ない') };
  return { jotai: ban.state, ban };
}
const onNo = (b, k) => b.jotai === 'on' && k.set === b.ban.set && k.at === b.ban.at;
const NICHI_MS = 24 * HOUR_MS;
export const OWARI_NICHI = 30;
// at が 読めない・今より 先（掃除でも 消さない＝席が その 1行だけ 手で 消す）
const okashii = (k, now) => !str(k.set) || !str(k.at) || !(Date.parse(k.at) <= now.getTime());
const kouJi = (k) => `  ${k.set} ${k.at}`;
// 返し ji＝出す 字・kiku＝終わりの 番号に 効く（0 を 5 に する）
export function shirase(kou, b, now) {
  const hen = kou.filter((k) => okashii(k, now));
  const yoi = kou.filter((k) => !okashii(k, now));
  const nichi = Math.floor(
    (now.getTime() - Math.min(...yoi.map((k) => Date.parse(k.at)))) / NICHI_MS
  );
  const n = yoi.length ? `（${nichi}日）` : '（日数は 分からない）';
  const tatta = yoi.length > 0 && nichi >= OWARI_NICHI;
  const nokoru = b.jotai === 'on' ? kou.filter((k) => !onNo(b, k)) : kou;
  const aru = nokoru.length > 0;
  const TATTA = '30日 たった＝数を 紙へ 残す';
  let t = null;
  if (b.jotai === 'shadow') t = tatta ? `${TATTA} → kesu → souji` : null;
  else if (b.jotai === 'on')
    t = aru ? `裏の 古い 公開が 残って いる${n}＝数を 紙へ 残してから souji` : null;
  else if (b.jotai === 'koware')
    t = `ban が 壊れて いる${aru ? `・数が 残って いる${n}` : ''}＝kesu の 案内に 従う`;
  else if (b.jotai === 'yomenai') t = `裏の 状態が 分からない${aru ? n : ''}＝もう1度 kazu`;
  else if (aru)
    t = tatta
      ? `${TATTA} → souji`
      : `裏は 切れて いる・数が 残って いる${n}。出し直すなら 消さない・これで 終わりなら 数を 紙へ 残してから souji`;
  const ji = [];
  if (t) ji.push(`知らせ ${t}`, ...nokoru.map(kouJi));
  else if ((b.jotai === 'off' || b.jotai === 'nai') && !aru) ji.push('知らせ 数は 片付いて いる');
  if (hen.length) ji.push('知らせ at が おかしい kou', ...hen.map(kouJi));
  return { ji, kiku: !!t || hen.length > 0 };
}
// K1d：期限の 消しの 知らせ（定め 5の 表）。公開が 0 で 定時が 合えば 何も 出さない
export const KIGEN_FURUI_MS = 81 * NICHI_MS;
export const KIGEN_SEIKOU_MS = 3 * NICHI_MS;
export function kigenJi(m, now) {
  const tatta = (v, ms) => now.getTime() - tsOf(v) > ms;
  const aru = m.furui !== null;
  const tomatta =
    aru &&
    tatta(m.furui, KIGEN_SEIKOU_MS) &&
    (m.seikou === null || tatta(m.seikou, KIGEN_SEIKOU_MS));
  if (!kigenAu(m) || (aru && tatta(m.furui, KIGEN_FURUI_MS)) || tomatta)
    return { ji: ['★期限の 消しが 動いて いない★'], kiku: true };
  if (!aru) return { ji: [], kiku: false };
  const s = m.seikou === null ? 'まだ 無い' : new Date(tsOf(m.seikou)).toISOString();
  return { ji: [`期限の 消し 最後の 成功 ${s}`], kiku: false };
}
// どの 公開か：--at が 無ければ rireki の 一番 後の shadow（kesu の 後も 読める）
export function shadowRow(ban, at) {
  const rows = ban.rireki.filter((r) => r && r.state === 'shadow' && (!at || r.at === at));
  if (!rows.length) throw new Mon(at ? `rireki に shadow の at ${at} が 無い` : 'shadow が 無い');
  return rows[rows.length - 1];
}
// P3（12-25）：別の 一式が もう 在る 時の 出し直し。返し＝出す 字（出し直しで なければ null）
//   客に 出した（on の 行が 在る）別の 一式が 在れば 断る＝OLD 線が 出来るまで（test だけ --kasane で 通す・客は 居ない）
//   裏だけ だった 別の 一式なら、--kasane が 在れば test も prod も 通す
//   ★履歴は RIREKI_MAX 行で 切れる＝本番の on を 開ける 件では、on の 有無を 履歴に 頼らない 形に してから★
export function secondPub(ban, setId, kasane, to) {
  if (!ban) return null;
  // J3c-b0 要件5b：set が 無い 行は 数えない（守り・今は null を 書く 道が 無い）
  const other = [...ban.rireki, ban].filter((r) => r.set != null && r.set !== setId);
  if (!other.length) return null;
  if (other.some((r) => r.state === 'on') && !(kasane && to === 'test'))
    throw new Mon('客に 出した 別の 一式が 在る＝2回目の 公開は J3c2（OLD 線）の 後');
  if (!kasane) throw new Mon('別の 一式が もう 出ている＝2回目の 公開は --kasane が 要る');
  return `出し直し ${other[other.length - 1].set}→${setId}`;
}

export function parseArgs(argv) {
  const o = { cmd: argv[0] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--kasane') o.kasane = true;
    else if (a === '--yaru') o.yaru = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
    else throw new Mon(`知らない 引数: ${a}`);
  }
  if (!['junbi', 'dasu', 'kesu', 'modosu', 'miru', 'tsukau', 'kazu', 'souji'].includes(o.cmd))
    throw new Mon(`知らない 命令: ${o.cmd}`);
  if (o.to !== 'test' && o.to !== 'prod') throw new Mon('--to test|prod が 要る');
  // J4a v2 要件3：本番は miru・kesu・junbi・dasu（--g3 見直しが 要る・shadow だけ）。tsukau・modosu は まだ 閉じる
  if (o.to === 'prod' && !['miru', 'kesu', 'junbi', 'dasu', 'kazu', 'souji'].includes(o.cmd))
    throw new Mon(
      `本番の ${o.cmd} は まだ 閉じて いる（miru・kesu・junbi・dasu・kazu・souji だけ）`
    );
  if (o.yaru && o.cmd !== 'souji') throw new Mon('--yaru は souji だけ');
  // 1つだけの つもりで 全部 消さない（--set・--at 等は 断る）
  if (o.cmd === 'souji' && Object.keys(o).some((k) => !['cmd', 'to', 'yaru'].includes(k)))
    throw new Mon('souji は --to と --yaru だけ（公開を 1つだけ 選ぶ 事は できない）');
  if ('at' in o && (o.cmd !== 'kazu' || !o.at)) throw new Mon('--at <時刻> は kazu だけ');
  if (o.to === 'prod' && o.cmd === 'dasu' && !o.g3)
    throw new Mon('本番の dasu は --g3（本番の 頭で 回した 見直し）が 要る');
  if (o.cmd === 'dasu' && !o.dir) throw new Mon('dasu は --dir が 要る');
  if (o.cmd === 'dasu' && !/^[0-9a-f]{40}$/.test(o.parity || ''))
    throw new Mon('dasu は --parity <40桁>（job parity が 緑の commit）が 要る');
  if ((o.cmd === 'modosu' || o.cmd === 'tsukau') && !/^[0-9a-f]{16}$/.test(o.set || ''))
    throw new Mon(`${o.cmd} は --set <16桁> が 要る`);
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

// J3c-b2b S5：書いた ban.json が 公開の 読み（?t=今・押す門が 読む 道）で 見えるまで 待つ（5秒ごと・120秒まで）
//   見えないまま＝exit3「not visible」。押す門は 公開の 道を 読む＝ここで 見えた 後なら 門も 同じ 物を 読む
export const PUB_WAIT_MS = 5000;
export const PUB_WAIT_MAX_MS = 120000;
export const pubBanUrl = (url) => `${trimUrl(url)}/storage/v1/object/public/${BUCKET}/ban.json`;
export async function waitPublic(url, buf, fetchFn, sleep, now = () => Date.now()) {
  for (let waited = 0; ; waited += PUB_WAIT_MS) {
    try {
      const r = await fetchFn(`${url}?t=${now()}`, { cache: 'no-store' });
      const got = Buffer.from(await r.arrayBuffer());
      if (r.status === 200 && got.equals(buf)) return waited;
    } catch (e) {
      /* 網＝見えて いない と 同じ・待つ */
    }
    if (waited >= PUB_WAIT_MAX_MS)
      throw new Mon(`ban.json not visible（公開の 読みで ${PUB_WAIT_MAX_MS / 1000}秒 見えない）`);
    await sleep(PUB_WAIT_MS);
  }
}
const realSleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const realWaitPub = (to) => (buf) => waitPublic(pubBanUrl(HOSTS[to].url), buf, fetch, realSleep);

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
const kuraOf = (url, key, anon, f = (u, i) => fetch(u, i)) => ({ url, key, anon, fetch: f });
function targetOf(head, to) {
  const cfg = String(git(['show', `${head}:js/dk-config.js`]));
  const url = (/const SB_URL = '([^']+)'/.exec(cfg) || [])[1];
  const anon = (/const ANON_KEY =\s*'([^']+)'/.exec(cfg) || [])[1];
  if (!url || !anon) throw new Mon('頭の js/dk-config.js に SB_URL／ANON_KEY が 無い');
  checkHost(to, url);
  return { url: trimUrl(url), anon };
}
export function keyOf(to, dir = KEYDIR) {
  const f = `${dir}/.dk-storage-${to}`;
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
export async function probe(url, anon, fetchFn = fetch) {
  const r = await fetchFn(`${url}/storage/v1/object/${BUCKET}/probe`, {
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

// kasane（dasu だけ）＝ban が 無く 前の 一式の 札だけ 残って いても 通す（残りは 消さない・ban が 指さない 物は 誰も 読まない）
async function readBan(store, allowId, kasane) {
  const r = await store.getFresh('ban.json');
  const ban = parseBan(r.st, r.buf);
  let nokori = 0;
  if (!ban) {
    const names = (await store.list('sets')).map((x) => x.name);
    if (!orphanOk(names, allowId)) {
      if (!kasane) throw new Mon('ban.json が 無いのに sets/ に 物が 在る');
      nokori = names.length;
    }
  }
  return { ban, sha: r.st === 200 ? sha256(r.buf) : null, kasane: !!kasane, nokori };
}

// 要件7 [S5]：読み直して 同じ・頭が 動いていない 時だけ 書き、読み戻して 同じ 中身か
//   J3c-b0 要件5：頭（git fetch・数秒）を 先に 見る＝読み直しと 書く の 間に git を 挟まない（kesu と 競らない）
//   K1c-1：受け付ける 公開（kou）を 読み直しの 前に 入れる＝入らなければ ban は 書かない（端末の 送りが 全部 断られる 公開を 作らない）
async function writeBan(
  store,
  first,
  to,
  head,
  nb,
  { kura, run },
  headFn = headOf,
  waitPub = realWaitPub(to)
) {
  if (headFn(to) !== head) throw new Mon('頭が 途中で 動いた');
  await kouIreru(kura, { set: nb.set, at: nb.at, run: runTag(run) });
  const again = await readBan(store, first.ban ? null : nb.set, first.kasane);
  if (again.sha !== first.sha) throw new Mon('ban.json が 途中で 変わった');
  const buf = Buffer.from(JSON.stringify(nb), 'utf8');
  const w = await store.put('ban.json', buf, { upsert: true, cache: 0, type: 'application/json' });
  if (w.st !== 200) throw new Mon(`ban.json を 書けない（${w.st}）`);
  const back = await store.getFresh('ban.json');
  if (back.st !== 200 || !back.buf.equals(buf)) throw new Mon('ban.json を 読み戻すと 違う');
  await waitPub(buf);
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
  const kura = kuraOf(url, keyOf(o.to), anon);
  if (o['stop-after'] !== 'meta') await kageMon(kura, new Date());
  const store = new Store(url, keyOf(o.to));
  await probe(url, anon);
  await dasuOku(store, { o, id, meta, mb, bufs, head, kura });
}
// dasu の 後ろ半分（置き場を 読んで 置いて ban を 書く）。門は 全部 通った 後
export async function dasuOku(store, { o, id, meta, mb, bufs, head, kura }, deps = {}) {
  const first = await readBan(store, id, o.kasane);
  const again = secondPub(first.ban, id, o.kasane, o.to);
  if (again) console.log(again);
  if (first.nokori) console.log(`ban 無し・残り ${first.nokori}個`);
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
  // J3c-b2a 要件2：shadow を 書く（同じ 一式の shadow／tsukau の on は そのまま）
  if (!dasuWrites(first.ban, id)) {
    // K1c-1 の 前に 出した shadow は kou が 無い＝端末の 送りが 全部 断られる
    if (first.ban.state === 'shadow')
      await kouYomu(kura, { set: id, at: first.ban.at, run: runTag(meta.run) }).catch((e) => {
        throw e instanceof Mon ? new Mon(`${e.message}＝kesu → dasu`) : e;
      });
    return console.log(`もう この 一式が ${first.ban.state}（書かない）`);
  }
  await writeBan(
    store,
    first,
    o.to,
    head,
    nextBan(first.ban, {
      state: 'shadow',
      set: id,
      metaSha: sha256(mb),
      head,
      at: new Date().toISOString(),
      by: 'dasu',
    }),
    { kura, run: meta.run },
    deps.headOf,
    deps.waitPub
  );
}
// 置き場と 数の 倉庫（同じ 鍵）
function sotoOf(head, to) {
  const { url, anon } = targetOf(head, to);
  return { store: new Store(url, keyOf(to)), kura: kuraOf(url, keyOf(to), anon) };
}

// J3c-b2a 要件3：shadow → on。門は 全部 書く 前（1つでも 外れたら exit3・0 書き）
export async function tsukau(o, deps = {}) {
  const d = {
    headOf,
    git,
    runAt,
    loadSet,
    checkSet,
    fetch: (u, i) => fetch(u, i),
    now: () => new Date(),
    log: console.log,
    ...deps,
  };
  const head = d.headOf(o.to);
  const { store, kura } = d.store ? d : sotoOf(head, o.to);
  const first = await readBan(store);
  tsukauBanGate(first.ban, o.set);
  const s = await d.loadSet((n) => store.get(n), o.set);
  checkMetaRun(s.meta, d.runAt(head));
  const g3 = d.checkSet(s.bufs);
  const bad = headDiff(g3, (p) => d.git(['show', `${head}:${p}`]));
  if (bad.length) throw new Mon(`頭と 違う 道: ${bad.join(',')}＝kesu → 見直し → dasu`);
  codeStill(first.ban.head, head, tilePaths(g3), d.git);
  atGate(first.ban.at, d.now());
  await kageMon(kura, d.now());
  const kou = { set: o.set, at: first.ban.at, run: runTag(s.meta.run) };
  const y = await kageYomu(kura, kou);
  const c = countDevices(y.rows, { id: o.set, at: kou.at, run: kou.run });
  const sm = summaryOf(c);
  d.log(JSON.stringify({ tsukau: o.set, ...sm }));
  const tome = tomeSen(c);
  if (tome.length) throw new Mon(`止める 線が 立って いる: ${tome.join('／')}`);
  const { afure } = await sorotta(kura, y, c, kou);
  if (afure >= 1) throw new Mon(`入り切らず 断った 数 ${afure}＝数が 足りない`);
  deviceGate(sm);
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
      at: d.now().toISOString(),
      by: 'tsukau',
    }),
    { kura, run: s.meta.run },
    d.headOf,
    d.waitPub || realWaitPub(o.to)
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
  const waitPub = deps.waitPub || realWaitPub(o.to);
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
  await waitPub(buf);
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

export async function modosu(o, deps = {}) {
  const d = { headOf, git, runAt, loadSet, checkSet, now: () => new Date(), ...deps };
  const head = d.headOf(o.to);
  const { store, kura } = d.store ? d : sotoOf(head, o.to);
  const first = await readBan(store);
  if (!first.ban || !first.ban.rireki.some((r) => r.set === o.set))
    throw new Mon(`${o.set} は 履歴に 無い`);
  const s = await d.loadSet((n) => store.get(n), o.set);
  checkMetaRun(s.meta, d.runAt(head));
  const g3 = d.checkSet(s.bufs);
  const bad = headDiff(g3, (p) => d.git(['show', `${head}:${p}`]));
  if (bad.length)
    throw new Mon(`頭が 動いた（${bad.join(',')}）＝見直しを 回して dasu --g3（新しい SETID）`);
  await kageMon(kura, d.now());
  await writeBan(
    store,
    first,
    o.to,
    head,
    // J3c-b2a 要件4：modosu は いつも shadow（on へは tsukau だけ）
    nextBan(first.ban, {
      state: 'shadow',
      set: o.set,
      metaSha: s.metaSha,
      head,
      at: d.now().toISOString(),
      by: 'modosu',
    }),
    { kura, run: s.meta.run },
    d.headOf,
    d.waitPub || realWaitPub(o.to)
  );
}

// 公開の 道の GET だけ（鍵 要らない・書かない）
const pubGet = (url, f) => async (n) => {
  const r = await f(`${url}/storage/v1/object/public/${BUCKET}/${n}?t=${Date.now()}`);
  const buf = Buffer.from(await r.arrayBuffer());
  return { st: notFound(r.status, buf) ? 404 : r.status, buf };
};

// P2b：裏の 比べの 数を 読む（GET だけ・何も 書かない）。返し 0 今は 何も 無い／4 止める／5 見る・読めない＝投げる（3）
//   K1c-3：一番 初めに ban と kou を 読み 終わりの 知らせを 出す（後が 読めなくても 出る）。知らせが 在れば 0 も 5
export async function kazu(o, deps = {}) {
  const d = {
    headOf,
    keyOf,
    git,
    runAt,
    fetch: (u, i) => fetch(u, i),
    now: () => new Date(),
    log: console.log,
    ...deps,
  };
  const now = d.now();
  const get = pubGet(trimUrl(HOSTS[o.to].url), d.fetch);
  const kuraNo = () => kuraOf(trimUrl(HOSTS[o.to].url), d.keyOf(o.to), null, d.fetch);
  const b = await banJotai(() => get('ban.json'));
  let kiku = false;
  let dame = null;
  let kou = [];
  try {
    kou = await kouZen(kuraNo());
    const s = shirase(kou, b, now);
    for (const x of s.ji) d.log(x);
    kiku = s.kiku;
  } catch (e) {
    d.log('知らせ 読めない');
    dame = e;
  }
  try {
    const s = kigenJi(await kigenYomu(kuraNo()), now);
    for (const x of s.ji) d.log(x);
    kiku = kiku || s.kiku;
  } catch (e) {
    d.log('期限の 消し 読めない');
    dame = dame || e;
  }
  if (b.e) throw b.e;
  if (!o.at) {
    const m = await maeNoSen(maeNoKou(b.ban, kou), d, kuraNo);
    kiku = kiku || m.kiku;
    dame = dame || m.dame;
  }
  const v = await kazuNakami(o, d, { ban: b.ban, get, kuraNo, now });
  if (v === 4) return 4;
  if (dame) throw dame;
  return kiku ? 5 : v;
}
// A2c（2027-01-01）：前の 公開＝kazu が 選ぶ 行より 前の shadow で、kou が まだ 在る 物
//   定め＝C:/Users/zeroa/reports/daikome_kengai_A2c_v1_2027-01-01.md K7
function maeNoKou(ban, kou) {
  const kagi = (r) => JSON.stringify([r.set, r.at]);
  const rows = ban.rireki.filter((r) => r && r.state === 'shadow').map(kagi);
  const ima = rows.pop();
  return kou.filter((k) => kagi(k) !== ima && rows.includes(kagi(k)));
}
// 端末は 圏外で 数えた 物を 後から 送る＝替わった 後に 届いた 止める 線を 出す。もう 替わって いるので 4 には しない
//   1つが 読めなくても 残りを 読む。読めた 所までの 線は 出す
async function maeNoSen(mae, d, kuraNo) {
  let kiku = false;
  let dame = null;
  for (const { set, at, run } of mae)
    try {
      if (!str(run)) throw new Mon('前の 公開の run が 読めない');
      const y = await kageYomu(kuraNo(), { set, at });
      const c = countDevices(y.rows, { id: set, at, run });
      const tome = tomeSen(c);
      if (tome.length) {
        d.log(`前の 公開 ${at}: ${tome.join('／')}`);
        kiku = true;
      }
      if (y.dame) throw y.dame;
      if (c.katachi) throw new Mon(`前の 公開に 形の 違う 行が ${c.katachi}行`);
    } catch (e) {
      d.log(`前の 公開 ${at}: 読めない`);
      dame = dame || e;
    }
  return { kiku, dame };
}
async function kazuNakami(o, d, { ban, get, kuraNo, now }) {
  const { set, at } = shadowRow(ban, o.at);
  const m = await get(`sets/${set}.json`);
  if (m.st !== 200) throw new Mon(`sets/${set}.json が 読めない（${m.st}）`);
  const meta = JSON.parse(m.buf.toString('utf8'));
  if (setIdOf(meta) !== set || !runShape(meta.run))
    throw new Mon(`sets/${set}.json の 中身が SETID と 合わない／run が 無い`);
  const kura = kuraNo();
  const kou = { set, at, run: runTag(meta.run) };
  const y = await kageYomu(kura, kou).catch((e) => {
    d.log(ZAI_YOMENAI);
    throw e;
  });
  const c = countDevices(y.rows, { id: set, at, run: kou.run });
  d.log(JSON.stringify({ to: o.to, ban: ban.state, set, at, now: now.toISOString() }));
  for (const [os, v] of Object.entries(kazuHyou(c))) d.log(`${os} ${JSON.stringify(v)}`);
  d.log(`版違い ${hanChigai(c)}台`);
  // 止める 線が 立てば、残りの 行・kou・頭が 読めなくても 4（3 より 先）
  const tome = tomeSen(c);
  let afure, runSame;
  try {
    ({ afure } = await sorotta(kura, y, c, kou));
    d.log(`入り切らず 断った 数 ${afure}`);
    runSame = sameRun(meta.run, d.runAt(d.headOf(o.to)));
    const mada = zairyou(c, { ban, set, at, now, runSame, afure });
    d.log(mada.length ? `材料 まだ：${mada.join('／')}` : '材料 揃った');
  } catch (e) {
    d.log(ZAI_YOMENAI);
    if (!tome.length) throw e;
    d.log(`読めない 所が 在る: ${e.message}`);
  }
  if (tome.length) {
    d.log(`判定 止める: ${tome.join('／')}`);
    return 4;
  }
  const mi = miruSen(c, { at, now, runSame, afure });
  if (mi.length) {
    d.log(`判定 見る: ${mi.join('／')}`);
    return 5;
  }
  const mada = now.getTime() - Date.parse(at) < OS_MS ? '・24時間 まで' : '';
  d.log(`判定 今は 何も 無い（始めた ${hajimeta(c)}台${mada}）`);
  return 0;
}

// K1c-3：裏の 数の 掃除（定め 3）。ban は 倉庫の 今の 中身で 見る（公開の 道は 古い 写しが 在り得る）
//   消す 物＝at が 1時間 以上 前の 公開。ただし 今 on の 公開は 残す。1時間 たたない 物は 出して いる 途中かも 知れない
export const SOUJI_MS = HOUR_MS;
export async function souji(o, deps = {}) {
  const url = trimUrl(HOSTS[o.to].url);
  const d = { now: () => new Date(), log: console.log, ...deps };
  const store = d.store || new Store(url, keyOf(o.to));
  const kura = d.kura || kuraOf(url, keyOf(o.to), null);
  const b = await banJotai(() => store.getFresh('ban.json'));
  if (b.e && b.jotai !== 'nai') throw b.e;
  if (b.jotai === 'shadow') throw new Mon('裏が まだ 出て いる＝先に kesu（1行も 消して いない）');
  const hajime = d.now();
  // 「消す」は 始めの 時刻で 決める（走って いる 間に 1時間を 越えた 物を 残りと 数えない）
  const wake = (k, now) => {
    if (okashii(k, now)) return 'hen';
    if (onNo(b, k)) return 'on';
    return hajime.getTime() - Date.parse(k.at) >= SOUJI_MS ? 'kesu' : 'matsu';
  };
  let kou = await kouZen(kura);
  d.log(
    `souji ${o.to} ban=${b.jotai} 公開 ${kou.length}つ${o.yaru ? '' : '（見るだけ・消すのは --yaru）'}`
  );
  const kesuNo = kou.filter((k) => wake(k, hajime) === 'kesu');
  for (const k of kesuNo) {
    const { total } = await kuraGet(kura, T_KAGE, {
      select: 'set',
      set: `eq.${k.set}`,
      at: `eq.${k.at}`,
      limit: '1',
    });
    if (o.yaru) await kouKesu(kura, k);
    d.log(`${o.yaru ? '消した' : '消す 物'} ${k.set} ${k.at} ${total}行`);
  }
  if (o.yaru) kou = await kouZen(kura);
  const ima = d.now();
  const NA = {
    hen: 'at が おかしい（souji では 消えない＝席が その 1行だけ 手で 消す）',
    kesu: o.yaru ? '消した はずなのに 残って いる' : '消す 物',
    matsu: '1時間 たって いない（後で もう1度）',
    on: '今 on の 公開',
  };
  const kazoe = { hen: 0, kesu: 0, matsu: 0, on: 0 };
  for (const k of kou) {
    const w = wake(k, ima);
    kazoe[w]++;
    d.log(`残り ${k.set} ${k.at} ${NA[w]}`);
  }
  d.log(`残り ${kou.length}つ`);
  if (kazoe.hen) return 3;
  if (kazoe.kesu) return o.yaru ? 3 : 5;
  return kazoe.matsu ? 5 : 0;
}

// 要件9：読むだけ（公開の 道で 読む＝鍵 要らない）。probe は テストだけ（本番に 書きに 行かない）
async function miru(o) {
  const head = headOf(o.to);
  const { url, anon } = targetOf(head, o.to);
  if (o.to === 'test') await probe(url, anon);
  const get = pubGet(url, (u) => fetch(u));
  const r = await get('ban.json');
  if (r.st === 404) return console.log(JSON.stringify({ to: o.to, ban: 'none', status: r.st }));
  const ban = parseBan(r.st, r.buf);
  // 先に 札だけ 出す（kaku.bin の 無い 古い 一式は 下の loadSet で 止まる＝その時も 今の 状態は 見える）
  console.log(JSON.stringify({ to: o.to, ban: ban.state, set: ban.set, at: ban.at }));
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
      states: ban.rireki.map((r) => r.state + (r.by ? ':' + r.by : '')).join(','),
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
    const v = await { junbi, dasu, kesu, modosu, miru, tsukau, kazu, souji }[o.cmd](o);
    return ['kazu', 'souji'].includes(o.cmd) ? v : 0;
  })().then(
    (v) => (process.exitCode = v),
    (e) => {
      const mon = e instanceof Mon;
      console.error(mon ? `✗ ${e.message}` : e);
      process.exitCode = mon && [3, 4, 5].includes(e.code) ? e.code : 3;
    }
  );
}
