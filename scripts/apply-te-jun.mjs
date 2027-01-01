#!/usr/bin/env node
// scripts/apply-te-jun.mjs
//
// ★M1c-a 手の 額と 乗車の「どちらが 後か」の 記録を 当てる★ 2027-01-02
//
//   SQL＝supabase/apply-te-jun.sql・戻す＝supabase/modosu-te-jun.sql
//   ★なぜ 専用の 道具か★ SQL の 門（sql-guard.mjs）は create function・create trigger を 通さない（apply-seikyu-uchi.mjs と 同じ 訳）
//   ★紙は 丸ごと 指紋で 留める★ 表・関数・引き金・窓・初めの 1回 が 1枚に 在る ので、1文字でも 違えば 送らない
//     （紙を 直したら 倉庫の 試し te-jun.rollback.sql を 通してから 下の SHA を 直す）
//
//   使い方：
//     node scripts/apply-te-jun.mjs            … 見るだけ
//     node scripts/apply-te-jun.mjs --ateru    … テスト線で 当てる
//     node scripts/apply-te-jun.mjs --modosu   … テスト線で 戻す（★先に 画面を 戻して から★）
//     戻した 後の 当て直しは --jun-mita も 付ける（外して いた 間に 打った 額は 事が 前の まま＝dk_te_jun を 見て 決めて から）
//   本番は 司さんの OK と honban-tome.mjs の 決まり通り
//
//   終わり値：0 良い／1 紙か 引数／2 鍵が 無い／3 本番の 止め／4 倉庫の 誤り／5 当てた 後が 紙と 違う／6 先に 要る 物が 無い
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'supabase/apply-te-jun.sql';
export const FILE_MODOSU = 'supabase/modosu-te-jun.sql';
export const FILE_MUSUBU = 'supabase/apply-te-gyou-musubu.sql';
export const SHA = '44dd6964ac3ef33b13f0b33882e2bc0e76dec07edb873daf8e1d5ca7ad078387';
export const SHA_MODOSU = '001799b2f5b1a467d18776ff5762b394ca85cda31bd511eabf185968efa6fc50';

export const RETSU_MAE =
  'company_id,work_date,device_id,sales_yen,hours,toll_yen,bridge_yen,other_yen,trip_count,note,updated_at,expenses,denshi_yen,actual_total_m,total_distance_m,seikyu_yen';
export const RETSU_ATO =
  RETSU_MAE + ',denshi_at,seikyu_at,denshi_jun,seikyu_jun,denshi_ato,seikyu_ato';
// 倉庫が 返す 引き金の 字（pg_get_triggerdef）
export const HIKIGANE = {
  dk_te_jun_edits:
    'CREATE TRIGGER dk_te_jun_edits AFTER INSERT OR UPDATE OF denshi_uchi_yen, seikyu_yen ON daikome.dk_shift_edits FOR EACH ROW EXECUTE FUNCTION daikome.dk_te_jun_edits()',
  dk_te_jun_manual:
    'CREATE TRIGGER dk_te_jun_manual AFTER INSERT OR UPDATE ON daikome.dk_manual_days FOR EACH ROW EXECUTE FUNCTION daikome.dk_te_jun_manual()',
  dk_te_jun_meisai:
    'CREATE TRIGGER dk_te_jun_meisai AFTER INSERT OR DELETE OR UPDATE ON daikou.meisai FOR EACH ROW EXECUTE FUNCTION daikome.dk_te_jun_meisai()',
  dk_te_jun_shifts:
    'CREATE TRIGGER dk_te_jun_shifts AFTER INSERT OR UPDATE OF trip_count ON daikome.dk_shifts FOR EACH ROW WHEN ((new.trip_count = 0)) EXECUTE FUNCTION daikome.dk_te_jun_shifts()',
  dk_te_jun_trips_i:
    'CREATE TRIGGER dk_te_jun_trips_i AFTER INSERT ON daikome.dk_trips REFERENCING NEW TABLE AS ato FOR EACH STATEMENT EXECUTE FUNCTION daikome.dk_te_jun_trips()',
  dk_te_jun_trips_u:
    'CREATE TRIGGER dk_te_jun_trips_u AFTER UPDATE ON daikome.dk_trips REFERENCING NEW TABLE AS ato FOR EACH STATEMENT EXECUTE FUNCTION daikome.dk_te_jun_trips()',
};

