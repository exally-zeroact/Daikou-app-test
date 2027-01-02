// ============================================================
// scripts/apply-jibun-ritsu.mjs
// 自分の車の率（dk_jibun_ritsu_rireki）の 引き金と、本人の画面の関数 dk_kyuryo_get を 1つの取引で当てる 2027-01-02
//
//   なぜ専用の道具か：SQL の門（sql-guard.mjs）は関数と引き金を通さない。門は緩めず、この2つだけを字で確かめて当てる。
//   表は先に node scripts/apply-supabase-sql.mjs supabase/apply-jibun-ritsu.sql で当てる（無ければ exit 6）。
//
//   守り（1つでも違えば1文字も当てない）
//     ・向き先は js/dk-config.js。本番は --honban を付けた時だけ（honban-tome.mjs）
//     ・関数：倉庫の今の中身 ＝ 当てる中身から 'jibunRitsu' の塊だけを抜いた物（倉庫だけで直した物を巻き戻さない）
//     ・引き金：新しい表1つにだけ付ける。引き金の関数は作り直さず、紙（apply-kaisha-on-dake.sql）と同じ事だけ見る
//       ＝ほかの表の引き金を作り直さない（動いている表に強い鍵を掛けない）
//     ・当てた後に読み戻す：関数の字・呼べる人・引き金の付いた表（前＋1）
//
//   使い方:
//     node scripts/apply-jibun-ritsu.mjs            … 見るだけ
//     node scripts/apply-jibun-ritsu.mjs --ateru    … 当てる
//     node scripts/apply-jibun-ritsu.mjs --modosu   … 関数だけ前に戻す（表・引き金・入れた率は残す）
//     本番は どちらも --honban を足す
//   終わり値：0 OK／1 紙が違う／2 鍵が無い／3 向き先／4 倉庫が断った／5 当てた後が違う／6 前が違う
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE_GET = 'supabase/apply-jibun-ritsu-kyuryo-get.sql';
export const FILE_ON = 'supabase/apply-kaisha-on-dake.sql';
export const HYOU = 'dk_jibun_ritsu_rireki';
export const HIKIGANE = `drop trigger if exists dk_kaisha_on_dake on daikome.${HYOU};
create trigger dk_kaisha_on_dake before insert or update or delete on daikome.${HYOU}
  for each row execute function daikome.dk_kaisha_on_dake();`;

const lf = (s) => String(s).replace(/\r\n/g, '\n');
const GET_RE =
  /CREATE OR REPLACE FUNCTION public\.dk_kyuryo_get\(p_token text, p_pw text, p_from date, p_to date\)\n RETURNS json\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'daikome', 'public', 'extensions'\nAS \$function\$([\s\S]*?)\$function\$;?/g;
// 足した1項目（注の1行と 'jibunRitsu' の塊）
const KATAMARI_RE =
  / *-- 自分の車の率（何日から）[^\n]*\n *'jibunRitsu', \(\n(?:(?! {4}\),\n)[^\n]*\n)+ {4}\),\n/g;
const ON_RE =
  /create or replace function daikome\.dk_kaisha_on_dake\(\)[\s\S]*?as \$fn\$([\s\S]*?)\$fn\$;/;

// 紙 → 当てる字・戻す字・中身。決まりと違えば投げる
export function kumitate(getSql, onSql) {
  const g = [...lf(getSql).matchAll(GET_RE)];
  if (g.length !== 1) throw new Error(FILE_GET + ' に関数が ちょうど1つ 無い');
  const nokori = lf(getSql).replace(GET_RE, '').replace(/--.*$/gm, '').trim();
  if (nokori) throw new Error(FILE_GET + ' に関数の ほかの 文が 在る');
  const atarashii = g[0][1];
  const k = [...atarashii.matchAll(KATAMARI_RE)];
  if (k.length !== 1) throw new Error("'jibunRitsu' の 塊が ちょうど1つ 無い");
  const mae = atarashii.replace(KATAMARI_RE, '');
  if (/jibun/i.test(mae)) throw new Error('塊の 外にも jibun の 字が 在る');
  const on = lf(onSql).match(ON_RE);
  if (!on) throw new Error(FILE_ON + ' に 引き金の 関数が 無い');
  if (!lf(onSql).includes(`'${HYOU}'`)) throw new Error(FILE_ON + ' の 一覧に 表が 無い');
  const zen = g[0][0].replace(/;?$/, ';');
  return {
    atarashii,
    mae,
    onSrc: on[1],
    okuru: zen + '\n' + HIKIGANE,
    modosu: zen.replace(atarashii, () => mae),
  };
}

