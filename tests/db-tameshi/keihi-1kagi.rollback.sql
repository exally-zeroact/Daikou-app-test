-- ★T2 経費を 鍵 1つだけ 直す 関数（dk_keihi_kuruma・dk_keihi_kai）の 確かめ★ 2027-01-02（定め＝sadame_tebiki_1ran_v3_T2.md「試験」）
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）：
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/keihi-1kagi.rollback.sql supabase/apply-keihi-1kagi.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待・手で 書いた）・ok
-- v＝「返り（または 誤りの 符号）」。書けた 時に 狙いの 行の 経費・時刻の 他が 変われば「・他を 触った」、断りの 時に 1行でも 変われば「・書いた」が 付いて 赤
--   （2表の 全部の 行を 前後で 比べる）
-- 車＝手入力の 日 2099-11-01（端末 zz-kh-…）・回＝同じ 日の 回。2つの 画面が 本当に 同時の 場合は keihi-1kagi-douji.mjs（確定が 要る）
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on'
     and c.owner_id not in (select account_id from daikome.dk_admins where account_id is not null) -- 運営は 止めた 会社でも 書ける
   order by c.created_at limit 1;
create temp table t2 as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' and c.owner_id <> (select o from t)
     and c.owner_id not in (select account_id from daikome.dk_admins where account_id is not null)
   order by c.created_at limit 1;
create temp table e (i int generated always as identity, n text, v text, kitai text);
create temp table sh (na text primary key, id uuid default gen_random_uuid());
insert into sh (na) values ('nashi'), ('nashi2'), ('ari'), ('sqlnull'), ('jnull'), ('hairetsu'), ('ji'), ('kazu'), ('tasha'), ('tashari'), ('tometa');
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  select id, case when na like 'tasha%' then (select c from t2) else (select c from t) end, 'zz-kh-' || na,
         '2099-11-01T09:00:00+09:00', '2099-11-01T09:20:00+09:00', 1200, 1, 30000, 1000, false from sh;
insert into daikome.dk_shift_edits (shift_id, company_id, toll_yen, note, expenses, updated_at)
  select id, case when na = 'tashari' then (select c from t2) else (select c from t) end, 8000, 'nokoru',
         case na when 'sqlnull' then null when 'jnull' then 'null' when 'hairetsu' then '[1]' when 'ji' then '"x"' when 'kazu' then '5' else '{"parking": 1000}' end::jsonb,
         '2020-01-01T00:00:00Z'
    from sh where na not in ('nashi', 'nashi2', 'tasha');
-- zz-kh-ari は 同じ 日に メーターの 勤務（上の 回）も 在る
insert into daikome.dk_manual_days (company_id, work_date, device_id, sales_yen, note, expenses, updated_at)
  select case when d = 'tashari' then (select c from t2) else (select c from t) end, '2099-11-01', 'zz-kh-' || d, 8000, 'nokoru', x::jsonb, '2020-01-01T00:00:00Z'
    from (values ('ari', '{"parking": 1000}'), ('jnull', 'null'), ('hairetsu', '[1]'), ('ji', '"x"'), ('kazu', '5'), ('tashari', '{"parking": 1000}'), ('tometa', '{"parking": 1000}')) v(d, x);

create function pg_temp.sid(x text) returns uuid language sql as $f$ select id from sh where na = x $f$;
-- 2表の 全部の 行（definer＝どの 会社の 行も・権限の 無い 役の 時も 見る）
create function pg_temp.zenbu() returns table (k text, j jsonb) language sql security definer as $f$
  select 'kai ' || e.shift_id, to_jsonb(e) from daikome.dk_shift_edits e
  union all select 'kuruma ' || m.company_id || m.work_date || m.device_id, to_jsonb(m) from daikome.dk_manual_days m $f$;
create temp table mae (k text, j jsonb);
create function pg_temp.toru() returns void language sql security definer as $f$ delete from pg_temp.mae where true; insert into pg_temp.mae select * from pg_temp.zenbu() $f$;
-- 前後で 変わった 行。p_mato＝書いて よい 行（null＝1行も 変わらない 事）
create function pg_temp.hen(p_mato text) returns text language sql security definer as $f$
  select case when count(*) = 0 then '' when p_mato is null then '・書いた' else '・他を 触った' end
    from pg_temp.mae a full join pg_temp.zenbu() z using (k)
   where a.j is distinct from z.j
     and (p_mato is null or k <> p_mato or (a.j is not null and (a.j - 'expenses' - 'updated_at') is distinct from (z.j - 'expenses' - 'updated_at'))) $f$;
