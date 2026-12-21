// ★parity の 4つ（tests/parity/fixture.json）を テストの 置き場から 取り、sha を 見て parity-dl/ に 置く（J3c-b1 v11b 要件6）★
//   sha 違い・404・届かない＝赤（飛ばさない）。終わりの 番号 0＝良い・1＝赤
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fx = JSON.parse(fs.readFileSync(path.join(REPO, 'tests', 'parity', 'fixture.json'), 'utf8'));
const out = path.join(REPO, 'parity-dl');
const { packKaku } = createRequire(import.meta.url)(
  path.join(REPO, 'scripts', 'build-jusho-kaku.js')
);

async function main() {
  fs.mkdirSync(out, { recursive: true });
  for (const [n, want] of Object.entries(fx.files)) {
    const r = await fetch(fx.base + want);
    if (r.status !== 200) throw new Error(`${n}: ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    const got = crypto.createHash('sha256').update(b).digest('hex');
    if (got !== want) throw new Error(`${n}: sha が fixture と 違う（${got.slice(0, 12)}）`);
    fs.writeFileSync(path.join(out, n), b);
    console.log(`${n} ${b.length}B sha ok`);
  }
  // S1b v5A：端末が 読む kaku.bin を 同じ 詰め手で 作り、sha が fixture と 同じか 見る（違えば 赤）
  const bin = packKaku(JSON.parse(fs.readFileSync(path.join(out, 'kaku.json'), 'utf8')));
  const bs = crypto.createHash('sha256').update(bin).digest('hex');
  if (bs !== fx.kakuBinSha)
    throw new Error(`kaku.bin: sha が fixture と 違う（${bs.slice(0, 12)}）`);
  fs.writeFileSync(path.join(out, 'kaku.bin'), bin);
  console.log(`kaku.bin ${bin.length}B sha ok`);
}

main().catch((e) => {
  console.error(`✗ parity の 4つが 取れない: ${e.message}`);
  process.exitCode = 1;
});
