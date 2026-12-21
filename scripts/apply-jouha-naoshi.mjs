// ============================================================
// scripts/apply-jouha-naoshi.mjs
// ★事務所の 乗車の 履歴の 直し（表 dk_jouha_naoshi・窓・関数 dk_jouha_naosu・引き金）を 当てる 専用の 道具★ 2026-12-21 JOUHA
//
//   紙＝C:/Users/zeroa/reports/daikome_jimusho_jouha_rireki_v3.md・_v4.md。SQL＝supabase/apply-jouha-naoshi.sql（1つの 取引）
//   ★なぜ 専用の 道具か★（apply-meisai-naosu.mjs と 同じ 訳）
//     SQL の 門（sql-guard.mjs）は 関数・引き金を 作る SQL を 通さない。門は 緩めず、この 1枚だけを 字で 縛って 当てる。
//   ★守り★
//     ・ファイルの 文を 全部 数え、★決まった 形の 文だけ★（下の BUN・1つずつ 1回）で 出来ている 時だけ 当てる
//       （drop は 決まりと 引き金の 作り直しの「if exists」2つだけ・truncate は 無し・表は daikome.dk_jouha_naoshi だけ）
//     ・関数の 塊（$fn$）は security definer・search_path ''・中に delete・drop・truncate・alter・grant・revoke・create・
//       execute・copy・call が 無い。insert の 先は daikome.dk_jouha_naoshi だけ・update の 先は
//       daikome.dk_trips・daikome.dk_shifts・daikome.dk_shift_edits だけ。書く 列は KAKU_RETSU だけ（距離・件数は 書かない）
//     ・在って ほしい 字（K.ARU）・在って ほしくない 字（K.NAI）を 当てる 前の 字と 倉庫に 入った 関数の 字の 両方で 数える
//     ・向き先は js/dk-config.js・判じは scripts/honban-tome.mjs（白名簿・本番は --honban の 時だけ）・鍵は db-token.mjs
//     ・当てた 後 ★倉庫から 読み戻して★ 数える（RLS・窓の invoker・窓の 列・決まり・呼べる 人（proacl を 実測）・
//       definer と search_path・authenticated は 書けない・service_role は 消せる・引き金 4本＝止めた 会社 1＋直しの 履歴 3）
//     ・2回 流しても 落ちない（if not exists・if exists・or replace）
//   ★道具の 順★ この 道具 → scripts/apply-naoshi-rireki.mjs
//     （あちらの 名簿に dk_jouha_naoshi を 足した＝表が 無い 倉庫で 流すと 取引ごと 落ちる・読み戻しは 仕掛け 66本を 数える）
//     ★出す 順★ この 道具で テスト・本番に 当て、本番で KAKUNIN: OK を 見てから 受け口（dk-sync-jobs）を 配る
//
//   使い方:
//     node scripts/apply-jouha-naoshi.mjs                  … 見るだけ（字の 確かめ＋倉庫の 今を 読む）
//     node scripts/apply-jouha-naoshi.mjs --ateru          … テスト線で 当てる
//     node scripts/apply-jouha-naoshi.mjs --ateru --honban … 本番で 当てる（本番の 手元で・許しの 後）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kazoeru } from './apply-yaku-namae.mjs';
import { shikake } from './apply-naoshi-rireki.mjs';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const FILE = 'supabase/apply-jouha-naoshi.sql';
export const HYOU = 'daikome.dk_jouha_naoshi';
export const K = {
  na: 'dk_jouha_naosu',
  sig: 'dk_jouha_naosu(uuid,integer,integer,integer)',
  atama:
    'create or replace function public.dk_jouha_naosu(p_shift_id uuid, p_seq integer, p_amount integer, p_hikae integer)',
  ARU: [
    ['v_uid uuid := auth.uid()', '呼んだ 人'],
    ['c.owner_id = v_uid', '持ち主の 会社だけ（not_yours）'],
    ['for no key update', '業務の 行に 鍵'],
    ["v_t.payment_type not in ('cash', 'denshi')", '現金・電子決済だけ（invoice）'],
    ['v_t.started_at is null', '始めの 時刻が 無い 乗車は 断る（no_key）'],
    ['v_sh.fare_total_yen is null', '合計が 無い 勤務は 断る（no_total）'],
    ['v_t.fare_yen is distinct from p_hikae', '別の 画面で 直されていたら 書かない（chigau）'],
    ['p_amount < 0', 'マイナスの 額は 断る'],
    ['v_r.amount = v_t.fare_yen', '効いている 行だけ meter_yen を 残す（_v4 止め1）'],
    ['v_meter := v_t.fare_yen', '効いていない・無い 行の meter_yen は 今の 額'],
    ["'Asia/Tokyo'", '車×日は 日本時間の 日'],
  ],
  NAI: [
    ['distance', '距離を 触らない'],
    ['trip_count', '件数を 触らない'],
    ['seikyu_yen', '請求書の 手打ちは 触らない'],
    ['daikou.meisai', '明細は 触らない（請求書の 乗車は dk_meisai_naosu）'],
  ],
};
export const KENGEN = [
  'revoke all on function public.dk_jouha_naosu(uuid, integer, integer, integer) from public, anon;',
  'grant execute on function public.dk_jouha_naosu(uuid, integer, integer, integer) to authenticated;',
];
// 関数の 中で 書いて よい 表と 列
export const UPDATE_SAKI = ['daikome.dk_trips', 'daikome.dk_shifts', 'daikome.dk_shift_edits'];
export const INSERT_SAKI = ['daikome.dk_jouha_naoshi'];
export const KAKU_RETSU = [
  'fare_yen',
  'fare_total_yen',
  'denshi_meter_yen',
  'uriage_yen',
  'uriage_at',
  'trip_started_at',
  'amount',
  'meter_yen',
  'updated_at',
];

