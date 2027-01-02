-- ★M1c-a の 速さ★ 2027-01-02：本番（01-02＝乗車 2014・回 213・手の日 23・明細 1855）より 多い 行で 測る。テスト線の 倉庫だけ・必ず rollback
--   前：node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/te-jun-hayasa.rollback.sql
--   後：同じ 命令の 後ろに supabase/apply-te-jun.sql supabase/apply-seikyu-hi-kuchi.sql（★④ は 並べない★＝門が 手の日を 入れさせない）
--   入れる 行＝120日×2台：回 240・乗車 2400・手の日 240・明細 3000（ダイコメ発 1200）。出し＝動き ごとの ミリ秒
begin;
create temp table t as select c.company_id c, c.owner_id o from daikome.dk_companies c
  where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table k (jun serial, n text, ms numeric, gyou int);
grant select on t to authenticated;
grant all on k, k_jun_seq to authenticated;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create temp table s as select gen_random_uuid() id, d, 'zz-th-' || v dev, ((('2020-01-01'::date + d)::text || 'T18:00:00+09:00')::timestamptz) st
  from generate_series(0, 119) d, generate_series(1, 2) v;
create function pg_temp.haka(p_n text, p_q text) returns void language plpgsql as $f$
declare a timestamptz := clock_timestamp(); g int;
begin execute p_q; get diagnostics g = row_count;
  insert into k (n, ms, gyou) values (p_n, round(extract(epoch from clock_timestamp() - a)::numeric * 1000, 1), g); end; $f$;
insert into daikome.dk_device_labels (company_id, device_id, label) select t.c, 'zz-th-' || v, 'TH' || v from t, generate_series(1, 2) v;
select pg_temp.haka('回 240 入れる', $q$insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, excluded)
  select s.id, t.c, s.dev, s.st, s.st + interval '6 hours', 21600, 10, 20000, false from s, t$q$);
select pg_temp.haka('乗車 2400 入れる', $q$insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, payment_type, fare_yen, started_at)
  select s.id, t.c, i, 1000, case when i % 2 = 0 then 'seikyu' else 'denshi' end, 2000, s.st + i * interval '20 minutes' from s, t, generate_series(1, 10) i$q$);
select pg_temp.haka('明細 ダイコメ発 1200 入れる', $q$insert into daikou.meisai (id, user_id, company, date, destination, amount, note, extra)
  select gen_random_uuid(), t.o, 'zz-th', ('2020-01-01'::date + s.d), 'x', 2000, '', jsonb_build_object('dk_source', 'daikome', 'dk_ref', s.dev || ':' || floor(extract(epoch from s.st) * 1000)::bigint || ':' || i)
  from s, t, generate_series(2, 10, 2) i$q$);
select pg_temp.haka('明細 手打ち 1800 入れる', $q$insert into daikou.meisai (id, user_id, company, date, destination, amount, note, extra)
  select gen_random_uuid(), t.o, 'zz-th', ('2020-01-01'::date + i % 120), 'y', 1000, '', '{}'::jsonb from t, generate_series(1, 1800) i$q$);
select pg_temp.haka('手の日 240 入れる', $q$insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen, seikyu_yen, updated_at)
  select t.c, ('2020-01-01'::date + s.d), s.dev, 8000, 9000, now() from s, t$q$);
select pg_temp.haka('乗車 1回分 送り直す', $q$update daikome.dk_trips set fare_yen = 2100 where shift_id = (select id from s order by st limit 1)$q$);
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.haka('窓 1か月', $q$create temp table r1 as select * from public.dk_manual_days where work_date between '2020-02-01' and '2020-02-29'$q$);
select pg_temp.haka('窓 全部', $q$create temp table r2 as select * from public.dk_manual_days$q$);
select pg_temp.haka('手の日 1行 直す', $q$update public.dk_manual_days set seikyu_yen = 9500 where device_id = 'zz-th-1' and work_date = '2020-02-10'$q$);
reset role;
select pg_temp.haka('明細 1行 直す', $q$update daikou.meisai set amount = 2200 where id = (select d.id from daikou.meisai d, t where d.user_id = t.o and d.company = 'zz-th' and d.date = '2020-02-11' and d.destination = 'x' order by d.id limit 1)$q$);
select pg_temp.haka('明細 まとめて 200 直す', $q$update daikou.meisai set amount = amount + 100 where id in (select d.id from daikou.meisai d, t where d.user_id = t.o and d.company = 'zz-th' and d.destination = 'x' order by d.date limit 200)$q$);
select pg_temp.haka('明細 まとめて 1200 消す印', $q$update daikou.meisai d set deleted_at = now() from t where d.user_id = t.o and d.company = 'zz-th' and d.destination = 'x'$q$);
select n, ms, gyou from k order by jun;
rollback;
