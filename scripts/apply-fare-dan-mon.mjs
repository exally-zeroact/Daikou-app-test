// ============================================================
// scripts/apply-fare-dan-mon.mjs
// 料金表の段の門（supabase/apply-fare-dan-mon.sql）を 1つの取引で当てる 2027-01-02
//
//   守り
//     ・向き先は js/dk-config.js。本番は --honban を付けた時だけ（honban-tome.mjs）
//     ・表を止めて（書く口だけ）今の行を全部 門に通し、1行でも通らなければ 1文字も当てない
//     ・当てた後に 引き金と関数の字を読み戻す
//     ・見るだけの時は 読むだけ（画面と同じ danKatachi で数える。会社の名・額は出さない）
//
//   使い方:
//     node scripts/apply-fare-dan-mon.mjs            … 見るだけ
//     node scripts/apply-fare-dan-mon.mjs --ateru    … 当てる
//     node scripts/apply-fare-dan-mon.mjs --modosu   … 引き金と関数2つを外す（料金表の行は触らない）
//     本番は どれも --honban を足す
//   終わり値：0 OK／1 紙が違う／2 鍵が無い／3 向き先／4 倉庫が断った（通らない行が在る も）／5 当てた後が違う／6 前が違う
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KAMI = 'supabase/apply-fare-dan-mon.sql';
const HIKIGANE = '\ndrop trigger if exists dk_fare_dan_mon on daikome.dk_fare_config;\n';
const lf = (s) => String(s).replace(/\r\n/g, '\n');

// 紙 → 当てる字・戻す字・関数の中身。決まりと違えば投げる
export function kumitate(sql) {
  const s = lf(sql);
  const naka = [...s.matchAll(/as \$fn\$([\s\S]*?)\$fn\$;/g)].map((m) => m[1]);
  const na = [...s.matchAll(/create or replace function (\S+?)\(/g)].map((m) => m[1]);
  if (na.join() !== 'daikome.dk_fare_dan_yoi,daikome.dk_fare_dan_mon' || naka.length !== 2)
    throw new Error(KAMI + ' の 関数が 2つで ない');
  const wake = s.split(HIKIGANE);
  if (wake.length !== 2) throw new Error(KAMI + ' の 引き金が 1つで ない');
  if (/security definer/i.test(s)) throw new Error(KAMI + ' に definer が 在る');
  // 関数 → 今の行を数える → 引き金（1つの取引）
  const kazoe = `do $k$
declare n int;
begin
  select count(*) into n from daikome.dk_fare_config where daikome.dk_fare_dan_yoi(config) is not true;
  if n > 0 then raise exception 'TOORANAI_GYOU=%', n; end if;
end $k$;`;
  const okuru = `begin;
set local lock_timeout = '5s';
lock table daikome.dk_fare_config in share row exclusive mode;
${wake[0]}
${kazoe}
${HIKIGANE}${wake[1]}
commit;`;
  const modosu = `begin;
set local lock_timeout = '5s';${HIKIGANE}drop function if exists daikome.dk_fare_dan_mon();
drop function if exists daikome.dk_fare_dan_yoi(jsonb);
commit;`;
  return { yoi: naka[0], mon: naka[1], okuru, modosu };
}

export const YOMU = `select
  (select json_agg(json_build_object('na', p.proname, 'src', p.prosrc, 'definer', p.prosecdef) order by p.proname) from pg_proc p where p.pronamespace = 'daikome'::regnamespace and p.proname in ('dk_fare_dan_mon', 'dk_fare_dan_yoi')) as kansuu,
  (select json_agg(json_build_object('hyou', c.relname, 'iki', g.tgenabled, 'ji', pg_get_triggerdef(g.oid))) from pg_trigger g join pg_class c on c.oid = g.tgrelid where c.relnamespace = 'daikome'::regnamespace and g.tgname = 'dk_fare_dan_mon') as hikigane,
  (select coalesce(json_agg(config), '[]'::json) from daikome.dk_fare_config) as gyou`;

// 'nai' 何も無い／'aru' 紙の通り／'chigau'
export function jotai(y, k) {
  const f = y.kansuu || [];
  const g = y.hikigane || [];
  if (!f.length && !g.length) return 'nai';
  const src = (na) => f.filter((x) => x.na === na && x.definer === false).map((x) => lf(x.src));
  const yoi =
    f.length === 2 &&
    src('dk_fare_dan_yoi')[0] === k.yoi &&
    src('dk_fare_dan_mon')[0] === k.mon &&
    g.length === 1 &&
    g[0].hyou === 'dk_fare_config' &&
    g[0].iki === 'O' &&
    /BEFORE INSERT OR UPDATE ON daikome\.dk_fare_config FOR EACH ROW EXECUTE FUNCTION daikome\.dk_fare_dan_mon\(\)$/.test(
      g[0].ji
    );
  return yoi ? 'aru' : 'chigau';
}

function readProjectRef() {
  const m = fs
    .readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8')
    .match(/https:\/\/([a-z0-9]{20})\.supabase\.co/);
  if (!m) throw new Error('js/dk-config.js から 向き先が 読めない');
  return m[1];
}
async function runSql(ref, token, query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'dk-apply',
    },
    body: JSON.stringify({ query }),
  });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) };
}
async function yomu(ref, token) {
  const r = await runSql(ref, token, YOMU);
  if (!r.ok || !Array.isArray(r.body) || r.body.length !== 1)
    throw new Error('倉庫が 読めない ' + r.status);
  return r.body[0];
}

