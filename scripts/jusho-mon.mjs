// ★住所タイルの 押す門（J3c-b2b）★ 2026-12-20
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b2b_v2_2026-12-20.md（v1 の 決まりに v2 の 直し S1〜S10）
//   決まり：その線の 指し札（ban.json）が on か shadow の 間は、守る道（GUARDED）を 変える main への push を 断る。
//     off／none は 通す。門は 何も 書かない。急ぐ お金の 直しは kesu（git 不要・数秒）→ push。
//   GUARDED = TILE(base) ∪ TILE(tree) ∪ SELF。TILE(rev) = CODE6 ＋ filesOf(data-registry@rev)。
//   使い方:
//     .husky/pre-push から: printf '%s\n' "$input" | node scripts/jusho-mon.mjs --pre-push <remote>
//     CI・bot: node scripts/jusho-mon.mjs --ci --tree <sha|rev> --base <sha|rev|none>
//     cron:    node scripts/jusho-mon.mjs --cron
//     （中で base の 版の 門を 一時の 置き場に 出して 走らせる＝押す 木で 門を 弱めても 効かない：S1）
//   終わりの 番号 0＝通す・3＝断る（読めない も 断る）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { HOSTS, CODE6, trimUrl, Mon } from './jusho-ban.mjs';

const require = createRequire(import.meta.url);
const K = require('./jusho-g3-kensa.js');
const ME = fileURLToPath(import.meta.url);

export const SELF = [
  '.github/workflows/jusho-mon-cron.yml',
  '.github/workflows/osm-update.yml',
  '.github/workflows/poi-update.yml',
  '.github/workflows/test.yml',
  '.husky/git-kankyo-kesu.sh',
  '.husky/pre-push',
  'js/jusho-tsunagu.js', // J4 v1 P1：on／shadow の 間は 繋ぎも 守る
  'scripts/jusho-ban.mjs',
  'scripts/jusho-g3-kensa.js',
  'scripts/jusho-mon.mjs',
];
// S4：入れ物（bucket）が 在るはずの 線。在るはずで 無い＝消された／名が 変わった＝断る。
//   12-20 測った：test の 入れ物 在り（ban.json 200）・prod は NoSuchBucket。J4 の 本番 最初の dasu で prod を true に する（同じ commit）。
export const BUCKET_ARU = { test: true, prod: false };
export const TIMEOUT_MS = 10000;
const Z40 = /^0{40}$/;
const SHA40 = /^[0-9a-f]{40}$/;
const KINKYU = /^Jusho-Kinkyu:[ \t]*\S/m;

// 読めない（5xx・網・時間切れ）＝Jusho-Kinkyu の 時だけ 通せる 種類（S8）
export class Yomenai extends Mon {}

// ---------- 中身の 決め（外に 触らない）----------
// pre-push の 標準入力：「<local ref> <local sha> <remote ref> <remote sha>」。main への 行だけ。消す 行は 見ない。
export function preLines(text) {
  const out = [];
  for (const l of String(text || '').split(/\r?\n/)) {
    const f = l.trim().split(/\s+/);
    if (f.length < 4) continue;
    const [, lsha, rref, rsha] = f;
    if (rref !== 'refs/heads/main') continue;
    if (Z40.test(lsha)) continue;
    out.push({ tree: lsha, base: Z40.test(rsha) ? null : rsha });
  }
  return out;
}

export function tileOfRegistry(regText) {
  const files = K.filesOf(regText);
  const ps = [];
  for (const NN of Object.keys(files)) for (const e of files[NN]) ps.push(e.path);
  return [...new Set([...CODE6, ...ps])].sort();
}

export function guardedOf(tileBase, tileTree) {
  return [...new Set([...tileBase, ...tileTree, ...SELF])].sort();
}

// S7：片方に 無い＝変わった・両方に 無い＝同じ
export function changedOf(paths, blobFn, base, tree) {
  return paths.filter((p) => blobFn(base, p) !== blobFn(tree, p));
}

export function lineOfUrl(url) {
  const u = trimUrl(url);
  for (const [k, v] of Object.entries(HOSTS)) if (trimUrl(v.url) === u) return k;
  return null;
}

export function sbUrlOf(cfgText) {
  return (/const SB_URL = '([^']+)'/.exec(String(cfgText || '')) || [])[1] || null;
}

