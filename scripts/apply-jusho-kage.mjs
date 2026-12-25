// ============================================================
// scripts/apply-jusho-kage.mjs
// ★住所の 裏の 比べの 数を 受ける 倉庫（表 2つ・関数 3つ・定時 1本）を 当てる★ 2026-12-25 K1a・K1d
//   定め＝reports/daikome_shadow_k1a_kura_v3_2026-12-25.md・期限の 消し＝daikome_shadow_k1d_jidou_kesu_v2_2026-12-25.md
//   ★なぜ 専用の 道具か★ SQL の 門（sql-guard.mjs）は 関数・revoke を 通さない。門は 緩めず この 1枚だけ 当てる。
//   ★守り★
//     ・SQL の 字の sha256 が SQL_SHA256 と 同じ 時だけ 当てる（中身を 変えたら 人が ここも 直す）
//     ・表・守り・権利・関数を 1つの 取引で（権利の 外れて いない 間を 作らない）
//     ・向き先は js/dk-config.js・判じは honban-tome.mjs（本番は --honban の 時だけ・--tojiru も 書く 側）
//     ・当てた 後 倉庫を 読み戻し、1つでも 違えば 終わり値 5
//   使い方:
//     node scripts/apply-jusho-kage.mjs            … 見るだけ
//     node scripts/apply-jusho-kage.mjs --ateru    … 当てる（本番は --honban も）
//     node scripts/apply-jusho-kage.mjs --tojiru   … 戻す＝外からの 実行だけ 外す（行は 残る・--ateru で また 開く）
//                                                  期限の 消しの 定時は 外さない（残った 行も 期限で 消える）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';
import { KIGEN_NA, kigenAu } from './jusho-kigen.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'supabase/apply-jusho-kage.sql';
export const SQL_SHA256 = '08f89562268d6438820eba42d9960db0fea0a50a1c365b8520a2fa24859f23b5';
export const SIG =
  'public.dk_jusho_kage_ireru(text,text,text,text,text,text,text,integer,integer,integer,integer)';
export const TOJIRU = `revoke all on function ${SIG} from public, anon, authenticated;`;

export function sqlYomu(buf) {
  const s = buf.toString('utf8').replace(/\r\n/g, '\n');
  const h = crypto.createHash('sha256').update(s).digest('hex');
  if (h !== SQL_SHA256) throw new Error(`${FILE} の 字が 決めた 物と 違う（${h}）＝当てない`);
  return s;
}
// 関数の 本文（i＝何本目か・0＝ireru／1＝kigen／2＝mihari）
export const honbun = (sql, i = 0) => sql.split('$fn$')[i * 2 + 1];

// 読み戻しの 期待（手で 書いた）
const RETSU = {
  dk_jusho_kage_kou:
    'set:text:NO,at:text:NO,run:text:NO,afure:integer:NO,tsukuri:timestamp with time zone:NO',
  dk_jusho_kage:
    'set:text:NO,at:text:NO,run:text:NO,dev:text:NO,msg:text:NO,why:text:NO,os:text:NO,n:integer:YES,throw:integer:YES,diff:integer:YES,town:integer:YES,hajime:timestamp with time zone:NO,saigo:timestamp with time zone:NO',
};
const KAGI = {
  dk_jusho_kage_kou: ['PRIMARY KEY (set, at)'],
  dk_jusho_kage: [
    'FOREIGN KEY (set, at) REFERENCES daikome.dk_jusho_kage_kou(set, at) ON DELETE CASCADE',
    'PRIMARY KEY (set, at, run, dev, msg, why)',
  ],
};
const HYOU = Object.keys(RETSU);
const KENRI = 'DELETE,INSERT,SELECT,UPDATE';
// K1d の 関数 2つ。yobu＝持ち主の 他に 呼べる 人（service_role も 数える）・i＝honbun の 何本目か
const KIGEN_FN = {
  'daikome.dk_jusho_kage_kigen': { i: 1, ret: 'integer', ugoki: 'v', yobu: [] },
  'public.dk_jusho_kage_mihari': { i: 2, ret: 'json', ugoki: 's', yobu: ['service_role'] },
};

export const YOMU = `select
  (select json_object_agg(t, r) from (select table_name t, string_agg(column_name||':'||data_type||':'||is_nullable, ',' order by ordinal_position) r
     from information_schema.columns where table_schema='daikome' and table_name in ('${HYOU.join("','")}') group by 1) x) as retsu,
  (select json_object_agg(t, r) from (select c.relname t, json_agg(pg_get_constraintdef(o.oid) order by pg_get_constraintdef(o.oid)) r
     from pg_constraint o join pg_class c on c.oid=o.conrelid join pg_namespace s on s.oid=c.relnamespace
     where s.nspname='daikome' and c.relname in ('${HYOU.join("','")}') and o.contype in ('p','f','u','c') group by 1) x) as kagi,
  (select json_object_agg(c.relname, c.relrowsecurity) from pg_class c join pg_namespace s on s.oid=c.relnamespace
     where s.nspname='daikome' and c.relname in ('${HYOU.join("','")}')) as rls,
  (select count(*)::int from pg_policies where schemaname='daikome' and tablename in ('${HYOU.join("','")}')) as policy,
  (select json_object_agg(k, p) from (select c.relname||'/'||case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end k,
       string_agg(a.privilege_type, ',' order by a.privilege_type) p
     from pg_class c join pg_namespace s on s.oid=c.relnamespace, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
     where s.nspname='daikome' and c.relname in ('${HYOU.join("','")}') and a.grantee<>c.relowner group by 1) x) as kenri,
  (select json_agg(json_build_object('sig', p.oid::regprocedure::text, 'definer', p.prosecdef, 'config', p.proconfig, 'src', p.prosrc, 'ret', p.prorettype::regtype::text,
       'yobu', (select json_agg(distinct case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end)
                from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee<>p.proowner)))
     from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='dk_jusho_kage_ireru') as fn,
  (select json_agg(json_build_object('na', s.nspname||'.'||p.proname, 'hikisuu', p.pronargs, 'definer', p.prosecdef, 'config', p.proconfig, 'src', p.prosrc,
       'ret', p.prorettype::regtype::text, 'ugoki', p.provolatile::text,
       'yobu', (select json_agg(distinct case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end)
                from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee<>p.proowner)))
     from pg_proc p join pg_namespace s on s.oid=p.pronamespace where p.proname in ('dk_jusho_kage_kigen','dk_jusho_kage_mihari')) as kigenfn,
  (select json_build_object('hon', count(*), 'active', bool_and(j.active), 'meirei', min(j.command), 'jikoku', min(j.schedule))
     from cron.job j where j.jobname='${KIGEN_NA}') as teiji`;

