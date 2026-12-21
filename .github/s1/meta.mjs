// S1 試し走り：v3 の meta と ban を 木から 組む（倉庫は 読むだけ・書かない）
//   定め＝C:/Users/zeroa/reports/daikome_s1a（v3 へ）。test の set meta は v2・g3.run が 4部品＝makeMeta は 使えない（12-21 実測）
//   files＝test の set の まま／hdr＝jusho-ban.mjs hdrOf と 同じ 形（頭の バイトだけ 取る）／run＝この 木の runOf（page の 自己申告で ない）
//   使い方: node .github/s1/meta.mjs <set16> <出す dir>
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { runOf } from '../../scripts/jusho-run.mjs';

const require = createRequire(import.meta.url);
const TL = require('../../js/jusho-tile.js');
const { packKaku } = require('../../scripts/build-jusho-kaku.js');
const BASE = 'https://khawdrnvssdenumbiwfg.supabase.co/storage/v1/object/public/jusho/';
const [set, out] = process.argv.slice(2);
if (!/^[0-9a-f]{16}$/.test(set || '') || !out) {
  console.error('使い方: meta.mjs <set16> <dir>');
  process.exit(2);
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
async function range(fsha, a, b) {
  const r = await fetch(BASE + 'f/' + fsha, { headers: { Range: `bytes=${a}-${b}` } });
  if (r.status !== 206) throw new Error(`range ${fsha} ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
const src = await (await fetch(BASE + 'sets/' + set + '.json')).json();
if (!src.files) throw new Error('set meta に files が 無い');
const hdr = {};
for (const n of Object.keys(src.files)
  .filter((x) => x.endsWith('.dkjt'))
  .sort()) {
  const h12 = await range(src.files[n], 0, 11);
  const len = TL.hdrEnd(new Uint8Array(h12.buffer, h12.byteOffset, 12));
  if (!len) throw new Error(`${n} hdrEnd 読めない`);
  const head = await range(src.files[n], 0, len - 1);
  if (head.length !== len) throw new Error(`${n} 頭の 長さ ${head.length}≠${len}`);
  hdr[n] = { sha: sha(head), len };
}
// S1b v5A：倉庫に まだ 無い kaku.bin を kaku.json（sha を 見る）から 作り、<dir>/f/<sha> に 置く＝server.py が 配る
const kr = await fetch(BASE + 'f/' + src.files['kaku.json']);
const kj = Buffer.from(await kr.arrayBuffer());
if (kr.status !== 200 || sha(kj) !== src.files['kaku.json'])
  throw new Error(`kaku.json ${kr.status} sha`);
const bin = packKaku(JSON.parse(kj.toString('utf8')));
fs.mkdirSync(path.join(out, 'f'), { recursive: true });
fs.writeFileSync(path.join(out, 'f', sha(bin)), bin);
const files = { ...src.files, 'kaku.bin': sha(bin) };
const run = runOf('HEAD');
const meta = { v: 3, files, hdr, run };
const bytes = Buffer.from(JSON.stringify(meta), 'utf8');
const metaSha = sha(bytes);
const ban = {
  v: 2,
  state: 'shadow',
  set: metaSha.slice(0, 16),
  metaSha,
  at: new Date().toISOString(),
};
fs.mkdirSync(path.join(out, 'sets'), { recursive: true });
fs.writeFileSync(path.join(out, 'sets', ban.set + '.json'), bytes);
fs.writeFileSync(path.join(out, 'ban.json'), JSON.stringify(ban));
console.log(
  JSON.stringify({
    tiles: Object.keys(hdr).length,
    files: Object.keys(files).length,
    run,
    set: ban.set,
  })
);
