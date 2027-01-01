// ============================================================
// scripts/apply-seikyu-mita-hikigane.mjs
// ★M2b2a 控えを 知らない 古い 画面が 打った 請求書の 引き金を 当てる・戻す★ 2027-01-02
//
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b2a_hikigane_v4.md
//   SQL＝supabase/apply-seikyu-mita-hikigane.sql・戻す＝supabase/modosu-seikyu-mita-hikigane.sql
//   ★なぜ 専用の 道具か★ SQL の 門（sql-guard.mjs）は create function・create trigger を 通さない（apply-tebiki-mon.mjs と 同じ 訳）
//   ★紙に 決まりの 外の 文が 1つでも 在れば 当てない★（kumitate）＝行を 書く 文は 送れない
//   ★当てる 順★ apply-seikyu-mita.sql（控えの 列）→ これ → 控えを 書く 画面（M2b2b）。列が 無ければ 当てない
//   ★戻す 順は 逆★ 控えを 書く 画面が 出て いる 間は 戻さない（画面が 出たかは 道具では 見えない）
//   ★当てた 後 倉庫の 関数の 字（紙と 1字も 違わない）・引き金・権限と、行数・額の 和を 読み戻して 比べる（KAKUNIN）★
//
//   使い方:
//     node scripts/apply-seikyu-mita-hikigane.mjs            … 見るだけ
//     node scripts/apply-seikyu-mita-hikigane.mjs --ateru    … テスト線で 当てる
//     node scripts/apply-seikyu-mita-hikigane.mjs --modosu   … テスト線で 戻す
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
export const FILE = 'supabase/apply-seikyu-mita-hikigane.sql';
export const FILE_MODOSU = 'supabase/modosu-seikyu-mita-hikigane.sql';
export const NA = ['dk_seikyu_mita_mae', 'dk_seikyu_mita_ato'];

// 関数の 他に 在ってよい 文（この 順・この 字だけ）
export const BUN = [
  'revoke all on function daikome.dk_seikyu_mita_mae() from public;',
  'revoke all on function daikome.dk_seikyu_mita_ato() from public;',
  'drop trigger if exists dk_seikyu_mita_mae on daikome.dk_shift_edits;',
  'create trigger dk_seikyu_mita_mae before update of seikyu_yen on daikome.dk_shift_edits for each row execute function daikome.dk_seikyu_mita_mae();',
  'drop trigger if exists dk_seikyu_mita_ato on daikome.dk_shift_edits;',
  'create trigger dk_seikyu_mita_ato after insert or update of seikyu_yen on daikome.dk_shift_edits for each row execute function daikome.dk_seikyu_mita_ato();',
];
export const BUN_MODOSU = [
  'drop trigger if exists dk_seikyu_mita_mae on daikome.dk_shift_edits;',
  'drop trigger if exists dk_seikyu_mita_ato on daikome.dk_shift_edits;',
  'drop function if exists daikome.dk_seikyu_mita_mae();',
  'drop function if exists daikome.dk_seikyu_mita_ato();',
];
// 倉庫が 返す 引き金の 字（pg_get_triggerdef）
export const HIKIGANE = {
  dk_seikyu_mita_mae:
    'CREATE TRIGGER dk_seikyu_mita_mae BEFORE UPDATE OF seikyu_yen ON daikome.dk_shift_edits FOR EACH ROW EXECUTE FUNCTION daikome.dk_seikyu_mita_mae()',
  dk_seikyu_mita_ato:
    'CREATE TRIGGER dk_seikyu_mita_ato AFTER INSERT OR UPDATE OF seikyu_yen ON daikome.dk_shift_edits FOR EACH ROW EXECUTE FUNCTION daikome.dk_seikyu_mita_ato()',
};

const KANSUU_RE =
  /create or replace function daikome\.(\w+)\(\) returns trigger\nlanguage plpgsql security invoker set search_path = '' as \$\$([\s\S]*?)\$\$;/g;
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

