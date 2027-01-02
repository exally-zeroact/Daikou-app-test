// scripts/apply-seikyu-hi.mjs
//
// ★請求書＝車×日に 1額：B10 の ④（門・窓・手の行を 結ぶ）と ⑤（引っ越し・DK002・書く 口を 開ける）を 当てる★ 2027-01-02
//
//   定め＝reports/daikome_kotoba_2027-01-01/sadame_b10_v10.md・b11_v10
//   ④＝supabase/apply-seikyu-hi-mado.sql・戻す＝modosu-seikyu-hi-mado.sql（⑤ の 前だけ）
//   ⑤＝supabase/apply-seikyu-hi-hikkoshi.sql・★引っ越しは 戻さない★＝--modosu は 書く 口を 閉じる だけ（tojiru-seikyu-hi.sql・額は 変わらない）
//   ★④ と ⑤ は それぞれ 1つの 取引・まとめない★＝間に 画面の 差し替えと ④ の 確かめが 入る。画面が 出たかは 道具では 見えない
//   ★順★ apply-te-jun.mjs（①）→ dk-fix-fare → 請求書アプリ → --mado → 画面 → 確かめ → --hikkoshi
//   ★なぜ 専用の 道具か★ SQL の 門（sql-guard.mjs）は create function・create trigger を 通さない（apply-te-jun.mjs と 同じ 訳）
//   紙は 丸ごと 指紋で 留める（直したら 倉庫の 試し seikyu-hi・seikyu-hi-hikkoshi を 通してから 下の SHA を 直す）
//
//   使い方（--mado か --hikkoshi の どちらか 1つ）：
//     node scripts/apply-seikyu-hi.mjs --mado              … ★試し★＝当てて 確かめて 必ず 巻き戻す（前の 段が まだなら 同じ 取引で 先に 当てた 形で 試す）
//     node scripts/apply-seikyu-hi.mjs --mado --ateru      … テスト線で 当てる
//     node scripts/apply-seikyu-hi.mjs --mado --modosu     … テスト線で 戻す（★先に 手の行の 結びと 画面を 戻して から★）
//     --hikkoshi も 同じ。⑤ の 前に 止まる 日を 数え、1日でも 在れば 送らない
//   本番：--honban が 無ければ 読むだけ（試しも 送らない＝表の 鍵を 取る ので）。当てるのは 司さんの OK と honban-tome.mjs の 決まり通り
//
//   終わり値：0 良い／1 紙か 引数／2 鍵が 無い／3 本番の 止め／4 倉庫の 誤り／5 当てた 後が 紙と 違う／6 先に 要る 物が 無い・止まる 日が 在る
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILE,
  FILE_KUCHI,
  YOMU,
  chigai,
  kansuuNaka,
  kumitate,
  lf,
  readProjectRef,
  runSql,
  tomeru,
} from './apply-te-jun.mjs';
import { readToken, whereWeLooked } from './db-token.mjs';
import { HONBAN_REF, honbanNoTome } from './honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KAMI = {
  mado: [
    'supabase/apply-seikyu-hi-mado.sql',
    '6dc9d04894d3e0782fa8e4f3bc25ded28194c6799facd3d9e18b7c5cb76f2357',
  ],
  madoModosu: [
    'supabase/modosu-seikyu-hi-mado.sql',
    'dadeddf3267eb3a05b17c8af49e4ca31a02e88bd59b7cf0baa94432992449389',
  ],
  hikkoshi: [
    'supabase/apply-seikyu-hi-hikkoshi.sql',
    'ab3f7f8623197f8e58aa1128f23f07b26e579ff0a521cbc9b9eaa2f32d9f6162',
  ],
  tojiru: [
    'supabase/tojiru-seikyu-hi.sql',
    'e6001b28fc65372a6049a77ade6e6d31dc3c9ed07dc92778b3cd70e0e1b4681d',
  ],
};
const KUCHI = 'public.dk_seikyu_hi';
// 倉庫が 返す 引き金の 字
export const HIKIGANE_HI = {
  dk_tebiki_mon:
    'CREATE TRIGGER dk_tebiki_mon BEFORE INSERT OR UPDATE ON daikome.dk_manual_days FOR EACH ROW EXECUTE FUNCTION daikome.dk_tebiki_mon()',
  dk_seikyu_kai_mon:
    'CREATE TRIGGER dk_seikyu_kai_mon BEFORE INSERT OR UPDATE OF seikyu_yen ON daikome.dk_shift_edits FOR EACH ROW EXECUTE FUNCTION daikome.dk_seikyu_kai_mon()',
};
// 持ち主の ほかに 呼べる 人（書いて いない＝誰も 呼べない）
export const YOBERU_HI = { 'daikome.dk_te_gyou_shift': 'authenticated' };

