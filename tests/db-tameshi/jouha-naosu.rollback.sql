-- ★JOUHA 事務所の 乗車の 履歴の 直し 関数 public.dk_jouha_naosu・表・窓・RLS の 確かめ★ 2026-12-21
-- 紙＝C:/Users/zeroa/reports/daikome_jimusho_jouha_rireki_v3.md「確かめ 1〜4」・_v4.md「H・G1」
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。固定データは この 中で 作り rollback で 消える。
-- 当て方：supabase/apply-jouha-naoshi.sql を テスト線に 当てた 後に（当てるのは 席）
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/jouha-naosu.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待）・ok
-- ★関数の 書いた 後を 読む 時は 次の 文で（同じ 文の 中は 書く 前の 姿が 見える）
-- 日は 2099-12（本物の 行と 混ざらない）・端末は zz-jh-*
-- 勤務（紙）：現金1,800／請求書3,000／電子決済2,500＝合計7,300
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table k (n text, v text);
create temp table e (n text, kitai text);
create temp table sh (na text primary key, id uuid, dev text, st timestamptz);
grant select on t, sh to authenticated;
grant select, insert on k, e to authenticated;

-- 回：a＝確かめ1・2・4／b＝確かめ3（電子決済）／c＝始めの 時刻 無し／d＝合計 無し／h＝H（始め 違いの 行）／g＝G1（効いていない 行）
insert into sh (na, id, dev, st) select x.na, gen_random_uuid(), x.dev, x.st::timestamptz from (values
  ('a', 'zz-jh-a', '2099-12-01T19:00:00+09:00'),
  ('b', 'zz-jh-b', '2099-12-01T19:00:00+09:00'),
  ('c', 'zz-jh-c', '2099-12-01T19:00:00+09:00'),
  ('d', 'zz-jh-d', '2099-12-01T19:00:00+09:00'),
  ('h', 'zz-jh-h', '2099-12-01T19:00:00+09:00'),
  ('g', 'zz-jh-g', '2099-12-01T19:00:00+09:00')
) x(na, dev, st);
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, denshi_meter_yen)
select s.id, (select c from t), s.dev, s.st, s.st + interval '3 hour', 10800, x.tc, x.total, x.dm
  from sh s join (values
    ('a', 3, 7300, 2500), ('b', 3, 7300, 2500), ('c', 1, 1800, 0), ('d', 1, null, 0),
    ('h', 1, 1800, 0), ('g', 1, 2200, 0)
  ) x(na, tc, total, dm) on x.na = s.na;
insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, fare_yen, customer_name, payment_type, started_at)
select s.id, (select c from t), x.seq, 3000, x.fare, x.cust, x.pt,
       case when x.mn is null then null else s.st + make_interval(mins => x.mn) end
  from sh s join (values
    ('a', 1, 1800, '', 'cash', 10), ('a', 2, 3000, 'JH客', 'invoice', 40), ('a', 3, 2500, '', 'denshi', 70),
    ('b', 1, 1800, '', 'cash', 10), ('b', 2, 3000, 'JH客', 'invoice', 40), ('b', 3, 2500, '', 'denshi', 70),
    ('c', 1, 1800, '', 'cash', null),
    ('d', 1, 1800, '', 'cash', 10),
    ('h', 1, 1800, '', 'cash', 10),
    ('g', 1, 2200, '', 'cash', 10)
  ) x(na, seq, fare, cust, pt, mn) on x.na = s.na;
-- 手打ちの 売上（外れる か）・打った 電子決済（電子決済の 直しで 空に なる か）
insert into daikome.dk_shift_edits (shift_id, company_id, uriage_yen, uriage_at, denshi_uchi_yen)
select s.id, (select c from t), 9000, now(), case when s.na = 'b' then 2500 else null end from sh s where s.na in ('a', 'b');
-- H：始めが 違う 行（seq 1・1分 ずれ・amount 1500・meter 1200）／G1：運転手が 勝った 残り（amount 2000・meter 1800・乗車は 2200）
insert into daikome.dk_jouha_naoshi (company_id, device_id, shift_started_at, seq, trip_started_at, amount, meter_yen, updated_at)
select (select c from t), s.dev, s.st, 1, s.st + make_interval(mins => x.mn), x.amt, x.meter, now() - interval '1 day'
  from sh s join (values ('h', 11, 1500, 1200), ('g', 10, 2000, 1800)) x(na, mn, amt, meter) on x.na = s.na;

select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);

-- ■ 確かめ1 現金を 2,000 に
insert into k select 'K1a 返り', (select r->>'ok' || '/' || (r->>'meter_yen') || '/' || (r->>'uriage_hazushita')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 1, 2000, 1800)::jsonb r) x);
insert into e values ('K1a 返り', 'true/1800/1');
insert into k select 'K1b 乗車・合計・現金・meter・売上の手打ち',
  (select t.fare_yen from daikome.dk_trips t where t.shift_id = (select id from sh where na = 'a') and t.seq = 1) || '/' ||
  (select s.fare_total_yen || '/' || (s.fare_total_yen - 3000 - s.denshi_meter_yen) from daikome.dk_shifts s where s.shift_id = (select id from sh where na = 'a')) || '/' ||
  (select n.meter_yen || '/' || n.amount from daikome.dk_jouha_naoshi n where n.device_id = 'zz-jh-a' and n.seq = 1) || '/' ||
  coalesce((select e.uriage_yen::text from daikome.dk_shift_edits e where e.shift_id = (select id from sh where na = 'a')), 'null');
