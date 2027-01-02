// scripts/apply-te-jun.mjs
//
// ★手の 額と 乗車の「どちらが 後か」の 記録と、請求書（車×日に 1額）の 口を 当てる★ 2027-01-02（B10 の ①）
//
//   SQL＝supabase/apply-te-jun.sql → supabase/apply-seikyu-hi-kuchi.sql を ★1つの 取引で★・戻す＝supabase/modosu-te-jun.sql
//   ★手の行を 結ぶ 直し（apply-te-gyou-musubu.sql）は 先に 当てない★＝B10 の ④（apply-seikyu-hi-mado.sql）で（道具＝scripts/apply-seikyu-hi.mjs）
//   ★なぜ 専用の 道具か★ SQL の 門（sql-guard.mjs）は create function・create trigger を 通さない（apply-keihi-1kagi.mjs と 同じ 訳）
//   ★紙は 丸ごと 指紋で 留める★ 表・関数・引き金・窓・初めの 1回 が 1枚に 在る ので、1文字でも 違えば 送らない
//     （紙を 直したら 倉庫の 試し te-jun・seikyu-hi・seikyu-hi-hikkoshi を 通してから 下の SHA を 直す）
//
//   使い方：
//     node scripts/apply-te-jun.mjs            … 見るだけ
//     node scripts/apply-te-jun.mjs --ateru    … テスト線で 当てる
//     node scripts/apply-te-jun.mjs --modosu   … テスト線で 戻す（★先に 画面を 戻して から★）。置き換えた 口 4つも 前の 形に 戻し、戻った 事を 読み直して 確かめる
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
export const FILE_KUCHI = 'supabase/apply-seikyu-hi-kuchi.sql';
export const FILE_MODOSU = 'supabase/modosu-te-jun.sql';
export const FILE_MUSUBU = 'supabase/apply-te-gyou-musubu.sql';
export const SHA = '50d7f37b632d6f274c9af4a5ef4cb0703a8087290ed85fda87091ed89f9fa37c';
export const SHA_KUCHI = 'ccdcf4ce98b1b7abec14e3b39143018d54f0d2c3e252f22e7b28d8c5cdd9f175';
export const SHA_MODOSU = '347b6d2053fd9397361b81897593e0bf519df744d0efe3a074144f15d4469978';

export const RETSU_MAE =
  'company_id,work_date,device_id,sales_yen,hours,toll_yen,bridge_yen,other_yen,trip_count,note,updated_at,expenses,denshi_yen,actual_total_m,total_distance_m,seikyu_yen';
export const RETSU_ATO =
  RETSU_MAE +
  ',denshi_at,seikyu_at,denshi_jun,seikyu_jun,denshi_ato,seikyu_ato,seikyu_ban,seikyu_hi_yen';
// 倉庫が 返す 引き金の 字（pg_get_triggerdef）
export const HIKIGANE = {
  dk_te_jun_edits:
    'CREATE TRIGGER dk_te_jun_edits AFTER INSERT OR UPDATE OF denshi_uchi_yen, seikyu_yen ON daikome.dk_shift_edits FOR EACH ROW EXECUTE FUNCTION daikome.dk_te_jun_edits()',
  dk_te_jun_manual:
    'CREATE TRIGGER dk_te_jun_manual AFTER INSERT OR DELETE OR UPDATE ON daikome.dk_manual_days FOR EACH ROW EXECUTE FUNCTION daikome.dk_te_jun_manual()',
  dk_te_jun_meisai:
    'CREATE TRIGGER dk_te_jun_meisai AFTER INSERT OR DELETE OR UPDATE ON daikou.meisai FOR EACH ROW EXECUTE FUNCTION daikome.dk_te_jun_meisai()',
  dk_te_jun_shifts:
    'CREATE TRIGGER dk_te_jun_shifts AFTER INSERT OR UPDATE OF trip_count ON daikome.dk_shifts FOR EACH ROW WHEN ((new.trip_count = 0)) EXECUTE FUNCTION daikome.dk_te_jun_shifts()',
  dk_te_jun_trips_i:
    'CREATE TRIGGER dk_te_jun_trips_i AFTER INSERT ON daikome.dk_trips REFERENCING NEW TABLE AS ato FOR EACH STATEMENT EXECUTE FUNCTION daikome.dk_te_jun_trips()',
  dk_te_jun_trips_u:
    'CREATE TRIGGER dk_te_jun_trips_u AFTER UPDATE ON daikome.dk_trips REFERENCING NEW TABLE AS ato FOR EACH STATEMENT EXECUTE FUNCTION daikome.dk_te_jun_trips()',
};