// 倉庫と話した後は process.exit を使わない（Windows の Node は通信を閉じる途中だと終わり値 127）
async function main() {
  const args = process.argv.slice(2);
  const ateru = args.includes('--ateru');
  const modosu = args.includes('--modosu');
  if (ateru && modosu) {
    console.error('NG: --ateru と --modosu は どちらか 1つ');
    process.exit(1);
  }
  const t = readToken();
  if (!t) {
    console.error('NG: 鍵が 無い（探した 所: ' + whereWeLooked().join(' / ') + '）');
    process.exit(2);
  }
  const ref = readProjectRef();
  const tome = honbanNoTome(ref, args, !ateru && !modosu);
  if (tome) {
    console.error(tome);
    process.exit(3);
  }
  const k = kumitate(fs.readFileSync(path.join(ROOT, KAMI), 'utf8'));
  const { danKatachi } = createRequire(import.meta.url)('../js/fare-config-store.js');
  const dasu = (kotoba, y) =>
    console.log(
      `  ${kotoba} 門 ${jotai(y, k)}・料金表 ${y.gyou.length}行・段が つながらない ${y.gyou.filter((c) => danKatachi(c)).length}行`
    );
  console.log('向き先: ' + (ref === HONBAN_REF ? '★本番★' : 'テスト') + ' ' + ref);
  const mae = await yomu(ref, t.token);
  dasu('前', mae);
  if (!ateru && !modosu) {
    console.log('見るだけ（当てるには --ateru・外すには --modosu）');
    return;
  }
  // 紙と 違う 門が もう 在る＝誰かが 倉庫だけで 直した。上書きしない（外すのは よい）
  if (ateru && jotai(mae, k) === 'chigau') {
    console.error('NG: 紙と 違う 門が 在る（1文字も 当てていない）');
    process.exitCode = 6;
    return;
  }
  const r = await runSql(ref, t.token, ateru ? k.okuru : k.modosu);
  if (!r.ok) {
    console.error('NG: 倉庫が 断った ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 300));
    process.exitCode = 4;
    return;
  }
  const ato = await yomu(ref, t.token);
  dasu('後', ato);
  const ok = jotai(ato, k) === (ateru ? 'aru' : 'nai');
  console.log('KAKUNIN: ' + (ok ? 'OK' : '★NG★'));
  if (!ok) process.exitCode = 5;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
}
