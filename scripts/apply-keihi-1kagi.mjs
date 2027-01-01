// ============================================================
// scripts/apply-keihi-1kagi.mjs
// ★T2 足した 経費を 鍵 1つだけ 直す 関数 2つ（public.dk_keihi_kuruma・dk_keihi_kai）を 当てる・戻す★ 2027-01-02
//
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v3_T2.md
//   SQL＝supabase/apply-keihi-1kagi.sql・戻す＝supabase/modosu-keihi-1kagi.sql
//   ★なぜ 専用の 道具か★ SQL の 門（sql-guard.mjs）は create function を 通さない（apply-seikyu-uchi.mjs と 同じ 訳）
//   ★紙に 決まりの 外の 文が 1つでも 在れば 当てない★（kumitate）
//   ★関数は invoker★＝守りは 窓の security_invoker と 表の RLS。その どちらかが 欠けた 倉庫には 当てない（tarinai）
//   ★当てる 順★ これ → 画面。★戻す 順は 逆★ 呼ぶ 画面が 出て いる 間は 戻さない（画面が 出たかは 道具では 見えない）
//   ★当てた 後 倉庫の 関数の 字（紙と 1字も 違わない）・security・呼べる 人と、行数・経費の 中身を 読み戻して 比べる（KAKUNIN）★
//
//   使い方:
//     node scripts/apply-keihi-1kagi.mjs            … 見るだけ
//     node scripts/apply-keihi-1kagi.mjs --ateru    … テスト線で 当てる
//     node scripts/apply-keihi-1kagi.mjs --modosu   … テスト線で 戻す
//     （本番は 本番の 手元で・許しの 後に --honban を 足す）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'supabase/apply-keihi-1kagi.sql';
export const FILE_MODOSU = 'supabase/modosu-keihi-1kagi.sql';

// 当てる 関数（この 順）。hiki＝引数（create に 書く 字＝倉庫が 返す 字）・kata＝型だけ
export const KANSUU = [
  {
    na: 'dk_keihi_kuruma',
    hiki: 'p_company uuid, p_hi date, p_device text, p_kagi text, p_yen integer',
    kata: 'uuid, date, text, text, integer',
  },
  {
    na: 'dk_keihi_kai',
    hiki: 'p_company uuid, p_shift uuid, p_kagi text, p_yen integer',
    kata: 'uuid, uuid, text, integer',
  },
];
// 関数の 他に 在ってよい 文（この 順・この 字だけ）
export const BUN = KANSUU.flatMap((k) => [
  `revoke all on function public.${k.na}(${k.kata}) from public, anon, service_role;`,
  `grant execute on function public.${k.na}(${k.kata}) to authenticated;`,
]);
export const BUN_MODOSU = KANSUU.map((k) => `drop function if exists public.${k.na}(${k.kata});`);

const KANSUU_RE =
  /create or replace function public\.(\w+)\(([^)]*)\)\nreturns jsonb\nlanguage sql\nsecurity invoker\nset search_path = ''\nas \$fn\$([\s\S]*?)\$fn\$;/g;
const bunWake = (s) =>
  s
    .replace(/--.*$/gm, '')
    .split(';')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((x) => x + ';');
function onaji(a, b, doko) {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(doko + ' に 決まりの 外の 文が 在る（1文字も 当てていない）');
}

// 紙 → 送る 字と、関数の 中身（kansuu＝{ 名前: 字 }）。決まりと 違えば 投げる
export function kumitate(sql) {
  const s = String(sql).replace(/\r\n/g, '\n');
  const katachi = [];
  const kansuu = {};
  const ji = [];
  const nokori = s.replace(KANSUU_RE, (zen, na, hiki, x) => {
    katachi.push({ na, hiki });
    kansuu[na] = x;
    ji.push(zen);
    return '';
  });
  onaji(
    katachi,
    KANSUU.map(({ na, hiki }) => ({ na, hiki })),
    FILE
  );
  onaji(bunWake(nokori), BUN, FILE);
  return { kansuu, okuru: [...ji, ...BUN].join('\n') };
}
export function kumitateModosu(sql) {
  onaji(bunWake(String(sql).replace(/\r\n/g, '\n')), BUN_MODOSU, FILE_MODOSU);
  return BUN_MODOSU.join('\n');
}

// 倉庫の 今（1行）。yoberu＝持ち主（作った 人）の 他に 呼べる 人・gaku＝行数と 経費の 中身の 指紋
export const YOMU = `select
  (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name in ('dk_manual_days', 'dk_shift_edits') and column_name = 'expenses') as retsu,
  (select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and c.relname in ('dk_manual_days', 'dk_shift_edits', 'dk_shifts')
      and c.reloptions @> array['security_invoker=true']) as mado,
  (select count(*)::int from pg_class c where c.relnamespace = 'daikome'::regnamespace and c.relrowsecurity and c.relname in ('dk_manual_days', 'dk_shift_edits', 'dk_shifts')) as rls,
  (select coalesce(json_agg(json_build_object('na', p.proname, 'hiki', pg_get_function_identity_arguments(p.oid), 'kaeri', pg_get_function_result(p.oid), 'src', p.prosrc, 'definer', p.prosecdef, 'cfg', array_to_string(p.proconfig, ','),
      'yoberu', (select string_agg(case when a.grantee = 0 then 'public' else a.grantee::regrole::text end, ',' order by a.grantee)
                   from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner)) order by p.proname), '[]'::json)
     from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('dk_keihi_kuruma', 'dk_keihi_kai')) as kansuu,
  (select '手入力の 日 ' || count(*) || '行 ' || md5(coalesce(string_agg(expenses::text, '|' order by company_id, work_date, device_id), '')) from daikome.dk_manual_days)
    || '／回 ' || (select count(*) || '行 ' || md5(coalesce(string_agg(expenses::text, '|' order by shift_id), '')) from daikome.dk_shift_edits) as gaku`;

