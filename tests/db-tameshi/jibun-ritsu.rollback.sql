-- 自分の車の率の記録（dk_jibun_ritsu_rireki）と本人の関数の確かめ 2027-01-02＝テスト線の倉庫だけ・必ず rollback
-- 当て方：apply-jibun-ritsu.sql → apply-kaisha-on-dake.sql → apply-jibun-ritsu-kyuryo-get.sql を当てた後に
--         node tests/db-tameshi/tameshi-rollback.mjs <worktree> このファイル
-- 期待：1 持ち主は自分の会社に書ける（窓から）＝2
--       2 同じ日の2件目＝ことわり（取引の終わりまで待たずその場で）
--       3 0 より下・1 より上・1999-12-31・空の率＝ことわり/ことわり/ことわり/ことわり
--       4 よその会社に書く＝ことわり
--       5 持ち主でない人に見える行＝0
--       6 窓から 直す/消す＝1/1
--       7 止めた会社は 書けない・直せない・消せない＝dk_company_off/dk_company_off/dk_company_off
--       8 本人の関数が会社の率だけを返す＝1
begin;
create temp table co as
  select c.company_id, c.owner_id from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on'
     and c.owner_id not in (select account_id from daikome.dk_admins where account_id is not null) -- 運営は止めた会社でも書ける＝7 が確かめられない
   order by c.company_id limit 1;
create temp table yoso as
  select c.company_id from daikome.dk_companies c
   where c.owner_id is distinct from (select owner_id from co) order by c.company_id limit 1;
create temp table k (n text, v text);
delete from daikome.dk_jibun_ritsu_rireki where company_id in (select company_id from co union select company_id from yoso);
insert into daikome.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, '2000-01-01', 0.9 from yoso;
insert into daikome.dk_employees (company_id, name, role, active) select company_id, 'zz-jibun-A', '2種', true from co;
insert into daikome.dk_kyuryo_pub (token, company_id, employee_id, pw_hash)
  select 'zz-token-jibun', co.company_id, e.employee_id, crypt('zzpw', gen_salt('bf'))
    from co, daikome.dk_employees e where e.name = 'zz-jibun-A' and e.company_id = co.company_id;
grant select, insert on co, yoso, k to authenticated, anon;

create temp table c1 as select set_config('request.jwt.claims', json_build_object('sub', owner_id::text, 'role', 'authenticated')::text, true) x from co;
set local role authenticated;
insert into public.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, '2000-01-01', 0.5 from co;
insert into public.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, '2026-02-01', 0.6 from co;
insert into k select '1 自分の会社に書ける', count(*)::text from public.dk_jibun_ritsu_rireki;
do $$
begin
  insert into public.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, '2026-02-01', 0.7 from co;
  insert into k values ('2 同じ日の2件目', 'かけた');
exception when unique_violation then
  insert into k values ('2 同じ日の2件目', 'ことわり');
end $$;
do $$
declare
  v text := '';
  t record;
begin
  for t in select * from (values (1, date '2026-03-01', -0.1), (2, date '2026-03-01', 1.1), (3, date '1999-12-31', 0.5), (4, date '2026-03-01', null::numeric)) q(n, d, r) order by n loop
    begin
      insert into public.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, t.d, t.r from co;
      v := v || '/かけた';
    exception when check_violation or not_null_violation then
      v := v || '/ことわり';
    end;
  end loop;
  insert into k values ('3 範囲の外', substr(v, 2));
end $$;
do $$
begin
  insert into public.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, '2026-02-01', 0.4 from yoso;
  insert into k values ('4 よその会社', 'かけた');
exception when others then
  insert into k values ('4 よその会社', 'ことわり');
end $$;
create temp table r6 (n text, c int);
with x as (
  update public.dk_jibun_ritsu_rireki set value = 0.61 where from_date = '2026-02-01' returning 1
) insert into r6 select 'upd', count(*) from x;
with x as (
  delete from public.dk_jibun_ritsu_rireki where from_date = '2026-02-01' returning 1
) insert into r6 select 'del', count(*) from x;
insert into k select '6 窓から 直す/消す', string_agg(c::text, '/' order by n desc) from r6;
reset role;
-- 持ち主でない人
create temp table c2 as select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true) x;
set local role authenticated;
insert into k select '5 持ち主でない人に見える行', count(*)::text from public.dk_jibun_ritsu_rireki;
reset role;
-- 本人の関数（anon が呼ぶ）
create temp table c3 as select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true) x;
create temp table r8 (j jsonb);
grant select, insert on r8 to anon;
set local role anon;
insert into r8 select public.dk_kyuryo_get('zz-token-jibun', 'zzpw', '2026-09-01', '2026-09-30')::jsonb;
reset role;
insert into k select '8 本人の関数が返す率', jsonb_array_length(r8.j->'jibunRitsu')::text from r8;
-- 止めた会社
create temp table c4 as select set_config('request.jwt.claims', '', true) x;
update daikome.dk_companies set status = 'off' where company_id = (select company_id from co);
create temp table c5 as select set_config('request.jwt.claims', json_build_object('sub', owner_id::text, 'role', 'authenticated')::text, true) x from co;
set local role authenticated;
do $$
declare v text := '';
begin
  begin
    insert into public.dk_jibun_ritsu_rireki (company_id, from_date, value) select company_id, '2026-04-01', 0.5 from co;
    v := v || '/かけた';
  exception when others then v := v || '/' || sqlerrm; end;
  begin
    update public.dk_jibun_ritsu_rireki set value = 0.1;
    v := v || '/かけた';
  exception when others then v := v || '/' || sqlerrm; end;
  begin
    delete from public.dk_jibun_ritsu_rireki;
    v := v || '/かけた';
  exception when others then v := v || '/' || sqlerrm; end;
  insert into k values ('7 止めた会社', substr(v, 2));
end $$;
reset role;
select n, v from k order by n;
rollback;
