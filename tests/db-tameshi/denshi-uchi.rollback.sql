-- ★DENSHI1a 打った 電子決済を 空に 戻す 引き金と 印を 消す 口 の 確かめ★ 2026-12-19＝テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）
-- 定め＝reports/daikome_denshi1a_v6.md「試験」
-- 当て方：apply-denshi-uchi.sql と apply-denshi-uchi.mjs --ateru の 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/denshi-uchi.rollback.sql
-- 回（端末 zz-du・2099-11-27 日本時間）：c1 18:00（メーター 1000）・c2 20:00（外した 回）・c3 23:30・
--   c4 翌 01:00（別の 日）・d1 別の 車（zz-du2）同じ 日。値は「打った額/消えた額」（- ＝null）
-- 期待：
--   00 true/lock_timeout=3s/true（引き金の 関数は definer・lock_timeout・authenticated は 口だけ 呼べる）
--   01 1500/-|700/-|0/-|800/-|900/-（同じ 額・請求書・運賃・明細の 行・0 と null の insert では 空に ならない）
--   02 -/1500|-/700|-/0|800/-|900/-|-（額が 変わる→その 車日の 全部の 回が 空・外した 回も・別の 日／車は 残る・印 無し）
--   03 0|-/1100|-/600（insert の PayPay 500→空・新しい 回の edits は 無い）
--   04 23514（負は check で 入らない）
--   05 1300/1100|1600|true（空に するが 転ぶ→業務の 額は 入る・印が 立つ・打った 額は 残る）
--   06 false/no_shift|true（他社の 持ち主は 触れない・印は 残る）  07 false/no_company
--   08 true/true|-/-|-/-|200/-|800/55|900/-|0（口：車日の 全部の 回の 印と 消えた額を null・印が 在ったので 保存した c3 以外は 空・別の 日は 残る）
--   09 null（通ったら 立っていた 印を 消す）
--   10 true/false|450/-（印が 無い 時は 打った 額を 残し 消えた額だけ 消す）
--   11 false/has_edits（K2：打った 電子決済 0 の 回は 外せない）  12 true（履歴の ato に 新しい 列）
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' limit 1;
create temp table t2 as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.company_id <> (select c from t) and c.owner_id is not null
     and c.owner_id <> (select o from t) limit 1;
create temp table k (n text, v text);
select set_config('request.jwt.claims', '', true);

-- 00 関数の 決まり
insert into k select '00',
  (select p.prosecdef::text from pg_proc p where p.oid = 'daikome.dk_denshi_uchi_kara()'::regprocedure) || '/' ||
  (select array_to_string(array(select x from unnest(p.proconfig) x where x like 'lock_timeout%'), ',') from pg_proc p where p.oid = 'daikome.dk_denshi_uchi_kara()'::regprocedure) || '/' ||
  (has_function_privilege('authenticated', 'public.dk_denshi_uchi_mita(uuid)', 'execute')
   and not has_function_privilege('anon', 'public.dk_denshi_uchi_mita(uuid)', 'execute'))::text;

insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, fare_total_yen, trip_count, excluded, denshi_meter_yen)
select x.id::uuid, (select c from t), x.dev, x.st::timestamptz, x.st::timestamptz + interval '15 minute', 900, 0, 0, x.ex, x.dm from (values
  ('00000000-0000-4000-8000-0000000000c1', 'zz-du',  '2099-11-27T18:00:00+09:00', false, 1000),
  ('00000000-0000-4000-8000-0000000000c2', 'zz-du',  '2099-11-27T20:00:00+09:00', true,  null),
  ('00000000-0000-4000-8000-0000000000c3', 'zz-du',  '2099-11-27T23:30:00+09:00', false, null),
  ('00000000-0000-4000-8000-0000000000c4', 'zz-du',  '2099-11-28T01:00:00+09:00', false, 300),
  ('00000000-0000-4000-8000-0000000000d1', 'zz-du2', '2099-11-27T19:00:00+09:00', false, 400)
) x(id, dev, st, ex, dm);
insert into daikome.dk_shift_edits (shift_id, company_id, denshi_uchi_yen)
select x.id::uuid, (select c from t), x.y from (values
  ('00000000-0000-4000-8000-0000000000c1', 1500),
  ('00000000-0000-4000-8000-0000000000c2', 700),
  ('00000000-0000-4000-8000-0000000000c3', 0),
  ('00000000-0000-4000-8000-0000000000c4', 800),
  ('00000000-0000-4000-8000-0000000000d1', 900)
) x(id, y);

