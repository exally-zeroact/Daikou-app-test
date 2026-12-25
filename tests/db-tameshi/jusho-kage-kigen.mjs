// ============================================================
// ★裏の 比べの 期限の 消し：本物の テストの 倉庫で 試す★ 2026-12-25 K1d
//   定め＝reports/daikome_shadow_k1d_jidou_kesu_v2_2026-12-25.md の 合格。手で 1回・CI では 走らない
//   先に：node scripts/apply-jusho-kage.mjs --ateru（テストの 倉庫）
//   する事：1つの 取引（必ず rollback＝後に 残る 行 0）で
//     ① 81日 前の 公開に 0日目の start・70日目の why・消える 直前の 初めての sum → 消す 関数 → 番号 0行
//     ② 79日 前の 公開は 全行 残る／③ ①の 後の 送りは false・行は 増えない
//     ④ 消す 関数は 4役（PUBLIC・anon・authenticated・service_role）とも 呼べない・様子は service_role だけ
//   その 後 本物の REST で 様子（mihari）が 席の 鍵に 返り、客の 鍵には 返らない（読むだけ）
//   ★テストの 倉庫 以外なら 1文字も 投げる 前に 赤（本番へ 行く 引数は 作らない）★
//   使い方：node tests/db-tameshi/jusho-kage-kigen.mjs（終わり値 0＝合格）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from '../../scripts/db-token.mjs';
import { TEST_REF } from '../../scripts/honban-tome.mjs';
import { keyOf, kigenYomu } from '../../scripts/jusho-ban.mjs';
import { kigenAu } from '../../scripts/jusho-kigen.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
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
      'User-Agent': 'daikome-jusho-kage-kigen',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`倉庫が 断った ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const FURUI = crypto.randomBytes(8).toString('hex'); // 81日 前の 公開
const WAKAI = crypto.randomBytes(8).toString('hex'); // 79日 前の 公開
const AT = '2099-12-01T00:00:00.000Z'; // 本物に 無い at
const DEV = '1'.repeat(16);
const RUN = 'a'.repeat(64);
const okuru = (set, msg, why, kazu) =>
  `public.dk_jusho_kage_ireru('${set}','${AT}','${RUN}','${DEV}','ios','${msg}','${why}',${kazu})`;
const SUM = '20,0,2,19';
const NASHI = 'null,null,null,null';
const gyou = (set, tsukuri) => `
insert into daikome.dk_jusho_kage_kou (set, at, run, tsukuri) values ('${set}', '${AT}', '${RUN}', now() - interval '${tsukuri} days');
insert into daikome.dk_jusho_kage (set, at, run, dev, msg, why, os, hajime, saigo) values
 ('${set}', '${AT}', '${RUN}', '${DEV}', 'start', '', 'ios', now() - interval '${tsukuri} days', now() - interval '${tsukuri} days'),
 ('${set}', '${AT}', '${RUN}', '${DEV}', 'why', 'killed', 'ios', now() - interval '${tsukuri - 70} days', now() - interval '${tsukuri - 70} days');`;
const kazoe = (set) =>
  `(select (select count(*) from daikome.dk_jusho_kage_kou where set='${set}')||'/'||(select count(*) from daikome.dk_jusho_kage where set='${set}'))`;
const KIGEN = 'daikome.dk_jusho_kage_kigen()';
const MIHARI = 'public.dk_jusho_kage_mihari()';
const YAKU = ['public', 'anon', 'authenticated', 'service_role'];
const kengen = (na, f, yoi) =>
  YAKU.map(
    (y) =>
      ` ('${na}の 実行権 ${y}', has_function_privilege('${y}', '${f}', 'execute')::text, '${yoi.includes(y)}')`
  ).join(',\n');
// 本当に その 役で 呼ぶ（PUBLIC は 役で ない＝上の 実行権だけ）
const yobu = (y) => `
set local role ${y};
insert into k(n,v,kitai) values
 ('${y} が 消す 関数を 呼ぶ', pg_temp.damesi('select ${KIGEN}'), 'kotowari'),
 ('${y} が 様子を 呼ぶ', pg_temp.damesi('select ${MIHARI}'), '${y === 'service_role' ? 'toru' : 'kotowari'}');
