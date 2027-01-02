// ★請求書＝車×日に 1額：2つの 画面が 本当に 同時に 書く 試し（2つの 繋ぎ）★ 2027-01-02（定め＝sadame_b2_v7・b4_v7・b7_v10 の 網 i）
//   ★テスト線の 倉庫だけ★
//     node tests/db-tameshi/seikyu-hi-douji.mjs --maki      … 1つの 取引で ①④ を 当てて 甲 → 乙 を 順に 流し、必ず rollback（期待の 額だけを 見る・待つ 事は 見ない）
//     node tests/db-tameshi/seikyu-hi-douji.mjs --hashiru   … ★確定（commit）する★＝①④（か ⑤）を 当てた 後に だけ
//   自分で 作った 行（2019-11・端末 zz-sk-douji・勤務は 無作為の id）だけを 使い、後で 全部 消して 残り 0 を 数える
//   形：甲が 書いて 3秒 握った まま 確定・乙は 1秒 遅れて 同じ 車日に 書く ⇒ 乙は 甲の 確定を 待ち、お見合い（40P01）に ならない
/* eslint-disable no-console */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readToken } from '../../scripts/db-token.mjs';
import { TEST_REF } from '../../scripts/honban-tome.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAKI = process.argv.includes('--maki');
if (!MAKI && !process.argv.includes('--hashiru')) {
  console.error('NG: テスト線の 倉庫に 書く 試し。--maki（巻き戻す）か --hashiru（確定する）');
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
const DEV = 'zz-sk-douji';
const hi = (n) => '2019-11-' + String(n).padStart(2, '0');
// 場合 n＝1日。勤務 2つ（18時・20時）。kara＝乗車の 無い 空の 勤務、他＝勤務ごとに 請求書 5,000 の 乗車 1つと 明細
const NARABI = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const KARA = 9;
const SID = NARABI.map(() => [crypto.randomUUID(), crypto.randomUUID()]);
const MEI = NARABI.map(() => [crypto.randomUUID(), crypto.randomUUID()]);
const list = (a) =>
  a
    .flat()
    .map((x) => `'${x}'`)
    .join(',');
const st = (n, kai) => `'${hi(n)}T${kai ? 20 : 18}:00:00+09:00'::timestamptz`;

function tsukuru(c, owner) {
  const s = [
    `insert into daikome.dk_company_devices (company_id, device_id) values ('${c}', '${DEV}');`,
  ];
  for (const n of NARABI)
    for (const k of [0, 1]) {
      const id = SID[n - 1][k];
      const kara = n === KARA;
      s.push(`insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  values ('${id}', '${c}', '${DEV}', ${st(n, k)}, ${st(n, k)} + interval '20 minutes', 1200, ${kara ? 0 : 1}, ${kara ? 0 : 5000}, 0, false);`);
      if (!kara)
        s.push(`insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, payment_type, fare_yen, started_at, ended_at)
  values ('${id}', '${c}', 1, 1000, 'invoice', 5000, ${st(n, k)} + interval '1 minute', ${st(n, k)} + interval '9 minutes');
insert into daikou.meisai (id, user_id, company, date, destination, amount, note, extra) values ('${MEI[n - 1][k]}', '${owner}', 'ZZ客', '${hi(n)}', 'ZZ行き', 5000, 'zzskdouji',
  jsonb_build_object('dk_source', 'daikome', 'dk_ref', '${DEV}:' || floor(extract(epoch from ${st(n, k)}) * 1000)::bigint || ':1'));`);
    }
  s.push(
    `do $do$ begin perform set_config('request.jwt.claims', '${JSON.stringify({ sub: owner, role: 'authenticated' })}', true);
  perform public.dk_seikyu_hi('${hi(KARA)}', '${DEV}', 7500, clock_timestamp(), null);
  perform set_config('request.jwt.claims', '', true); end $do$;`
  );
  return s.join('\n');
}
const KESU = `delete from daikome.dk_shift_edits where shift_id in (${list(SID)});
delete from daikou.meisai where id in (${list(MEI)});
delete from daikome.dk_shifts where shift_id in (${list(SID)}) and device_id = '${DEV}';
delete from daikome.dk_manual_days where device_id = '${DEV}';
delete from daikome.dk_company_devices where device_id = '${DEV}';
delete from daikome.dk_te_jun where device_id = '${DEV}';
delete from daikome.dk_naoshi_rireki where pk ->> 'shift_id' in (${list(SID)}) or pk ->> 'device_id' = '${DEV}' or pk ->> 'id' in (${list(MEI)});`;
const NOKORI = `select (select count(*)::int from daikome.dk_shifts where device_id = '${DEV}')
  + (select count(*)::int from daikome.dk_shift_edits where shift_id in (${list(SID)}))
  + (select count(*)::int from daikou.meisai where id in (${list(MEI)}))
  + (select count(*)::int from daikome.dk_manual_days where device_id = '${DEV}')
  + (select count(*)::int from daikome.dk_company_devices where device_id = '${DEV}')
  + (select count(*)::int from daikome.dk_te_jun where device_id = '${DEV}')
  + (select count(*)::int from daikome.dk_naoshi_rireki where pk ->> 'shift_id' in (${list(SID)}) or pk ->> 'device_id' = '${DEV}' or pk ->> 'id' in (${list(MEI)})) as n`;

// 書く 文（返りは json 1つ）。yaku＝どの 役で（口は ⑤ まで 閉じて いる＝持ち主の 印だけ 付けて 道具の 役で 呼ぶ）
const utsu = (n, yen, mae) => ({
  q: `public.dk_seikyu_hi('${hi(n)}', '${DEV}', ${yen}, clock_timestamp() - interval '${mae || 0} seconds', null)`,
});
const naosu = (n, k, yen) => ({
  yaku: 'authenticated',
  q: `public.dk_meisai_naosu('${MEI[n - 1][k]}', ${yen}, 5000)`,
});
const hazusu = (n, k) => ({
  yaku: 'authenticated',
  q: `public.dk_shift_hazusu('${SID[n - 1][k]}', true)`,
});
const denshi = (c, n, k, yen) => ({
  yaku: 'authenticated',
  bun: `insert into public.dk_shift_edits (shift_id, company_id, denshi_uchi_yen) values ('${SID[n - 1][k]}', '${c}', ${yen})
  on conflict (shift_id) do update set denshi_uchi_yen = excluded.denshi_uchi_yen;`,
});
const teGyou = (c, n, yen) => ({
  yaku: 'authenticated',
  bun: `insert into public.dk_manual_days (company_id, work_date, device_id, toll_yen) values ('${c}', '${hi(n)}', '${DEV}', ${yen})
  on conflict (company_id, work_date, device_id) do update set toll_yen = excluded.toll_yen;`,
});
// dk-fix-fare と 同じ 順（乗車 → 勤務）
const fixFare = (n, k, yen) => ({
  yaku: 'service_role',
  bun: `update daikome.dk_trips set fare_yen = ${yen} where shift_id = '${SID[n - 1][k]}' and seq = 1;
update daikome.dk_shifts set fare_total_yen = ${yen} where shift_id = '${SID[n - 1][k]}';`,
});
const bun = (owner, b) => `drop table if exists pg_temp.kaeri;
create temp table kaeri (j jsonb);
grant insert on kaeri to authenticated, service_role;
select set_config('request.jwt.claims', '${JSON.stringify(b.yaku === 'service_role' ? { role: 'service_role' } : { sub: owner, role: 'authenticated' })}', true);
${b.yaku ? 'set local role ' + b.yaku + ';' : ''}
${b.q ? `insert into kaeri select ${b.q}::jsonb;` : b.bun + `\ninsert into kaeri values ('{"ok": true}');`}`;
async function kaku(owner, b, nigiru) {
  const t0 = Date.now();
  const r = await sql(
    `begin;\n${bun(owner, b)}\nselect pg_sleep(${nigiru});\ncommit;\nselect j from kaeri;`
  );
  return { j: r[0].j, ms: Date.now() - t0 };
}
// 姿＝手の 額・高速代・請求書の 最後の 事（nao を 飛ばす）・打った 電子決済（回1・回2）・乗車の 額と 明細の 額（回1）・外した 回の 数
const SUGATA = (n) => `select jsonb_build_array(
  (select m.seikyu_yen from daikome.dk_manual_days m where m.device_id = '${DEV}' and m.work_date = '${hi(n)}'),
  (select m.toll_yen from daikome.dk_manual_days m where m.device_id = '${DEV}' and m.work_date = '${hi(n)}'),
  (select j.koto from daikome.dk_te_jun j where j.device_id = '${DEV}' and j.work_date = '${hi(n)}' and j.koumoku = 'seikyu' and j.koto <> 'nao' order by j.ban desc limit 1),
  (select e.denshi_uchi_yen from daikome.dk_shift_edits e where e.shift_id = '${SID[n - 1][0]}'),
  (select e.denshi_uchi_yen from daikome.dk_shift_edits e where e.shift_id = '${SID[n - 1][1]}'),
  (select x.fare_yen from daikome.dk_trips x where x.shift_id = '${SID[n - 1][0]}'),
  (select d.amount from daikou.meisai d where d.id = '${MEI[n - 1][0]}'),
  (select count(*) from daikome.dk_shifts s where s.shift_id in (${list(SID[n - 1])}) and s.excluded is true)) as x`;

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
const kaeriJi = (j) => (j.ok ? 'ok' : j.reason);

async function main() {
  const [co] = await sql(`select company_id, owner_id from daikome.dk_companies
    where owner_id is not null and status = 'on' order by created_at limit 1`);
  const c = co.company_id;
  const o = co.owner_id;
  // 請求書の 直しは 手の 額が 無くても make が 残る（B1 の 4「事が 無くても」）
  // [名前, 日, 甲, 乙, 甲の 返り, 乙の 返り, 姿]
  const BAAI = [
    [
      '行なし・甲 7,500 の 後に 乙 6,000',
      1,
      utsu(1, 7500),
      utsu(1, 6000),
      'ok',
      'ok',
      [6000, 0, 'gaku', null, null, 5000, 5000, 0],
    ],
    [
      '行なし・乙は 甲より 前に 打った',
      2,
      utsu(2, 7500),
      utsu(2, 6000, 60),
      'ok',
      'ato',
      [7500, 0, 'gaku', null, null, 5000, 5000, 0],
    ],
    [
      '電子決済の 保存と 同時',
      3,
      denshi(c, 3, 0, 1000),
      utsu(3, 7500),
      'ok',
      'ok',
      [7500, 0, 'gaku', 1000, null, 5000, 5000, 0],
    ],
    [
      '回1の 明細を 直す×回2の 電子決済',
      4,
      naosu(4, 0, 6000),
      denshi(c, 4, 1, 1000),
      'ok',
      'ok',
      [null, null, 'make', null, 1000, 6000, 6000, 0],
    ],
    [
      'dk-fix-fare×同じ 乗車の 明細を 直す',
      5,
      fixFare(5, 0, 5500),
      naosu(5, 0, 6000),
      'ok',
      'ok',
      [null, null, 'make', null, null, 6000, 6000, 0],
    ],
    [
      '手の 行の 高速代の 保存と 同時',
      6,
      teGyou(c, 6, 700),
      utsu(6, 7500),
      'ok',
      'ok',
      [7500, 700, 'gaku', null, null, 5000, 5000, 0],
    ],
    [
      '打つ → 打つ 前の 乗車を 直す＝メーター',
      7,
      utsu(7, 7500),
      naosu(7, 0, 6000),
      'ok',
      'ok',
      [7500, 0, 'make', null, null, 6000, 6000, 0],
    ],
    [
      '直す → 打つ＝打った 額',
      8,
      naosu(8, 0, 6000),
      utsu(8, 7500),
      'ok',
      'ok',
      [7500, 0, 'gaku', null, null, 6000, 6000, 0],
    ],
    [
      '空の 回 2つを 同時に 外す',
      9,
      hazusu(9, 0),
      hazusu(9, 1),
      'ok',
      'has_edits',
      [7500, 0, 'gaku', null, null, null, null, 1],
    ],
  ];
  if (MAKI) {
    const mae = ['apply-te-jun.sql', 'apply-seikyu-hi-kuchi.sql', 'apply-seikyu-hi-mado.sql']
      .map((f) => fs.readFileSync(path.join(ROOT, 'supabase', f), 'utf8'))
      .join('\n');
    const q = BAAI.map(
      (
        [, n, kou, otsu],
        i
      ) => `${bun(o, kou)}\nreset role;\ninsert into k select ${i}, 'kou', j from kaeri;
${bun(o, otsu)}\nreset role;\ninsert into k select ${i}, 'otsu', j from kaeri;\ninsert into k select ${i}, 'sugata', z.x from (${SUGATA(n)}) z;`
    ).join('\n');
    const r = await sql(
      `begin;\n${mae}\ncreate temp table k (i int, na text, j jsonb);\n${tsukuru(c, o)}\n${q}\n${KESU}\ninsert into k select -1, 'nokori', to_jsonb(z.n) from (${NOKORI}) z;\nselect * from k;\nrollback;`
    );
    const v = (i, na) => r.find((x) => x.i === i && x.na === na).j;
    BAAI.forEach(([n, , , , a, b, s], i) => {
      kurabe(n + ' 返り', [kaeriJi(v(i, 'kou')), kaeriJi(v(i, 'otsu'))], [a, b]);
      kurabe(n + ' 姿', v(i, 'sugata'), s);
    });
    kurabe('片付けた 後に 残った 行', v(-1, 'nokori'), 0);
  } else {
    const [a] =
      await sql(`select to_regprocedure('public.dk_seikyu_hi(date,text,numeric,timestamptz,bigint)') is not null
      and to_regprocedure('daikome.dk_tebiki_mon()') is not null as ok`);
    if (!a.ok) throw new Error('①④ が 当たって いない（行は 作って いない）');
    try {
      await sql(`begin;\n${tsukuru(c, o)}\ncommit;`);
      for (const [n, hiN, kou, otsu, ka, kb, s] of BAAI) {
        const p = kaku(o, kou, 3);
        const q = matsu(1000).then(() => kaku(o, otsu, 0));
        // 片方が 転んでも 両方 終わってから 片付ける
        const [x, y] = (await Promise.allSettled([p, q])).map((r) => {
          if (r.status === 'rejected') throw r.reason;
          return r.value;
        });
        kurabe(n + ' 返り', [kaeriJi(x.j), kaeriJi(y.j)], [ka, kb]);
        kurabe(n + ' 乙は 甲の 確定を 待った（' + y.ms + 'ms）', y.ms > 1000, true);
        kurabe(n + ' 姿', (await sql(SUGATA(hiN)))[0].x, s);
      }
    } finally {
      await sql(`begin;\n${KESU}\ncommit;`);
      kurabe('残った 行', (await sql(NOKORI))[0].n, 0);
    }
  }
  console.log(aka ? '赤 ' + aka : '全部 合った');
  if (aka) process.exitCode = 5;
}
main().catch((e) => {
  console.error('NG: ' + (e && e.message ? e.message : e));
  process.exitCode = 1;
});