create temp view v as
  select s.shift_id, coalesce(e.denshi_uchi_yen::text, '-') || '/' || coalesce(e.denshi_uchi_kieta::text, '-') as uk
    from daikome.dk_shifts s left join daikome.dk_shift_edits e on e.shift_id = s.shift_id
   where s.device_id in ('zz-du', 'zz-du2');
create temp table ids (a text, id uuid);
insert into ids values ('c1', '00000000-0000-4000-8000-0000000000c1'), ('c2', '00000000-0000-4000-8000-0000000000c2'),
  ('c3', '00000000-0000-4000-8000-0000000000c3'), ('c4', '00000000-0000-4000-8000-0000000000c4'),
  ('d1', '00000000-0000-4000-8000-0000000000d1'), ('c5', '00000000-0000-4000-8000-0000000000c5');

-- 01 空に ならない 変化
update daikome.dk_shifts set denshi_meter_yen = 1000 where shift_id = (select id from ids where a = 'c1');
update daikome.dk_shift_edits set seikyu_yen = 300 where shift_id = (select id from ids where a = 'c1');
update daikome.dk_shift_edits set seikyu_yen = null where shift_id = (select id from ids where a = 'c1');
update daikome.dk_shifts set fare_total_yen = 5000, trip_count = 2 where shift_id = (select id from ids where a = 'c1');
insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, fare_yen)
  select (select id from ids where a = 'c1'), (select c from t), 1, 1000, 5000;
update daikome.dk_shifts set denshi_meter_yen = 0 where shift_id = (select id from ids where a = 'c3');
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, fare_total_yen, trip_count, denshi_meter_yen)
select x.id::uuid, (select c from t), 'zz-du', x.st::timestamptz, x.st::timestamptz + interval '5 minute', 300, 0, 0, x.dm from (values
  ('00000000-0000-4000-8000-0000000000c6', '2099-11-27T21:00:00+09:00', 0),
  ('00000000-0000-4000-8000-0000000000c7', '2099-11-27T21:30:00+09:00', null)
) x(id, st, dm);
insert into k select '01', string_agg(v.uk, '|' order by ids.a) from ids join v on v.shift_id = ids.id where ids.a in ('c1','c2','c3','c4','d1');

-- 02 額が 変わる
update daikome.dk_shifts set denshi_meter_yen = 1200 where shift_id = (select id from ids where a = 'c1');
insert into k select '02', string_agg(v.uk, '|' order by ids.a) || '|' ||
  coalesce((select denshi_uchi_ochi_at::text from daikome.dk_shifts where shift_id = (select id from ids where a = 'c1')), '-')
  from ids join v on v.shift_id = ids.id where ids.a in ('c1','c2','c3','c4','d1');

-- 03 insert の PayPay
update daikome.dk_shift_edits set denshi_uchi_yen = 1100 where shift_id = (select id from ids where a = 'c1');
update daikome.dk_shift_edits set denshi_uchi_yen = 600 where shift_id = (select id from ids where a = 'c2');
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, fare_total_yen, trip_count, denshi_meter_yen)
  select (select id from ids where a = 'c5'), (select c from t), 'zz-du', '2099-11-27T22:00:00+09:00', '2099-11-27T22:10:00+09:00', 600, 500, 1, 500;
insert into k select '03',
  (select count(*)::text from daikome.dk_shift_edits where shift_id = (select id from ids where a = 'c5')) || '|' ||
  (select uk from v where shift_id = (select id from ids where a = 'c1')) || '|' ||
  (select uk from v where shift_id = (select id from ids where a = 'c2'));

-- 04 負は 入らない
do $t$
begin
  update daikome.dk_shift_edits set denshi_uchi_yen = -1 where shift_id = '00000000-0000-4000-8000-0000000000c1';
  insert into pg_temp.k values ('04', 'haitta');
exception when others then
  insert into pg_temp.k values ('04', sqlstate);
end;
$t$;