// 指し札の 返りを 決める。'none'＝無い（通す）・'off'＝通す・'on'|'shadow'＝断る。他は 投げる。
export function pointerOf(st, buf, line) {
  const t = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf || '');
  if (st === 200) {
    let b;
    try {
      b = JSON.parse(t);
    } catch (e) {
      throw new Mon(`${line} の ban.json が JSON で ない`);
    }
    const ok =
      b &&
      ((b.v === 1 && (b.state === 'on' || b.state === 'off')) ||
        ((b.v === 2 || b.v === 3 || b.v === 4) && ['off', 'shadow', 'on'].includes(b.state)));
    if (!ok) throw new Mon(`${line} の ban.json の v/state が 知らない 物（v ${b && b.v}・${b && b.state}）`);
    return { state: b.state, head: b.head };
  }
  if (st === 400 || st === 404) {
    let code = null;
    try {
      code = JSON.parse(t).code;
    } catch (e) {
      /* 下で 断る */
    }
    // 古い notFound（jusho-ban）は NoSuchBucket も「無い」と 読む＝ここでは code で 分ける（S4）
    if (code === 'NoSuchKey') return { state: 'none' };
    if (code === 'NoSuchBucket') {
      if (BUCKET_ARU[line]) throw new Mon(`${line} の 入れ物 jusho が 無い（消された？）＝在るはず`);
      return { state: 'none' };
    }
    throw new Mon(`${line} の ban.json の 返りが 知らない 形（${st}）`);
  }
  throw new Yomenai(`${line} の ban.json が 読めない（${st}）＝待って やり直す`);
}

export async function readPointer(line, fetchFn, now = Date.now()) {
  const url = `${trimUrl(HOSTS[line].url)}/storage/v1/object/public/jusho/ban.json?t=${now}`;
  let r;
  try {
    r = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new Yomenai(`${line} の ban.json が 読めない（網・時間切れ）＝待って やり直す`);
  }
  const buf = Buffer.from(await r.arrayBuffer());
  return pointerOf(r.status, buf, line);
}

// 1組（tree・base）を 決める。g＝{ show(rev,p)→文字|null, blob(rev,p)→sha|null, has(rev)→bool, msg(rev)→文字 }
export async function decide({ tree, base, g, fetchFn, now }) {
  const reg = g.show(tree, 'js/data-registry.js');
  if (reg == null) throw new Mon('押す 木に js/data-registry.js が 無い');
  const tileTree = tileOfRegistry(reg);
  let known = !!base && !Z40.test(base) && g.has(base);
  let tileBase = null;
  if (known) {
    const rb = g.show(base, 'js/data-registry.js');
    try {
      tileBase = rb == null ? null : tileOfRegistry(rb);
    } catch (e) {
      tileBase = null;
    }
    if (!tileBase) known = false;
  }
  const treeUrl = sbUrlOf(g.show(tree, 'js/dk-config.js'));
  let lines;
  let changed;
  if (known) {
    changed = changedOf(guardedOf(tileBase, tileTree), (r, p) => g.blob(r, p), base, tree);
    if (!changed.length) return { code: 0, msg: '守る道に 変わり 無し（網は 見ない）' };
    const baseUrl = sbUrlOf(g.show(base, 'js/dk-config.js'));
    const line = lineOfUrl(baseUrl);
    if (!line) throw new Mon(`base の 向き先 ${baseUrl} が 表（HOSTS）に 無い`);
    if (trimUrl(treeUrl) !== trimUrl(baseUrl)) throw new Mon('この push で 向き先（SB_URL）が 変わる');
    lines = [line];
  } else {
    // S6：base が 分からない＝道を 比べず、両方の 線を 読む
    if (!lineOfUrl(treeUrl)) throw new Mon(`押す 木の 向き先 ${treeUrl} が 表（HOSTS）に 無い`);
    lines = Object.keys(HOSTS);
    changed = ['（base が 分からない＝全部）'];
  }
  for (const line of lines) {
    let p;
    try {
      p = await readPointer(line, fetchFn, now);
    } catch (e) {
      if (e instanceof Yomenai && KINKYU.test(g.msg(tree) || '')) {
        console.error(`jusho-mon: ${e.message}・Jusho-Kinkyu で 通す（CI と cron が 読み直す）`);
        continue;
      }
      throw e;
    }
    if (p.state === 'on' || p.state === 'shadow') {
      throw new Mon(
        `住所タイルが ${line} で ${p.state}。守る道を 変える push は 断る。\n` +
          `  先に: node scripts/jusho-ban.mjs kesu --to ${line}  → それから push\n` +
          `  変わる道: ${changed.slice(0, 20).join(', ')}${changed.length > 20 ? ` 他 ${changed.length - 20}` : ''}`
      );
    }
  }
  return { code: 0, msg: `守る道 ${changed.length} 本 変わる・指し札 ${lines.join('/')} は on/shadow で ない` };
}

