-- ★6番 駐車場代（件⑨）の 確かめ★ 2026-12-14（定め memory daikome_chusha_sadame_2026-12-14.md v2 の 試験）
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。
-- 当て方：apply-te-gyou.mjs → apply-meisai-naosu.mjs → 窓 3本（hi_goukei・gyoumu_goukei・gyou）を 当てた 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/chusha.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待）・ok
-- 日は 2099-11（本物の 行と 混ざらない）・端末は zz-ch-*
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table k (n text, v text);
create temp table e (n text, kitai text);
create temp table sh (na text primary key, id uuid);
create temp table me (na text primary key, id uuid);
grant select on t, sh, me to authenticated;
grant select, insert on k, e to authenticated;

insert into daikome.dk_device_labels (company_id, device_id, label)
  select (select c from t), 'zz-ch-c', 'TGCH';
insert into sh (na, id) select x, gen_random_uuid() from unnest(array['c1','c2']) x;
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
select (select id from sh where na = x.na), (select c from t), 'zz-ch-c', x.st::timestamptz, x.st::timestamptz + interval '1 hour', 3600, 1, 1000, 1000, false
  from (values ('c1', '2099-11-01T09:00:00+09:00'), ('c2', '2099-11-02T09:00:00+09:00')) x(na, st);

-- 明細：pk＝駐車場代・n＝普通の 手の行
insert into me (na, id) select x, gen_random_uuid() from unnest(array['pk1','n1','n2','pk2','pk3','n3','pkzen','pkdk','pkdel']) x;
insert into daikou.meisai (id, user_id, company, date, destination, amount, extra, deleted_at)
select (select id from me where na = x.na), (select o from t), 'CH客', x.d::date, x.dest, x.amt, x.ex::jsonb, x.del::timestamptz
  from (values
  ('pk1',   '2099-11-01', '駐車場代',    1100, '{"dk_car":"TGCH"}', null),
  ('n1',    '2099-11-01', 'CH行き',      2000, '{"dk_car":"TGCH"}', null),
  ('n2',    '2099-11-01', 'CH行き',       800, '{"dk_car":"TGCH"}', null),
  ('pk2',   '2099-11-02', ' 駐車場代 ',   500, '{"dk_car":"TGCH"}', null),
  ('pk3',   '2099-11-03', '駐車場代',     300, '{}', null),
  ('n3',    '2099-11-03', 'CH行き',      4000, '{}', null),
  ('pkzen', '2099-11-03', '　駐車場代',   700, '{}', null),
  ('pkdk',  '2099-11-03', '駐車場代',     900, '{"dk_source":"daikome","dk_ref":"zz-ch-c:1:1"}', null),
  ('pkdel', '2099-11-03', '駐車場代',     100, '{}', '2099-11-03T12:00:00Z')
) x(na, d, dest, amt, ex, del);

-- ■ 見分け
insert into k select 'C01 見分け(ちょうど/半角空白/NULL/全角空白/ダイコメ発/extra NULL)',
  daikome.dk_chusha('駐車場代', '{}') || '/' || daikome.dk_chusha(' 駐車場代 ', '{}') || '/' || daikome.dk_chusha(null, '{}')
  || '/' || daikome.dk_chusha('　駐車場代', '{}') || '/' || daikome.dk_chusha('駐車場代', '{"dk_source":"daikome"}') || '/' || daikome.dk_chusha('駐車場代', null);
insert into e values ('C01 見分け(ちょうど/半角空白/NULL/全角空白/ダイコメ発/extra NULL)', 'true/true/false/false/false/true');

-- ■ 窓（authenticated の 役で）
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into k select 'H01 日の合計 11-03＝普通4000＋全角700＋ダイコメ発900・件4・駐車場代300・1件',
  (select h.goukei || '/' || h.kensuu || '/' || h.chusha || '/' || h.chusha_kensuu from public.dk_meisai_hi_goukei h where h.date = '2099-11-03');
insert into e values ('H01 日の合計 11-03＝普通4000＋全角700＋ダイコメ発900・件4・駐車場代300・1件', '5600/4/300/1');
insert into k select 'H02 日の合計 11-02＝駐車場代だけ＝goukei 0',
  (select h.goukei || '/' || h.kensuu || '/' || h.chusha || '/' || h.chusha_kensuu from public.dk_meisai_hi_goukei h where h.date = '2099-11-02');
insert into e values ('H02 日の合計 11-02＝駐車場代だけ＝goukei 0', '0/1/500/1');
insert into k select 'G01 業務の合計 c1＝普通2000＋800(駐車場代1100は入れない)',
  (select g.goukei || '/' || g.kensuu from public.dk_meisai_gyoumu_goukei g where g.shift_id = (select id from sh where na = 'c1'));
insert into e values ('G01 業務の合計 c1＝普通2000＋800(駐車場代1100は入れない)', '2800/2');
insert into k select 'G02 業務の合計 c2＝駐車場代だけ＝行なし',
  coalesce((select g.goukei::text from public.dk_meisai_gyoumu_goukei g where g.shift_id = (select id from sh where na = 'c2')), 'none');