// 倉庫の 今（1行）。① の 前の 倉庫でも 読める
export const YOMU_HI = `select
  (select coalesce(json_agg(json_build_object('na', n.nspname || '.' || p.proname, 'src', p.prosrc, 'definer', p.prosecdef, 'cfg', array_to_string(p.proconfig, ','),
      'yoberu', (select coalesce(string_agg(distinct coalesce(r.rolname, 'PUBLIC'), ',' order by coalesce(r.rolname, 'PUBLIC')), '') from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
         left join pg_roles r on r.oid = a.grantee where a.grantee <> p.proowner)) order by p.proname), '[]'::json)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'daikome' and p.proname in ('dk_tebiki_mon', 'dk_te_gyou_shift', 'dk_seikyu_hikkosu', 'dk_seikyu_kai_mon')) as kansuu,
  (select coalesce(json_agg(json_build_object('na', t.tgname, 'def', pg_get_triggerdef(t.oid), 'on', t.tgenabled) order by t.tgname), '[]'::json)
     from pg_trigger t where not t.tgisinternal and t.tgname in ('dk_tebiki_mon', 'dk_seikyu_kai_mon')) as hikigane,
  (select c.is_updatable from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'dk_manual_days' and c.column_name = 'seikyu_yen') as furui_na,
  to_regclass('daikome.dk_seikyu_hikkoshi') is not null as hikkoshi,
  (select count(*)::int from daikome.dk_shift_edits e where e.seikyu_yen is not null) as furui,
  (select count(*)::int from daikome.dk_shifts s where s.ended_at is null and s.excluded is not true) as soukou`;
// 全部の 車日の 新しい 判じ。鍵＝会社と 車は 指紋に する（画面に 出すのは 日と 額だけ）
const HANTEI = `(select coalesce(jsonb_object_agg(h.work_date || '/' || md5(h.company_id || '/' || h.device_id), jsonb_build_array(h.seikyu, h.denshi, h.genkin)), '{}') from daikome.dk_te_hantei(null, null, null) h)`;
const ZENBU = (mae) =>
  `select (select row_to_json(a) from (${YOMU}) a) as jun, (select row_to_json(b) from (${YOMU_HI}) b) as hi` +
  (mae
    ? `, nullif(current_setting('dk.hantei_mae', true), '')::jsonb as mae, ${HANTEI} as ato;`
    : ';');
// ⑤ が 止まる 日（reports の honban_mae5.sql と 同じ 数え）。1つでも 在れば ⑤ は 送らない
export const MAE5 = `with furui as (
  select s.company_id, s.device_id, (s.started_at at time zone 'Asia/Tokyo')::date as hi,
         bool_or(s.excluded is true) as hazushi,
         bool_or(e.seikyu_yen not between 0 and 99999999) as hani_gai
    from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id
   where e.seikyu_yen is not null group by 1, 2, 3
), mita as (
  select f.*,
    exists (select 1 from daikome.dk_shifts h where h.company_id = f.company_id and h.device_id = f.device_id
      and (h.started_at at time zone 'Asia/Tokyo')::date = f.hi and h.excluded is not true and h.trip_count > 0
      and not exists (select 1 from daikome.dk_trips t where t.shift_id = h.shift_id)) as trips_nashi,
    exists (select 1 from daikome.dk_shifts h where h.company_id = f.company_id and h.device_id = f.device_id
      and (h.started_at at time zone 'Asia/Tokyo')::date = f.hi and h.ended_at is null) as soukou_chu
  from furui f
)
select count(*)::int as furui_no_hi, count(*) filter (where trips_nashi)::int as trips_nashi_no_hi,
  count(*) filter (where hazushi)::int as hazushita_kai_no_hi, count(*) filter (where soukou_chu)::int as soukou_chu_no_hi,
  count(*) filter (where hani_gai)::int as hani_gai_no_hi,
  string_agg(hi::text, ',' order by hi) filter (where trips_nashi or hazushi or soukou_chu or hani_gai) as hi_ichiran
from mita`;
const MAE5_KOTOBA = {
  trips_nashi_no_hi: '回数が 在るのに 乗車が 0件の 回が 在る 日',
  hazushita_kai_no_hi: '外した 回に 古い 額が 在る 日',
  soukou_chu_no_hi: '走行中の 回が 在る 日',
  hani_gai_no_hi: '上限を 超えたか 読めない 額の 日',
};
// ⑤ を 送らない 訳。無ければ 空。★数で ない 物が 1つでも 在れば 止める★（読めない＝0 に しない）
export function tomaruHi(m) {
  if (!m || !Number.isInteger(m.furui_no_hi)) return ['⑤ の 前の 数えを 読めなかった'];
  const d = [];
  for (const [k, w] of Object.entries(MAE5_KOTOBA))
    if (!Number.isInteger(m[k])) d.push(w + '＝読めない');
    else if (m[k] > 0) d.push(`${w}＝${m[k]}日`);
  if (d.length && m.hi_ichiran) d.push('日：' + m.hi_ichiran);
  return d;
}

