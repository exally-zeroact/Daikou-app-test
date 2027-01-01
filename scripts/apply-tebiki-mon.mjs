// ============================================================
// scripts/apply-tebiki-mon.mjs
// ★M1 手入力の 日の 門と、手の行を 結ぶ 直し（3b）を 当てる・戻す★ 2027-01-02
//
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_m1_v4.md
//   SQL＝supabase/apply-tebiki-mon.sql（門）・apply-te-gyou-musubu.sql（3b）・modosu-*.sql（戻す 2本）
//   ★なぜ 専用の 道具か★（apply-te-gyou.mjs・apply-denshi-uchi.mjs と 同じ 訳）
//     SQL の 門（sql-guard.mjs）は create function・create trigger を 通さない。決まった 塊だけ 字で 切り出して 当てる。
//   ★当てる 順★ --mon → 画面を 出す → --musubu（続けて 当てる）。★戻す 順は 逆★ --musubu-modosu → 画面 → --mon-modosu
//     --musubu は 門が 無いと 当てない。--mon-modosu は 3b が 残って いると 当てない。画面が 出たかは 道具では 見えない
//   ★当てた 後 倉庫の 関数の 字・呼べる 人・引き金を 読み戻して 数える（KAKUNIN）★
//
//   使い方:
//     node scripts/apply-tebiki-mon.mjs --mon                … 見るだけ
//     node scripts/apply-tebiki-mon.mjs --mon --ateru        … テスト線で 当てる
//     （--musubu・--musubu-modosu・--mon-modosu も 同じ。本番は 本番の 手元で・許しの 後に --honban を 足す）
// ============================================================
/* eslint-env node */
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kazoeru } from './apply-yaku-namae.mjs';
import { KANSUU as TE_GYOU, KENGEN as TE_KENGEN, kengenOk2, kumitate } from './apply-te-gyou.mjs';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// 門
export const MON = {
  na: 'dk_tebiki_mon',
  schema: 'daikome',
  sig: 'dk_tebiki_mon()',
  file: 'supabase/apply-tebiki-mon.sql',
  atama: 'create or replace function daikome.dk_tebiki_mon()',
  searchPath: "set search_path = ''",
  kakeru: [],
  retsu: [],
  auth: false,
  ARU: [
    [
      'coalesce(old.denshi_yen, 0) = coalesce(new.denshi_yen, 0)',
      '電子決済が 変わらない 保存は 通す',
    ],
    [
      'coalesce(old.seikyu_yen, 0) = coalesce(new.seikyu_yen, 0)',
      '請求書が 変わらない 保存は 通す',
    ],
    [
      'coalesce(new.denshi_yen, 0) = 0 and coalesce(new.seikyu_yen, 0) = 0',
      '額の 無い 新しい 行は 通す',
    ],
    ['s.company_id = new.company_id', '同じ 会社'],
    ['s.device_id = new.device_id', '同じ 車'],
    ['s.excluded is not true', '外した 回は 数えない'],
    ["'Asia/Tokyo'", '日は 日本時間'],
    ["errcode = 'DK001'", '画面が 見分ける 符号'],
  ],
  NAI: [['update ', '書かない']],
};
export const MON_KENGEN = [
  'revoke all on function daikome.dk_tebiki_mon() from public, anon, authenticated;',
];
export const MON_HIKIGANE = [
  'drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;',
  'create trigger dk_tebiki_mon before insert or update on daikome.dk_manual_days for each row execute function daikome.dk_tebiki_mon();',
];
export const MON_MODOSU = [
  'drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;',
  'drop function if exists daikome.dk_tebiki_mon();',
];

// 3b（決まりは apply-te-gyou.mjs の 物と 同じ・ファイルだけ 違う）
const SHIFT = TE_GYOU[0];
const TEBIKI_JI = 'coalesce(md.seikyu_yen, 0) <> 0';
export const MUSUBU = { ...SHIFT, file: 'supabase/apply-te-gyou-musubu.sql' };
export const MUSUBU_MODOSU = {
  ...SHIFT,
  file: 'supabase/modosu-te-gyou-musubu.sql',
  ARU: [...SHIFT.ARU, [TEBIKI_JI, '戻す＝手で 入れた 日の 請求書の 額が 在れば 結ばない（v5.2）']],
  NAI: SHIFT.NAI.filter((x) => x[0] !== 'dk_manual_days'),
};
export const MUSUBU_KENGEN = TE_KENGEN.filter((x) => x.includes('dk_te_gyou_shift'));

