-- ★K2 回を 外す／戻す・自動で 戻す の 確かめ★ 2026-12-04＝テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）
-- 当て方：apply-k2-shift-hazusu.sql を 当てた 後に node tests/db-tameshi/tameshi-rollback.mjs <worktree> この ファイル
--   （当てる 前は begin; の 後に apply-k2-shift-hazusu.sql を 挟んだ 写しを 流す＝関数ごと rollback）
-- 期待：
--   01 true/true（本番 11/27 1回目の 形＝0円0回・総距離1200m・総距離の直し0・電子0 を 外せる）
--   02 true/false（2度押し＝何もしない）
--   03 false/has_trips（代行の行）  04 false/has_trips（回数の直し 2）  05 false/has_trips（明細なしでも 運賃 null）
--   06 false/has_edits（最後の回の 高速代）  07 false/has_edits（expenses の 足した 実費）  08 false/running
--   09 false/no_shift（他社の 回）  10 false/no_company（会社の 無い 人）
--   11 false（外した回に［続ける］の 上げ直し＝ended_at が 伸びる ⇒ 自動で 戻る）
--   12 true（同じ値の 送り直し ⇒ 外れた まま）
--   13 false（外した回に trip_count=1 の upsert ⇒ 戻る）
--   14 false（外した回に dk_trips insert ⇒ 戻る）
--   15 true/true/false（戻す＝p_hazusu false）  a8 true/true（14 の 前に 外す）  11b true（外し直し）
--   16 note に「入力で外した」と「自動で 戻した」
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' limit 1;
create temp table t2 as
  select c.company_id c from daikome.dk_companies c
   where c.company_id <> (select c from t) limit 1;
create temp table k (n text, v text);
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, total_distance_m, actual_total_m, fare_total_yen, trip_count)
select x.id::uuid, (select c from t), 'zz-k2', x.st::timestamptz, x.en::timestamptz, 900, 1200, 0, x.fare, 0 from (values
  ('00000000-0000-4000-8000-0000000000a1', '2099-11-27T18:58:00+09:00', '2099-11-27T19:13:00+09:00', 0),
  ('00000000-0000-4000-8000-0000000000a2', '2099-11-27T20:00:00+09:00', '2099-11-27T20:15:00+09:00', 0),
  ('00000000-0000-4000-8000-0000000000a3', '2099-11-27T21:00:00+09:00', '2099-11-27T21:15:00+09:00', 0),
  ('00000000-0000-4000-8000-0000000000a4', '2099-11-27T22:00:00+09:00', '2099-11-27T22:15:00+09:00', null),
  ('00000000-0000-4000-8000-0000000000a5', '2099-11-27T23:00:00+09:00', '2099-11-27T23:15:00+09:00', 0),
  ('00000000-0000-4000-8000-0000000000a6', '2099-11-28T00:00:00+09:00', '2099-11-28T00:15:00+09:00', 0),
  ('00000000-0000-4000-8000-0000000000a7', '2099-11-28T01:00:00+09:00', null, 0),
  ('00000000-0000-4000-8000-0000000000a8', '2099-11-28T02:00:00+09:00', '2099-11-28T02:15:00+09:00', 0)
) x(id, st, en, fare);
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, fare_total_yen, trip_count, actual_total_m)
  select '00000000-0000-4000-8000-0000000000b1'::uuid, (select c from t2), 'zz-k2-ta', '2099-11-27T18:58:00+09:00', '2099-11-27T19:13:00+09:00', 900, 0, 0, 0;
insert into daikome.dk_shift_edits (shift_id, company_id, total_distance_m_naoshi, denshi_yen)
  select '00000000-0000-4000-8000-0000000000a1'::uuid, (select c from t), 0, 0;
insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, fare_yen)
  select '00000000-0000-4000-8000-0000000000a2'::uuid, (select c from t), 1, 0, 0;
insert into daikome.dk_shift_edits (shift_id, company_id, trip_count_naoshi)
  select '00000000-0000-4000-8000-0000000000a3'::uuid, (select c from t), 2;
insert into daikome.dk_shift_edits (shift_id, company_id, toll_yen)
  select '00000000-0000-4000-8000-0000000000a5'::uuid, (select c from t), 500;
insert into daikome.dk_shift_edits (shift_id, company_id, expenses)
  select '00000000-0000-4000-8000-0000000000a6'::uuid, (select c from t), '{"toll":0,"chuusha":300}'::jsonb;
-- 所有者として 呼ぶ
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
create temp table j (n text, r jsonb);
insert into j values ('01', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a1', true)::jsonb);
insert into j values ('02', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a1', true)::jsonb);
insert into j values ('03', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a2', true)::jsonb);
insert into j values ('04', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a3', true)::jsonb);
insert into j values ('05', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a4', true)::jsonb);
insert into j values ('06', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a5', true)::jsonb);
insert into j values ('07', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a6', true)::jsonb);
insert into j values ('08', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a7', true)::jsonb);
insert into j values ('09', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000b1', true)::jsonb);
insert into j values ('a8', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a8', true)::jsonb);
insert into k select n, coalesce(r->>'ok','') || '/' || coalesce(r->>'reason', r->>'changed', '') from j;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
insert into k select '10', coalesce(r->>'ok','') || '/' || coalesce(r->>'reason','') from (select public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a1', false)::jsonb r) x;
-- 端末（dk-sync-jobs）の 送り直しの 形
select set_config('request.jwt.claims', '', true);
update daikome.dk_shifts set ended_at = ended_at + interval '10 minute', elapsed_sec = 1500 where shift_id = '00000000-0000-4000-8000-0000000000a1';
insert into k select '11', excluded::text from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000a1';
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
insert into k select '11b', (public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a1', true)::jsonb->>'ok');
select set_config('request.jwt.claims', '', true);
update daikome.dk_shifts s set ended_at = s.ended_at, elapsed_sec = s.elapsed_sec, fare_total_yen = 0, trip_count = 0 where shift_id = '00000000-0000-4000-8000-0000000000a1';
insert into k select '12', excluded::text from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000a1';
update daikome.dk_shifts set trip_count = 1, fare_total_yen = 3000 where shift_id = '00000000-0000-4000-8000-0000000000a1';
insert into k select '13', excluded::text from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000a1';
-- a8 は 外れて いる ⇒ 明細だけ 先に 来る
insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, fare_yen)
  select '00000000-0000-4000-8000-0000000000a8'::uuid, (select c from t), 1, 1000, 2000;
insert into k select '14', excluded::text from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000a8';
-- 戻す
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
delete from daikome.dk_trips where shift_id = '00000000-0000-4000-8000-0000000000a8';
update daikome.dk_shifts set excluded = true where shift_id = '00000000-0000-4000-8000-0000000000a8';
insert into j values ('15', public.dk_shift_hazusu('00000000-0000-4000-8000-0000000000a8', false)::jsonb);
insert into k select '15', (select r->>'ok' || '/' || (r->>'changed') from j where n = '15') || '/' || excluded::text
  from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000a8';
insert into k select '16', note from daikome.dk_shifts where shift_id = '00000000-0000-4000-8000-0000000000a1';
select n, v from k order by n;
rollback;
