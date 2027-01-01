// ============================================================
// scripts/apply-te-gyou.mjs
// ★手の行（請求書アプリで 手で 足した 車つきの 行）を 事務所の 車ごとの 請求書に 結ぶ 関数を 当てる★ 2026-12-13 TEGYOU v5.1
//
//   定め＝memory daikome_te_gyou_sadame_2026-12-13.md（v5.1）。SQL＝supabase/apply-te-gyou.sql（関数 3本＋引き金）
//   ★なぜ 専用の 道具か★（apply-meisai-naosu.mjs と 同じ 訳）
//     SQL の 門（sql-guard.mjs）は 関数を 作る SQL を 通さない。門は 緩めず、決まった 塊だけ 字で 切り出して 当てる。
//     切り出し・数えは apply-yaku-namae.mjs の 物（守りを 1か所に）。
//   ★守り★
//     ・SQL の ファイルから ★その 関数の 塊だけ★ 切り出す（$fn$ の 外に ; が 1つ・security definer・search_path ''）
//     ・中に drop・truncate・alter・grant・revoke・create・delete・insert・execute が 無い
//     ・書いて よい 表と 列を 塊ごとに 絞る（結び＝書かない／名前の 引き金＝daikou.meisai の extra だけ／
//       外す rpc＝daikome.dk_shift_edits の seikyu_yen だけ／K2＝daikome.dk_shifts だけ）
//     ・呼べる 人と 引き金は ★道具が 書く 決まった 文★（SQL の ファイルの 末尾と 同じ字＝試験が 縛る）
//     ・向き先は js/dk-config.js・判じは scripts/honban-tome.mjs（白名簿・本番は --honban の 時だけ）
//     ・当てた 後 ★倉庫に 入った 関数の 字と 呼べる 人（proacl）・引き金を 読み戻して★ 数える（KAKUNIN）
//   ★当てる 順★ この 道具（関数 3本）→ apply-meisai-naosu.mjs（手の行の 枝）→ apply-supabase-sql.mjs で 窓 2本
//     → この 道具の --k2（K2 dk_shift_hazusu の 当て直し・窓に te が 無いと 当てない）
//
//   使い方:
//     node scripts/apply-te-gyou.mjs                    … 見るだけ
//     node scripts/apply-te-gyou.mjs --ateru            … テスト線で 関数 3本と 引き金を 当てる
//     node scripts/apply-te-gyou.mjs --k2 --ateru       … テスト線で K2 を 当て直す（窓の 後）
//     （本番は 本番の 手元で・許しの 後に --honban を 足す）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kazoeru, kiridasu } from './apply-yaku-namae.mjs';
import { kakuRetsu } from './apply-home-city-kansuu.mjs';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'supabase/apply-te-gyou.sql';
const K2_FILE = 'supabase/apply-k2-shift-hazusu.sql';

