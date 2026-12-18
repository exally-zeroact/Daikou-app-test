// ============================================================
// scripts/apply-denshi-uchi.mjs
// ★DENSHI1a 打った 電子決済を 空に 戻す 引き金と 印を 消す 口を 当てる★ 2026-12-19
//
//   定め＝reports/daikome_denshi1a_v6.md §2・§3。SQL＝supabase/apply-denshi-uchi-hikigane.sql（関数 2本＋引き金）
//   ★なぜ 専用の 道具か★（apply-naoshi-rireki.mjs・apply-te-gyou.mjs と 同じ 訳）
//     SQL の 門（sql-guard.mjs）は create function・create trigger・security definer を 通さない。
//     門は 緩めず、決まった 塊だけ 字で 切り出して 当てる。切り出し・数えは apply-yaku-namae.mjs の 物。
//   ★守り★
//     ・SQL の ファイルから ★その 関数の 塊だけ★ 切り出す（$fn$ の 外に ; が 1つ・security definer・search_path ''）
//     ・中に drop・truncate・alter・grant・revoke・create・delete・insert・execute が 無い
//     ・書いて よい 表と 列を 絞る（daikome.dk_shift_edits・daikome.dk_shifts の denshi_uchi_* だけ）
//     ・呼べる 人と 引き金は ★道具が 書く 決まった 文★（SQL の ファイルの 末尾と 同じ字＝試験が 縛る）
//     ・向き先は js/dk-config.js・判じは scripts/honban-tome.mjs（白名簿・本番は --honban の 時だけ）
//     ・★列が 無いと 当てない★（apply-denshi-uchi.sql が 先）
//     ・当てた 後 ★倉庫に 入った 関数の 字・呼べる 人（proacl）・lock_timeout・引き金を 読み戻して★ 数える（KAKUNIN）
//
//   使い方:
//     node scripts/apply-denshi-uchi.mjs                    … 見るだけ
//     node scripts/apply-denshi-uchi.mjs --ateru            … テスト線で 当てる
//     （本番は 本番の 手元で・許しの 後に --honban を 足す）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kazoeru } from './apply-yaku-namae.mjs';
import { kumitate, kengenOk2 } from './apply-te-gyou.mjs';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'supabase/apply-denshi-uchi-hikigane.sql';
const RETSU = ['denshi_uchi_kieta', 'denshi_uchi_yen', 'denshi_uchi_ochi_at'];

export const KANSUU = [
  {
    na: 'dk_denshi_uchi_kara',
    schema: 'daikome',
    sig: 'dk_denshi_uchi_kara()',
    file: FILE,
    atama: 'create or replace function daikome.dk_denshi_uchi_kara()',
    searchPath: "set search_path = ''",
    kakeru: ['daikome.dk_shift_edits', 'daikome.dk_shifts'],
    retsu: RETSU,
    auth: false,
    ARU: [
      [
        'coalesce(old.denshi_meter_yen, 0) = coalesce(new.denshi_meter_yen, 0)',
        '同じ 額の update は 何も しない',
      ],
      ['coalesce(new.denshi_meter_yen, 0) = 0', 'insert の 0／null は 何も しない'],
      ['set denshi_uchi_kieta = e.denshi_uchi_yen', '空に した 額を 知らせに 残す'],
      ['s.device_id = new.device_id', '同じ 端末'],
      ["'Asia/Tokyo'", '日は 日本時間'],
      ['e.denshi_uchi_yen is not null', '打った 回だけ'],
      ['set denshi_uchi_ochi_at = now()', '転んだら 印'],
      ['exception when others then', '業務の 保存を 落とさない'],
      ['lock_timeout', '長く 待たない'],
    ],
    NAI: [['excluded', '外した 回も 空に する（excluded で 絞らない）']],
  },
  {
    na: 'dk_denshi_uchi_mita',
    schema: 'public',
    sig: 'dk_denshi_uchi_mita(uuid)',
    file: FILE,
    atama: 'create or replace function public.dk_denshi_uchi_mita(p_shift_id uuid)',
    searchPath: "set search_path = ''",
    kakeru: ['daikome.dk_shift_edits', 'daikome.dk_shifts'],
    retsu: RETSU,
    auth: true,
    ARU: [
      ['v_uid uuid := auth.uid()', '呼んだ 人'],
      ['c.owner_id = v_uid', '持ち主の 会社だけ'],
      ['s.company_id = v_co', '他社の 回は 触らない'],
      ["'reason', 'no_shift'", '他社・無い 回'],
      ['set denshi_uchi_kieta = null', '知らせを 消す'],
      [
        'v_ochi and e.shift_id <> p_shift_id',
        '印が 在った 時は 保存した 回 以外の 打った 額を 空に',
      ],
      ['set denshi_uchi_ochi_at = null', '印を 消す'],
    ],
    NAI: [['excluded', '外した 回も 含め 全部']],
  },
];

