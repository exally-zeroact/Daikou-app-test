// ★T2 2つの 画面が 本当に 同時に 別の 経費を 打つ 試し（2つの 繋ぎ）★ 2027-01-02（定め＝sadame_tebiki_1ran_v3_T2.md「試験」）
//   ★テスト線の 倉庫だけ・確定（commit）が 要る★＝関数を 当てた 後に だけ 走らせる：
//     node tests/db-tameshi/keihi-1kagi-douji.mjs --hashiru            … 全部 合う 筈
//     node tests/db-tameshi/keihi-1kagi-douji.mjs --hashiru --kuzusu   … 「読んでから 書く」2文の 形に 崩す（繋ぎの 中だけの 関数）＝姿が 赤に なる 筈
//   自分で 作った 行（2099-11・端末 zz-kh-douji…・回は 無作為の id）だけを 使い、後で 行・回・直しの 記録を 消して 残り 0 を 数える
//   形：甲が 洗車 500 を 打って 3秒 握った まま 確定・乙は 1秒 遅れて 駐車 3,000 ⇒ 乙は 甲の 確定を 待ち、両方 残る
//   場合：車・回 × 行なし・行あり（高速 ETC 700 が 在る）
/* eslint-disable no-console */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken } from '../../scripts/db-token.mjs';
import { TEST_REF } from '../../scripts/honban-tome.mjs';
import { YOMU, chigai, kumitate, FILE } from '../../scripts/apply-keihi-1kagi.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (!process.argv.includes('--hashiru')) {
  console.error('NG: テスト線の 倉庫に 行を 確定する 試し。走らせる 時は --hashiru');
  process.exit(1);
}
const KUZUSU = process.argv.includes('--kuzusu');
const token = readToken().token;
// 向き先は テスト線に 決め打ち（js/dk-config.js は 見ない）
async function sql(query) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + TEST_REF + '/database/query', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'dk-tameshi-douji',
    },
    body: JSON.stringify({ query }),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(body).slice(0, 300));
  return body;
}
const matsu = (ms) => new Promise((ok) => setTimeout(ok, ms));
const HI = '2099-11-01';
const DEV = ['zz-kh-douji1', 'zz-kh-douji2'];
const ID = [crypto.randomUUID(), crypto.randomUUID()];
const DEVS = DEV.map((x) => `'${x}'`).join(',');
const IDS = ID.map((x) => `'${x}'`).join(',');

// 崩した 形＝今の 行を 読む 文と 書く 文が 別
const kuzushi = (hyou, doko, kagi, narabi, atai) => `create function pg_temp.kuzushi(k text, y int)
returns jsonb language plpgsql as $f$
declare x jsonb; begin
  select expenses into x from public.${hyou} where ${doko};
  x := coalesce(x, '{}'::jsonb) || jsonb_build_object(k, y);
  insert into public.${hyou} (${narabi}, expenses) values (${atai}, x)
    on conflict (${kagi}) do update set expenses = excluded.expenses;
  return '{"ok": true}'::jsonb;
end $f$;`;

// 打つ → nigiru 秒 握る → 確定。返り＝関数の 返りと かかった ミリ秒
async function utsu(owner, b, kagi, yen, nigiru) {
  const t0 = Date.now();
  const claims = JSON.stringify({ sub: owner, role: 'authenticated' });
  const r = await sql(`begin;
drop table if exists pg_temp.kaeri;
create temp table kaeri (j jsonb);
grant insert on kaeri to authenticated;
drop function if exists pg_temp.kuzushi(text, int);
${KUZUSU ? b.kuzushi : ''}
select set_config('request.jwt.claims', '${claims}', true);
set local role authenticated;
insert into kaeri select ${KUZUSU ? 'pg_temp.kuzushi(' : b.yobu}'${kagi}', ${yen});
select pg_sleep(${nigiru});
commit;
select j from kaeri;`);
  return { j: r[0].j, ms: Date.now() - t0 };
}

let aka = 0;
function kurabe(n, v, kitai) {
  const ok = JSON.stringify(v) === JSON.stringify(kitai);
  if (!ok) aka++;
  console.log(
    (ok ? 'OK ' : '★NG★ ') +
      n +
      '：' +
      JSON.stringify(v) +
      (ok ? '' : ' 期待 ' + JSON.stringify(kitai))
  );
}