create function pg_temp.yobu(p_sql text, p_mato text) returns text language plpgsql as $f$
declare r jsonb; begin
  perform pg_temp.toru();
  begin
    execute p_sql into r;
  exception when others then
    return sqlstate || pg_temp.hen(null);
  end;
  return r::text || pg_temp.hen(case when r = '{"ok": true}' then p_mato end);
end $f$;
-- 車・回を 呼ぶ。co＝名乗る 会社
create function pg_temp.kuruma(co uuid, d text, k text, y int) returns text language sql as $f$
  select pg_temp.yobu(format('select public.dk_keihi_kuruma(%L, %L, %L, %L, %L)', co, '2099-11-01', 'zz-kh-' || d, k, y), 'kuruma ' || co || '2099-11-01' || 'zz-kh-' || d) $f$;
create function pg_temp.kai(co uuid, x text, k text, y int) returns text language sql as $f$
  select pg_temp.yobu(format('select public.dk_keihi_kai(%L, %L, %L, %L)', co, pg_temp.sid(x), k, y), 'kai ' || pg_temp.sid(x)) $f$;
-- 姿＝expenses・他の 列 2つ・updated_at が 今か（この 取引の now()）
create function pg_temp.sk(d text) returns text language sql security definer as $f$
  select coalesce(string_agg(concat_ws(' ', coalesce(expenses::text, 'SQLnull'), sales_yen, '[' || note || ']', case when updated_at = now() then '今' else '前' end), '｜'), '行なし')
    from daikome.dk_manual_days where device_id = 'zz-kh-' || d and work_date = '2099-11-01' $f$;
create function pg_temp.sr(x text) returns text language sql security definer as $f$
  select coalesce(string_agg(concat_ws(' ', coalesce(expenses::text, 'SQLnull'), toll_yen, '[' || note || ']', case when updated_at = now() then '今' else '前' end), '｜'), '行なし')
    from daikome.dk_shift_edits where shift_id = (select id from pg_temp.sh where na = x) $f$;
create function pg_temp.hito(o uuid, r text) returns void language sql as $f$ select set_config('request.jwt.claims', json_build_object('sub', o, 'role', r)::text, true) $f$;
grant select on t, t2, sh to authenticated, anon, service_role;
grant select, insert on e to authenticated, anon, service_role;
select pg_temp.hito((select o from t), 'authenticated');
set local role authenticated;

