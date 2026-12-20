// ★RUN（端末で 町を 決める 符号の 印）を 木から 数える（J3c-b1・2026-12-20）★
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11a_2026-12-20.md 要件4・v11b 要件1
//   RUN の 部品：kotae＝芯の 字＋"\0"＋cutChomeSuffix の 字／tile／sochi／io（各 sha256・UTF-8 の 16進）
//   runOf(rev)＝`git show <rev>:js/...` の 中身（作業木・CRLF は 読まない）を node の vm で 動かし、同じ 包み＋toString で 取る
import crypto from 'crypto';
import path from 'path';
import vm from 'vm';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

export const RUN_PATHS = {
  registry: 'js/data-registry.js',
  business: 'js/business.js',
  kotae: 'js/jusho-kotae.js',
  tile: 'js/jusho-tile.js',
  sochi: 'js/jusho-sochi.js',
  io: 'js/jusho-io.js',
};
// J4a RUN6（2026-12-21・daikome_j4a_v2 要件1）：端末が 走らせて いる CODE6 の 6本 全部（business・registry も 包みの __src）
export const RUN_PARTS = ['business', 'registry', 'kotae', 'tile', 'sochi', 'io'];
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const hashUtf8 = (s) => crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');

// 字の 束 {registry, business, kotae, tile, sochi, io}（どれも 字）→ 動かした 物（同じ 包みで）
export function loadRun(srcs) {
  const ctx = { console };
  ctx.self = ctx;
  ctx.window = ctx; // 端末と 同じ（window === self）
  vm.createContext(ctx);
  for (const k of ['registry', 'business', 'kotae', 'tile', 'sochi', 'io']) {
    const s = srcs[k];
    if (typeof s !== 'string') throw new Error(`RUN の 部品が 無い: ${k}`);
    if (s.includes('\r')) throw new Error(`RUN の 部品に CR が 在る: ${k}`);
    vm.runInContext(s, ctx, { filename: RUN_PATHS[k] });
  }
  return {
    business: ctx.Business,
    registry: ctx.DataRegistry,
    kotae: ctx.JushoKotae,
    tile: ctx.JushoTile,
    sochi: ctx.JushoSochi,
    io: ctx.JushoIo,
  };
}

// 動かした 物 → RUN {business, registry, kotae, tile, sochi, io}
export function runOfLoaded(m) {
  for (const k of RUN_PARTS)
    if (!m[k] || typeof m[k].__src !== 'string') throw new Error(`RUN の __src が 無い: ${k}`);
  if (typeof m.kotae.__cutSrc !== 'string') throw new Error('RUN の __cutSrc が 無い');
  return {
    business: hashUtf8(m.business.__src),
    registry: hashUtf8(m.registry.__src),
    kotae: hashUtf8(m.kotae.__src + '\0' + m.kotae.__cutSrc),
    tile: hashUtf8(m.tile.__src),
    sochi: hashUtf8(m.sochi.__src),
    io: hashUtf8(m.io.__src),
  };
}

export const runOfSrcs = (srcs) => runOfLoaded(loadRun(srcs));

// GIT_* は 外す（push の 門の 中では GIT_DIR が 渡り、-C の repo で なく 押して いる repo を 触る）
function gitEnv() {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) e[k] = v;
  return e;
}

export function showSrcs(rev, repo = REPO) {
  if (!/^[0-9a-f]{40}$/.test(rev) && rev !== 'HEAD') throw new Error(`rev は 40桁か HEAD: ${rev}`);
  const o = {};
  for (const [k, p] of Object.entries(RUN_PATHS))
    o[k] = execFileSync('git', ['-C', repo, 'show', `${rev}:${p}`], { maxBuffer: 1 << 28, env: gitEnv() }).toString('utf8');
  return o;
}

export const runOf = (rev, repo = REPO) => runOfSrcs(showSrcs(rev, repo));

export function sameRun(a, b) {
  if (!a || !b) return false;
  return RUN_PARTS.every((k) => typeof a[k] === 'string' && a[k] === b[k]) && Object.keys(a).length === RUN_PARTS.length && Object.keys(b).length === RUN_PARTS.length;
}

// ★外の 名（要件5）★：字を acorn で 読み、どこでも 宣言されて いない 名を 返す（引数・var/let/const・function・catch）
//   宣言は 場所を 見ない（内側で 同じ 名を 宣言すると 外も 通る）＝広く 通す 側の 穴。表に 無い 名は 試験で 赤
export async function freeIds(src) {
  const acorn = await import('acorn');
  const walk = await import('acorn-walk');
  const ast = acorn.parse('(' + src + ')', { ecmaVersion: 2022 });
  const decl = new Set();
  const pat = (p) => {
    if (!p) return;
    if (p.type === 'Identifier') decl.add(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach((x) => pat(x.type === 'RestElement' ? x.argument : x.value));
    else if (p.type === 'ArrayPattern') p.elements.forEach(pat);
    else if (p.type === 'RestElement') pat(p.argument);
    else if (p.type === 'AssignmentPattern') pat(p.left);
  };
  const refs = new Set();
  walk.fullAncestor(ast, (n, _st, anc) => {
    if (n.type === 'VariableDeclarator') pat(n.id);
    else if (/Function/.test(n.type)) {
      if (n.id) decl.add(n.id.name);
      n.params.forEach(pat);
    } else if (n.type === 'CatchClause') pat(n.param);
    else if (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') {
      if (n.id) decl.add(n.id.name);
    } else if (n.type === 'Identifier') {
      const p = anc[anc.length - 2];
      if (p) {
        if (p.type === 'MemberExpression' && p.property === n && !p.computed) return;
        if (p.type === 'Property' && p.key === n && !p.computed && !p.shorthand) return;
        if ((p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && p.key === n && !p.computed) return;
        if (/^(LabeledStatement|BreakStatement|ContinueStatement)$/.test(p.type)) return;
      }
      refs.add(n.name);
    }
  });
  return [...refs].filter((x) => !decl.has(x)).sort();
}

// show(道)→中身（Buffer か 字）で 数える（jusho-ban の git show から）
export function runOfShow(show) {
  const o = {};
  for (const [k, p] of Object.entries(RUN_PATHS)) o[k] = String(show(p).toString('utf8'));
  return runOfSrcs(o);
}
