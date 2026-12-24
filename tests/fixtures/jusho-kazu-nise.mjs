// 子プロセスの jusho-ban.mjs kazu に 偽の 外（公開の 置き場・Sentry・git・鍵の 紙）を 渡す（node --import で 先に 読む）
//   外へは 1通も 出さない。知らない 宛先・GET 以外・知らない git は 投げる
import fs from 'fs';
import path from 'path';
import cp from 'child_process';
import { syncBuiltinESMExports } from 'module';
import { fileURLToPath } from 'url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const W = JSON.parse(process.env.KAZU_NISE);
const read = fs.readFileSync;
fs.readFileSync = (p, ...a) => {
  if (String(p).endsWith('.sentry-token')) {
    if (W.noToken) throw new Error('ENOENT');
    return '{"token":"himitsu-no-ji","org":"zeroact"}';
  }
  return read(p, ...a);
};
cp.execFileSync = (cmd, args) => {
  const a = cmd === 'git' ? args.slice(2) : [];
  if (a[0] === 'fetch') return Buffer.from('');
  if (a[0] === 'rev-parse') return Buffer.from('b'.repeat(40) + '\n');
  if (a[0] === 'show') {
    const p = a[1].split(':')[1];
    let s = read(path.join(REPO, p), 'utf8').replace(/\r/g, '');
    // 頭の run が 替わった 形：1本だけ 中身を 変える
    if (W.headKawatta && p === 'js/data-registry.js') s = s.replace('return {', 'void 0; return {');
    return Buffer.from(s);
  }
  throw new Error(`知らない 命令: ${cmd} ${args.join(' ')}`);
};
syncBuiltinESMExports();
const res = (status, body) => new Response(body, { status });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if ((init.method || 'GET') !== 'GET') throw new Error('GET で ない');
  if (u.includes('/object/public/jusho/ban.json')) return res(200, JSON.stringify(W.ban));
  if (u.includes('/object/public/jusho/sets/'))
    return W.sets === null ? res(404, '{}') : res(200, W.sets);
  if (W.karaHenji && u.includes('/events/')) return null;
  if (u.startsWith('https://us.sentry.io/') && u.includes('/events/'))
    return res(200, JSON.stringify({ data: W.rows }));
  if (u.startsWith('https://us.sentry.io/') && u.includes('/stats_v2/'))
    return res(W.statsSt || 200, JSON.stringify(W.stats));
  throw new Error(`知らない 宛先: ${u}`);
};