const lf = (s) => String(s).replace(/\r\n/g, '\n');
export const shimon = (s) => createHash('sha256').update(lf(s)).digest('hex');
function tomeru(sql, sha, file) {
  if (shimon(sql) !== sha) throw new Error(file + ' が 留めた 紙と 違う（1文字も 当てていない）');
  return lf(sql);
}
// 紙 → 送る 字と、関数ごとの 中身。留めた 紙と 違えば 投げる
export function kumitate(sql) {
  const okuru = tomeru(sql, SHA, FILE);
  const kansuu = {};
  for (const m of okuru.matchAll(
    /create or replace function daikome\.(\w+)\([^;]*? as \$fn\$([\s\S]*?)\$fn\$;/g
  ))
    kansuu[m[1]] = m[2];
  return { kansuu, okuru };
}
export const kumitateModosu = (sql) => tomeru(sql, SHA_MODOSU, FILE_MODOSU);
// 先に 要る 結ぶ 関数（M1 の 3b）の 中身
export function musubuNaka(sql) {
  const m = lf(sql).match(/as \$(\w*)\$([\s\S]*?)\$\1\$/);
  if (!m) throw new Error(FILE_MUSUBU + ' から 関数の 中身を 読めなかった');
  return m[2];
}

// 倉庫の 今（1行）。当てる 前の 倉庫でも 読める
export const YOMU = `select
  (select p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'daikome' and p.proname = 'dk_te_gyou_shift') as musubu,
  (select coalesce(json_agg(json_build_object('na', p.proname, 'src', p.prosrc, 'definer', p.prosecdef, 'cfg', array_to_string(p.proconfig, ','),
      'hoka', exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee <> p.proowner)) order by p.proname), '[]'::json)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'daikome' and (p.proname like 'dk\\_te\\_jun\\_%' or p.proname in ('dk_te_gaku', 'dk_te_make', 'dk_te_ochi', 'dk_te_gaku_toki', 'dk_te_trips_kurabe', 'dk_te_ochi_shift', 'dk_te_kikime', 'dk_te_meisai_kurabe', 'dk_te_ochi_meisai'))) as kansuu,
  (select coalesce(json_agg(json_build_object('na', t.tgname, 'def', pg_get_triggerdef(t.oid), 'on', t.tgenabled) order by t.tgname), '[]'::json)
     from pg_trigger t where not t.tgisinternal and t.tgname like 'dk\\_te\\_jun\\_%') as hikigane,
  (select string_agg(a.attname, ',' order by a.attnum) from pg_attribute a
    where a.attrelid = 'public.dk_manual_days'::regclass and a.attnum > 0 and not a.attisdropped) as retsu,
  (select array_to_string(c.reloptions, ',') from pg_class c where c.oid = 'public.dk_manual_days'::regclass) as invoker,
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'daikome' and c.relname in ('dk_te_jun', 'dk_trips_mae') and c.relkind = 'r' and c.relrowsecurity) as hyou,
  (select count(*) || '行・' || coalesce(sum(m.sales_yen), 0) || '円・電子 ' || coalesce(sum(m.denshi_yen), 0) || '円・請求 ' || coalesce(sum(m.seikyu_yen), 0) || '円' from daikome.dk_manual_days m) as gaku`;
// 表が 在る 時だけ 読む（無い 倉庫で 読むと 誤りに なる）
export const YOMU_JUN = `select (select count(*)::int from daikome.dk_te_jun) as jun,
  (select count(*)::int from daikome.dk_trips) as trips,
  (select count(*)::int from daikome.dk_trips t join daikome.dk_trips_mae h
     on h.shift_id = t.shift_id and h.started_at = t.started_at
    and h.payment_type is not distinct from t.payment_type and h.fare_yen is not distinct from t.fare_yen) as hikae,
  (select count(*)::int from daikome.dk_manual_days m cross join unnest(array['denshi', 'seikyu']) k
    where coalesce(case k when 'denshi' then m.denshi_yen else m.seikyu_yen end, 0) <> 0
      and not exists (select 1 from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date
        and j.device_id = m.device_id and j.koumoku = k)) as nuke`;

// 倉庫が 紙と 違う 所。無ければ 空
export function chigai(y, kansuu) {
  const d = [];
  if (y.hyou !== 2) d.push(`表 ${y.hyou}/2`);
  for (const na of Object.keys(kansuu)) {
    const k = y.kansuu.filter((x) => x.na === na);
    if (k.length !== 1) d.push(`関数 ${na} が ${k.length}本`);
    else if (lf(k[0].src) !== kansuu[na]) d.push(`関数 ${na} の 中身`);
    else if (!k[0].definer || k[0].cfg !== 'search_path=""') d.push(`関数 ${na} の 権限の 向き`);
    else if (k[0].hoka) d.push(`関数 ${na} を 外から 呼べる`);
  }
  for (const na of Object.keys(HIKIGANE)) {
    const t = y.hikigane.filter((x) => x.na === na);
    if (t.length !== 1) d.push(`引き金 ${na} が ${t.length}本`);
    else if (t[0].def !== HIKIGANE[na] || t[0].on !== 'O') d.push(`引き金 ${na} の 形`);
  }
  if (y.retsu !== RETSU_ATO) d.push('窓の 列');
  if (y.invoker !== 'security_invoker=true') d.push('窓の security_invoker');
  return d;
}
export function chigaiModosu(y) {
  const d = [];
  if (y.hikigane.length) d.push(`引き金が ${y.hikigane.length}本 残って いる`);
  if (y.retsu !== RETSU_MAE) d.push('窓の 列');
  if (y.invoker !== 'security_invoker=true') d.push('窓の security_invoker');
  return d;
}
// 当てる 前に 足りない 物。無ければ 空
export function tarinai(y, musubu, jun, junMita) {
  const d = [];
  if (lf(y.musubu || '') !== musubu)
    d.push('手の行を 結ぶ 直し（apply-tebiki-mon.mjs --musubu --ateru）');
  if (jun > 0 && !y.hikigane.length && !junMita)
    d.push(`前に 当てた 時の 記録 ${jun}行を 見て 決める 事（決めたら --jun-mita）`);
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
      'User-Agent': 'daikome-apply-te-jun',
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
  const ichi = async (q) => {
    const r = await runSql(ref, token, q);
    if (!r.ok || !Array.isArray(r.body) || !r.body[0])
      throw new Error(
        '倉庫を 読めなかった ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 300)
      );
    return r.body[0];
  };
  const y = await ichi(YOMU);
  y.j = y.hyou === 2 ? await ichi(YOMU_JUN) : null;
  return y;
}
function dasu(kotoba, y) {
  console.log(
    `  ${kotoba} 表 ${y.hyou}/2・関数 ${y.kansuu.length}/14・引き金 ${y.hikigane.length}/6・窓の 列 ${y.retsu.split(',').length}・手の日 ${y.gaku}` +
      (y.j ? `・記録 ${y.j.jun}行・乗車の 控え ${y.j.hikae}/${y.j.trips}・抜け ${y.j.nuke}` : '')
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
  const yomiFile = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const { kansuu, okuru } = kumitate(yomiFile(FILE));
  const keshi = kumitateModosu(yomiFile(FILE_MODOSU));
  const musubu = musubuNaka(yomiFile(FILE_MUSUBU));
  console.log(
    '向き先: ' + (ref === HONBAN_REF ? '★本番★' : 'テスト') + ' ' + ref + ' ／ 鍵: ' + t.from
  );
  const mae = await yomu(ref, t.token);
  dasu('前', mae);
  const ima = chigai(mae, kansuu);
  if (!ateru && !modosu) {
    console.log(
      ima.length ? '  まだ 当たって いない： ' + ima.join('・') : '  当たって いる（紙と 同じ）'
    );
    console.log('\n見るだけ（当てるには --ateru・戻すには --modosu）');
    return;
  }
  if (ateru && !ima.length) {
    console.log('\nKAKUNIN: OK（もう 当たって いる＝何も 送って いない）');
    return;
  }
  if (ateru) {
    const nai = tarinai(mae, musubu, mae.j ? mae.j.jun : 0, args.includes('--jun-mita'));
    if (nai.length) {
      console.error('NG: 先に 要る 物＝' + nai.join('・') + '（1文字も 当てていない）');
      process.exitCode = 6;
      return;
    }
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
  const d = ateru ? chigai(ato, kansuu) : chigaiModosu(ato);
  if (ateru && (!ato.j || ato.j.hikae !== ato.j.trips)) d.push('乗車の 控えが 足りない');
  if (ateru && (!ato.j || ato.j.nuke !== 0)) d.push('記録の 無い 手の 額が 在る');
  if (ato.gaku !== mae.gaku)
    d.push('行数か 額が 前と 違う（その 間に 誰かが 保存したか 編集の 記録で 見る）');
  console.log('\nKAKUNIN: ' + (d.length ? '★NG★ ' + d.join('・') : 'OK'));
  if (d.length) process.exitCode = 5;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  });
}