export const KENGEN = [
  'revoke all on function daikome.dk_denshi_uchi_kara() from public, anon, authenticated;',
  'revoke all on function public.dk_denshi_uchi_mita(uuid) from public, anon;',
  'grant execute on function public.dk_denshi_uchi_mita(uuid) to authenticated;',
];
export const HIKIGANE = [
  'drop trigger if exists dk_denshi_uchi_kara on daikome.dk_shifts;',
  'create trigger dk_denshi_uchi_kara after insert or update of denshi_meter_yen on daikome.dk_shifts for each row execute function daikome.dk_denshi_uchi_kara();',
];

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
      'User-Agent': 'daikome-apply-denshi-uchi',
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

// 倉庫の 関数の 字と 呼べる 人（proacl を aclexplode で 読む）と lock_timeout（proconfig）
async function yomimodosu(ref, token, k) {
  const fq = `to_regprocedure('${k.schema}.${k.sig}')`;
  const kg = (who) =>
    `(select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       where p.oid = ${fq} and a.privilege_type = 'EXECUTE' and a.grantee = ${who}) > 0`;
  const r = await runSql(
    ref,
    token,
    `select pg_get_functiondef(${fq}) as d,
            ${kg("(select oid from pg_roles where rolname = 'anon')")} as anon,
            ${kg("(select oid from pg_roles where rolname = 'authenticated')")} as auth,
            ${kg('0')} as pub,
            (select p.prosecdef from pg_proc p where p.oid = ${fq}) as definer`
  );
  if (!r.ok) return { d: '', anon: null, auth: null, pub: null, definer: null };
  return (r.body && r.body[0]) || { d: '' };
}

// 引き金が after insert or update of denshi_meter_yen・行ごと・1本 在るか
//   tgtype: 1=row 4=insert 16=update 2=before（0＝after）。tgattr は denshi_meter_yen の 1列だけ
export const HIKIGANE_YOMU = `select count(*)::int as n from pg_trigger t
  where t.tgrelid = 'daikome.dk_shifts'::regclass and t.tgname = 'dk_denshi_uchi_kara'
    and not t.tgisinternal and t.tgenabled <> 'D'
    and t.tgfoid = to_regprocedure('daikome.dk_denshi_uchi_kara()')
    and (t.tgtype & 1) = 1 and (t.tgtype & 2) = 0 and (t.tgtype & 4) = 4 and (t.tgtype & 16) = 16 and (t.tgtype & 8) = 0
    and t.tgattr::text = (select attnum::text from pg_attribute where attrelid = 'daikome.dk_shifts'::regclass and attname = 'denshi_meter_yen')`;

export const RETSU_YOMU = `select count(*)::int as n from information_schema.columns
  where table_schema = 'daikome' and ((table_name = 'dk_shift_edits' and column_name in ('denshi_uchi_yen', 'denshi_uchi_kieta'))
     or (table_name = 'dk_shifts' and column_name = 'denshi_uchi_ochi_at'))`;

