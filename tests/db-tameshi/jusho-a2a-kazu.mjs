// ★A2a T2：端末が 本当に 送る 中身を、本物の 受け口（SQL）に 3回ずつ 入れても n=22 の まま★ 2027-01-01
//   定め＝C:/Users/zeroa/reports/daikome_kengai_A2a_v11_2027-01-01.md
//   中身＝tests/lib/jusho-tanmatsu.js の 筋（圏外で 20押し → 開き直して 2押し → つながる）。本物の js/jusho-tsunagu.js が 作った 11個
//   ★テスト線の 倉庫だけ・必ず rollback★＝投げるのは tameshi-rollback.mjs（TEST_REF 以外・rollback 無しは 投げない）
//   回し方：node tests/db-tameshi/jusho-a2a-kazu.mjs（--dake＝投げずに SQL だけ 出す）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TEST_REF } from '../../scripts/honban-tome.mjs';

const KOKO = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(KOKO, '..', '..');
const SB_URL = (/const SB_URL = '([^']+)';/.exec(
  fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
) || [])[1];
if (SB_URL !== `https://${TEST_REF}.supabase.co`) {
  console.error('NG: テストの 倉庫 以外には 投げない');
  process.exit(3);
}
const { tanmatsu, suji22 } = createRequire(import.meta.url)('../lib/jusho-tanmatsu.js');
const d = tanmatsu();
await suji22(d);
// 途中の 数（20）も 後から 届く 形で 混ぜる＝大きい 方が 残る 事も 見る
const sum = d.posts.filter((b) => b.p_msg === 'sum');
const calls = [...d.posts, ...d.posts, ...d.posts, { ...sum[0], p_n: 20, p_town: 20 }];
const ji = (v) =>
  v === null ? 'null' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`;
const KAGI = 'p_set p_at p_run p_dev p_os p_msg p_why p_n p_throw p_diff p_town'.split(' ');
const yobu = (b) =>
  `insert into k(v) select public.dk_jusho_kage_ireru(${KAGI.map((x) => `${x} => ${ji(b[x])}`).join(', ')});`;
const { p_set, p_at, p_run } = sum[0];
const sql = `begin;
create temp table k (v boolean);
grant all on k to anon;
insert into daikome.dk_jusho_kage_kou (set, at, run) values (${[p_set, p_at, p_run].map(ji).join(', ')});
set local role anon;
${calls.map(yobu).join('\n')}
reset role;
select (select count(*) from k where v) as uketa, (select count(*) from k) as yonda,
  count(*) filter (where g.msg = 'sum') as sum_gyou, count(distinct dev) as dev,
  max(g.n) as n, max(g.town) as town, max(g.throw) as throw, max(g.diff) as diff
  from daikome.dk_jusho_kage g where g.set = ${ji(p_set)} and g.at = ${ji(p_at)};
rollback;
`;
if (process.argv.includes('--dake')) {
  console.log(sql);
} else {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dk-a2a-')), 'a2a.sql');
  fs.writeFileSync(f, sql);
  const r = spawnSync(process.execPath, [path.join(KOKO, 'tameshi-rollback.mjs'), ROOT, f], {
    encoding: 'utf8',
  });
  console.log(r.stdout + r.stderr);
  const kitai = { uketa: calls.length, yonda: calls.length, sum_gyou: 1, dev: 1 };
  Object.assign(kitai, { n: 22, town: 22, throw: 0, diff: 0 });
  const m = /(\[.*\])/.exec(r.stdout);
  const g = m ? JSON.parse(m[1])[0] : null;
  const yoi = r.status === 0 && g && Object.keys(kitai).every((x) => Number(g[x]) === kitai[x]);
  console.log(yoi ? 'OK n=22 town=22' : `NG 期待 ${JSON.stringify(kitai)}`);
  process.exitCode = yoi ? 0 : 1;
}