insert into e values ('G02 業務の合計 c2＝駐車場代だけ＝行なし', 'none');
insert into k select 'W01 明細の行 pk1 は出る(te・chusha・c1)/n1 は chusha false',
  (select count(*) from public.dk_meisai_gyou g where g.id = (select id from me where na = 'pk1') and g.te and g.chusha and g.shift_id = (select id from sh where na = 'c1'))
  || '/' || (select g.chusha from public.dk_meisai_gyou g where g.id = (select id from me where na = 'n1'));
insert into e values ('W01 明細の行 pk1 は出る(te・chusha・c1)/n1 は chusha false', '1/false');
reset role;

-- ■ rpc dk_te_gyou_hazusu（行ごと）
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = x.na), (select c from t), x.y from (values ('c1', 5000), ('c2', 3000)) x(na, y);
insert into k select 'P01 駐車場代の額だけ直す(前も今も駐車場代)＝外さない',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'pk1')], '[]'::jsonb)::jsonb r) x);
update k set v = v || '/' || (select seikyu_yen from daikome.dk_shift_edits where shift_id = (select id from sh where na = 'c1'))
 where n = 'P01 駐車場代の額だけ直す(前も今も駐車場代)＝外さない';
insert into e values ('P01 駐車場代の額だけ直す(前も今も駐車場代)＝外さない', 'true/0/5000');
insert into k select 'P02 駐車場代だけの車×日(c2)＝外さない',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'pk2')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P02 駐車場代だけの車×日(c2)＝外さない', 'true/0');
update daikou.meisai set date = '2099-11-02' where id = (select id from me where na = 'n1');
insert into k select 'P03 普通の行を X(11-01)→Y(11-02)＝X・Y とも外す',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'n1')], '[{"car":"TGCH","date":"2099-11-01"}]'::jsonb)::jsonb r) x);
update k set v = v || '/' || (select count(*) from daikome.dk_shift_edits where shift_id in ((select id from sh where na = 'c1'), (select id from sh where na = 'c2')) and seikyu_yen is not null)
 where n = 'P03 普通の行を X(11-01)→Y(11-02)＝X・Y とも外す';
insert into e values ('P03 普通の行を X(11-01)→Y(11-02)＝X・Y とも外す', 'true/2/0');
update daikome.dk_shift_edits set seikyu_yen = 3000 where shift_id = (select id from sh where na = 'c2');
update daikou.meisai set destination = '駐車場代' where id = (select id from me where na = 'n1');
insert into k select 'P04 普通→駐車場代の名前替え(前は普通)＝外す',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'n1')], '[{"car":"TGCH","date":"2099-11-02"}]'::jsonb)::jsonb r) x);
insert into e values ('P04 普通→駐車場代の名前替え(前は普通)＝外す', 'true/1');

-- ■ 入力の 直し dk_meisai_naosu（手の行の 枝）
update daikome.dk_shift_edits set seikyu_yen = 5000 where shift_id = (select id from sh where na = 'c1');
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
insert into k select 'N01 駐車場代を直す＝額だけ・手打ちは残す',
  (select r->>'ok' || '/' || (r->>'seikyu_hazushita') from (select public.dk_meisai_naosu((select id from me where na = 'pk1'), 1200, 1100)::jsonb r) x);
update k set v = v || '/' || (select seikyu_yen from daikome.dk_shift_edits where shift_id = (select id from sh where na = 'c1'))
  || '/' || (select amount from daikou.meisai where id = (select id from me where na = 'pk1'))
 where n = 'N01 駐車場代を直す＝額だけ・手打ちは残す';
insert into e values ('N01 駐車場代を直す＝額だけ・手打ちは残す', 'true/0/5000/1200');
insert into k select 'N02 同じ車×日の普通の行を直す＝今まで通り外す',
  (select r->>'ok' || '/' || (r->>'seikyu_hazushita') from (select public.dk_meisai_naosu((select id from me where na = 'n2'), 900, 800)::jsonb r) x);
insert into e values ('N02 同じ車×日の普通の行を直す＝今まで通り外す', 'true/1');

-- ■ 呼べる 人
insert into k select 'A01 dk_chusha を anon・PUBLIC が呼べない／authenticated は呼べる',
  (select count(*) from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = to_regprocedure('daikome.dk_chusha(text,jsonb)') and a.privilege_type = 'EXECUTE'
      and (a.grantee = 0 or a.grantee = (select oid from pg_roles where rolname = 'anon')))
  || '/' || has_function_privilege('authenticated', 'daikome.dk_chusha(text,jsonb)', 'execute');
insert into e values ('A01 dk_chusha を anon・PUBLIC が呼べない／authenticated は呼べる', '0/true');

select 'ALL' as n, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) = (select count(*) from e) and (select count(*) from k) = (select count(*) from e) as ok
union all
select * from (select e.n, k.v, e.kitai, k.v is not distinct from e.kitai from e left join k using (n) order by e.n) z;
rollback;
