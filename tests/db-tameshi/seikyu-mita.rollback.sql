-- ★M2b1 打った 請求書の 控えの 列（dk_shift_edits.seikyu_mita）の 確かめ★ 2027-01-02
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。apply-seikyu-mita.sql と apply-seikyu-mita-hikigane.sql と apply-naoshi-rireki.mjs --ateru の 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/seikyu-mita.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待）・ok
-- 日は 2099-11（本物の 行と 混ざらない）・端末は zz-sm。s1＝控えつきで 足す・s2＝控えなし・y1＝別の 会社の 回
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table t2 as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.owner_id <> (select o from t) order by c.created_at limit 1;
create temp table k (n text, v text);
create temp table e (n text, kitai text);
create temp table sh (na text primary key, id uuid);
insert into sh select x, gen_random_uuid() from unnest(array['s1','s2','y1']) x;
grant select on t, t2, sh to authenticated;
grant select, insert on k, e to authenticated;
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  select id, case when na = 'y1' then (select c from t2) else (select c from t) end, 'zz-sm',
         x.st, x.st + interval '1 hour', 3600, 1, 30000, 1000, false
    from sh cross join lateral (select case na when 's2' then '2099-11-01T12:00:00+09:00' else '2099-11-01T09:00:00+09:00' end::timestamptz st) x;
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen, seikyu_mita)
  select id, (select c from t2), 100, '100@@100@1' from sh where na = 'y1';

insert into k select 'A1 列＝text・null 可・決まった 値なし',
  (select data_type || '/' || is_nullable || '/' || coalesce(column_default, '-') from information_schema.columns
    where table_schema = 'daikome' and table_name = 'dk_shift_edits' and column_name = 'seikyu_mita');
insert into k select 'A2 窓＝20列・末尾', (select count(*) || '/' || (array_agg(column_name::text order by ordinal_position desc))[1]
  from information_schema.columns where table_schema = 'public' and table_name = 'dk_shift_edits');
insert into k select 'A3 窓＝見る 人の 権限', (select ('security_invoker=true' = any (reloptions))::text from pg_class where oid = 'public.dk_shift_edits'::regclass);
insert into e values ('A1 列＝text・null 可・決まった 値なし', 'text/YES/-'), ('A2 窓＝20列・末尾', '20/seikyu_mita'),
  ('A3 窓＝見る 人の 権限', 'true');

-- 持ち主（窓から 書く・読む）
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen, seikyu_mita)
  select id, (select c from t), 4000, '5000@1790000000000@4000@1790000000001' from sh where na = 's1';
insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen) select id, (select c from t), 4000 from sh where na = 's2';
insert into k select 'B1 持ち主が 窓から 書いて 読む', (select seikyu_yen || '/' || seikyu_mita from public.dk_shift_edits where shift_id = (select id from sh where na = 's1'));
insert into k select 'B2 送らない＝null（今の 画面）', (select seikyu_yen || '/' || coalesce(seikyu_mita, 'null') from public.dk_shift_edits where shift_id = (select id from sh where na = 's2'));
-- 古い 画面が 額だけ 打ち直す＝控えは 引き金で null（M2b2a apply-seikyu-mita-hikigane.sql を 当てた 後）
update public.dk_shift_edits set seikyu_yen = 4500 where shift_id = (select id from sh where na = 's1');
insert into k select 'B3 額だけ 直す＝控えなし', (select seikyu_yen || '/' || coalesce(seikyu_mita, 'null') from public.dk_shift_edits where shift_id = (select id from sh where na = 's1'));
insert into k select 'R1 別の 会社の 行＝0行', (select count(*)::text from public.dk_shift_edits where shift_id = (select id from sh where na = 'y1'));
with u as (update public.dk_shift_edits set seikyu_mita = 'x' where shift_id = (select id from sh where na = 'y1') returning 1)
  insert into k select 'R2 別の 会社の 行を 直す＝0行', (select count(*)::text from u);
insert into e values ('B1 持ち主が 窓から 書いて 読む', '4000/5000@1790000000000@4000@1790000000001'), ('B2 送らない＝null（今の 画面）', '4000/null'),
  ('B3 額だけ 直す＝控えなし', '4500/null'), ('R1 別の 会社の 行＝0行', '0'), ('R2 別の 会社の 行を 直す＝0行', '0');
update public.dk_shift_edits set seikyu_mita = '6000@@4500@2' where shift_id = (select id from sh where na = 's1');
reset role;

-- 編集の 記録
insert into k select 'N1 足した 時の 記録に 列が 残る', (select ato ->> 'seikyu_mita' from daikome.dk_naoshi_rireki
  where tbl = 'daikome.dk_shift_edits' and op = 'I' and pk ->> 'shift_id' = (select id::text from sh where na = 's1'));
insert into k select 'N2 直した 時の 記録（前→後）', (select string_agg(coalesce(mae ->> 'seikyu_mita', 'null') || '→' || coalesce(ato ->> 'seikyu_mita', 'null'), ',' order by coalesce(ato ->> 'seikyu_mita', '')) from daikome.dk_naoshi_rireki
  where tbl = 'daikome.dk_shift_edits' and op = 'U' and 'seikyu_mita' = any (kawatta) and pk ->> 'shift_id' = (select id::text from sh where na = 's1'));
insert into e values ('N1 足した 時の 記録に 列が 残る', '5000@1790000000000@4000@1790000000001'),
  ('N2 直した 時の 記録（前→後）', '5000@1790000000000@4000@1790000000001→null,null→6000@@4500@2');

select 'ALL' as n, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) = (select count(*) from e) and (select count(*) from k) = (select count(*) from e) as ok
union all
select * from (select e.n, k.v, e.kitai, k.v is not distinct from e.kitai from e left join k using (n) order by e.n) z;
rollback;