reset role;`;

const TORIHIKI = `begin;
create temp table k (i serial, n text, v text, kitai text);
grant all on k to anon, authenticated, service_role;
grant all on sequence k_i_seq to anon, authenticated, service_role;
create function pg_temp.damesi(q text) returns text language plpgsql as $q$
begin execute q; return 'toru'; exception when insufficient_privilege then return 'kotowari'; end $q$;
${gyou(FURUI, 81)}
${gyou(WAKAI, 79)}
insert into k(n,v,kitai) values
 ('81日 前の 公開に 初めての sum', ${okuru(FURUI, 'sum', '', SUM)}::text, 'true'),
 ('79日 前の 公開に 初めての sum', ${okuru(WAKAI, 'sum', '', SUM)}::text, 'true');
insert into k(n,v,kitai) values
 ('消す 前 81日', ${kazoe(FURUI)}, '1/3'),
 ('消す 前 79日', ${kazoe(WAKAI)}, '1/3');
create temp table mae as select count(*)::int c from daikome.dk_jusho_kage_kou where tsukuri < now() - interval '80 days';
insert into k(n,v,kitai) select '返し＝消した 公開の 数', ${KIGEN}::text, c::text from mae;
insert into k(n,v,kitai) values
 ('① 81日 前の 公開', ${kazoe(FURUI)}, '0/0'),
 ('② 79日 前の 公開', ${kazoe(WAKAI)}, '1/3'),
 ('③ 消えた 後の 送り', ${okuru(FURUI, 'why', 'sha', NASHI)}::text, 'false');
insert into k(n,v,kitai) values
 ('③ 送りの 後も 0行', ${kazoe(FURUI)}, '0/0');
insert into k(n,v,kitai) values
${kengen('④ 消す 関数', KIGEN, [])},
${kengen('④ 様子', MIHARI, ['service_role'])};
${YAKU.slice(1).map(yobu).join('')}
select 'ALL' n, count(*) filter (where v = kitai)||'/'||count(*) v, null kitai from k
union all select n, v, kitai from k where v is distinct from kitai;
rollback;`;
const KAZU = 23; // 上の 確かめの 数（手で 数えた：2＋2＋1＋3＋1＋8＋6）

async function main() {
  const r = await sql(TORIHIKI);
  for (const x of r) console.log(`${x.n} ${x.v}${x.kitai === null ? '' : `（期待 ${x.kitai}）`}`);
  assert.deepEqual(r, [{ n: 'ALL', v: `${KAZU}/${KAZU}`, kitai: null }]);
  const [n] = await sql(
    `select count(*)::int as nokori from daikome.dk_jusho_kage_kou where set in ('${FURUI}', '${WAKAI}')`
  );
  assert.deepEqual(n, { nokori: 0 }, 'rollback の 後に 行が 残った');
  console.log('取引＝全部 合った・残り 0行');

  const kura = { url: SB_URL, key: keyOf('test'), anon: ANON_KEY, fetch: (u, i) => fetch(u, i) };
  const m = await kigenYomu(kura);
  console.log(`様子 ${JSON.stringify(m)}`);
  assert.equal(kigenAu(m), true, '定時が 決めた 通りで ない');
  const a = await fetch(`${SB_URL}/rest/v1/rpc/dk_jusho_kage_mihari`, {
    headers: { apikey: ANON_KEY, authorization: `Bearer ${ANON_KEY}` },
  });
  assert.ok([401, 403, 404].includes(a.status), `客の 鍵に 様子が 返った（${a.status}）`);
  console.log(`REST＝席の 鍵に 返る・客の 鍵は ${a.status}`);
}
main().then(
  () => console.log('OK'),
  (e) => {
    console.error('NG: ' + e.message);
    process.exitCode = 1;
  }
);