function dasu(kotoba, k, kz, kg) {
  kz.aru.forEach((x) =>
    console.log('  ' + kotoba + ' ' + (x.ok ? '在り' : '★無し★') + '  ' + x.x + '  … ' + x.w)
  );
  kz.nai.forEach((x) =>
    console.log('  ' + kotoba + ' ' + (x.ok ? '無し' : '★在り★') + '  ' + x.x + '  … ' + x.w)
  );
  console.log(
    '  ' +
      kotoba +
      ' 呼べる 人（proacl）: anon=' +
      kg.anon +
      ' PUBLIC=' +
      kg.pub +
      ' authenticated=' +
      kg.auth +
      ' definer=' +
      kg.definer +
      (kengenOk2(kg, k) && kg.definer === true ? '' : '  ★決まりと 違う★')
  );
}

async function main() {
  const args = process.argv.slice(2);
  const ateru = args.includes('--ateru');
  const t = readToken();
  if (!t) {
    console.error('NG: 鍵が 無い（探した 所: ' + whereWeLooked().join(' / ') + '）');
    process.exit(2);
  }
  const ref = readProjectRef();
  const tome = honbanNoTome(ref, args, !ateru);
  if (tome) {
    console.error(tome);
    process.exit(3);
  }
  console.log(
    '向き先: ' + (ref === HONBAN_REF ? '★本番★' : 'テスト') + ' ' + ref + ' ／ 鍵: ' + t.from
  );
  const src = { [FILE]: fs.readFileSync(path.join(ROOT, FILE), 'utf8') };
  const kumi = kumitate(src, KANSUU);
  for (const { k } of kumi) {
    const mae = await yomimodosu(ref, t.token, k);
    console.log('\n■ ' + k.schema + '.' + k.na);
    dasu('前', k, kazoeru(mae.d, k), mae);
  }
  if (!ateru) {
    console.log('\n見るだけ（当てるには --ateru）');
    return;
  }
  // ★列の 後★ 列が 3本 無いと 関数の 中の 問いが 割れる＝当てない
  const rr = await runSql(ref, t.token, RETSU_YOMU);
  if (!rr.ok || !rr.body || !rr.body[0] || rr.body[0].n !== 3) {
    console.error(
      'NG: 列が 揃っていない。先に apply-denshi-uchi.sql を 当てる（1文字も 当てていない）'
    );
    process.exit(6);
  }
  // ★関数と 呼べる 人と 引き金を 1つの 取引で★（関数だけ 出来て 誰でも 呼べる 間を 作らない）
  const bun = [...kumi.map((x) => x.block), ...KENGEN, ...HIKIGANE];
  const r = await runSql(ref, t.token, 'begin;\n' + bun.join('\n') + '\ncommit;');
  if (!r.ok) {
    console.error(
      'NG: 当てられなかった（1つの 取引なので 何も 変わっていない筈） ' +
        r.status +
        ' ' +
        JSON.stringify(r.body).slice(0, 300)
    );
    process.exit(4);
  }
  let ok = true;
  for (const { k } of kumi) {
    const ato = await yomimodosu(ref, t.token, k);
    const kz = kazoeru(ato.d, k);
    console.log('\n■ ' + k.schema + '.' + k.na);
    dasu('後', k, kz, ato);
    ok = ok && kz.ok && kengenOk2(ato, k) && ato.definer === true;
  }
  const h = await runSql(ref, t.token, HIKIGANE_YOMU);
  const n = h.ok && h.body && h.body[0] ? h.body[0].n : null;
  console.log(
    '\n■ 引き金 dk_denshi_uchi_kara（after insert or update of denshi_meter_yen）: ' + n + '本'
  );
  ok = ok && n === 1;
  console.log('\nKAKUNIN: ' + (ok ? 'OK' : '★NG★'));
  if (!ok) process.exit(5);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exit(1);
  });
}