// 塊ごとの 決まり。kakeru＝書き換えて よい 表（[]＝書かない）・retsu＝書いて よい 列（null＝列の 数えを しない）
//   auth＝authenticated が 呼べる 筈か（引き金の 関数は 呼べない 筈）
export const KANSUU = [
  {
    na: 'dk_te_gyou_shift',
    schema: 'daikome',
    sig: 'dk_te_gyou_shift(uuid,text,date)',
    file: FILE,
    atama:
      'create or replace function daikome.dk_te_gyou_shift(p_user uuid, p_car text, p_date date)',
    searchPath: "set search_path = ''",
    kakeru: [],
    retsu: [],
    auth: true,
    ARU: [
      ['auth.uid() is distinct from p_user', '呼んだ 人の 行だけ 結ぶ'],
      ['c.owner_id = p_user', '持ち主の 会社の 車だけ'],
      ["btrim(coalesce(l.label, '')) = v_car", '車の 名前は 前後の 空白を 外して 比べる'],
      ['s.excluded is not true', '外した 回には 結ばない'],
      ['v_n is distinct from 1', '車が ちょうど 1台の 時だけ'],
      [
        '(coalesce(s.trip_count, 0) > 0) desc, s.started_at',
        '乗車の 在る 最初の 回・無ければ 一番 早い 回',
      ],
      ["'Asia/Tokyo'", '日は 日本時間'],
    ],
    NAI: [
      ['update ', '書かない'],
      [
        'dk_manual_days',
        '手で 入れた 日を 見ない（2027-01-02 M1 3b・集計が 手入力の 額を 足さない）',
      ],
    ],
  },
  {
    na: 'dk_te_gyou_namae',
    schema: 'daikome',
    sig: 'dk_te_gyou_namae()',
    file: FILE,
    atama: 'create or replace function daikome.dk_te_gyou_namae()',
    searchPath: "set search_path = ''",
    kakeru: ['daikou.meisai'],
    retsu: ['extra'],
    auth: false,
    ARU: [
      ['v_old = v_new', '名前が 変わらない 時は 何も しない'],
      ['c.company_id = new.company_id', '持ち主は 車の 会社から'],
      ['not v_hoka', '古い 名前を 持つのが この 車だけ なら 回の 無い 日の 行も'],
      ["v_new = ''", '空の 名前は 断る'],
      [
        'この車の名前は請求書アプリの明細で使っています。空や他の車と同じ名前にはできません',
        '断る 時の 字（定めの 通り）',
      ],
      ["jsonb_build_object('dk_car', v_new)", '手の行の 車の 名前だけ 書き換える'],
    ],
    NAI: [['deleted_at is null', 'ごみ箱の 行も 名前を 変える（v5.1 X1）']],
  },
  {
    na: 'dk_te_gyou_hazusu',
    schema: 'public',
    sig: 'dk_te_gyou_hazusu(uuid[],jsonb)',
    file: FILE,
    atama: 'create or replace function public.dk_te_gyou_hazusu(p_ids uuid[], p_mae jsonb)',
    searchPath: "set search_path = ''",
    kakeru: ['daikome.dk_shift_edits'],
    retsu: ['seikyu_yen'],
    auth: true,
    ARU: [
      ['v_uid uuid := auth.uid()', '呼んだ 人'],
      ['m.user_id = v_uid', 'その人の 明細だけ 読み直す'],
      ["'reason', 'no_company'", '会社の 無い 人'],
      ["'reason', 'off'", '止めた 会社'],
      ["'reason', 'old_name'", '請求書アプリの 車の 名前が 古い'],
      ['daikome.dk_te_gyou_shift(v_uid', '結びの 決まり 1本'],
      ['exception when others then', '例外は 外へ 出さない（json で 返す）'],
      ['for update', '手打ちの 行に 鍵'],
      [
        'and not daikome.dk_chusha(m.destination, m.extra)',
        '駐車場代の 行は 外さない（6番・行ごと）',
      ],
    ],
    NAI: [
      ['uriage_yen', '売上は 触らない'],
      ['raise', '例外を 投げない'],
    ],
  },
  {
    na: 'dk_chusha',
    schema: 'daikome',
    sig: 'dk_chusha(text,jsonb)',
    file: FILE,
    atama: 'create or replace function daikome.dk_chusha(p_dest text, p_extra jsonb)',
    searchPath: "set search_path = ''",
    kakeru: [],
    retsu: [],
    auth: true,
    ARU: [
      [
        "btrim(p_dest) = '駐車場代'",
        '行き先が 駐車場代 ちょうど（前後の 半角空白を 外す・6番 2026-12-14）',
      ],
      ["coalesce(p_extra ->> 'dk_source', '') = ''", 'ダイコメ発の 行は 駐車場代に しない'],
      ["coalesce(p_extra ->> 'dk_ref', '') = ''", 'メーターの 行は 駐車場代に しない'],
      ['false\n  );', '必ず true/false（coalesce の 終わりが false）'],
    ],
    NAI: [['update ', '書かない']],
  },
];