-- ── 書ける ──
insert into e (n, v, kitai) select '01 車：行なし', pg_temp.kuruma(c, 'nashi', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '01 姿', pg_temp.sk('nashi'), '{"wash": 500} 0 [] 今';
insert into e (n, v, kitai) select '02 車：在り（勤務も 在る 日）・別の 鍵', pg_temp.kuruma(c, 'ari', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '02 姿＝駐車と 他の 列 8,000 が 残る', pg_temp.sk('ari'), '{"wash": 500, "parking": 1000} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '03 車：同じ 鍵の 上書き', pg_temp.kuruma(c, 'ari', 'parking', 3000), '{"ok": true}' from t;
insert into e (n, v, kitai) select '03 姿', pg_temp.sk('ari'), '{"wash": 500, "parking": 3000} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '04 車：0', pg_temp.kuruma(c, 'ari', 'wash', 0), '{"ok": true}' from t;
insert into e (n, v, kitai) select '04 姿＝鍵は 0 で 残る', pg_temp.sk('ari'), '{"wash": 0, "parking": 3000} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '05 車：今が JSON null', pg_temp.kuruma(c, 'jnull', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '05 姿', pg_temp.sk('jnull'), '{"wash": 500} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '11 回：行なし', pg_temp.kai(c, 'nashi', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '11 姿', pg_temp.sr('nashi'), '{"wash": 500} 0 [] 今';
insert into e (n, v, kitai) select '12 回：在り・別の 鍵', pg_temp.kai(c, 'ari', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '12 姿＝駐車と 他の 列 8,000 が 残る', pg_temp.sr('ari'), '{"wash": 500, "parking": 1000} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '13 回：同じ 鍵の 上書き', pg_temp.kai(c, 'ari', 'parking', 3000), '{"ok": true}' from t;
insert into e (n, v, kitai) select '13 姿', pg_temp.sr('ari'), '{"wash": 500, "parking": 3000} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '14 回：0', pg_temp.kai(c, 'ari', 'wash', 0), '{"ok": true}' from t;
insert into e (n, v, kitai) select '14 姿', pg_temp.sr('ari'), '{"wash": 0, "parking": 3000} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '15 回：今が JSON null', pg_temp.kai(c, 'jnull', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '15 姿', pg_temp.sr('jnull'), '{"wash": 500} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '16 回：今が SQL null', pg_temp.kai(c, 'sqlnull', 'wash', 500), '{"ok": true}' from t;
insert into e (n, v, kitai) select '16 姿', pg_temp.sr('sqlnull'), '{"wash": 500} 8000 [nokoru] 今';
insert into e (n, v, kitai) select '17 鍵 64字・額の 上の 端', pg_temp.kuruma(c, 'k64', repeat('あ', 64), 2147483647) || pg_temp.kai(c, 'nashi', repeat('あ', 64), 2147483647), '{"ok": true}{"ok": true}' from t;

-- ── 断る（1行も 変わらない） ──
insert into e (n, v, kitai) select '21 車：今が ' || x, pg_temp.kuruma(c, x, 'wash', 500), '{"ok": false}' from t, unnest(array['hairetsu', 'ji', 'kazu']) x;
insert into e (n, v, kitai) select '22 回：今が ' || x, pg_temp.kai(c, x, 'wash', 500), '{"ok": false}' from t, unnest(array['hairetsu', 'ji', 'kazu']) x;
insert into e (n, v, kitai) select '23 車（' || d || '）：悪い 鍵 ' || coalesce(left(k, 14), 'null'), pg_temp.kuruma(c, d, k, 500), '{"ok": false}'
  from t, unnest(array['ari', 'atarashii']) d, unnest(array[null, '', repeat('a', 65), 'toll', 'bridge', 'other', 'sales', 'trip_count', 'hours', 'toll_yen', 'actual_total_m', 'x_km']) k;
insert into e (n, v, kitai) select '24 回（' || d || '）：悪い 鍵 ' || coalesce(left(k, 14), 'null'), pg_temp.kai(c, d, k, 500), '{"ok": false}'
  from t, unnest(array['ari', 'nashi2']) d, unnest(array[null, '', repeat('a', 65), 'toll', 'bridge', 'other', 'sales', 'trip_count', 'hours', 'toll_yen', 'actual_total_m', 'x_km']) k;
insert into e (n, v, kitai) select '25 額 ' || coalesce(y::text, 'null'), pg_temp.kuruma(c, 'ari', 'wash', y) || pg_temp.kai(c, 'ari', 'wash', y), '{"ok": false}{"ok": false}' from t, unnest(array[null, -1]) y;
insert into e (n, v, kitai) select '26 無い 回', pg_temp.yobu(format('select public.dk_keihi_kai(%L, %L, ''wash'', 500)', c, gen_random_uuid()), null), '{"ok": false}' from t;
insert into e (n, v, kitai) select '27 integer を 超える 額', pg_temp.yobu(format('select public.dk_keihi_kuruma(%L, ''2099-11-01'', ''zz-kh-ari'', ''wash'', ''2147483648'')', c), null), '22003' from t;

-- ── 他の 会社 ──
insert into e (n, v, kitai) select '31 ★自分の 会社＋他社の 回（行なし）★', pg_temp.kai(c, 'tasha', 'wash', 500), '{"ok": false}' from t;
insert into e (n, v, kitai) select '31 ★自分の 会社＋他社の 回（行あり）★', pg_temp.kai(c, 'tashari', 'wash', 500), '{"ok": false}' from t;
insert into e (n, v, kitai) select '32 他社を 名乗る＋他社の 回（' || x || '）', pg_temp.kai(c, x, 'wash', 500), '{"ok": false}' from t2, unnest(array['tasha', 'tashari']) x;
insert into e (n, v, kitai) select '33 他社を 名乗る＋自分の 回', pg_temp.kai(c, 'ari', 'wash', 500), '{"ok": false}' from t2;
insert into e (n, v, kitai) select '34 車：他社を 名乗る（' || x || '）＝持ち主の 決まりが 断る', pg_temp.kuruma(c, x, 'wash', 500), '42501' from t2, unnest(array['tashari', 'atarashii']) x;
select pg_temp.hito((select o from t2), 'authenticated');
insert into e (n, v, kitai) select '35 他社の 持ち主が この 会社に', pg_temp.kuruma(c, 'ari', 'wash', 500) || ' ' || pg_temp.kai(c, 'ari', 'wash', 500), '42501 {"ok": false}' from t;
select pg_temp.hito(null, 'authenticated');
insert into e (n, v, kitai) select '36 誰か 分からない', pg_temp.kuruma(c, 'ari', 'wash', 500) || ' ' || pg_temp.kai(c, 'ari', 'wash', 500), '42501 {"ok": false}' from t;

-- ── 呼べない 役 ──
select pg_temp.hito((select o from t), 'anon');
set local role anon;
insert into e (n, v, kitai) select '41 anon', pg_temp.kuruma(c, 'ari', 'wash', 500) || ' ' || pg_temp.kai(c, 'ari', 'wash', 500), '42501 42501' from t;
reset role;
select pg_temp.hito((select o from t), 'service_role');
set local role service_role;
insert into e (n, v, kitai) select '42 service_role', pg_temp.kuruma(c, 'ari', 'wash', 500) || ' ' || pg_temp.kai(c, 'ari', 'wash', 500), '42501 42501' from t;
reset role;
insert into e (n, v, kitai) select '43 ' || p.proname || '（authenticated・anon・service_role・誰でも・definer）',
  concat_ws(' ', has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('service_role', p.oid, 'execute'),
    exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0), p.prosecdef), 't f f f f'
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('dk_keihi_kuruma', 'dk_keihi_kai');

-- ── 直しの 履歴 ──（03・13 で 駐車を 1,000→3,000）
insert into e (n, v, kitai) select '51 履歴 ' || x.b, (select string_agg((r.mae #>> '{expenses,parking}') || '→' || (r.ato #>> '{expenses,parking}') || ' ' || r.dare_shu, '｜')
    from daikome.dk_naoshi_rireki r where r.tbl = x.b and r.company_id = (select c from t) and r.pk ->> x.k = x.i
      and r.ato #>> '{expenses,parking}' = '3000' and r.mae #>> '{expenses,parking}' = '1000'), '1000→3000 jimusho'
  from (values ('daikome.dk_manual_days', 'device_id', 'zz-kh-ari'), ('daikome.dk_shift_edits', 'shift_id', pg_temp.sid('ari')::text)) x(b, k, i);

-- ── 止めた 会社 ──
update daikome.dk_companies set status = 'off' where company_id = (select c from t);
select pg_temp.hito((select o from t), 'authenticated');
set local role authenticated;
insert into e (n, v, kitai) select '61 止めた 会社 車（' || x || '）', pg_temp.kuruma(c, x, 'wash', 500), 'P0001' from t, unnest(array['tometa', 'atarashii']) x;
insert into e (n, v, kitai) select '62 止めた 会社 回（' || x || '）', pg_temp.kai(c, x, 'wash', 500), 'P0001' from t, unnest(array['tometa', 'nashi2']) x;
insert into e (n, v, kitai) select '63 姿', concat_ws('｜', pg_temp.sk('tometa'), pg_temp.sr('tometa'), pg_temp.sk('atarashii'), pg_temp.sr('tasha'), pg_temp.sr('tashari')),
  '{"parking": 1000} 8000 [nokoru] 前｜{"parking": 1000} 8000 [nokoru] 前｜行なし｜行なし｜{"parking": 1000} 8000 [nokoru] 前';
reset role;

select 'ALL' as n, (select count(*) from e where v is not distinct from kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select bool_and(v is not distinct from kitai) from e) as ok
union all
select * from (select n, v, kitai, v is not distinct from kitai from e order by i) z;
rollback;
