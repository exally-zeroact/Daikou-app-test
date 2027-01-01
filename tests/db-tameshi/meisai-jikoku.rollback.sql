-- ★M2a メーターが 額を 変えた 時刻（窓 dk_meisai_gyoumu_goukei の saigo）の 確かめ★ 2027-01-02
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。窓を 当てた 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/meisai-jikoku.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待）・ok
-- 日は 2099-11（本物の 行と 混ざらない）・端末は zz-mj-c。業務は 1日 1本（s1＝11-01 … s7＝11-07）
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table k (n text, v text);
create temp table e (n text, kitai text);
create temp table sh (na text primary key, id uuid, st timestamptz);
create temp table me (na text primary key, id uuid);
grant select on t, sh, me to authenticated;
grant select, insert on k, e to authenticated;
insert into daikome.dk_device_labels (company_id, device_id, label) select (select c from t), 'zz-mj-c', 'TGMJ';
insert into sh (na, id, st)
  select 's' || i, gen_random_uuid(), ('2099-11-0' || i || 'T09:00:00+09:00')::timestamptz from generate_series(1, 7) i;
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  select id, (select c from t), 'zz-mj-c', st, st + interval '1 hour', 3600, 1, 1000, 1000, false from sh;
-- 入力の 直し（dk_meisai_naosu）が 見る 端末と 乗車
insert into daikome.dk_company_devices (company_id, device_id) select (select c from t), 'zz-mj-c';
insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, fare_yen, payment_type)
  select id, (select c from t), 1, 1000, 5000, 'invoice' from sh where na = 's1';
insert into me (na, id) select x, gen_random_uuid()
  from unnest(array['a1','a2','b1','b2','c1','d1','d2','d3','e1','f1','g1']) x;
-- at＝extra.dk_meter_at に 入れる 字（null＝印なし）・del＝消した 時刻・手＝車つきの 手の行
insert into daikou.meisai (id, user_id, company, date, destination, amount, extra, deleted_at)
select (select id from me where na = x.na), (select o from t), 'MJ客', (s.st at time zone 'Asia/Tokyo')::date, 'MJ行き', x.amt,
  case when x.te then '{"dk_car":"TGMJ"}'::jsonb
       else jsonb_strip_nulls(jsonb_build_object('dk_source', 'daikome',
         'dk_ref', 'zz-mj-c:' || floor(extract(epoch from s.st) * 1000)::bigint || ':' || x.nan, 'dk_meter_at', x.at)) end,
  x.del::timestamptz
  from (values
  ('a1', 's1', 1, 5000, '4097000000000', null, false),
  ('a2', 's1', 2, 3000, '4097000001500', null, false),
  ('b1', 's2', 1, 5000, '4097000000000', null, false),
  ('b2', 's2', 2, 2000, '4097000000000', '2099-11-03T00:00:00Z', false),
  ('c1', 's3', 1, 2000, null, '2099-11-04T00:00:00Z', false),
  ('d1', 's4', 1, 1000, 'abc', null, false),
  ('d2', 's4', 2, 100, '40970000000009', null, false),
  ('d3', 's4', 3, 10, '-409700000000', null, false),
  ('e1', 's5', 0, 700, null, null, true),
  ('f1', 's6', 1, 1234, null, null, false),
  ('g1', 's7', 1, 900, '4097606400000', '2099-11-04T00:00:00Z', false)
) x(na, s, nan, amt, at, del, te) join sh s on s.na = x.s;

select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into k select z.n, coalesce((select g.goukei || '/' || g.kensuu || '/' || coalesce((extract(epoch from g.saigo) * 1000)::bigint::text, 'null')
    from public.dk_meisai_gyoumu_goukei g where g.shift_id = (select id from sh where na = z.s)), 'none')
  from (values ('S1 2行＝新しい方の 時刻', 's1'), ('S2 1行 外した＝外した 時刻', 's2'), ('S3 消した行だけ＝0円・0行・時刻あり', 's3'),
    ('S4 壊れた 印＝null で 読める', 's4'), ('S5 手の行だけ＝null', 's5'), ('S6 印の 無い 古い行＝null', 's6'),
    ('S7 印が 消した 時刻より 後＝印', 's7')) z(n, s);
insert into e values
  ('S1 2行＝新しい方の 時刻', '8000/2/4097000001500'),
  ('S2 1行 外した＝外した 時刻', '5000/1/' || (extract(epoch from '2099-11-03T00:00:00Z'::timestamptz) * 1000)::bigint),
  ('S3 消した行だけ＝0円・0行・時刻あり', '0/0/' || (extract(epoch from '2099-11-04T00:00:00Z'::timestamptz) * 1000)::bigint),
  ('S4 壊れた 印＝null で 読める', '1110/3/null'),
  ('S5 手の行だけ＝null', '700/1/null'),
  ('S6 印の 無い 古い行＝null', '1234/1/null'),
  ('S7 印が 消した 時刻より 後＝印', '0/0/4097606400000');
insert into k select 'N1 入力の 直し＝印が 残る',
  (select r->>'ok' from (select public.dk_meisai_naosu((select id from me where na = 'a1'), 5100, 5000)::jsonb r) x);
insert into k select 'N2 直した 後の 窓',
  (select g.goukei || '/' || g.kensuu || '/' || (extract(epoch from g.saigo) * 1000)::bigint from public.dk_meisai_gyoumu_goukei g where g.shift_id = (select id from sh where na = 's1'));
insert into e values ('N1 入力の 直し＝印が 残る', 'true'), ('N2 直した 後の 窓', '8100/2/4097000001500');
-- 別の 人には 1行も 見えない
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
insert into k select 'R1 別の 人＝0行', (select count(*)::text from public.dk_meisai_gyoumu_goukei g where g.shift_id in (select id from sh));
insert into e values ('R1 別の 人＝0行', '0');
reset role;

select 'ALL' as n, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) = (select count(*) from e) and (select count(*) from k) = (select count(*) from e) as ok
union all
select * from (select e.n, k.v, e.kitai, k.v is not distinct from e.kitai from e left join k using (n) order by e.n) z;
rollback;