// K2（回を 外す）の 当て直し＝窓の 後
export const K2 = {
  na: 'dk_shift_hazusu',
  schema: 'public',
  sig: 'dk_shift_hazusu(uuid,boolean)',
  file: K2_FILE,
  atama: 'create or replace function public.dk_shift_hazusu(p_shift_id uuid, p_hazusu boolean)',
  searchPath: "set search_path = ''",
  kakeru: ['daikome.dk_shifts'],
  retsu: null, // 書く 列は excluded と note（note の 式に , が 在る＝列の 数えは 字で 見る）
  auth: true,
  ARU: [
    ['set excluded = p_hazusu', '書くのは 外す 印'],
    ['g.te is not true', 'ダイコメ発の 明細の 行は 今まで 通り 断る'],
    ['(v_te and not v_utsuru)', '手の行は 移る 先が 無い 時だけ 断る'],
    ['(v_e.seikyu_yen = 0 and v_te)', '手の行を 0 と 打った 印は 断る'],
    [
      'or exists (select 1 from daikome.dk_torikeshi x where x.company_id = v_co and x.device_id = v_sh.device_id and x.shift_started_at = v_sh.started_at)',
      '取り消した 乗車の 跡が 在る 回は 断る（TORIKESHI 2026-12-18）',
    ],
    [
      'or v_e.denshi_uchi_yen is not null',
      '打った 電子決済が 在る 回は 断る（0 も・DENSHI1 2026-12-19）',
    ],
  ],
  NAI: [['uriage_yen =', '売上を 書かない']],
};

export const KENGEN = [
  'revoke all on function daikome.dk_te_gyou_shift(uuid, text, date) from public, anon;',
  'grant execute on function daikome.dk_te_gyou_shift(uuid, text, date) to authenticated;',
  'revoke all on function daikome.dk_te_gyou_namae() from public, anon, authenticated;',
  'revoke all on function public.dk_te_gyou_hazusu(uuid[], jsonb) from public, anon;',
  'grant execute on function public.dk_te_gyou_hazusu(uuid[], jsonb) to authenticated;',
  'revoke all on function daikome.dk_chusha(text, jsonb) from public, anon;',
  'grant execute on function daikome.dk_chusha(text, jsonb) to authenticated;',
];
export const HIKIGANE = [
  'drop trigger if exists dk_te_gyou_namae on daikome.dk_device_labels;',
  'create trigger dk_te_gyou_namae after update of label on daikome.dk_device_labels for each row execute function daikome.dk_te_gyou_namae();',
];
export const K2_KENGEN = [
  'revoke all on function public.dk_shift_hazusu(uuid, boolean) from public, anon;',
  'grant execute on function public.dk_shift_hazusu(uuid, boolean) to authenticated;',
];

// 塊の 書く 列が 決まりの 中か（retsu=[]＝update が 0 で ある 事）
export function retsuOk(block, k) {
  if (k.retsu === null) return true;
  const r = kakuRetsu(block);
  if (k.retsu.length === 0) return r.length === 0;
  return r.length > 0 && r.every((c) => k.retsu.includes(c));
}

// 全部の 塊を 切り出して 守りを 通す（1つでも 落ちたら 投げる＝1文字も 当てない）
export function kumitate(src, ks) {
  return ks.map((k) => {
    const block = kiridasu(src[k.file], k);
    if (!retsuOk(block, k))
      throw new Error(k.na + ' の 書く 列が 決まりの 外: ' + kakuRetsu(block));
    return { k, block };
  });
}