// 当てる 前に 在るべき 物。足りない 物の 字（空＝揃って いる）
export function tarinai(y) {
  const d = [];
  if (y.retsu !== 2) d.push('窓の expenses の 列');
  if (y.mado !== 3) d.push('窓の security_invoker');
  if (y.rls !== 3) d.push('表の 持ち主の 決まり（RLS）');
  return d;
}
// 当てた 後の 姿か。違う 所の 字を 並べて 返す（空＝合って いる）
export function chigai(y, kansuu) {
  if (y.kansuu.length !== KANSUU.length) return ['関数が ' + y.kansuu.length + '本'];
  const d = [];
  for (const k of KANSUU) {
    const f = y.kansuu.find((x) => x.na === k.na);
    if (!f) {
      d.push(k.na + ' が 無い');
      continue;
    }
    if (f.hiki !== k.hiki || f.kaeri !== 'jsonb') d.push(k.na + ' の 引数か 返りの 形が 違う');
    if (f.src !== kansuu[k.na]) d.push(k.na + ' の 字が 紙と 違う');
    if (f.definer !== false) d.push(k.na + ' が invoker で ない');
    if (f.cfg !== 'search_path=""') d.push(k.na + ' の search_path が 空で ない');
    if (f.yoberu !== 'authenticated')
      d.push(k.na + ' を 呼べる 人が authenticated だけで ない（' + f.yoberu + '）');
  }
  return d;
}

function readProjectRef() {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8');
  const m = src.match(/https:\/\/([a-z0-9]{20})\.supabase\.co/);
  if (!m) throw new Error('js/dk-config.js から 向き先を 読めなかった');
  return m[1];
}
async function runSql(ref, token, query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'daikome-apply-keihi-1kagi',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch (_) {
    body = text;
  }
  return { ok: res.ok, status: res.status, body };
}
async function yomu(ref, token) {
  const r = await runSql(ref, token, YOMU);
  if (!r.ok || !Array.isArray(r.body) || !r.body[0])
    throw new Error('倉庫を 読めなかった ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 300));
  return r.body[0];
}
function dasu(kotoba, y) {
  console.log(
    `  ${kotoba} 窓の expenses ${y.retsu}/2・権限を 引き継ぐ 窓 ${y.mado}/3・持ち主の 決まり ${y.rls}/3・関数 ${y.kansuu.length}/2・${y.gaku}`
  );
  for (const f of y.kansuu)
    console.log(
      `    ${f.na} security ${f.definer ? 'definer' : 'invoker'}・${f.cfg}・呼べる 人 ${f.yoberu}`
    );
}

// ★倉庫と 話した 後は process.exit を 使わない★（Windows の Node は 通信を 閉じる 途中だと 落ちて 終わり値 127）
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
  const { kansuu, okuru } = kumitate(fs.readFileSync(path.join(ROOT, FILE), 'utf8'));
  const keshi = kumitateModosu(fs.readFileSync(path.join(ROOT, FILE_MODOSU), 'utf8'));
  console.log(
    '向き先: ' + (ref === HONBAN_REF ? '★本番★' : 'テスト') + ' ' + ref + ' ／ 鍵: ' + t.from
  );
  const mae = await yomu(ref, t.token);
  dasu('前', mae);
  if (!ateru && !modosu) {
    const d = chigai(mae, kansuu);
    console.log(
      d.length ? '  まだ 当たって いない： ' + d.join('・') : '  当たって いる（紙と 同じ）'
    );
    console.log('\n見るだけ（当てるには --ateru・戻すには --modosu）');
    return;
  }
  const nai = tarinai(mae);
  if (ateru && nai.length) {
    console.error('NG: 先に 当てる 物が 無い＝' + nai.join('・') + '（1文字も 当てていない）');
    process.exitCode = 6;
    return;
  }
  const r = await runSql(ref, t.token, 'begin;\n' + (ateru ? okuru : keshi) + '\ncommit;');
  if (!r.ok) {
    console.error(
      'NG: 当てられなかった（1つの 取引なので 何も 変わっていない筈） ' +
        r.status +
        ' ' +
        JSON.stringify(r.body).slice(0, 300)
    );
    process.exitCode = 4;
    return;
  }
  const ato = await yomu(ref, t.token);
  dasu('後', ato);
  const d = ateru ? chigai(ato, kansuu) : ato.kansuu.length ? ['関数が 残って いる'] : [];
  if (ato.gaku !== mae.gaku)
    d.push('行数か 経費が 前と 違う（その 間に 誰かが 保存したか 編集の 記録で 見る）');
  console.log('\nKAKUNIN: ' + (d.length ? '★NG★ ' + d.join('・') : 'OK'));
  if (d.length) process.exitCode = 5;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
}