export const lf = (s) => String(s).replace(/\r\n/g, '\n');
export const shimon = (s) => createHash('sha256').update(lf(s)).digest('hex');
export function tomeru(sql, sha, file) {
  if (shimon(sql) !== sha) throw new Error(file + ' が 留めた 紙と 違う（1文字も 当てていない）');
  return lf(sql);
}
// 紙 2枚 → 送る 字と、関数ごとの 中身（鍵＝schema.名前）。留めた 紙と 違えば 投げる
export function kumitate(sql, kuchi) {
  const okuru = tomeru(sql, SHA, FILE) + '\n' + tomeru(kuchi, SHA_KUCHI, FILE_KUCHI);
  return { kansuu: kansuuNaka(okuru), okuru };
}
// 紙の 中の 関数ごとの 中身（鍵＝schema.名前）
export function kansuuNaka(sql) {
  const kansuu = {};
  for (const m of lf(sql).matchAll(
    /create or replace function (\w+\.\w+)\([^;]*?\sas \$fn\$([\s\S]*?)\$fn\$;/g
  ))
    kansuu[m[1]] = m[2];
  return kansuu;
}
// 持ち主の ほかに 呼べる 人（書いて いない 関数＝誰も 呼べない）。★dk_seikyu_hi は ⑤ まで 閉じた まま★
//   前から 在る 4つの 口は 前の まま＝PUBLIC と anon が 呼べない 事だけを 見る
export const YOBERU = {
  'public.dk_ima': 'authenticated',
  'public.dk_seikyu_shirase': 'authenticated',
  'public.dk_seikyu_shirase_hi': 'service_role',
  'public.dk_te_gyou_hazusu': null,
  'public.dk_meisai_naosu': null,
  'public.dk_shift_hazusu': null,
  'daikome.dk_torikeshi_ireru': null,
};
export const kumitateModosu = (sql) => tomeru(sql, SHA_MODOSU, FILE_MODOSU);
// ★まだ 当たって いては いけない★ 結ぶ 関数（M1 の 3b・B10 の ④）の 中身
export function musubuNaka(sql) {
  const m = lf(sql).match(/as \$(\w*)\$([\s\S]*?)\$\1\$/);
  if (!m) throw new Error(FILE_MUSUBU + ' から 関数の 中身を 読めなかった');
  return m[2];
}

// 倉庫の 今（1行）。当てる 前の 倉庫でも 読める
export const YOMU = `select
  (select p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'daikome' and p.proname = 'dk_te_gyou_shift') as musubu,
  to_regprocedure('daikome.dk_tebiki_mon()') is not null as mon,
  (select coalesce(json_agg(json_build_object('na', n.nspname || '.' || p.proname, 'src', p.prosrc, 'definer', p.prosecdef, 'cfg', array_to_string(p.proconfig, ','),
      'yoberu', (select coalesce(string_agg(distinct coalesce(r.rolname, 'PUBLIC'), ',' order by coalesce(r.rolname, 'PUBLIC')), '') from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         left join pg_roles r on r.oid = a.grantee where a.grantee <> p.proowner)) order by p.proname), '[]'::json)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'daikome' and p.proname like 'dk\\_te\\_%' and p.proname not in ('dk_te_gyou_shift', 'dk_te_gyou_namae'))
       or (n.nspname = 'daikome' and p.proname = 'dk_torikeshi_ireru')
       or (n.nspname = 'public' and p.proname in ('dk_ima', 'dk_seikyu_hi', 'dk_seikyu_shirase', 'dk_seikyu_shirase_hi', 'dk_te_gyou_hazusu', 'dk_meisai_naosu', 'dk_shift_hazusu'))) as kansuu,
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

function kansuuChigai(y, kansuu) {
  const d = [];
  for (const na of Object.keys(kansuu)) {
    const k = y.kansuu.filter((x) => x.na === na);
    if (k.length !== 1) d.push(`関数 ${na} が ${k.length}本`);
    else if (lf(k[0].src) !== kansuu[na]) d.push(`関数 ${na} の 中身`);
    else if (k[0].definer === (na === 'public.dk_ima') || k[0].cfg !== 'search_path=""')
      d.push(`関数 ${na} の 権限の 向き`);
    else if (
      YOBERU[na] === null ? /PUBLIC|anon/.test(k[0].yoberu) : k[0].yoberu !== (YOBERU[na] || '')
    )
      d.push(`関数 ${na} を 呼べる 人（${k[0].yoberu || '無し'}）`);
  }
  return d;
}
// 倉庫が 紙と 違う 所。無ければ 空
export function chigai(y, kansuu) {
  const d = [];
  if (y.hyou !== 2) d.push(`表 ${y.hyou}/2`);
  d.push(...kansuuChigai(y, kansuu));
  for (const na of Object.keys(HIKIGANE)) {
    const t = y.hikigane.filter((x) => x.na === na);
    if (t.length !== 1) d.push(`引き金 ${na} が ${t.length}本`);
    else if (t[0].def !== HIKIGANE[na] || t[0].on !== 'O') d.push(`引き金 ${na} の 形`);
  }
  if (y.retsu !== RETSU_ATO) d.push('窓の 列');
  if (y.invoker !== 'security_invoker=true') d.push('窓の security_invoker');
  return d;
}
// kansuu＝戻す 紙の 中の 口 4つ（新しい 口が 残ると 空の 回を 外した 時に 手の 額が 消える）
export function chigaiModosu(y, kansuu) {
  const d = kansuuChigai(y, kansuu);
  if (y.hikigane.length) d.push(`引き金が ${y.hikigane.length}本 残って いる`);
  if (y.retsu !== RETSU_MAE) d.push('窓の 列');
  if (y.invoker !== 'security_invoker=true') d.push('窓の security_invoker');
  return d;
}
// 当てる 前に 足りない 物。無ければ 空
export function tarinai(y, musubu, jun, junMita) {
  const d = [];
  if (y.mon) d.push('④ を 戻す（門 dk_tebiki_mon が 在る）');
  if (lf(y.musubu || '') === musubu)
    d.push(
      '手の行を 結ぶ 直しを 戻す（apply-tebiki-mon.mjs --musubu-modosu --ateru）＝④ で 当てる 物'
    );
  if (jun > 0 && !y.hikigane.length && !junMita)
    d.push(`前に 当てた 時の 記録 ${jun}行を 見て 決める 事（決めたら --jun-mita）`);
  return d;
}

export function readProjectRef() {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'dk-config.js'), 'utf8');
  const m = src.match(/https:\/\/([a-z0-9]{20})\.supabase\.co/);
  if (!m) throw new Error('js/dk-config.js から 向き先を 読めなかった');
  return m[1];
}
export async function runSql(ref, token, query) {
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
    `  ${kotoba} 表 ${y.hyou}/2・関数 ${y.kansuu.length}・引き金 ${y.hikigane.length}/6・窓の 列 ${y.retsu.split(',').length}・手の日 ${y.gaku}` +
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
  const { kansuu, okuru } = kumitate(yomiFile(FILE), yomiFile(FILE_KUCHI));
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
  const d = ateru ? chigai(ato, kansuu) : chigaiModosu(ato, kansuuNaka(keshi));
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