-- 05 空に するが 転ぶ（倉庫の 決まりで わざと 割る）→ 業務は 入る・印
update daikome.dk_shift_edits set denshi_uchi_yen = 1300 where shift_id = (select id from ids where a = 'c1');
update daikome.dk_shift_edits set denshi_uchi_yen = 200 where shift_id = (select id from ids where a = 'c3');
update daikome.dk_shift_edits set denshi_uchi_kieta = 55 where shift_id = (select id from ids where a = 'c4');
alter table daikome.dk_shift_edits add constraint zz_denshi_kowasu check (denshi_uchi_yen is not null or shift_id <> '00000000-0000-4000-8000-0000000000c1'::uuid) not valid;
update daikome.dk_shifts set denshi_meter_yen = 1600 where shift_id = (select id from ids where a = 'c1');
alter table daikome.dk_shift_edits drop constraint zz_denshi_kowasu;
insert into k select '05',
  (select uk from v where shift_id = (select id from ids where a = 'c1')) || '|' ||
  (select denshi_meter_yen::text || '|' || (denshi_uchi_ochi_at is not null)::text from daikome.dk_shifts where shift_id = (select id from ids where a = 'c1'));

-- 06 他社の 持ち主 ／ 07 会社の 無い 人
select set_config('request.jwt.claims', json_build_object('sub', (select o from t2), 'role', 'authenticated')::text, true);
insert into k select '06', (r->>'ok') || '/' || coalesce(r->>'reason', '') || '|' ||
  (select (denshi_uchi_ochi_at is not null)::text from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000c1')
  from (select public.dk_denshi_uchi_mita('00000000-0000-4000-8000-0000000000c1')::jsonb r) x;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
insert into k select '07', (r->>'ok') || '/' || coalesce(r->>'reason', '')
  from (select public.dk_denshi_uchi_mita('00000000-0000-4000-8000-0000000000c1')::jsonb r) x;

-- 08 持ち主が c3（印の 在る c1 と 別の 回）を 保存した 後に 口
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
create temp table j (r jsonb);
insert into j select public.dk_denshi_uchi_mita('00000000-0000-4000-8000-0000000000c3')::jsonb;
select set_config('request.jwt.claims', '', true);
insert into k select '08', (select (r->>'ok') || '/' || (r->>'ochi') from j) || '|' ||
  string_agg(v.uk, '|' order by ids.a) || '|' ||
  (select count(*)::text from daikome.dk_shifts where device_id = 'zz-du' and denshi_uchi_ochi_at is not null
     and started_at < '2099-11-28T00:00:00+09:00')
  from ids join v on v.shift_id = ids.id where ids.a in ('c1','c2','c3','c4','d1');

-- 09 通ったら 印を 消す
update daikome.dk_shifts set denshi_uchi_ochi_at = now() where shift_id = (select id from ids where a = 'c4');
update daikome.dk_shifts set denshi_meter_yen = 350 where shift_id = (select id from ids where a = 'c4');
insert into k select '09', coalesce((select denshi_uchi_ochi_at::text from daikome.dk_shifts where shift_id = (select id from ids where a = 'c4')), 'null');

-- 10 印が 無い 時の 口
update daikome.dk_shift_edits set denshi_uchi_yen = 450, denshi_uchi_kieta = 99 where shift_id = (select id from ids where a = 'd1');
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
delete from j;
insert into j select public.dk_denshi_uchi_mita('00000000-0000-4000-8000-0000000000d1')::jsonb;
-- 口の 書いた 物は 次の 文から 見える（同じ 文の 中は 前の 姿）
insert into k select '10', (select (r->>'ok') || '/' || (r->>'ochi') from j) || '|' ||
  (select uk from v where shift_id = '00000000-0000-4000-8000-0000000000d1');

-- 11 K2：打った 電子決済が 0 でも 外させない（has_edits）／12 履歴の 関数の ato に 新しい 列
select set_config('request.jwt.claims', '', true);
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, total_distance_m, actual_total_m, fare_total_yen, trip_count)
  select '00000000-0000-4000-8000-0000000000e1'::uuid, (select c from t), 'zz-du3', '2099-11-27T18:00:00+09:00', '2099-11-27T18:10:00+09:00', 600, 0, 0, 0, 0;
insert into daikome.dk_shift_edits (shift_id, company_id, denshi_uchi_yen)
  select '00000000-0000-4000-8000-0000000000e1'::uuid, (select c from t), 0;
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
insert into k select '11', (r->>'ok') || '/' || coalesce(r->>'reason', '')
  from (select public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000e1', true)::jsonb r) x;
insert into k select '12', (pg_get_functiondef('daikome.dk_naoshi_kiroku()'::regprocedure) like '%''denshi_uchi_kieta'', s.j -> ''denshi_uchi_kieta''%')::text;

select n, v from k order by n;
rollback;