// 紙 → 送る 字と、関数ごとの 中身。決まりと 違えば 投げる
export function kumitate(sql) {
  const s = String(sql).replace(/\r\n/g, '\n');
  const kansuu = {};
  const ji = [];
  const nokori = s.replace(KANSUU_RE, (zen, na, naka) => {
    kansuu[na] = naka;
    ji.push([na, zen]);
    return '';
  });
  onaji(
    ji.map((x) => x[0]),
    NA,
    '関数'
  );
  onaji(bunWake(nokori), BUN, FILE);
  return { kansuu, okuru: [...ji.map((x) => x[1]), ...BUN].join('\n') };
}
export function kumitateModosu(sql) {
  onaji(bunWake(String(sql).replace(/\r\n/g, '\n')), BUN_MODOSU, FILE_MODOSU);
  return BUN_MODOSU.join('\n');
}

// 倉庫の 今（1行）。列が 無い 倉庫でも 読める（控えの 数は 数えない）
export const YOMU = `select
  (select count(*)::int from information_schema.columns where table_schema = 'daikome' and table_name = 'dk_shift_edits' and column_name = 'seikyu_mita') as retsu,
  (select coalesce(json_agg(json_build_object('na', p.proname, 'src', p.prosrc, 'definer', p.prosecdef, 'cfg', array_to_string(p.proconfig, ','),
      'pub', exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')) order by p.proname desc), '[]'::json)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'daikome' and p.proname in ('dk_seikyu_mita_mae', 'dk_seikyu_mita_ato')) as kansuu,
  (select coalesce(json_agg(json_build_object('na', t.tgname, 'def', pg_get_triggerdef(t.oid), 'on', t.tgenabled) order by t.tgname desc), '[]'::json)
     from pg_trigger t where t.tgrelid = 'daikome.dk_shift_edits'::regclass and not t.tgisinternal
      and t.tgname in ('dk_seikyu_mita_mae', 'dk_seikyu_mita_ato')) as hikigane,
  (select count(*) || '行/' || count(seikyu_yen) || '行に額/' || coalesce(sum(seikyu_yen), 0) || '円' from daikome.dk_shift_edits) as gaku`;

// 当てた 後の 姿か。違う 所の 字を 並べて 返す（空＝合って いる）
export function chigai(y, kansuu) {
  const d = [];
  for (const na of NA) {
    const f = y.kansuu.filter((x) => x.na === na);
    if (f.length !== 1) d.push(na + ' の 関数が ' + f.length + '本');
    else {
      if (f[0].src !== kansuu[na]) d.push(na + ' の 字が 紙と 違う');
      if (f[0].definer !== false) d.push(na + ' が 呼んだ 人の 権限で ない');
      if (f[0].cfg !== 'search_path=""') d.push(na + ' の search_path が 空で ない');
      if (f[0].pub !== false) d.push(na + ' を 誰でも 呼べる');
    }
    const h = y.hikigane.filter((x) => x.na === na);
    if (h.length !== 1) d.push(na + ' の 引き金が ' + h.length + '本');
    else if (h[0].def !== HIKIGANE[na] || h[0].on !== 'O') d.push(na + ' の 引き金の 形が 違う');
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
      'User-Agent': 'daikome-apply-seikyu-mita-hikigane',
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
    `  ${kotoba} 控えの 列 ${y.retsu}・関数 ${y.kansuu.length}/2・引き金 ${y.hikigane.length}/2・${y.gaku}`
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
  if (ateru && mae.retsu !== 1) {
    console.error('NG: 控えの 列が 無い。先に apply-seikyu-mita.sql（1文字も 当てていない）');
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
  const d = ateru
    ? chigai(ato, kansuu)
    : ato.kansuu.length + ato.hikigane.length
      ? ['関数か 引き金が 残って いる']
      : [];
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