// 呼べる 人が 決まり通りか（anon・PUBLIC は 無し・authenticated は k.auth）
export function kengenOk2(r, k) {
  return !!r && r.anon === false && r.pub === false && r.auth === k.auth;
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
      'User-Agent': 'daikome-apply-te-gyou',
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

// 倉庫の 関数の 字と 呼べる 人（proacl を aclexplode で 読む＝書いた 事と 入った 事を 分ける）
async function yomimodosu(ref, token, k) {
  const fq = `to_regprocedure('${k.schema}.${k.sig}')`;
  const r = await runSql(
    ref,
    token,
    `select pg_get_functiondef(${fq}) as d,
            (select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              where p.oid = ${fq} and a.privilege_type = 'EXECUTE' and a.grantee = (select oid from pg_roles where rolname = 'anon')) > 0 as anon,
            (select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              where p.oid = ${fq} and a.privilege_type = 'EXECUTE' and a.grantee = (select oid from pg_roles where rolname = 'authenticated')) > 0 as auth,
            (select count(*)::int from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              where p.oid = ${fq} and a.privilege_type = 'EXECUTE' and a.grantee = 0) > 0 as pub`
  );
  if (!r.ok) return { d: '', anon: null, auth: null, pub: null };
  return (r.body && r.body[0]) || { d: '' };
}

// 引き金が after update of label で 1本 在るか（tgattr は 0 始まりの int2vector＝配列で 比べず 字で 比べる）
async function hikiganeYomu(ref, token) {
  const r = await runSql(
    ref,
    token,
    `select count(*)::int as n from pg_trigger t
      where t.tgrelid = 'daikome.dk_device_labels'::regclass and t.tgname = 'dk_te_gyou_namae'
        and not t.tgisinternal and t.tgenabled <> 'D'
        and t.tgfoid = to_regprocedure('daikome.dk_te_gyou_namae()')
        and (t.tgtype & 16) = 16 and (t.tgtype & 2) = 0 and (t.tgtype & 1) = 1
        and t.tgattr::text = (select attnum::text from pg_attribute where attrelid = 'daikome.dk_device_labels'::regclass and attname = 'label')`
  );
  return r.ok && r.body && r.body[0] ? r.body[0].n : null;
}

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
      (kengenOk2(kg, k) ? '' : '  ★決まりと 違う★')
  );
}

async function main() {
  const args = process.argv.slice(2);
  const ateru = args.includes('--ateru');
  const k2 = args.includes('--k2');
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
  const ks = k2 ? [K2] : KANSUU;
  const src = {};
  for (const k of ks) src[k.file] = fs.readFileSync(path.join(ROOT, k.file), 'utf8');
  const kumi = kumitate(src, ks);
  for (const { k } of kumi) {
    const mae = await yomimodosu(ref, t.token, k);
    console.log('\n■ ' + k.schema + '.' + k.na);
    dasu('前', k, kazoeru(mae.d, k), mae);
  }
  if (!ateru) {
    console.log('\n見るだけ（当てるには --ateru）');
    return;
  }
  if (k2) {
    // ★窓の 後★ 窓 dk_meisai_gyou に te が 無いと K2 の 中の 問いが 割れる＝当てない
    const r = await runSql(
      ref,
      t.token,
      "select count(*)::int as n from information_schema.columns where table_schema='public' and table_name='dk_meisai_gyou' and column_name='te'"
    );
    if (!r.ok || !r.body || !r.body[0] || r.body[0].n !== 1) {
      console.error(
        'NG: 窓 dk_meisai_gyou に te が 無い。先に 窓を 当てる（1文字も 当てていない）'
      );
      process.exit(6);
    }
  }
  // ★関数と 呼べる 人と 引き金を 1つの 取引で★（関数だけ 出来て 誰でも 呼べる 間を 作らない）
  const bun = k2
    ? [...kumi.map((x) => x.block), ...K2_KENGEN]
    : [...kumi.map((x) => x.block), ...KENGEN, ...HIKIGANE];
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
    ok = ok && kz.ok && kengenOk2(ato, k);
  }
  if (!k2) {
    const n = await hikiganeYomu(ref, t.token);
    console.log('\n■ 引き金 dk_te_gyou_namae（after update of label）: ' + n + '本');
    ok = ok && n === 1;
  }
  console.log('\nKAKUNIN: ' + (ok ? 'OK' : '★NG★'));
  if (!ok) process.exit(5);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exit(1);
  });
}
