-- ★M2b2a 控えを 知らない 画面が 打った 時の 引き金の 確かめ★ 2027-01-02（定め＝sadame_m2b2a_hikigane_v4.md の 出来事の 表）
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。apply-seikyu-mita.sql と apply-seikyu-mita-hikigane.sql の 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/seikyu-mita-hikigane.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待）・ok
-- 全部 authenticated の 持ち主で ★窓 public.dk_shift_edits への upsert★（画面と 同じ 道）。日は 2099-11・端末は zz-mh*
-- 場合ごとに 車を 分ける：<車>1・<車>2＝同じ 車・同じ 日の 2回。控え K1＝'5000@@4000@1' K2＝'5000@@1000@1'
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table t2 as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.owner_id <> (select o from t) order by c.created_at limit 1;
create temp table e (n text, v text, kitai text);
create temp table sh (na text primary key, dev text, st timestamptz, id uuid default gen_random_uuid());
insert into sh (na, dev, st)
  select d || i, 'zz-mh-' || d, ('2099-11-01T' || (case i when 1 then '09' else '12' end) || ':00:00+09:00')::timestamptz
    from unnest(array['a','b','c','d','e','f','g','h','i','j','k','z']) d, generate_series(1, 2) i;
-- 日の 境（日本の 0時）：m1＝11/1 23:30、m2＝11/2 00:10、m3＝11/1 00:00
insert into sh (na, dev, st) values ('m1', 'zz-mh-m', '2099-11-01T23:30:00+09:00'), ('m2', 'zz-mh-m', '2099-11-02T00:10:00+09:00'), ('m3', 'zz-mh-m', '2099-11-01T00:00:00+09:00');
-- y1＝別の 会社・車の 名前と 日は a と 同じ
insert into sh (na, dev, st) values ('y1', 'zz-mh-a', '2099-11-01T10:00:00+09:00');
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  select id, case when na = 'y1' then (select c from t2) else (select c from t) end, dev, st, st + interval '20 minutes', 1200, 1, 30000, 1000, false from sh;
-- 控えを 知って いる 画面が 前に 打った 姿（b1・i1 は 行なし）
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen, seikyu_mita)
  select id, case when na = 'y1' then (select c from t2) else (select c from t) end,
         case when na like '%2' then 1000 else 4000 end, case when na like '%2' then '5000@@1000@1' else '5000@@4000@1' end
    from sh where na not in ('b1', 'i1');
grant select on t, t2, sh to authenticated;
grant select, insert on e to authenticated;
-- 出た 値＝「1回目の額/控え 2回目の額/控え」（控えは 在る＝有・無い＝無）
create function pg_temp.mi(d text) returns text language sql as $f$
  select string_agg(coalesce(x.seikyu_yen::text, '空') || '/' || (case when x.seikyu_mita is null then '無' else '有' end), ' ' order by s.na)
    from sh s left join public.dk_shift_edits x on x.shift_id = s.id where s.na ~ ('^' || d || '[0-9]$') $f$;
create function pg_temp.sid(x text) returns uuid language sql as $f$ select id from sh where na = x $f$;
create function pg_temp.co() returns uuid language sql as $f$ select c from t $f$;

select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
set local role authenticated;
-- 古い 画面の 保存＝控えの 列を 送らない upsert
create function pg_temp.furui(x text, n int) returns void language sql as $f$
  insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen, updated_at) values (pg_temp.sid(x), pg_temp.co(), n, now())
  on conflict (shift_id) do update set company_id = excluded.company_id, seikyu_yen = excluded.seikyu_yen, updated_at = excluded.updated_at $f$;

insert into e select '01 当てただけ＝控えは 残る', pg_temp.mi('z'), '4000/有 1000/有';
select pg_temp.furui('a1', 4000);
insert into e select '02 古い 画面で 同じ 4,000', pg_temp.mi('a'), '4000/無 1000/無';
select pg_temp.furui('c1', 3500);
insert into e select '03 古い 画面で 3,500', pg_temp.mi('c'), '3500/無 1000/無';
select pg_temp.furui('b1', 3000);
insert into e select '04 行が 無い＝挿入 3,000', pg_temp.mi('b'), '3000/無 1000/無';
select pg_temp.furui('d1', null);
insert into e select '05 古い 画面で 空に する', pg_temp.mi('d'), '空/無 1000/有';
select pg_temp.furui('e1', 0);
insert into e select '06 古い 画面で 0（請求書なし）', pg_temp.mi('e'), '0/無 1000/無';
insert into public.dk_shift_edits (shift_id, company_id, toll_yen, updated_at) values (pg_temp.sid('f1'), pg_temp.co(), 500, now())
  on conflict (shift_id) do update set company_id = excluded.company_id, toll_yen = excluded.toll_yen, updated_at = excluded.updated_at;
insert into e select '07 高速代だけ', pg_temp.mi('f'), '4000/有 1000/有';
-- 新しい 画面：㋐使われて いなかった 行を 空に（見た 額・控えの 条件つき）→㋑打った 行
update public.dk_shift_edits set seikyu_yen = null, seikyu_mita = null where shift_id = pg_temp.sid('g2') and seikyu_yen = 1000 and seikyu_mita = '5000@@1000@1';
insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen, seikyu_mita, updated_at) values (pg_temp.sid('g1'), pg_temp.co(), 3000, '6000@@3000@2', now())
  on conflict (shift_id) do update set seikyu_yen = excluded.seikyu_yen, seikyu_mita = excluded.seikyu_mita, updated_at = excluded.updated_at;
insert into e select '08 新しい 画面の 2本', pg_temp.mi('g'), '3000/有 空/無';
-- 新しい 画面で 同じ 額を もう一度（4つ目が 違う）
insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen, seikyu_mita, updated_at) values (pg_temp.sid('h1'), pg_temp.co(), 4000, '5000@@4000@9', now())
  on conflict (shift_id) do update set seikyu_yen = excluded.seikyu_yen, seikyu_mita = excluded.seikyu_mita, updated_at = excluded.updated_at;
insert into e select '09 新しい 画面で 同じ 額', pg_temp.mi('h'), '4000/有 1000/有';
-- 1本の 配列に 同じ 車日の 2行（古い 画面の 形）＝転ばない
insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen) values (pg_temp.sid('i1'), pg_temp.co(), 3000), (pg_temp.sid('i2'), pg_temp.co(), 1000)
  on conflict (shift_id) do update set seikyu_yen = excluded.seikyu_yen;
insert into e select '10 配列 1本で 2行', pg_temp.mi('i'), '3000/無 1000/無';
-- 関数と 同じ：額を null に するだけ
update public.dk_shift_edits set seikyu_yen = null where shift_id = pg_temp.sid('j1');
insert into e select '11 額を null に する 直し', pg_temp.mi('j'), '空/無 1000/有';
select pg_temp.furui('m1', 3000);
insert into e select '12 日の 境（23:30 に 打つ・次の 日 0:10 は 残る・同じ 日 0:00 は 外れる）', pg_temp.mi('m'), '3000/無 1000/有 4000/無';
insert into e select '13 触って いない 車は そのまま', pg_temp.mi('k'), '4000/有 1000/有';
reset role;
insert into e select '14 別の 会社の 同じ 名前の 車', (select seikyu_yen || '/' || seikyu_mita from daikome.dk_shift_edits where shift_id = pg_temp.sid('y1')), '4000/5000@@4000@1';

select 'ALL' as n, (select count(*) from e where v is not distinct from kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select bool_and(v is not distinct from kitai) from e) as ok
union all
select * from (select n, v, kitai, v is not distinct from kitai from e order by n) z;
rollback;