// 違いの 一覧（空＝決めた 通り）。tojita＝閉じた 後の 期待（期限の 消しは 閉じても 同じ）
export function chigai(y, sql, tojita = false) {
  const out = [];
  const kuraberu = (w, a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${w}: ${JSON.stringify(a)}`);
  };
  if (!y) return ['読み戻しが 空'];
  for (const h of HYOU) {
    kuraberu(`${h} の 列`, y.retsu?.[h], RETSU[h]);
    kuraberu(`${h} の 鍵`, y.kagi?.[h], KAGI[h]);
    kuraberu(`${h} の RLS`, y.rls?.[h], true);
  }
  kuraberu('policy', y.policy, 0);
  const kenri = Object.entries(y.kenri || {}).sort();
  kuraberu('表の 権利', kenri, HYOU.map((h) => [`${h}/service_role`, KENRI]).sort());
  // K1d：期限の 消しの 定時と 関数 2つ
  if (!kigenAu(y.teiji)) out.push(`期限の 消しの 定時: ${JSON.stringify(y.teiji)}`);
  const kfn = y.kigenfn || [];
  kuraberu('期限の 関数', kfn.map((f) => f.na).sort(), Object.keys(KIGEN_FN));
  for (const f of kfn) {
    const k = KIGEN_FN[f.na];
    if (!k) continue;
    kuraberu(`${f.na} の 引数`, f.hikisuu, 0);
    kuraberu(`${f.na} の 返し`, f.ret, k.ret);
    kuraberu(`${f.na} の 動き`, f.ugoki, k.ugoki);
    kuraberu(`${f.na} の definer`, f.definer, true);
    kuraberu(`${f.na} の config`, f.config, ['search_path=""']);
    if (f.src !== honbun(sql, k.i)) out.push(`${f.na} の 本文が ファイルと 違う`);
    kuraberu(`${f.na} を 呼べる 人`, [...(f.yobu || [])].sort(), k.yobu);
  }
  const fn = y.fn || [];
  if (fn.length !== 1) return [...out, `関数が ${fn.length}本`];
  const f = fn[0];
  kuraberu('関数の 形', f.sig.replace(/^public\./, ''), SIG.replace(/^public\./, ''));
  kuraberu('関数の 返し', f.ret, 'boolean');
  kuraberu('definer', f.definer, true);
  kuraberu('config', [...(f.config || [])].sort(), ['lock_timeout=300ms', 'search_path=""']);
  if (f.src !== honbun(sql)) out.push('関数の 本文が ファイルと 違う');
  const yobu = (f.yobu || []).filter((x) => x !== 'service_role').sort();
  kuraberu('呼べる 人', yobu, tojita ? [] : ['anon', 'authenticated']);
  return out;
}

async function runSql(ref, token, query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'daikome-apply-jusho-kage',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`倉庫が 断った ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function main() {
  const args = process.argv.slice(2);
  const shiranai = args.filter((a) => !['--ateru', '--tojiru', '--honban'].includes(a));
  const ateru = args.includes('--ateru');
  const tojiru = args.includes('--tojiru');
  if (shiranai.length || (ateru && tojiru)) {
    console.error('使い方: [--ateru | --tojiru] [--honban]');
    process.exit(2);
  }
  const sql = sqlYomu(fs.readFileSync(path.join(ROOT, FILE)));
  const t = readToken();
  if (!t) {
    console.error('NG: 鍵が無い（探した所: ' + whereWeLooked().join(' / ') + '）');
    process.exit(2);
  }
  const m = fs
    .readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
    .match(/https:\/\/([a-z0-9]{20})\.supabase\.co/);
  if (!m) throw new Error('js/dk-config.js から 向き先を 読めなかった');
  const ref = m[1];
  // ★--tojiru も 書く＝読むだけ 扱いに しない★
  const tome = honbanNoTome(ref, args, !ateru && !tojiru);
  if (tome) {
    console.error(tome);
    process.exit(3);
  }
  console.log(`向き先: ${ref === HONBAN_REF ? '★本番★' : 'テスト'} ${ref}`);
  if (ateru) await runSql(ref, t.token, `begin;\n${sql}\ncommit;`);
  if (tojiru) await runSql(ref, t.token, TOJIRU);
  const y = (await runSql(ref, t.token, YOMU))[0];
  const c = chigai(y, sql, tojiru);
  c.forEach((x) => console.log('  違う ' + x));
  if (!ateru && !tojiru) {
    console.log(
      c.length ? '見るだけ：決めた 形と 違う（まだ 当てて いない）' : '見るだけ：決めた 通り'
    );
    return;
  }
  console.log('KAKUNIN: ' + (c.length ? '★NG★' : 'OK'));
  if (c.length) process.exitCode = 5;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
}