insert into e values ('K1b 乗車・合計・現金・meter・売上の手打ち', '2000/7500/2000/1800/2000/null');

-- ■ 確かめ2 もう一度 2,500 に（効いている 行＝meter 1,800 の まま・H の 前半）
insert into k select 'K2a 返り', (select r->>'ok' || '/' || (r->>'meter_yen')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 1, 2500, 2000)::jsonb r) x);
insert into e values ('K2a 返り', 'true/1800');
insert into k select 'K2b 合計・meter',
  (select s.fare_total_yen::text from daikome.dk_shifts s where s.shift_id = (select id from sh where na = 'a')) || '/' ||
  (select n.meter_yen::text from daikome.dk_jouha_naoshi n where n.device_id = 'zz-jh-a' and n.seq = 1);
insert into e values ('K2b 合計・meter', '8000/1800');

-- ■ 確かめ3 電子決済 2,500→2,300（合計 7,100・denshi_meter 2,300・打った 電子決済が 空＋知らせ）
insert into k select 'K3a 返り', (select r->>'ok' || '/' || (r->>'denshi')
  from (select public.dk_jouha_naosu((select id from sh where na = 'b'), 3, 2300, 2500)::jsonb r) x);
insert into e values ('K3a 返り', 'true/true');
insert into k select 'K3b 合計・denshi_meter・打った額・知らせ',
  (select s.fare_total_yen || '/' || s.denshi_meter_yen from daikome.dk_shifts s where s.shift_id = (select id from sh where na = 'b')) || '/' ||
  (select coalesce(e.denshi_uchi_yen::text, 'null') || '/' || coalesce(e.denshi_uchi_kieta::text, 'null')
     from daikome.dk_shift_edits e where e.shift_id = (select id from sh where na = 'b'));
insert into e values ('K3b 合計・denshi_meter・打った額・知らせ', '7100/2300/null/2500');

-- ■ 確かめ4 断り（何も 変わらない）
insert into k select 'K4a 控え違い', (select r->>'ok' || '/' || (r->>'reason') || '/' || (r->>'ima')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 1, 3000, 1800)::jsonb r) x);
insert into e values ('K4a 控え違い', 'false/chigau/2500');
insert into k select 'K4b 控え違いの後 変わらない',
  (select t.fare_yen from daikome.dk_trips t where t.shift_id = (select id from sh where na = 'a') and t.seq = 1) || '/' ||
  (select s.fare_total_yen::text from daikome.dk_shifts s where s.shift_id = (select id from sh where na = 'a'));
insert into e values ('K4b 控え違いの後 変わらない', '2500/8000');
insert into k select 'K4c 請求書の乗車', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 2, 3500, 3000)::jsonb r) x);
insert into e values ('K4c 請求書の乗車', 'false/invoice');
insert into k select 'K4d 始めの時刻が無い', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'c'), 1, 2000, 1800)::jsonb r) x);
insert into e values ('K4d 始めの時刻が無い', 'false/no_key');
insert into k select 'K4e 合計が無い', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'd'), 1, 2000, 1800)::jsonb r) x);
insert into e values ('K4e 合計が無い', 'false/no_total');
insert into k select 'K4f 乗車が無い', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 9, 2000, 1800)::jsonb r) x);
insert into e values ('K4f 乗車が無い', 'false/no_trip');
insert into k select 'K4g 回が無い', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu(gen_random_uuid(), 1, 2000, 1800)::jsonb r) x);
insert into e values ('K4g 回が無い', 'false/no_shift');
insert into k select 'K4h マイナス', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 1, -1, 2500)::jsonb r) x);
insert into e values ('K4h マイナス', 'false/bad_amount');
insert into k select 'K4i 同じ額＝書かない', (select r->>'ok' || '/' || (r->>'updated')
  from (select public.dk_jouha_naosu((select id from sh where na = 'h'), 1, 1800, 1800)::jsonb r) x);
insert into e values ('K4i 同じ額＝書かない', 'true/0');
insert into k select 'K4j 断りの後 行は a の 1本・b の 1本だけ',
  (select count(*)::text from daikome.dk_jouha_naoshi n where n.device_id in ('zz-jh-a', 'zz-jh-b', 'zz-jh-c', 'zz-jh-d'));
insert into e values ('K4j 断りの後 行は a の 1本・b の 1本だけ', '2');

-- ■ H 始めが 違う 行で 直す＝meter は 今の fare_yen（1,800）・始めは 乗車の 始めに 直る
insert into k select 'H1 返り', (select r->>'ok' || '/' || (r->>'meter_yen')
  from (select public.dk_jouha_naosu((select id from sh where na = 'h'), 1, 2000, 1800)::jsonb r) x);
