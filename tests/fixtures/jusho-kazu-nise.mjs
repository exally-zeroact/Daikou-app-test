// 子プロセスの jusho-ban.mjs kazu に 偽の 外（公開の 置き場・数の 倉庫・git・鍵の 紙）を 渡す（node --import で 先に 読む）
//   外へは 1通も 出さない。知らない 宛先・GET 以外・知らない git は 投げる
//   W.souji＝掃除の 試験：倉庫の 置き場の ban（W.ban）と DELETE も 通し、終わりに 残りの kou を 出す
import fs from 'fs';
import path from 'path';
import cp from 'child_process';
import crypto from 'crypto';
import { syncBuiltinESMExports } from 'module';
import { fileURLToPath } from 'url';
import { KAGI, kuraNise, res } from '../lib/kura-nise.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// 大きい 物は 標準入力で 渡す（Linux は 環境変数 1本 128KB まで＝超えると 子が 起きない）
const W = JSON.parse(process.env.KAZU_NISE || fs.readFileSync(0, 'utf8'));
const read = fs.readFileSync;
const exists = fs.existsSync;
const kagiKa = (p) => String(p).includes('.dk-storage-');
fs.existsSync = (p) => (kagiKa(p) ? !W.noKey : exists(p));
fs.readFileSync = (p, ...a) => (kagiKa(p) ? KAGI : read(p, ...a));
cp.execFileSync = (cmd, args) => {
  const a = cmd === 'git' ? args.slice(2) : [];
  if (a[0] === 'fetch') {
    if (W.gitDame) throw new Error('git ga dame');
    return Buffer.from('');
  }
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
const kura = kuraNise({
  rows: W.rows,
  kou: W.kou,
  mihari: W.mihari,
  hen: ({ table, off }) => {
    if (table === 'rpc/dk_jusho_kage_mihari' && W.mihariSt) return res(W.mihariSt, 'naka-no-ji');
    if (table !== 'dk_jusho_kage') return undefined;
    if (W.karaHenji) return null;
    if (W.kageSt && off >= (W.kageOff || 0)) return res(W.kageSt, 'naka-no-ji');
    return undefined;
  },
});
if (W.souji) process.on('exit', () => console.log(`NISE ${JSON.stringify(kura.kou)}`));
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (W.souji) {
    const ban = JSON.stringify(W.ban);
    if (u.endsWith('/storage/v1/object/list/jusho'))
      return res(200, [
        {
          id: '1',
          name: 'ban.json',
          metadata: { eTag: crypto.createHash('md5').update(ban).digest('hex') },
        },
      ]);
    if (u.endsWith('/storage/v1/object/authenticated/jusho/ban.json')) return res(200, ban);
    if (u.startsWith('https://khawdrnvssdenumbiwfg.supabase.co/rest/v1/'))
      return kura.fetch(u, init);
    throw new Error(`知らない 宛先: ${u}`);
  }
  if ((init.method || 'GET') !== 'GET') throw new Error('GET で ない');
  if (u.includes('/object/public/jusho/ban.json')) return res(200, JSON.stringify(W.ban));
  if (u.includes('/object/public/jusho/sets/'))
    return W.sets === null ? res(404, '{}') : res(200, W.sets);
  if (u.startsWith('https://khawdrnvssdenumbiwfg.supabase.co/rest/v1/')) return kura.fetch(u, init);
  throw new Error(`知らない 宛先: ${u}`);
};
