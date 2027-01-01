-- ★M1 手入力の 日の 門（dk_tebiki_mon）と 3b の 確かめ★ 2027-01-02＝テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）
-- 定め＝reports/daikome_kotoba_2027-01-01/sadame_m1_v4.md「試験」
-- 当て方：apply-tebiki-mon.mjs --mon --ateru と --musubu --ateru の 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/tebiki-mon.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待・手で 書いた）・ok
-- 車（日は 2099-12-01 日本時間）：a＝手入力 5000/3000 の 後に メーターが 届いた・b＝外した 回だけ・c＝回 無し・d＝行は 無く 回だけ 在る
--   e＝手入力の 後に 翌日 0時の 回（別の 日）・f＝同じ 端末の 名前で 他社の 回だけ
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table t2 as
  select c.company_id c from daikome.dk_companies c
   where c.company_id <> (select c from t) and c.status = 'on' order by c.created_at limit 1;
create temp table k (n text, v text);
create temp table e (n text, kitai text);
select set_config('request.jwt.claims', '', true);

insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen, seikyu_yen, hours)
select (select c from t), '2099-12-01'::date, x.d, x.dy, x.sy, 5 from (values
  ('zz-tm-a', 5000, 3000), ('zz-tm-b', 5000, 3000), ('zz-tm-c', 5000, 3000), ('zz-tm-e', 5000, 3000), ('zz-tm-f', 5000, 3000)
) x(d, dy, sy);
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, fare_total_yen, trip_count, excluded)
select gen_random_uuid(), x.co, x.d, x.st::timestamptz, x.st::timestamptz + interval '1 hour', 3600, 0, 0, x.ex from (values
  ((select c from t), 'zz-tm-a', '2099-12-01T00:00:00+09:00', false),
  ((select c from t), 'zz-tm-b', '2099-12-01T18:00:00+09:00', true),
  ((select c from t), 'zz-tm-d', '2099-12-01T23:59:00+09:00', false),
  ((select c from t), 'zz-tm-e', '2099-12-02T00:00:00+09:00', false),
  ((select c from t2), 'zz-tm-f', '2099-12-01T18:00:00+09:00', false)
) x(co, d, st, ex);

-- 1本 試して「tooru」か 符号を 書く
create function pg_temp.tamesu(p_n text, p_kitai text, p_sql text) returns void language plpgsql as $d$
begin
  insert into e values (p_n, p_kitai);
  begin
    execute p_sql;
    insert into k values (p_n, 'tooru');
  exception when others then
    insert into k values (p_n, sqlstate);
  end;
end $d$;
create function pg_temp.up(p_d text, p_dy int, p_sy int, p_h int) returns text language sql as $d$
  select format('insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen, seikyu_yen, hours) values (%L, %L, %L, %s, %s, %s)
    on conflict (company_id, work_date, device_id) do update set denshi_yen = excluded.denshi_yen, seikyu_yen = excluded.seikyu_yen, hours = excluded.hours',
    (select c from t), '2099-12-01', p_d, coalesce(p_dy::text, 'null'), coalesce(p_sy::text, 'null'), p_h);