async function main() {
  const y = (await sql(YOMU))[0];
  const d = chigai(y, kumitate(fs.readFileSync(path.join(ROOT, FILE), 'utf8')).kansuu);
  if (d.length) throw new Error('関数が 当たって いない（行は 作って いない） ' + d.join('・'));
  const [co] = await sql(`select company_id, owner_id from daikome.dk_companies
    where owner_id is not null and status = 'on' order by created_at limit 1`);
  const c = co.company_id;
  const kuruma = (dev) => ({
    yobu: `public.dk_keihi_kuruma('${c}', '${HI}', '${dev}', `,
    kuzushi: kuzushi(
      'dk_manual_days',
      `company_id = '${c}' and work_date = '${HI}' and device_id = '${dev}'`,
      'company_id, work_date, device_id',
      'company_id, work_date, device_id',
      `'${c}', '${HI}', '${dev}'`
    ),
    miru: `select expenses x from daikome.dk_manual_days where device_id = '${dev}'`,
  });
  const kai = (id) => ({
    yobu: `public.dk_keihi_kai('${c}', '${id}', `,
    kuzushi: kuzushi(
      'dk_shift_edits',
      `shift_id = '${id}'`,
      'shift_id',
      'company_id, shift_id',
      `'${c}', '${id}'`
    ),
    miru: `select expenses x from daikome.dk_shift_edits where shift_id = '${id}'`,
  });
  try {
    await sql(`begin;
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  select id, '${c}', 'zz-kh-douji', '${HI}T09:00:00+09:00'::timestamptz + n * interval '1 hour', '${HI}T09:20:00+09:00'::timestamptz + n * interval '1 hour', 1200, 1, 1000, 1000, false from unnest(array[${IDS}]::uuid[]) with ordinality t(id, n);
insert into daikome.dk_shift_edits (shift_id, company_id, expenses) values ('${ID[1]}', '${c}', '{"etc": 700}');
insert into daikome.dk_manual_days (company_id, work_date, device_id, expenses) values ('${c}', '${HI}', '${DEV[1]}', '{"etc": 700}');
commit;`);
    for (const [n, b, etc] of [
      ['① 車・行なし', kuruma(DEV[0]), null],
      ['② 車・行あり', kuruma(DEV[1]), 700],
      ['③ 回・行なし', kai(ID[0]), null],
      ['④ 回・行あり', kai(ID[1]), 700],
    ]) {
      const p = utsu(co.owner_id, b, 'wash', 500, 3);
      const q = matsu(1000).then(() => utsu(co.owner_id, b, 'parking', 3000, 0));
      // 片方が 転んでも 両方 終わってから 片付ける
      const [kou, otsu] = (await Promise.allSettled([p, q])).map((r) => {
        if (r.status === 'rejected') throw r.reason;
        return r.value;
      });
      kurabe(n + ' 甲', kou.j, { ok: true });
      kurabe(n + ' 乙', otsu.j, { ok: true });
      kurabe(n + ' 乙は 甲の 確定を 待った（' + otsu.ms + 'ms）', otsu.ms > 1000, true);
      const [{ x }] = await sql(b.miru);
      kurabe(
        n + ' 姿（洗車・駐車・ETC）',
        [x.wash ?? null, x.parking ?? null, x.etc ?? null],
        [500, 3000, etc]
      );
    }
  } finally {
    await sql(`begin;
delete from daikome.dk_shift_edits where shift_id in (${IDS});
delete from daikome.dk_shifts where shift_id in (${IDS}) and device_id = 'zz-kh-douji';
delete from daikome.dk_manual_days where device_id in (${DEVS}) and work_date = '${HI}';
delete from daikome.dk_naoshi_rireki where pk ->> 'shift_id' in (${IDS}) or pk ->> 'device_id' in (${DEVS});
commit;`);
    const [n] =
      await sql(`select (select count(*)::int from daikome.dk_shift_edits where shift_id in (${IDS}))
      + (select count(*)::int from daikome.dk_shifts where device_id = 'zz-kh-douji')
      + (select count(*)::int from daikome.dk_manual_days where device_id in (${DEVS}))
      + (select count(*)::int from daikome.dk_naoshi_rireki where pk ->> 'shift_id' in (${IDS}) or pk ->> 'device_id' in (${DEVS})) as n`);
    kurabe('残った 行', n.n, 0);
  }
  console.log(aka ? '赤 ' + aka : '全部 合った');
  if (aka) process.exitCode = 5;
}
main().catch((e) => {
  console.error('NG: ' + (e && e.message ? e.message : e));
  process.exitCode = 1;
});