// ---------- git ----------
export function gitOf(repo) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  const run = (args, enc = 'utf8') =>
    execFileSync('git', ['-C', repo, ...args], {
      env,
      encoding: enc,
      maxBuffer: 1 << 30,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const tryRun = (args) => {
    try {
      return run(args);
    } catch (e) {
      return null;
    }
  };
  return {
    run,
    show: (rev, p) => tryRun(['show', `${rev}:${p}`]),
    blob: (rev, p) => {
      const s = tryRun(['rev-parse', '--verify', '-q', `${rev}:${p}`]);
      return s == null ? null : s.trim();
    },
    has: (rev) => tryRun(['cat-file', '-e', `${rev}^{commit}`]) != null,
    msg: (rev) => tryRun(['log', '-1', '--format=%B', rev]),
    rev: (r) => {
      const s = tryRun(['rev-parse', '--verify', '-q', `${r}^{commit}`]);
      return s == null ? null : s.trim();
    },
  };
}

// S1：base の 版の 門で 決める。base に jusho-mon が 無い（初めて 入る push）・分からない＝この 版で 決める
export function baseGate(repo, g, base) {
  if (process.env.JUSHO_MON_FROM_BASE === '1') return null;
  if (!base || !g.has(base) || g.show(base, 'scripts/jusho-mon.mjs') == null) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jusho-mon-base-'));
  try {
    const tar = g.run(['archive', '--format=tar', base, 'scripts', 'js'], 'buffer');
    const x = spawnSync('tar', ['-xf', '-', '-C', dir], { input: tar, maxBuffer: 1 << 30 });
    if (x.status !== 0) throw new Mon(`base の 門を 出せない（tar ${x.status}）`);
    return dir;
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e instanceof Mon ? e : new Mon(`base の 門を 出せない（${e.message}）`);
  }
}

async function oneCi(repo, tree, base) {
  const g = gitOf(repo);
  const t = g.rev(tree);
  if (!t) throw new Mon(`tree ${tree} が 無い`);
  const b = base && base !== 'none' && !Z40.test(base) ? g.rev(base) : null;
  const dir = baseGate(repo, g, b);
  if (dir) {
    try {
      const r = spawnSync(
        process.execPath,
        [path.join(dir, 'scripts', 'jusho-mon.mjs'), '--decide', '--repo', repo, '--tree', t, '--base', b],
        { stdio: 'inherit', env: { ...process.env, JUSHO_MON_FROM_BASE: '1' } }
      );
      if (r.status !== 0) throw new Mon(`base の 版の 門が 断った（${r.status}）`);
      return;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  const r = await decide({ tree: t, base: b, g, fetchFn: fetch, now: Date.now() });
  console.log(`jusho-mon: ${r.msg}`);
}

export function argsOf(argv) {
  const o = { mode: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (['--pre-push', '--ci', '--cron', '--decide'].includes(a)) {
      if (o.mode) throw new Mon('mode が 2つ');
      o.mode = a.slice(2);
      if (a === '--pre-push') o.remote = argv[++i];
    } else if (a === '--tree' || a === '--base' || a === '--repo') o[a.slice(2)] = argv[++i];
    else throw new Mon(`知らない 引数 ${a}`);
  }
  if (!o.mode) throw new Mon('mode が 無い（--pre-push|--ci|--cron）');
  if ((o.mode === 'ci' || o.mode === 'decide') && !o.tree) throw new Mon('--tree が 無い');
  return o;
}

async function main(argv) {
  const o = argsOf(argv);
  const repo = path.resolve(o.repo || process.cwd());
  if (o.mode === 'decide') {
    const g = gitOf(repo);
    const b = o.base && SHA40.test(o.base) ? o.base : null;
    const r = await decide({ tree: o.tree, base: b, g, fetchFn: fetch, now: Date.now() });
    console.log(`jusho-mon(base 版): ${r.msg}`);
    return;
  }
  if (o.mode === 'ci') return oneCi(repo, o.tree, o.base || 'none');
  if (o.mode === 'pre-push') {
    const pairs = preLines(fs.readFileSync(0, 'utf8'));
    const g = gitOf(repo);
    for (const p of pairs) {
      let base = p.base;
      if (base && !g.has(base) && o.remote) {
        try {
          g.run(['fetch', '-q', o.remote, 'main']);
        } catch (e) {
          /* 取れない＝分からない */
        }
      }
      if (base && !g.has(base)) base = null;
      await oneCi(repo, p.tree, base || 'none');
    }
    return;
  }
  if (o.mode === 'cron') {
    // S2：この repo の 線の 指し札が on/shadow なら、その head から 今の 頭まで 守る道に 変わりが 無いか
    const g = gitOf(repo);
    const head = g.rev('HEAD');
    const line = lineOfUrl(sbUrlOf(g.show(head, 'js/dk-config.js')));
    if (!line) throw new Mon('頭の 向き先が 表（HOSTS）に 無い');
    const p = await readPointer(line, fetch, Date.now());
    if (p.state !== 'on' && p.state !== 'shadow') return console.log(`jusho-mon cron: ${line} は ${p.state}`);
    if (!SHA40.test(p.head || '')) throw new Mon(`${line} の ban.head が 40桁で ない`);
    return oneCi(repo, head, p.head);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === ME) {
  // process.exit は 使わない：fetch の 接続が 開いた まま exit すると Windows の node が
  //   「Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)」で 落ちる（12-20 押す時に 踏んだ＝門が 通しても exit 1）
  main(process.argv.slice(2)).then(
    () => {
      process.exitCode = 0;
    },
    (e) => {
      console.error(`jusho-mon: ${(e && e.message) || e}`);
      process.exitCode = e instanceof Mon ? 3 : 1;
    }
  );
}