$d$;
select pg_temp.tamesu('01 勤務あり・電子決済を変える＝拒む', 'DK001', 'update daikome.dk_manual_days set denshi_yen = 6000 where device_id = ''zz-tm-a''');
select pg_temp.tamesu('02 勤務あり・請求書を変える＝拒む', 'DK001', 'update daikome.dk_manual_days set seikyu_yen = 0 where device_id = ''zz-tm-a''');
select pg_temp.tamesu('03 勤務あり・時間だけ＝通る', 'tooru', 'update daikome.dk_manual_days set hours = 6 where device_id = ''zz-tm-a''');
select pg_temp.tamesu('04 勤務あり・upsert 同じ額＝通る', 'tooru', pg_temp.up('zz-tm-a', 5000, 3000, 7));
select pg_temp.tamesu('05 勤務あり・upsert 違う額＝拒む', 'DK001', pg_temp.up('zz-tm-a', 5001, 3000, 7));
select pg_temp.tamesu('06 外した回だけ＝通る', 'tooru', pg_temp.up('zz-tm-b', 1, 2, 5));
select pg_temp.tamesu('07 回なし＝通る', 'tooru', pg_temp.up('zz-tm-c', 1, 2, 5));
select pg_temp.tamesu('08 新しい行・勤務あり・額あり＝拒む', 'DK001', pg_temp.up('zz-tm-d', 0, 100, 5));
select pg_temp.tamesu('09 新しい行・勤務あり・額なし(0と空)＝通る', 'tooru', pg_temp.up('zz-tm-d', 0, null, 5));
select pg_temp.tamesu('10 空と0の入れ替え＝通る', 'tooru', pg_temp.up('zz-tm-d', 0, 0, 5));
select pg_temp.tamesu('11 翌日0時の回だけ＝通る', 'tooru', pg_temp.up('zz-tm-e', 1, 2, 5));
select pg_temp.tamesu('12 他社の回だけ＝通る', 'tooru', pg_temp.up('zz-tm-f', 1, 2, 5));
update daikome.dk_shifts set excluded = false where device_id = 'zz-tm-b';
select pg_temp.tamesu('13 外した回を戻した後＝拒む', 'DK001', pg_temp.up('zz-tm-b', 9, 2, 5));
insert into k select '14 通った時間と残った額', (select hours || '/' || denshi_yen || '/' || seikyu_yen from daikome.dk_manual_days where device_id = 'zz-tm-a' and work_date = '2099-12-01');
insert into e values ('14 通った時間と残った額', '7/5000/3000');
select pg_temp.tamesu('15 勤務あり・消す＝通る', 'tooru', 'delete from daikome.dk_manual_days where device_id = ''zz-tm-a''');
insert into k select '16 呼べる人なし・definer', (select p.prosecdef::text from pg_proc p where p.oid = 'daikome.dk_tebiki_mon()'::regprocedure)
  || '/' || has_function_privilege('authenticated', 'daikome.dk_tebiki_mon()', 'execute')::text || '/' || has_function_privilege('anon', 'daikome.dk_tebiki_mon()', 'execute')::text;
insert into e values ('16 呼べる人なし・definer', 'true/false/false');
-- 3b：手入力の 請求書が 在る 車×日でも 結ぶ・外した 回だけの 車は 結ばない
insert into daikome.dk_device_labels (company_id, device_id, label)
  select (select c from t), x.d, x.l from (values ('zz-tm-g', 'ZZTMG'), ('zz-tm-h', 'ZZTMH')) x(d, l);
insert into daikome.dk_manual_days (company_id, work_date, device_id, seikyu_yen)
  select (select c from t), '2099-12-03'::date, x.d, 3500 from (values ('zz-tm-g'), ('zz-tm-h')) x(d);
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, fare_total_yen, trip_count, excluded)
select gen_random_uuid(), (select c from t), x.d, '2099-12-03T18:00:00+09:00'::timestamptz, '2099-12-03T19:00:00+09:00'::timestamptz, 3600, 0, 0, x.ex
  from (values ('zz-tm-g', false), ('zz-tm-h', true)) x(d, ex);
insert into k select '17 3b 結ぶ/外した回だけは結ばない',
  (daikome.dk_te_gyou_shift((select o from t), 'ZZTMG', '2099-12-03') = (select shift_id from daikome.dk_shifts where device_id = 'zz-tm-g'))::text
  || '/' || coalesce(daikome.dk_te_gyou_shift((select o from t), 'ZZTMH', '2099-12-03')::text, 'null');
insert into e values ('17 3b 結ぶ/外した回だけは結ばない', 'true/null');

select 'ALL' as n, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) || '/' || (select count(*) from e) as v, '17/17' as kitai,
  (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) = 17 as ok
union all
select * from (select e.n, k.v, e.kitai, k.v is not distinct from e.kitai from e left join k using (n) order by e.n) z;
rollback;