insert into e values ('H1 返り', 'true/1800');
insert into k select 'H2 行の始め＝乗車の始め',
  (select (n.trip_started_at = t.started_at)::text from daikome.dk_jouha_naoshi n
     join daikome.dk_trips t on t.shift_id = (select id from sh where na = 'h') and t.seq = 1
    where n.device_id = 'zz-jh-h' and n.seq = 1);
insert into e values ('H2 行の始め＝乗車の始め', 'true');

-- ■ G1 効いていない 行（amount 2,000≠乗車 2,200）を 直す＝meter＝2,200
insert into k select 'G1 返り', (select r->>'ok' || '/' || (r->>'meter_yen')
  from (select public.dk_jouha_naosu((select id from sh where na = 'g'), 1, 2500, 2200)::jsonb r) x);
insert into e values ('G1 返り', 'true/2200');

-- ■ 人の 会社（持ち主で ない 人）・ログイン 無し
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
insert into k select 'N1 人の会社', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 1, 100, 2500)::jsonb r) x);
insert into e values ('N1 人の会社', 'false/not_yours');
select set_config('request.jwt.claims', '', true);
insert into k select 'N2 ログイン無し', (select r->>'ok' || '/' || (r->>'reason')
  from (select public.dk_jouha_naosu((select id from sh where na = 'a'), 1, 100, 2500)::jsonb r) x);
insert into e values ('N2 ログイン無し', 'false/no_user');

-- ■ 窓（authenticated の 役で＝RLS が 効く 本当の 道）
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into k select 'V1 持ち主は自分の行が見える(a,b,h,g)',
  (select count(*)::text from public.dk_jouha_naoshi n where n.device_id like 'zz-jh-%');
insert into e values ('V1 持ち主は自分の行が見える(a,b,h,g)', '4');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
set local role authenticated;
insert into k select 'V2 他の人は見えない',
  (select count(*)::text from public.dk_jouha_naoshi n where n.device_id like 'zz-jh-%');
insert into e values ('V2 他の人は見えない', '0');
reset role;

-- ■ 直しの 履歴（仕掛け）に 残った
insert into k select 'R1 直しの履歴に表の行が残る',
  ((select count(*) from daikome.dk_naoshi_rireki r where r.tbl = 'daikome.dk_jouha_naoshi'
      and r.company_id = (select c from t) and r.at >= now()) > 0)::text;
insert into e values ('R1 直しの履歴に表の行が残る', 'true');

-- ■ 形：窓の invoker・RLS・呼べる 人（anon・PUBLIC が 無い）・authenticated は 書けない
insert into k select 'A1 窓 invoker・表 RLS',
  (select ('security_invoker=true' = any(c.reloptions))::text from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relname = 'dk_jouha_naoshi') || '/' ||
  (select c.relrowsecurity::text from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'daikome' and c.relname = 'dk_jouha_naoshi');
insert into e values ('A1 窓 invoker・表 RLS', 'true/true');
insert into k select 'A2 anon・PUBLIC が呼べる(0)・authenticated は呼べる',
  (select count(*) from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = to_regprocedure('public.dk_jouha_naosu(uuid,integer,integer,integer)')
      and a.privilege_type = 'EXECUTE' and (a.grantee = 0 or a.grantee = (select oid from pg_roles where rolname = 'anon')))::text
  || '/' || has_function_privilege('authenticated', 'public.dk_jouha_naosu(uuid,integer,integer,integer)', 'execute')::text;
insert into e values ('A2 anon・PUBLIC が呼べる(0)・authenticated は呼べる', '0/true');
insert into k select 'A3 authenticated は表に書けない',
  (has_table_privilege('authenticated', 'daikome.dk_jouha_naoshi', 'insert')
   or has_table_privilege('authenticated', 'daikome.dk_jouha_naoshi', 'update')
   or has_table_privilege('authenticated', 'daikome.dk_jouha_naoshi', 'delete'))::text;
insert into e values ('A3 authenticated は表に書けない', 'false');
insert into k select 'A4 仕掛け3本',
  (select count(*)::text from pg_trigger g where g.tgrelid = 'daikome.dk_jouha_naoshi'::regclass
     and g.tgname like 'dk\_naoshi\_%' and not g.tgisinternal);
insert into e values ('A4 仕掛け3本', '3');
insert into k select 'A5 止めた会社の引き金1本',
  (select count(*)::text from pg_trigger g where g.tgrelid = 'daikome.dk_jouha_naoshi'::regclass
     and g.tgname = 'dk_kaisha_on_dake' and not g.tgisinternal and g.tgfoid = to_regprocedure('daikome.dk_kaisha_on_dake()'));
insert into e values ('A5 止めた会社の引き金1本', '1');

select 'ALL' as n, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) = (select count(*) from e) and (select count(*) from k) = (select count(*) from e) as ok
union all
select * from (select e.n, k.v, e.kitai, k.v is not distinct from e.kitai from e left join k using (n) order by e.n) z;
rollback;