export function kumitateHi(yomiFile) {
  const s = {};
  for (const [k, [f, sha]] of Object.entries(KAMI)) s[k] = tomeru(yomiFile(f), sha, f);
  return s;
}
const yoberu = (y, na) => (y.jun.kansuu.find((k) => k.na === na) || {}).yoberu;
// ① が 紙と 違う 所（書く 口を 呼べる 人だけは ⑤ で 変わる＝ここでは 見ない）
export function chigaiJun(y, kansuu) {
  const jun = {
    ...y.jun,
    kansuu: y.jun.kansuu.map((k) => (k.na === KUCHI ? { ...k, yoberu: '' } : k)),
  };
  return chigai(jun, kansuu);
}
function mono(y, sql, hikigane) {
  const d = [];
  for (const [na, src] of Object.entries(kansuuNaka(sql))) {
    const k = y.hi.kansuu.filter((x) => x.na === na);
    if (k.length !== 1) d.push(`関数 ${na} が ${k.length}本`);
    else if (lf(k[0].src) !== src) d.push(`関数 ${na} の 中身`);
    else if (k[0].definer !== true || k[0].cfg !== 'search_path=""')
      d.push(`関数 ${na} の 権限の 向き`);
    else if (k[0].yoberu !== (YOBERU_HI[na] || ''))
      d.push(`関数 ${na} を 呼べる 人（${k[0].yoberu || '無し'}）`);
  }
  const t = y.hi.hikigane.filter((x) => x.na === hikigane);
  if (t.length !== 1) d.push(`引き金 ${hikigane} が ${t.length}本`);
  else if (t[0].def !== HIKIGANE_HI[hikigane] || t[0].on !== 'O')
    d.push(`引き金 ${hikigane} の 形`);
  return d;
}
export function chigaiMado(y, kami) {
  const d = mono(y, kami.mado, 'dk_tebiki_mon');
  if (y.hi.furui_na !== 'NO') d.push('窓の 古い 名 seikyu_yen が 生の まま');
  return d;
}
export function chigaiMadoModosu(y) {
  const d = [];
  if (y.hi.kansuu.some((k) => k.na === 'daikome.dk_tebiki_mon')) d.push('門の 関数が 残って いる');
  if (y.hi.hikigane.some((t) => t.na === 'dk_tebiki_mon')) d.push('門の 引き金が 残って いる');
  if (y.hi.furui_na !== 'YES') d.push('窓の 古い 名 seikyu_yen が 生で ない');
  return d;
}
export function chigaiHikkoshi(y, kami) {
  const d = mono(y, kami.hikkoshi, 'dk_seikyu_kai_mon');
  if (!y.hi.hikkoshi) d.push('引っ越しの 控えの 表が 無い');
  if (y.hi.furui !== 0) d.push(`回の 古い 額が ${y.hi.furui}件 残って いる`);
  if (yoberu(y, KUCHI) !== 'authenticated')
    d.push(`書く 口を 呼べる 人（${yoberu(y, KUCHI) || '無し'}）`);
  return d;
}
// 送る 前に 足りない 物。無ければ 空
export function tarinaiHi(shigoto, y, kami, kansuu, mae5) {
  const jun = chigaiJun(y, kansuu).map((x) => '① が 紙と 違う：' + x);
  const shift = lf((y.hi.kansuu.find((k) => k.na === 'daikome.dk_te_gyou_shift') || {}).src || '');
  if (shigoto === 'mado') return y.hi.hikkoshi ? ['⑤ の 後に ④ は 流さない'] : jun;
  if (shigoto === 'madoModosu') {
    if (y.hi.hikkoshi) return ['⑤ の 後は 戻さない（困ったら --hikkoshi --modosu で 口を 閉じる）'];
    return shift.includes('md.seikyu_yen')
      ? jun
      : ['手の行の 結びを 戻す（apply-tebiki-mon.mjs --musubu-modosu --ateru）→ 画面を 前へ'];
  }
  if (shigoto === 'tojiru') return y.hi.hikkoshi ? [] : ['まだ ⑤ の 前（口は 閉じた まま）'];
  if (y.hi.hikkoshi)
    return [
      '引っ越しは 済んで いる＝流し直さない（閉じた 口が また 開く）。口だけ 開けるなら tojiru-seikyu-hi.sql の 頭の 1行',
    ];
  return [...jun, ...chigaiMado(y, kami).map((x) => '④ が 紙と 違う：' + x), ...tomaruHi(mae5)];
}
// 前後で 新しい 判じが 違う 車日（日と 額だけ）
export function kuraberu(mae, ato) {
  const d = [];
  for (const k of new Set([...Object.keys(mae), ...Object.keys(ato)]))
    if (JSON.stringify(mae[k]) !== JSON.stringify(ato[k]))
      d.push(`${k.split('/')[0]} ${JSON.stringify(mae[k])} → ${JSON.stringify(ato[k])}`);
  return d.sort();
}
// ★1つの 取引★ 前の 段（試しの 時だけ）→ 今の 判じを 覚える → 紙 → 読む → 締める
export function torihiki(maeNoDan, kami, shimeru) {
  return [
    'begin;',
    ...maeNoDan,
    `select set_config('dk.hantei_mae', ${HANTEI}::text, true);`,
    kami,
    ZENBU(true),
    shimeru + ';',
  ].join('\n');
}

