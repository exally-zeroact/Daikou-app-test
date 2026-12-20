// ============================================================
// tests/unit/git-kankyo-kesu.test.js（2026-12-20 GITENV）
// worktree から押した時、pre-push の段で GIT_* を消してから試験が走るか を数える。
//   12-20：b2a の試験が 一時 repo で git を打ち、受け継いだ GIT_DIR で 本物の repo に core.bare=true を書いた。
//   ここでは 一時の 遠く・一時の repo・その worktree を作り、本当に worktree から押して確かめる。
//   a 消す段あり → 本の repo の core.bare は false のまま・カナリアは 自分の一時 repo に書く
//   b 消す段なし（対照）→ 漏れが 見える（見えなくなったら git の動きが変わった＝名指しで赤・決め直す）
//   c .husky/pre-push の 並び（kinshi の後・npm run test の前）
// ============================================================
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import kariGit from '../lib/kari-git.js';
const { gitKankyo } = kariGit;

const ROOT = path.resolve(__dirname, '../..');
const KESU = path.join(ROOT, '.husky', 'git-kankyo-kesu.sh').replace(/\\/g, '/');
const env = gitKankyo({
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
});
const g = (cwd, ...a) =>
  execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// 押す: 本の repo（main）＋ worktree（wt 枝）。hook はカナリア＝一時の場所に git init して add する（漏れれば 本の repo に効く）
function oshite(withKesu) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gitenv-'));
  const remote = path.join(d, 'remote.git');
  const main = path.join(d, 'main');
  const wt = path.join(d, 'wt');
  const canary = path.join(d, 'canary').replace(/\\/g, '/');
  g(d, 'init', '-q', '--bare', remote);
  g(d, 'init', '-q', '-b', 'main', main);
  fs.writeFileSync(path.join(main, 'a.txt'), 'a\n');
  g(main, 'add', 'a.txt');
  g(main, 'commit', '-q', '-m', 'a');
  const tip = g(main, 'rev-parse', 'main');
  const hooks = path.join(d, 'hooks');
  fs.mkdirSync(hooks);
  const body = [
    '#!/bin/sh',
    withKesu ? `. "${KESU}"` : '# (no kesu)',
    `mkdir -p "${canary}" && cd "${canary}" && git init -q . && echo x > x.txt && git add x.txt`,
    'exit 0',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(hooks, 'pre-push'), body, { mode: 0o755 });
  g(main, 'config', 'core.hooksPath', hooks.replace(/\\/g, '/'));
  g(main, 'remote', 'add', 'origin', remote);
  g(main, 'worktree', 'add', '-q', '-b', 'wt', wt);
  fs.writeFileSync(path.join(wt, 'b.txt'), 'b\n');
  g(wt, 'add', 'b.txt');
  g(wt, 'commit', '-q', '-m', 'b');
  g(wt, 'push', '-q', 'origin', 'wt:main');
  const bare = g(main, 'config', '--get', 'core.bare');
  const out = {
    bare,
    canaryOwn: fs.existsSync(path.join(d, 'canary', '.git')),
    mainTip: g(main, 'rev-parse', 'main'),
    tip,
    mainIndexHasX: g(main, 'ls-files').split('\n').includes('x.txt'),
  };
  fs.rmSync(d, { recursive: true, force: true });
  return out;
}

describe('GITENV pre-push で GIT_* を消す', () => {
  it('a 消す段あり：worktree から押しても core.bare=false・カナリアは自分の repo・本の枝と index はそのまま', () => {
    const r = oshite(true);
    expect(r.bare).toBe('false');
    expect(r.canaryOwn).toBe(true);
    expect(r.mainTip).toBe(r.tip);
    expect(r.mainIndexHasX).toBe(false);
  }, 60000);

  it('b 対照（消す段なし）：漏れが見える＝この試験は漏れを見分けられる', () => {
    const r = oshite(false);
    const moreta = r.bare === 'true' || !r.canaryOwn || r.mainIndexHasX;
    expect(
      moreta,
      'git が GIT_DIR を hook に渡さなくなった？ 対照で漏れが見えない＝この試験と kesu の要否を決め直す'
    ).toBe(true);
  }, 60000);

  it('c .husky/pre-push：kesu は kinshi の2段の後・npm run test の前', () => {
    const L = fs.readFileSync(path.join(ROOT, '.husky', 'pre-push'), 'utf8').split(/\r?\n/);
    const kesu = L.findIndex((l) => l.trim() === '. ./.husky/git-kankyo-kesu.sh');
    const kinshi = Math.max(
      L.findIndex((l) => l.includes('kinshi-commit-msg.mjs --pre-push')),
      L.findIndex((l) => l.includes('pre-push-kinshi.mjs'))
    );
    const test = L.findIndex((l) => l.startsWith('npm run test'));
    expect(kinshi).toBeGreaterThan(-1);
    expect(kesu).toBeGreaterThan(kinshi);
    expect(test).toBeGreaterThan(kesu);
  });
});