// 引き金が before insert or update・行ごと・全部の 列で 1本 在るか（tgtype 1=row 2=before 4=insert 8=delete 16=update）
export const HIKIGANE_YOMU = `select count(*)::int as n from pg_trigger t
  where t.tgrelid = 'daikome.dk_manual_days'::regclass and t.tgname = 'dk_tebiki_mon'
    and not t.tgisinternal and t.tgenabled <> 'D'
    and t.tgfoid = to_regprocedure('daikome.dk_tebiki_mon()')
    and (t.tgtype & 1) = 1 and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4 and (t.tgtype & 16) = 16 and (t.tgtype & 8) = 0
    and t.tgattr::text = ''`;
const NAI_YOMU =
  "select (select count(*)::int from pg_trigger where tgrelid = 'daikome.dk_manual_days'::regclass and tgname = 'dk_tebiki_mon') + (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'daikome' and p.proname = 'dk_tebiki_mon') as n";

export const SHIGOTO = {
  '--mon': { k: MON, bun: (b) => [b, ...MON_KENGEN, ...MON_HIKIGANE] },
  '--musubu': { k: MUSUBU, bun: (b) => [b, ...MUSUBU_KENGEN] },
  '--musubu-modosu': { k: MUSUBU_MODOSU, bun: (b) => [b, ...MUSUBU_KENGEN] },
  '--mon-modosu': { k: null, bun: () => MON_MODOSU },
};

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
      'User-Agent': 'daikome-apply-tebiki-mon',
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
async function kazu(ref, token, q) {
  const r = await runSql(ref, token, q);
  return r.ok && r.body && r.body[0] ? r.body[0].n : null;
}

// 倉庫の 関数の 字と 呼べる 人（proacl を aclexplode で 読む）・definer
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
function dasu(kotoba, k, kz, kg) {
  [
    ...kz.aru.map((x) => [x, '在り', '★無し★']),
    ...kz.nai.map((x) => [x, '無し', '★在り★']),
  ].forEach(([x, yoi, warui]) =>
    console.log('  ' + kotoba + ' ' + (x.ok ? yoi : warui) + '  ' + x.x + '  … ' + x.w)
  );
  console.log(
    `  ${kotoba} 呼べる 人: anon=${kg.anon} PUBLIC=${kg.pub} authenticated=${kg.auth} definer=${kg.definer}` +
      (kengenOk2(kg, k) && kg.definer === true ? '' : '  ★決まりと 違う★')
  );
}

async function main() {
  const args = process.argv.slice(2);
  const ateru = args.includes('--ateru');
  const na = Object.keys(SHIGOTO).filter((x) => args.includes(x));
  if (na.length !== 1) {
    console.error('NG: どれか 1つ： ' + Object.keys(SHIGOTO).join(' ／ '));
    process.exit(1);
  }
  const { k, bun } = SHIGOTO[na[0]];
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
  let block = '';
  if (k) {
    block = kumitate({ [k.file]: fs.readFileSync(path.join(ROOT, k.file), 'utf8') }, [k])[0].block;
    const mae = await yomimodosu(ref, t.token, k);
    console.log('\n■ ' + k.schema + '.' + k.na);
    dasu('前', k, kazoeru(mae.d, k), mae);
  }
  console.log('■ 引き金 dk_tebiki_mon: ' + (await kazu(ref, t.token, HIKIGANE_YOMU)) + '本');
  if (!ateru) {
    console.log('\n見るだけ（当てるには --ateru）');
    return;
  }
  // ★順の 門★（1文字も 当てる 前に）
  if (na[0] === '--musubu' && (await kazu(ref, t.token, HIKIGANE_YOMU)) !== 1) {
    console.error('NG: 門が 無い。先に --mon と 画面（1文字も 当てていない）');
    process.exit(6);
  }
  if (na[0] === '--mon-modosu') {
    const ima = await yomimodosu(ref, t.token, MUSUBU_MODOSU);
    if (!kazoeru(ima.d, MUSUBU_MODOSU).ok) {
      console.error('NG: 3b が 残って いる。先に --musubu-modosu と 画面（1文字も 当てていない）');
      process.exit(6);
    }
  }
  const r = await runSql(ref, t.token, 'begin;\n' + bun(block).join('\n') + '\ncommit;');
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
  if (k) {
    const ato = await yomimodosu(ref, t.token, k);
    const kz = kazoeru(ato.d, k);
    dasu('後', k, kz, ato);
    ok = kz.ok && kengenOk2(ato, k) && ato.definer === true;
  }
  if (na[0] === '--mon') ok = ok && (await kazu(ref, t.token, HIKIGANE_YOMU)) === 1;
  if (na[0] === '--mon-modosu') ok = (await kazu(ref, t.token, NAI_YOMU)) === 0;
  console.log('\nKAKUNIN: ' + (ok ? 'OK' : '★NG★'));
  if (!ok) process.exit(5);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error('NG: ' + (e && e.message ? e.message : e));
    process.exit(1);
  });
}