// 倉庫の今（1行）
export const YOMU = `select
  (select json_agg(json_build_object('src', p.prosrc, 'acl', p.proacl::text, 'definer', p.prosecdef, 'cfg', array_to_string(p.proconfig, ','))) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'dk_kyuryo_get') as get,
  (select json_agg(p.prosrc) from pg_proc p where p.pronamespace = 'daikome'::regnamespace and p.proname = 'dk_kaisha_on_dake') as on_src,
  (select json_agg(c.relname order by c.relname) from pg_trigger g join pg_class c on c.oid = g.tgrelid where c.relnamespace = 'daikome'::regnamespace and g.tgname = 'dk_kaisha_on_dake' and g.tgenabled = 'O') as hikigane,
  (select count(*)::int from pg_class c where c.relnamespace = 'daikome'::regnamespace and c.relname = '${HYOU}' and c.relrowsecurity) as hyou,
  (select count(*)::int from pg_policies where schemaname = 'daikome' and tablename = '${HYOU}') as kimari,
  (select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = '${HYOU}' and c.relkind = 'v' and c.reloptions @> array['security_invoker=true']) as mado`;

// 当てる前に違っている所（空＝当ててよい）
export function maeChigai(y, k) {
  const d = [];
  if (y.hyou !== 1 || y.kimari !== 4 || y.mado !== 1) d.push('先に当てる表・決まり・窓');
  if (!y.get || y.get.length !== 1) d.push('関数 dk_kyuryo_get が 1つで ない');
  else if (![k.mae, k.atarashii].includes(lf(y.get[0].src)))
    d.push('関数の 今の 中身が 紙の 前の 物と 違う');
  if (!y.on_src || y.on_src.length !== 1 || lf(y.on_src[0]) !== k.onSrc)
    d.push('引き金の 関数が 紙と 違う');
  return d;
}
// 当てた後に違っている所（空＝OK）
export function atoChigai(mae, ato, k, modosu) {
  const d = [];
  const a = (ato.get || [])[0] || {};
  const m = (mae.get || [])[0] || {};
  if ((ato.get || []).length !== 1 || lf(a.src) !== (modosu ? k.mae : k.atarashii))
    d.push('関数の 中身');
  if (a.acl !== m.acl || a.definer !== m.definer || a.cfg !== m.cfg) d.push('関数の 権限');
  const aru = mae.hikigane || [];
  const hosii = modosu ? aru : [...new Set([...aru, HYOU])].sort();
  if (JSON.stringify([...(ato.hikigane || [])].sort()) !== JSON.stringify([...hosii].sort()))
    d.push('引き金の 付いた 表');
  return d;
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
const dasu = (kotoba, y, k) =>
  console.log(
    `  ${kotoba} 表 ${y.hyou}・決まり ${y.kimari}/4・窓 ${y.mado}・関数 ${
      !y.get ? '無い' : lf(y.get[0].src) === k.atarashii ? '新しい' : '前か 別の 物'
    }・引き金 ${(y.hikigane || []).length}表（この表 ${(y.hikigane || []).includes(HYOU) ? '在る' : '無い'}）`
  );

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
  const yomuKami = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const k = kumitate(yomuKami(FILE_GET), yomuKami(FILE_ON));
  console.log('向き先: ' + (ref === HONBAN_REF ? '★本番★' : 'テスト') + ' ' + ref);
  const mae = await yomu(ref, t.token);
  dasu('前', mae, k);
  const d0 = maeChigai(mae, k);
  if (d0.length) {
    console.error('NG: ' + d0.join('・') + '（1文字も 当てていない）');
    process.exitCode = 6;
    return;
  }
  if (!ateru && !modosu) {
    console.log('見るだけ（当てるには --ateru・戻すには --modosu）');
    return;
  }
  const r = await runSql(
    ref,
    t.token,
    "begin;\nset local lock_timeout = '5s';\n" + (ateru ? k.okuru : k.modosu) + '\ncommit;'
  );
  if (!r.ok) {
    console.error('NG: 倉庫が 断った ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 300));
    process.exitCode = 4;
    return;
  }
  const ato = await yomu(ref, t.token);
  dasu('後', ato, k);
  const d = atoChigai(mae, ato, k, modosu);
  console.log('KAKUNIN: ' + (d.length ? '★NG★ ' + d.join('・') : 'OK'));
  if (d.length) process.exitCode = 5;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
}
