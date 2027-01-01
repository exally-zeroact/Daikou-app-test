// ★M2b2b 2つの 画面が 本当に 同時に 打つ 試し（2つの 繋ぎ）★ 2027-01-02（定め＝sadame_m2b2b_kansuu_v6.md「試験」）
//   ★テスト線の 倉庫だけ・確定（commit）が 要る★＝関数を 当てた 後に だけ 走らせる：
//     node tests/db-tameshi/seikyu-uchi-douji.mjs --hashiru
//   自分で 作った 回（2099-11・端末 zz-su-douji・無作為の id）だけを 使い、後で 回・額・編集の 記録を 消して 残り 0 を 数える
//   形：甲が 打って 3秒 握った まま 確定・乙は 1秒 遅れて 同じ 見た 物で 打つ ⇒ 乙は 甲の 確定まで 待ってから chigau
//   場合：①どちらも 行なし（甲＝回1・乙＝回2）②逆（甲＝回2・乙＝回1）③両方 行が 在る
/* eslint-disable no-console */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken } from '../../scripts/db-token.mjs';
import { TEST_REF } from '../../scripts/honban-tome.mjs';
import { YOMU, chigai, kumitate, FILE } from '../../scripts/apply-seikyu-uchi.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (!process.argv.includes('--hashiru')) {
  console.error('NG: テスト線の 倉庫に 行を 確定する 試し。走らせる 時は --hashiru');
  process.exit(1);
}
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
const ID = [1, 2, 3, 4, 5, 6].map(() => crypto.randomUUID()); // 2つずつ 場合 ①②③（日を 分ける）
const NARABI = ID.map((x) => `'${x}'`).join(',');

// 打つ → nigiru 秒 握る → 確定。返り＝関数の 返りと かかった ミリ秒
async function utsu(owner, id, yen, mita, nigiru) {
  const t0 = Date.now();
  const claims = JSON.stringify({ sub: owner, role: 'authenticated' });
  const r = await sql(`begin;
drop table if exists pg_temp.kaeri;
create temp table kaeri (j json);
grant insert on kaeri to authenticated;
select set_config('request.jwt.claims', '${claims}', true);
set local role authenticated;
insert into kaeri select public.dk_seikyu_uchi('${id}', ${yen}, '${JSON.stringify(mita)}'::jsonb);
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
  try {
    await sql(`insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
      select id, '${co.company_id}', 'zz-su-douji', st, st + interval '20 minutes', 1200, 1, 1000, 1000, false
        from (select id, '2099-11-01T09:00:00+09:00'::timestamptz + ((n - 1) / 2) * interval '1 day' + ((n - 1) % 2) * interval '3 hours' st
                from unnest(array[${NARABI}]::uuid[]) with ordinality x(id, n)) z`);
    await sql(
      `insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) values ('${ID[4]}', '${co.company_id}', 700), ('${ID[5]}', '${co.company_id}', 800)`
    );
    // 見た 物（倉庫は id の 順に 並べ替えて 比べる）
    const miru = (a, b, x, z) => ({
      gyou: [
        { id: a, hazu: false, yen: x, mita: null },
        { id: b, hazu: false, yen: z, mita: null },
      ],
      goukei: 0,
      saigo: null,
      akeru: [],
    });
    for (const [n, kou, otsu, mita, kitai] of [
      ['① 行なし・甲＝回1 乙＝回2', ID[0], ID[1], miru(ID[0], ID[1], null, null), [4000, null]],
      ['② 行なし・甲＝回2 乙＝回1', ID[3], ID[2], miru(ID[2], ID[3], null, null), [null, 4000]],
      [
        '③ 両方 行が 在る・甲＝回1 乙＝回2',
        ID[4],
        ID[5],
        miru(ID[4], ID[5], 700, 800),
        [4000, 800],
      ],
    ]) {
      const p = utsu(co.owner_id, kou, 4000, mita, 3);
      const q = matsu(1000).then(() => utsu(co.owner_id, otsu, 1000, mita, 0));
      // 片方が 転んでも 両方 終わってから 片付ける
      const [a, b] = (await Promise.allSettled([p, q])).map((r) => {
        if (r.status === 'rejected') throw r.reason;
        return r.value;
      });
      kurabe(n + ' 甲', a.j.ok, true);
      kurabe(n + ' 乙', b.j, { ok: false, reason: 'chigau' });
      kurabe(n + ' 乙は 甲の 確定を 待った（' + b.ms + 'ms）', b.ms > 1000, true);
      const ato =
        await sql(`select x.id, e.seikyu_yen yen from unnest(array['${mita.gyou[0].id}','${mita.gyou[1].id}']::uuid[]) with ordinality x(id, n)
        left join daikome.dk_shift_edits e on e.shift_id = x.id order by x.n`);
      kurabe(
        n + ' 額',
        ato.map((r) => r.yen),
        kitai
      );
    }
  } finally {
    await sql(`begin;
delete from daikome.dk_shift_edits where shift_id in (${NARABI});
delete from daikome.dk_shifts where shift_id in (${NARABI}) and device_id = 'zz-su-douji';
delete from daikome.dk_naoshi_rireki where pk ->> 'shift_id' in (${NARABI});
commit;`);
    const [n] =
      await sql(`select (select count(*)::int from daikome.dk_shift_edits where shift_id in (${NARABI}))
      + (select count(*)::int from daikome.dk_shifts where device_id = 'zz-su-douji')
      + (select count(*)::int from daikome.dk_naoshi_rireki where pk ->> 'shift_id' in (${NARABI})) as n`);
    kurabe('残った 行', n.n, 0);
  }
  console.log(aka ? '赤 ' + aka : '全部 合った');
  if (aka) process.exitCode = 5;
}
main().catch((e) => {
  console.error('NG: ' + (e && e.message ? e.message : e));
  process.exitCode = 1;
});
