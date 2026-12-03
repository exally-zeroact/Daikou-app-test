-- ★K3+K5 車を 消す／戻す の 確かめ★ 2026-12-04＝テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）
-- 当て方：apply-k3k5-kuruma-kesu.sql を 当てた 後に node tests/db-tameshi/tameshi-rollback.mjs <worktree> この ファイル
--   （当てる 前は begin; の 後に apply-k3k5-kuruma-kesu.sql を 挟んだ 写しを 流す＝表・関数ごと rollback）
-- 期待（v＝ ok/kesu/seki・または 数）：
--   01 true/1/1（A の 席の 在る 車を 消す）  01b 0（A の 席が 消えた）  01c 1（B の 同じ 端末の 席は 残る）
--   02 true/0/0（二度押し）  02b 2000-01-15（二度押しで 日を 書き換えない）
--   03 true/0/1（席を 取り直した 後の 二度目の 消し）  03b today（日を 今日へ）
--   04 false/not_owner（B の 会社を A の 持ち主が 消す）  04b 1（B の 席は 残る）
--   05 true/1/0（席の 無い 車＝印だけ）
--   06 true/1/1（止めた 会社 C でも 消せる）  07 false/dk_company_off（止めた 会社は 戻せない）
--   08 true/1（戻す）  09 true/0（二度目の 戻す）  09b 0（席は 戻さない）
--   10 false/no_user（ログイン 無し）  10b false/false（anon に 実行権 無し・PUBLIC 無し）
--   11 0（labels の 行の 数が 変わらない）
--   12 A=2（A の 持ち主は A の 印だけ＝d1 は 戻したので manual と 席付き）/B=1
--   13 0（会社ごと 消すと 印も 消える）  14 1（kesu を 返す dk_kyuryo_get）
begin;
create temp table k (n text, v text);
create temp table j (n text, r jsonb);
insert into daikome.dk_companies (company_id, url_token, name, status, owner_id) values
  ('00000000-0000-4000-8000-0000000003a1', 'zz-k3k5-a', 'k3k5-A', 'on',  '00000000-0000-4000-8000-0000000003f1'),
  ('00000000-0000-4000-8000-0000000003b1', 'zz-k3k5-b', 'k3k5-B', 'on',  '00000000-0000-4000-8000-0000000003f2'),
  ('00000000-0000-4000-8000-0000000003c1', 'zz-k3k5-c', 'k3k5-C', 'off', '00000000-0000-4000-8000-0000000003f3');
insert into daikome.dk_company_devices (company_id, device_id) values
  ('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1'),
  ('00000000-0000-4000-8000-0000000003b1', 'zz-k3-d1'),
  ('00000000-0000-4000-8000-0000000003c1', 'zz-k3-d2');
create temp table lb as select count(*) n from daikome.dk_device_labels;
-- A の 持ち主
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003f1', 'role', 'authenticated')::text, true);
insert into j values ('01', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1')::jsonb);
insert into k select '01b', count(*)::text from daikome.dk_company_devices where company_id = '00000000-0000-4000-8000-0000000003a1';
insert into k select '01c', count(*)::text from daikome.dk_company_devices where company_id = '00000000-0000-4000-8000-0000000003b1';
update daikome.dk_kuruma_kesu set deleted_on = '2000-01-15' where company_id = '00000000-0000-4000-8000-0000000003a1';
insert into j values ('02', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1')::jsonb);
insert into k select '02b', deleted_on::text from daikome.dk_kuruma_kesu where company_id = '00000000-0000-4000-8000-0000000003a1';
insert into daikome.dk_company_devices (company_id, device_id) values ('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1');
insert into j values ('03', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1')::jsonb);
insert into k select '03b', case when deleted_on = (now() at time zone 'Asia/Tokyo')::date then 'today' else deleted_on::text end
  from daikome.dk_kuruma_kesu where company_id = '00000000-0000-4000-8000-0000000003a1';
insert into j values ('04', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003b1', 'zz-k3-d1')::jsonb);
insert into k select '04b', count(*)::text from daikome.dk_company_devices where company_id = '00000000-0000-4000-8000-0000000003b1';
insert into j values ('05', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003a1', 'manual-zz-k3')::jsonb);
-- 止めた 会社 C の 持ち主
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003f3', 'role', 'authenticated')::text, true);
insert into j values ('06', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003c1', 'zz-k3-d2')::jsonb);
insert into j values ('07', public.dk_kuruma_modosu('00000000-0000-4000-8000-0000000003c1', 'zz-k3-d2')::jsonb);
-- A の 持ち主で 戻す
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003f1', 'role', 'authenticated')::text, true);
insert into j values ('08', public.dk_kuruma_modosu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1')::jsonb);
insert into j values ('09', public.dk_kuruma_modosu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d1')::jsonb);
insert into k select '09b', count(*)::text from daikome.dk_company_devices where company_id = '00000000-0000-4000-8000-0000000003a1';
-- 12 の 為に A にもう1台（席付き）・B にも 1台
insert into daikome.dk_company_devices (company_id, device_id) values ('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d3');
insert into j values ('12x', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d3')::jsonb);
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003f2', 'role', 'authenticated')::text, true);
insert into j values ('12y', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003b1', 'zz-k3-d1')::jsonb);
-- ログイン 無し
select set_config('request.jwt.claims', '', true);
insert into j values ('10', public.dk_kuruma_kesu('00000000-0000-4000-8000-0000000003a1', 'zz-k3-d3')::jsonb);
insert into k select '10b',
  has_function_privilege('anon', 'public.dk_kuruma_kesu(uuid,text)', 'execute')::text || '/' ||
  has_function_privilege('anon', 'public.dk_kuruma_modosu(uuid,text)', 'execute')::text;
insert into k select '10c', coalesce(string_agg(p.proname || ':' || p.proacl::text, ' '), '') from pg_proc p
  where p.proname in ('dk_kuruma_kesu', 'dk_kuruma_modosu') and (p.proacl::text like '%{=%' or p.proacl::text like '%,=%' or p.proacl::text like '%anon=%');
insert into k select '11', ((select count(*) from daikome.dk_device_labels) - (select n from lb))::text;
-- 持ち主の 壁（窓を authenticated で 読む）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003f1', 'role', 'authenticated')::text, true);
set local role authenticated;
select set_config('k3.a', (select count(*)::text from public.dk_kuruma_kesu_mado), true);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003f2', 'role', 'authenticated')::text, true);
set local role authenticated;
select set_config('k3.b', (select count(*)::text from public.dk_kuruma_kesu_mado), true);
reset role;
insert into k select '12', 'A=' || current_setting('k3.a') || '/B=' || current_setting('k3.b');
-- 会社ごと 消す
delete from daikome.dk_companies where company_id = '00000000-0000-4000-8000-0000000003a1';
insert into k select '13', count(*)::text from daikome.dk_kuruma_kesu where company_id = '00000000-0000-4000-8000-0000000003a1';
insert into k select '14', (position('daikome.dk_kuruma_kesu k where k.company_id = r.company_id' in pg_get_functiondef('public.dk_kyuryo_get(text,text,date,date)'::regprocedure)) > 0)::int::text;
insert into k select n, coalesce(r->>'ok', '') || '/' || coalesce(r->>'reason', r->>'modoshita', (r->>'kesu') || '/' || (r->>'seki'), '') from j;
select n, v from k order by n;
rollback;
