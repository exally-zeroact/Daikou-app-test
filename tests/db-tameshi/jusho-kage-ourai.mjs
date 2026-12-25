// ============================================================
// ★住所の 裏の 比べの 数：本物の 送り口 → 本物の テストの 倉庫 への 1往復★ 2026-12-25 K1b
//   定め＝reports/daikome_shadow_k1b_tanmatsu_v2_2026-12-25.md の 12。手で 1回・CI では 走らない
//   する事：受け付ける 公開（kou）を 1行 入れる → js/jusho-tsunagu.js の sender で 3種 送る＝true
//     → kou に 無い 公開＝false → 行を 読み戻して 手書きと 比べる → 落ちても 自分の 公開だけ 消し、残り 0行を 見る
//   ★テストの 倉庫 以外なら 1文字も 書く 前に 赤（本番へ 行く 引数は 作らない）★
//   使い方：node tests/db-tameshi/jusho-kage-ourai.mjs（終わり値 0＝合格）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from '../../scripts/db-token.mjs';
import { TEST_REF } from '../../scripts/honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { sender } = createRequire(import.meta.url)('../../js/jusho-tsunagu.js');

const src = fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8');
const SB_URL = (/const SB_URL = '([^']+)';/.exec(src) || [])[1];
const ANON_KEY = (/const ANON_KEY =\s*'([^']+)';/.exec(src) || [])[1];
if (SB_URL !== `https://${TEST_REF}.supabase.co` || !ANON_KEY) {
  console.error('NG: 向き先が テストの 倉庫で ない＝何も しない');
  process.exit(3);
}
const t = readToken();
if (!t) {
  console.error('NG: 鍵が無い（探した所: ' + whereWeLooked().join(' / ') + '）');
  process.exit(2);
}

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${TEST_REF}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${t.token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'daikome-jusho-kage-ourai',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`倉庫が 断った ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const rnd16 = () => crypto.randomBytes(8).toString('hex');
const SET = rnd16();
const AT = new Date().toISOString();
const AT_NAI = new Date(Date.now() - 86400000).toISOString(); // 受け付けて いない 公開
const RUN = crypto.randomBytes(32).toString('hex');
const KAGI = `set = '${SET}' and at = '${AT}'`;

function okuriguchi() {
  const hako = {};
  return sender({
    root: {
      DKConfig: { SB_URL, ANON_KEY },
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)', webdriver: false },
      AbortController,
      setTimeout,
      clearTimeout,
      fetch,
    },
    ls: { getItem: (k) => hako[k] ?? null, setItem: (k, v) => (hako[k] = String(v)) },
    now: Date.now,
    rnd16,
  });
}

async function main() {
  let dame = null;
  console.log(`公開 set=${SET} at=${AT}（テストの 倉庫）`);
  try {
    await sql(
      `insert into daikome.dk_jusho_kage_kou (set, at, run) values ('${SET}', '${AT}', '${RUN}')`
    );
    const s = okuriguchi();
    const base = { set: SET, at: AT, run: RUN };
    const kazu = { 'jusho.n': 20, 'jusho.throw': 0, 'jusho.diff': 2, 'jusho.town': 19 };
    assert.equal(await s.send('jusho-prepare-start', {}, base), true, 'start');
    assert.equal(await s.send('jusho-shadow-sum', kazu, base), true, 'sum');
    assert.equal(await s.send('jusho-why', { 'jusho.why': 'run' }, base), true, 'why');
    assert.equal(
      await okuriguchi().send('jusho-why', { 'jusho.why': 'run' }, { ...base, at: AT_NAI }),
      false,
      '受け付けて いない 公開が 通った'
    );
    const gyou = await sql(
      `select at, run, dev, msg, why, os, n, throw, diff, town from daikome.dk_jusho_kage where set = '${SET}' order by msg`
    );
    const dev = gyou[0]?.dev;
    assert.match(String(dev), /^[0-9a-f]{16}$/);
    const onaji = { at: AT, run: RUN, dev, os: 'android' };
    const nashi = { n: null, throw: null, diff: null, town: null };
    assert.deepEqual(gyou, [
      { ...onaji, msg: 'start', why: '', ...nashi },
      { ...onaji, msg: 'sum', why: '', n: 20, throw: 0, diff: 2, town: 19 },
      { ...onaji, msg: 'why', why: 'run', ...nashi },
    ]);
    console.log('送り 3種＝true・無い 公開＝false・行 3つ＝手書きと 同じ');
  } catch (e) {
    dame = e;
  } finally {
    try {
      await sql(`delete from daikome.dk_jusho_kage_kou where ${KAGI}`);
      const [n] = await sql(
        `select (select count(*)::int from daikome.dk_jusho_kage_kou where set = '${SET}') as kou, (select count(*)::int from daikome.dk_jusho_kage where set = '${SET}') as gyou`
      );
      assert.deepEqual(n, { kou: 0, gyou: 0 });
      console.log('片付け＝残り 0行');
    } catch (e) {
      console.error(`★片付けが 出来て いない★ set=${SET}: ${e.message}`);
      dame = dame || e;
    }
  }
  if (dame) {
    console.error('NG: ' + dame.message);
    process.exitCode = 1;
  } else console.log('OK');
}
main();