async function toru(ref, token, q) {
  const r = await runSql(ref, token, q);
  if (!r.ok || !Array.isArray(r.body) || !r.body[0]) {
    const e = new Error('倉庫の 誤り ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 400));
    e.kura = true;
    throw e;
  }
  return r.body[0];
}
const dasu = (kotoba, y) =>
  console.log(
    `  ${kotoba} 門・結び・引っ越しの 関数 ${y.hi.kansuu.length}・引き金 ${y.hi.hikigane.length}・窓の 古い 名に 書ける ${y.hi.furui_na}・引っ越しの 表 ${y.hi.hikkoshi ? '在り' : '無し'}・回の 古い 額 ${y.hi.furui}件・書く 口を 呼べる 人 ${yoberu(y, KUCHI) || '無し'}・走行中 ${y.hi.soukou}・手の日 ${y.jun.gaku}`
  );

// ★倉庫と 話した 後は process.exit を 使わない★（apply-te-jun.mjs と 同じ）
async function main() {
  const args = process.argv.slice(2);
  const [ateru, modosu, mado, hikkoshi] = ['--ateru', '--modosu', '--mado', '--hikkoshi'].map((x) =>
    args.includes(x)
  );
  const shiranai = args.filter(
    (x) => !['--ateru', '--modosu', '--mado', '--hikkoshi', '--honban'].includes(x)
  );
  if (mado === hikkoshi || (ateru && modosu) || shiranai.length) {
    console.error(
      'NG: --mado か --hikkoshi の どちらか 1つ（＋ --ateru か --modosu）' +
        (shiranai.length ? '。知らない 字 ' + shiranai.join(' ') : '')
    );
    process.exit(1);
  }
  const shigoto = mado ? (modosu ? 'madoModosu' : 'mado') : modosu ? 'tojiru' : 'hikkoshi';
  const t = readToken();
  if (!t) {
    console.error('NG: 鍵が 無い（探した 所: ' + whereWeLooked().join(' / ') + '）');
    process.exit(2);
  }
  const ref = readProjectRef();
  const tome = honbanNoTome(ref, args, false);
  const kaku = ateru || modosu;
  if (tome && (kaku || ref !== HONBAN_REF)) {
    console.error(tome);
    process.exit(3);
  }
  const yomiFile = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const kami = kumitateHi(yomiFile);
  const { kansuu, okuru } = kumitate(yomiFile(FILE), yomiFile(FILE_KUCHI));
  console.log(
    `向き先: ${ref === HONBAN_REF ? '★本番★' : 'テスト'} ${ref} ／ ${mado ? '④' : '⑤'}${modosu ? (mado ? ' の 戻し' : '（書く 口を 閉じる だけ）') : ''} ／ 鍵: ${t.from}`
  );
  const mae = await toru(ref, t.token, ZENBU(false));
  dasu('前', mae);
  let mae5 = null;
  if (shigoto === 'hikkoshi' && !mae.hi.hikkoshi) {
    mae5 = await toru(ref, t.token, MAE5);
    console.log(
      `  ⑤ の 前の 数え：古い 額の 在る 日 ${mae5.furui_no_hi}・` +
        (tomaruHi(mae5).join('・') || '止まる 日 0')
    );
  }
  const miru = {
    mado: (y) => [...chigaiJun(y, kansuu), ...chigaiMado(y, kami)],
    madoModosu: (y) => [...chigaiJun(y, kansuu), ...chigaiMadoModosu(y)],
    hikkoshi: (y) => [...chigaiJun(y, kansuu), ...chigaiMado(y, kami), ...chigaiHikkoshi(y, kami)],
    tojiru: (y) => (yoberu(y, KUCHI) ? [`書く 口を 呼べる 人（${yoberu(y, KUCHI)}）`] : []),
  }[shigoto];
  // 戻し＝④ を 当てて いない 倉庫・閉じた 口も「もう その 形」
  if (!miru(mae).length) {
    console.log('\nKAKUNIN: OK（もう その 形＝何も 送って いない）');
    return;
  }

  let nai = tarinaiHi(shigoto, mae, kami, kansuu, mae5);
  const maeNoDan = [];
  if (!kaku && !mae.hi.hikkoshi) {
    // 試し：前の 段が まだなら 同じ 取引で 先に 当てる（紙の 中の 止めは そのまま 効く）
    if (chigaiJun(mae, kansuu).length) maeNoDan.push(okuru);
    if (shigoto === 'hikkoshi' && chigaiMado(mae, kami).length) maeNoDan.push(kami.mado);
    nai = shigoto === 'hikkoshi' ? tomaruHi(mae5) : [];
  }
  if (nai.length) {
    console.error('NG: 送らない＝' + nai.join('・') + '（1文字も 当てていない）');
    process.exitCode = 6;
    return;
  }
  if (tome) {
    console.log('\n読むだけ（本番は --honban が 無いと 試しも 送らない）');
    return;
  }
  if (!kaku)
    console.log(
      `  試し：${maeNoDan.length ? `まだの 前の 段 ${maeNoDan.length}つを 同じ 取引で 先に 当て、` : ''}当てて 読んで 巻き戻す`
    );
  const ato = await toru(
    ref,
    t.token,
    torihiki(maeNoDan, kami[shigoto], kaku ? 'commit' : 'rollback')
  );
  dasu(kaku ? '後' : '試しの 後（取引の 中）', ato);
  const d = miru(ato);
  const chigau = ato.mae && ato.ato ? kuraberu(ato.mae, ato.ato) : null;
  if (!chigau) d.push('前後の 額を 比べられなかった');
  else {
    console.log(
      `  新しい 判じの 請求書・電子決済・現金 ${Object.keys(ato.ato).length}車日・前後で 違う ${chigau.length}`
    );
    for (const x of chigau) console.log('    ' + x);
    // ④ は 手の行が 車に 結ばれた 日だけ 変わり得る＝1日ずつ 見る。ほかは 0 で ないと だめ
    if (chigau.length && shigoto !== 'mado') d.push('前後で 額が 違う 車日が 在る');
  }
  const yomi = await toru(ref, t.token, ZENBU(false));
  if (kaku) {
    dasu('読み直し', yomi);
    for (const x of miru(yomi)) if (!d.includes(x)) d.push('読み直し：' + x);
    if (shigoto !== 'hikkoshi' && yomi.jun.gaku !== mae.jun.gaku)
      d.push('手の 日の 行数か 額が 前と 違う（その 間に 誰かが 保存したか 見る）');
  } else if (JSON.stringify(yomi) !== JSON.stringify(mae))
    d.push('巻き戻した 後が 前と 違う（その 間に 誰かが 保存したか 見る）');
  console.log(
    '\nKAKUNIN: ' +
      (d.length ? '★NG★ ' + d.join('・') : kaku ? 'OK' : 'OK（試し＝何も 残して いない）')
  );
  if (d.length) process.exitCode = 5;
  else if (shigoto === 'mado' && kaku)
    console.log('次＝画面を 出す → 全車日の 確かめ → --hikkoshi（それまで 請求書は 打てない）');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(
      'NG: ' +
        (e && e.message ? e.message : e) +
        (e && e.kura ? '（1つの 取引なので 何も 変わっていない筈＝見るだけで 確かめる）' : '')
    );
    process.exitCode = e && e.kura ? 4 : 1;
  });
}