// set の 後ろの 列（括弧の 外の , で 区切る＝coalesce(a, 0) を 割らない）
function setNoRetsu(x) {
  const out = [];
  let d = 0;
  let cur = '';
  for (const ch of String(x)) {
    if (ch === '(') d++;
    if (ch === ')') d--;
    if (ch === ',' && d === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((p) => p.split('=')[0].trim().replace(/"/g, '').toLowerCase()).filter(Boolean);
}
// update … set … where の 列（apply-home-city-kansuu.mjs の kakuRetsu と 同じ 拾い方・括弧の 中の , は 割らない）
export function kakuRetsu(naka) {
  const out = [];
  const re = /\bupdate\b[\s\S]*?\bset\b([\s\S]*?)\bwhere\b/gi;
  let m;
  while ((m = re.exec(String(naka)))) out.push(...setNoRetsu(m[1]));
  return out;
}

// 注釈と 文字列を 落とす（文字列は '' に）
export function hagasu(x) {
  return String(x)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");
}
const hitotsu = (x) => x.replace(/\s+/g, ' ').trim();

// ファイルの 文の 決まった 形（空白を 1つに 揃え 注釈と 文字列を 落とした 後で 比べる・それぞれ ちょうど 1回）
export function bunNoKata() {
  const e = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const kata = [
    /^create table if not exists daikome\.dk_jouha_naoshi \( company_id uuid not null references daikome\.dk_companies\(company_id\) on delete cascade, device_id text not null, shift_started_at timestamptz not null, seq integer not null, trip_started_at timestamptz not null, amount integer not null check \(amount >= 0\), meter_yen integer not null, updated_at timestamptz not null default now\(\), primary key \(company_id, device_id, shift_started_at, seq\) \)$/,
    /^alter table daikome\.dk_jouha_naoshi enable row level security$/,
    /^revoke all on daikome\.dk_jouha_naoshi from public, anon, authenticated$/,
    /^grant select on daikome\.dk_jouha_naoshi to authenticated$/,
    /^grant select, insert, update, delete on daikome\.dk_jouha_naoshi to service_role$/,
    /^drop policy if exists dk_jouha_naoshi_owner_sel on daikome\.dk_jouha_naoshi$/,
    /^create policy dk_jouha_naoshi_owner_sel on daikome\.dk_jouha_naoshi for select to authenticated using \(company_id in \(select c\.company_id from daikome\.dk_companies c where c\.owner_id = auth\.uid\(\)\)\)$/,
    /^create or replace view public\.dk_jouha_naoshi as SELECT company_id, device_id, shift_started_at, seq, trip_started_at, amount, meter_yen, updated_at FROM daikome\.dk_jouha_naoshi$/,
    /^alter view public\.dk_jouha_naoshi set \(security_invoker = true\)$/,
    /^revoke all on public\.dk_jouha_naoshi from public, anon, authenticated$/,
    /^grant select on public\.dk_jouha_naoshi to authenticated$/,
    /^grant select, delete on public\.dk_jouha_naoshi to service_role$/,
    /^drop trigger if exists dk_kaisha_on_dake on daikome\.dk_jouha_naoshi$/,
    /^create trigger dk_kaisha_on_dake before insert or update or delete on daikome\.dk_jouha_naoshi for each row execute function daikome\.dk_kaisha_on_dake\(\)$/,
    /^__KANSU__$/,
    ...KENGEN.map((k) => new RegExp('^' + e(k.replace(/;$/, '')) + '$')),
    ...shikake()
      .filter((x) => x.includes(' on ' + HYOU + ' '))
      .map((x) => new RegExp('^' + e(x.replace(/;$/, '')) + '$')),
    /^notify pgrst, ''$/,
  ];
  return kata;
}

// ★当てる 前の 確かめ★ 通れば 関数の 塊を 返す・外れたら 投げる（1文字も 当てない）
export function shiraberu(sql) {
  const s = String(sql).replace(/\r\n/g, '\n');
  const a0 = s.indexOf(K.atama + '\n');
  if (a0 < 0) throw new Error(K.na + ' の 塊が 見つからない');
  if (s.indexOf(K.atama + '\n', a0 + 1) >= 0) throw new Error(K.na + ' の 塊が 2つ 在る');
  if ((s.match(/\$fn\$/g) || []).length !== 2) throw new Error('$fn$ が 2つで ない（関数は 1本だけ）');
  const owari = s.indexOf('\n$fn$;', a0);
  if (owari < 0) throw new Error(K.na + ' の 終わりが 見つからない');
  const block = s.slice(a0, owari + '\n$fn$;'.length);
  const a = block.indexOf('$fn$');
  const b = block.lastIndexOf('$fn$');
  if ((block.slice(a + 4, b).match(/\$\w*\$/g) || []).length) throw new Error('囲いの 中に 別の $…$ が 在る');
  // 関数の 頭
  const atama = hagasu(block.slice(0, a));
  if (!/\bsecurity\s+definer\b/i.test(atama)) throw new Error('security definer が 無い');
  if (/\bsecurity\s+invoker\b/i.test(atama)) throw new Error('security invoker が 在る');
  if (!atama.split('\n').some((l) => l.trim() === "set search_path = ''"))
    throw new Error("search_path を '' に 固定していない");
  // 関数の 中身
  // 行の 鍵（for update・for no key update・for update of e）は 書きで ない＝数える 前に 外す
  const naka = hagasu(block.slice(a + 4, b)).replace(/\bfor\s+(?:no\s+key\s+)?update(?:\s+of\s+\w+)?/gi, ' ');
  const ng = naka.match(/\b(delete|drop|truncate|alter|grant|revoke|create|execute|copy|call|dblink\w*|set_config)\b/i);
  if (ng) throw new Error(K.na + ' に ' + ng[0] + ' が 在る');
  const namae = (x, head) =>
    x
      .replace(head, '')
      .replace(/["\s]/g, '')
      .toLowerCase();
  const ins = naka.match(/\binsert\s+into\s+(?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?/gi) || [];
  for (const i of ins) {
    const t = namae(i, /^insert\s+into\s+/i);
    if (!INSERT_SAKI.includes(t)) throw new Error(K.na + ' が ' + t + ' へ 入れる');
  }
  const ups = naka.match(/\bupdate\s+(?:only\s+)?(?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?/gi) || [];
  for (const u of ups) {
    if (/^update\s+set$/i.test(u.trim())) continue; // on conflict … do update set
    const t = namae(u, /^update\s+(?:only\s+)?/i);
    if (!UPDATE_SAKI.includes(t)) throw new Error(K.na + ' が ' + t + ' を 書き換える');
  }
  // 書く 列（update … set … where と on conflict の do update set … ;）
  const oc = naka.match(/\bdo\s+update\s+set\b([\s\S]*?);/i);
  const retsu = kakuRetsu(naka.replace(/\bdo\s+update\s+set\b[\s\S]*?;/i, ';'));
  if (oc) retsu.push(...setNoRetsu(oc[1]));
  const soto = retsu.filter((c) => !KAKU_RETSU.includes(c));
  if (!retsu.length || soto.length) throw new Error('書く 列が 決まりの 外: ' + soto.join(','));
  // ファイルの 文（関数の 塊は 1つの 印に 替えて 数える）
  const bun = hagasu(s.slice(0, a0) + '__KANSU__;' + s.slice(a0 + block.length))
    .split(';')
    .map(hitotsu)
    .filter(Boolean);
  if (bun[0] !== 'begin') throw new Error('begin; で 始まらない');
  if (bun[bun.length - 1] !== 'commit') throw new Error('commit; で 終わらない');
  const naka2 = bun.slice(1, -1);
  const kata = bunNoKata();
  const tsukatta = kata.map(() => 0);
  for (const x of naka2) {
    const i = kata.findIndex((re) => re.test(x));
    if (i < 0) throw new Error('決まりの 外の 文: ' + x.slice(0, 80));
    tsukatta[i]++;
  }
  const ikko = tsukatta.findIndex((n) => n !== 1);
  if (ikko >= 0) throw new Error('決まりの 文が ' + tsukatta[ikko] + '回（1回の 筈）: ' + kata[ikko]);
  // 在って ほしい 字・ほしくない 字（当てる 前の 塊で）
  const kz = kazoeru(block, K);
  if (!kz.ok)
    throw new Error(
      '在って ほしい 字・ほしくない 字が 合わない: ' +
        kz.aru.filter((x) => !x.ok).map((x) => x.x).concat(kz.nai.filter((x) => !x.ok).map((x) => '無い筈 ' + x.x)).join(' / ')
    );
  return block;
}

const fq = `to_regprocedure('public.${K.sig}')`;
const kg = (who) => `(select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       where p.oid = ${fq} and a.privilege_type = 'EXECUTE' and a.grantee = ${who}) > 0`;
export const YOMIMODOSHI = `select
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'daikome' and c.relname = 'dk_jouha_naoshi') as rls,
  (select 'security_invoker=true' = any(coalesce(c.reloptions, '{}')) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'dk_jouha_naoshi') as invoker,
  (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'dk_jouha_naoshi'
     and column_name in ('company_id','device_id','shift_started_at','seq','trip_started_at','amount','meter_yen','updated_at')) as mado_retsu,
  (select coalesce(json_agg(json_build_object('na', policyname, 'cmd', cmd) order by policyname), '[]')
     from pg_policies where schemaname = 'daikome' and tablename = 'dk_jouha_naoshi') as kimari,
  ${kg("(select oid from pg_roles where rolname = 'anon')")} as anon,
  ${kg('0')} as pub,
  ${kg("(select oid from pg_roles where rolname = 'authenticated')")} as auth,
  (select p.prosecdef from pg_proc p where p.oid = ${fq}) as definer,
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = ${fq}) as config,
  pg_get_functiondef(${fq}) as d,
  (has_table_privilege('authenticated', 'daikome.dk_jouha_naoshi', 'insert')
    or has_table_privilege('authenticated', 'daikome.dk_jouha_naoshi', 'update')
    or has_table_privilege('authenticated', 'daikome.dk_jouha_naoshi', 'delete')) as auth_kaku,
  has_table_privilege('service_role', 'public.dk_jouha_naoshi', 'delete') as srv_kesu,
  (select count(*)::int from pg_trigger g where g.tgrelid = to_regclass('daikome.dk_jouha_naoshi') and not g.tgisinternal
     and g.tgname = 'dk_kaisha_on_dake' and g.tgfoid = to_regprocedure('daikome.dk_kaisha_on_dake()')) as kaisha,
  (select coalesce(json_agg(g.tgname order by g.tgname), '[]') from pg_trigger g
     where g.tgrelid = to_regclass('daikome.dk_jouha_naoshi') and not g.tgisinternal
       and g.tgname like 'dk\\_naoshi\\_%' and g.tgfoid = to_regprocedure('daikome.dk_naoshi_kiroku()')) as naoshi,
  (select count(*)::int from pg_trigger g where g.tgrelid = to_regclass('daikome.dk_jouha_naoshi') and not g.tgisinternal) as hikigane_zen,
  (select count(*)::int from daikome.dk_jouha_naoshi where to_regclass('daikome.dk_jouha_naoshi') is not null) as gyou`;

// 読み戻しの 判じ（ng の 字の 配列・空＝OK）
export function hanjiru(r) {
  const x = r || {};
  const ng = [];
  if (x.rls !== true) ng.push('表に RLS が 入っていない');
  if (x.invoker !== true) ng.push('窓が security_invoker で ない');
  if (Number(x.mado_retsu) !== 8) ng.push('窓の 列が ' + x.mado_retsu + '本（8本の 筈）');
  const k = Array.isArray(x.kimari) ? x.kimari : [];
  if (k.length !== 1 || k[0].cmd !== 'SELECT' || k[0].na !== 'dk_jouha_naoshi_owner_sel')
    ng.push('決まりが 持ち主の select 1本で ない');
  if (x.anon !== false) ng.push('anon が 関数を 呼べる（proacl）');
  if (x.pub !== false) ng.push('PUBLIC が 関数を 呼べる（proacl）');
  if (x.auth !== true) ng.push('authenticated が 関数を 呼べない');
  if (x.definer !== true) ng.push('関数が security definer で ない');
  if (!/search_path=""/.test(String(x.config || ''))) ng.push("関数の search_path が '' で ない");
  if (x.auth_kaku !== false) ng.push('authenticated が 表に 書ける');
  if (x.srv_kesu !== true) ng.push('service_role が 窓から 消せない（受け口の R3 が 転ぶ）');
  if (Number(x.kaisha) !== 1) ng.push('止めた 会社の 引き金が ' + x.kaisha + '本');
  const nao = (Array.isArray(x.naoshi) ? x.naoshi : []).slice().sort();
  const mei = ['dk_naoshi_dk_jouha_naoshi_d', 'dk_naoshi_dk_jouha_naoshi_i', 'dk_naoshi_dk_jouha_naoshi_u'];
  if (JSON.stringify(nao) !== JSON.stringify(mei)) ng.push('直しの 履歴の 仕掛けが 3本で ない: ' + nao.join(','));
  if (Number(x.hikigane_zen) !== 4) ng.push('表の 引き金が ' + x.hikigane_zen + '本（4本の 筈）');
  const kz = kazoeru(x.d, K);
  if (!kz.ok) ng.push('倉庫に 入った 関数の 字が 決まりと 違う');
  return ng;
}

function readProjectRef() {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8');
  const m = src.match(/https:\/\/([a-z0-9]{20})\.supabase\.co/);
  if (!m) throw new Error('js/dk-config.js から向き先を読めなかった');
  return m[1];
}

async function runSql(ref, token, query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'daikome-apply-jouha-naoshi',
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

function dasu(kotoba, r) {
  const x = r || {};
  console.log(
    '  ' +
      kotoba +
      ' RLS=' + x.rls +
      ' invoker=' + x.invoker +
      ' 窓の列=' + x.mado_retsu +
      ' 決まり=' + JSON.stringify(x.kimari) +
      ' 呼べる人: anon=' + x.anon + ' PUBLIC=' + x.pub + ' authenticated=' + x.auth +
      ' definer=' + x.definer + ' config=' + x.config +
      ' authが書ける=' + x.auth_kaku + ' srvが消せる=' + x.srv_kesu +
      ' 引き金: 止めた会社=' + x.kaisha + ' 直しの履歴=' + JSON.stringify(x.naoshi) + ' 全部=' + x.hikigane_zen +
      ' 行=' + x.gyou
  );
}

async function main() {
  const args = process.argv.slice(2);
  const ateru = args.includes('--ateru');
  // ★字の 確かめは 鍵より 先★（鍵が 無くても 形の 誤りは 分かる）
  const sql = fs.readFileSync(path.join(ROOT, FILE), 'utf8');
  shiraberu(sql);
  console.log('字の 確かめ: OK（' + FILE + '）');
  const t = readToken();
  if (!t) {
    console.error('NG: 鍵が無い（探した所: ' + whereWeLooked().join(' / ') + '）');
    process.exit(2);
  }
  const ref = readProjectRef();
  const tome = honbanNoTome(ref, args, !ateru);
  if (tome) {
    console.error(tome);
    process.exit(3);
  }
  console.log('向き先: ' + (ref === HONBAN_REF ? '★本番★' : 'テスト') + ' ' + ref + ' ／ 鍵: ' + t.from);
  const mae = await runSql(ref, t.token, YOMIMODOSHI);
  if (mae.ok) dasu('前', mae.body[0]);
  else console.log('  前: 読めない ' + mae.status);
  if (!ateru) {
    console.log('\n見るだけ（当てるには --ateru）');
    return;
  }
  // ★ファイル 1枚＝1つの 取引（begin … commit）★ 半分だけ 出来た 間を 作らない
  const r = await runSql(ref, t.token, sql.replace(/\r\n/g, '\n'));
  if (!r.ok) {
    console.error(
      'NG: 当てられなかった（1つの 取引なので 何も 変わっていない筈） ' +
        r.status +
        ' ' +
        JSON.stringify(r.body).slice(0, 400)
    );
    process.exit(4);
  }
  const ato = await runSql(ref, t.token, YOMIMODOSHI);
  if (!ato.ok) {
    console.error('NG: 読み戻せなかった ' + ato.status);
    process.exit(5);
  }
  dasu('後', ato.body[0]);
  const ng = hanjiru(ato.body[0]);
  ng.forEach((x) => console.log('  ★' + x));
  console.log('\nKAKUNIN: ' + (ng.length ? '★NG★' : 'OK'));
  if (ng.length) process.exit(6);
  console.log('次: node scripts/apply-naoshi-rireki.mjs' + (ref === HONBAN_REF ? ' --ateru --honban' : ' --ateru') + '（仕掛け 66本の 読み戻し）');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exit(1);
  });
}
