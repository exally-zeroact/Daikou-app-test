-- ★TEGYOU 手の行の 結び・名前の 引き金・rpc・入力の 直し・K2 の 確かめ★ 2026-12-13（定め v5.1 の Tests 節）
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。固定データは この 中で 作り rollback で 消える。
-- 当て方：apply-te-gyou.mjs → apply-meisai-naosu.mjs → 窓 2本 → apply-te-gyou.mjs --k2 を 当てた 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/te-gyou.rollback.sql
-- ★2027-01-02 B3 の 4★ 外した 数は 回で なく 車日で 1（P01・N01）＝B10 の ① の 後の 形。まだ 当てて いない 倉庫では 後ろに
--   supabase/apply-te-jun.sql supabase/apply-seikyu-hi-kuchi.sql supabase/apply-seikyu-hi-mado.sql を 並べる
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待）・ok
-- ★関数の 書いた 後を 読む 時は 次の 文で（同じ 文の 中は 書く 前の 姿が 見える）＝update k で 足す
-- 日は 2099-12（本物の 行と 混ざらない）・端末は zz-tg-*
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table t2 as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on' and c.owner_id <> (select o from t)
   order by c.created_at limit 1;
create temp table t3 as
  select u.id o from auth.users u
   where not exists (select 1 from daikome.dk_companies c where c.owner_id = u.id) limit 1;
create temp table k (n text, v text);
create temp table e (n text, kitai text);
create temp table sh (na text primary key, id uuid);
create temp table me (na text primary key, id uuid);
-- 窓は authenticated の 役で 読む＝その 役が 一時の 表を 読み書き できる ように
grant select on t, t2, sh, me to authenticated;
grant select, insert on k, e to authenticated;

-- 車の 名前（C＝自分の 会社・C2＝他人の 会社）
insert into daikome.dk_device_labels (company_id, device_id, label)
select (select c from t), x.d, x.l from (values
  ('zz-tg-a', 'TGA'), ('zz-tg-b', ' TGB '), ('zz-tg-d1', 'TGD'), ('zz-tg-d2', 'TGD'),
  ('zz-tg-r', 'TGR'), ('zz-tg-r2', 'TGR2'), ('zz-tg-del', 'TGDEL'), ('zz-tg-t', 'TGT'),
  ('zz-tg-n', 'TGN'), ('zz-tg-p', 'TGP'), ('zz-tg-q', 'TGQ'), ('zz-tg-h1', 'TGH'), ('zz-tg-h2', 'TGH'),
  ('zz-tg-k', 'TGK'), ('zz-tg-k2', 'TGK2'), ('zz-tg-k3', 'TGK3'), ('zz-tg-m', 'TGM'), ('zz-tg-m0', 'TGM0')
) x(d, l);
insert into daikome.dk_device_labels (company_id, device_id, label)
  select (select c from t2), 'zz-tg-x', 'TGX';
-- 消した 車（印は 別の 表・名前の 行は 残る）
insert into daikome.dk_kuruma_kesu (company_id, device_id, deleted_on)
  select (select c from t), 'zz-tg-del', '2099-11-30';

-- 手で 入れた 日（2027-01-02 M1 3b＝額が 在っても 結ぶ・門 dk_tebiki_mon が 在る 倉庫でも 入る ように 回より 先に 入れる）：TGM は 請求書 3500 を 打った 日・TGM0 は 0（打っていない と 同じ）
insert into daikome.dk_manual_days (company_id, work_date, device_id, seikyu_yen)
select (select c from t), x.d::date, x.dev, x.y from (values
  ('2099-12-25', 'zz-tg-m', 3500), ('2099-12-26', 'zz-tg-m0', 0)
) x(d, dev, y);

-- 回（日本時間）
insert into sh (na, id) select x, gen_random_uuid() from unnest(array[
  'a1','a2','a3','a4','a5','b1','d1a','d2a','d1b','bd','r1','p1','h1','h2','k1','k2','k3','k4','k5','x1','mm','mm0']) x;
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
select (select id from sh where na = x.na), coalesce(x.co, (select c from t)), x.d, x.st::timestamptz, x.st::timestamptz + interval '1 hour', 3600, x.tc, x.fare, x.jissha, x.ex
  from (values
  ('a1', null::uuid, 'zz-tg-a',  '2099-12-01T18:00:00+09:00', 0, 0, 0, false),
  ('a2', null, 'zz-tg-a',  '2099-12-01T20:00:00+09:00', 2, 3000, 5000, false),
  ('a3', null, 'zz-tg-a',  '2099-12-02T08:00:00+09:00', 0, 0, 0, false),
  ('a4', null, 'zz-tg-a',  '2099-12-02T09:00:00+09:00', 0, 0, 0, false),
  ('a5', null, 'zz-tg-a',  '2099-12-04T09:00:00+09:00', 1, 1000, 1000, true),
  ('b1', null, 'zz-tg-b',  '2099-12-01T09:00:00+09:00', 1, 1000, 1000, false),
  ('d1a', null, 'zz-tg-d1', '2099-12-01T09:00:00+09:00', 1, 1000, 1000, false),
  ('d2a', null, 'zz-tg-d2', '2099-12-01T10:00:00+09:00', 1, 1000, 1000, false),
  ('d1b', null, 'zz-tg-d1', '2099-12-02T10:00:00+09:00', 1, 1000, 1000, false),
  ('bd', null, 'zz-tg-a',  '2099-12-05T23:30:00+09:00', 1, 1000, 1000, false),
  ('r1', null, 'zz-tg-r',  '2099-12-10T09:00:00+09:00', 1, 1000, 1000, false),
  ('p1', null, 'zz-tg-p',  '2099-12-10T09:00:00+09:00', 1, 1000, 1000, false),
  ('h1', null, 'zz-tg-h1', '2099-12-15T09:00:00+09:00', 1, 1000, 1000, false),
  ('h2', null, 'zz-tg-h2', '2099-12-16T09:00:00+09:00', 1, 1000, 1000, false),
  ('k1', null, 'zz-tg-k',  '2099-12-20T07:00:00+09:00', 0, 0, 0, false),
  ('k2', null, 'zz-tg-k',  '2099-12-20T09:00:00+09:00', 0, 0, 0, false),
  ('k3', null, 'zz-tg-k2', '2099-12-21T07:00:00+09:00', 0, 0, 0, false),
  ('k4', null, 'zz-tg-k2', '2099-12-21T09:00:00+09:00', 0, 0, 0, false),
  ('k5', null, 'zz-tg-k3', '2099-12-22T07:00:00+09:00', 0, 0, 0, false),
  ('x1', (select c from t2), 'zz-tg-x', '2099-12-01T09:00:00+09:00', 1, 1000, 1000, false),
  ('mm', null, 'zz-tg-m',  '2099-12-25T09:00:00+09:00', 1, 1000, 1000, false),
  ('mm0', null, 'zz-tg-m0', '2099-12-26T09:00:00+09:00', 1, 1000, 1000, false)
) x(na, co, d, st, tc, fare, jissha, ex);

-- 明細（手の行＝dk_car だけ・ダイコメ発＝dk_source＋dk_ref）
insert into me (na, id) select x, gen_random_uuid() from unnest(array[
  'm1','m1del','mdk','mref','mN','mold','mo2','mr1','mr2','mr3','mt1','mp1','mh1','mh2','mh3','mx','mk1','mk3','mm1','mm01']) x;
insert into daikou.meisai (id, user_id, company, date, destination, amount, extra, deleted_at)
select (select id from me where na = x.na), coalesce(x.u, (select o from t)), 'TG客', x.d::date, 'TG行き', x.amt, x.ex::jsonb, x.del::timestamptz
  from (values
  ('m1', null::uuid, '2099-12-01', 1800, '{"dk_car":"TGA"}', null),
  ('m1del', null, '2099-12-01', 700, '{"dk_car":"TGA"}', '2099-12-01T12:00:00Z'),
  ('mref', null, '2099-12-01', 900, '{"dk_car":"TGA","dk_ref":"x"}', null),
  ('mN', null, '2099-12-03', 500, '{"dk_car":"TGA"}', null),
  ('mold', null, '2099-12-01', 500, '{"dk_car":"OLDNAME"}', null),
  ('mr1', null, '2099-12-10', 100, '{"dk_car":"TGR"}', null),
  ('mr2', null, '2099-12-11', 100, '{"dk_car":"TGR"}', null),
  ('mr3', null, '2099-12-10', 100, '{"dk_car":"TGR"}', '2099-12-10T12:00:00Z'),
  ('mt1', null, '2099-12-12', 100, '{"dk_car":"TGT"}', '2099-12-12T12:00:00Z'),
  ('mp1', null, '2099-12-10', 100, '{"dk_car":"TGP"}', null),
  ('mh1', null, '2099-12-15', 100, '{"dk_car":"TGH"}', null),
  ('mh2', null, '2099-12-16', 100, '{"dk_car":"TGH"}', null),
  ('mh3', null, '2099-12-17', 100, '{"dk_car":"TGH"}', null),
  ('mx', null, '2099-12-01', 100, '{"dk_car":"TGX"}', null),
  ('mk1', null, '2099-12-20', 100, '{"dk_car":"TGK"}', null),
  ('mk3', null, '2099-12-21', 100, '{"dk_car":"TGK2"}', null),
  ('mm1', null, '2099-12-25', 3500, '{"dk_car":"TGM"}', null),
  ('mm01', null, '2099-12-26', 200, '{"dk_car":"TGM0"}', null)
) x(na, u, d, amt, ex, del);
-- 他人（C2 の 持ち主）の 手の行
insert into daikou.meisai (id, user_id, company, date, destination, amount, extra)
  select (select id from me where na = 'mo2'), (select o from t2), 'TG客', '2099-12-01', 'TG行き', 100, '{"dk_car":"TGA"}'::jsonb;
-- ダイコメ発の 行（a2 の 1本目）
insert into daikou.meisai (id, user_id, company, date, destination, amount, extra)
  select (select id from me where na = 'mdk'), (select o from t), 'TG客', '2099-12-01', 'TG行き', 3000,
         jsonb_build_object('dk_source', 'daikome', 'dk_ref',
           'zz-tg-a:' || floor(extract(epoch from '2099-12-01T20:00:00+09:00'::timestamptz) * 1000)::bigint || ':1');

-- ■ 結び（自分として）
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
insert into k select 'L01 乗車の在る最初の回', (daikome.dk_te_gyou_shift((select o from t), 'TGA', '2099-12-01') = (select id from sh where na = 'a2'))::text;
insert into e values ('L01 乗車の在る最初の回', 'true');
insert into k select 'L02 乗車なし＝一番早い回', (daikome.dk_te_gyou_shift((select o from t), 'TGA', '2099-12-02') = (select id from sh where na = 'a3'))::text;
insert into e values ('L02 乗車なし＝一番早い回', 'true');
insert into k select 'L03 回なし＝結ばない', coalesce(daikome.dk_te_gyou_shift((select o from t), 'TGA', '2099-12-03')::text, 'null');
insert into e values ('L03 回なし＝結ばない', 'null');
insert into k select 'L04 外した回だけ＝結ばない', coalesce(daikome.dk_te_gyou_shift((select o from t), 'TGA', '2099-12-04')::text, 'null');
insert into e values ('L04 外した回だけ＝結ばない', 'null');
insert into k select 'L05 前後の空白', (daikome.dk_te_gyou_shift((select o from t), '  TGB', '2099-12-01') = (select id from sh where na = 'b1'))::text;
insert into e values ('L05 前後の空白', 'true');
insert into k select 'L06 同じ名前2台が同じ日＝結ばない', coalesce(daikome.dk_te_gyou_shift((select o from t), 'TGD', '2099-12-01')::text, 'null');
insert into e values ('L06 同じ名前2台が同じ日＝結ばない', 'null');
insert into k select 'L07 同じ名前でも1台だけ走った日＝結ぶ', (daikome.dk_te_gyou_shift((select o from t), 'TGD', '2099-12-02') = (select id from sh where na = 'd1b'))::text;
insert into e values ('L07 同じ名前でも1台だけ走った日＝結ぶ', 'true');
insert into k select 'L08 他人の端末の名前＝結ばない', coalesce(daikome.dk_te_gyou_shift((select o from t), 'TGX', '2099-12-01')::text, 'null');
insert into e values ('L08 他人の端末の名前＝結ばない', 'null');
insert into k select 'L09 他人の持ち主を渡す＝結ばない', coalesce(daikome.dk_te_gyou_shift((select o from t2), 'TGX', '2099-12-01')::text, 'null');
insert into e values ('L09 他人の持ち主を渡す＝結ばない', 'null');
insert into k select 'L10 名前が空＝結ばない', coalesce(daikome.dk_te_gyou_shift((select o from t), '  ', '2099-12-01')::text, 'null');
insert into e values ('L10 名前が空＝結ばない', 'null');
insert into k select 'L11 日本時間の23:30は その日', (daikome.dk_te_gyou_shift((select o from t), 'TGA', '2099-12-05') = (select id from sh where na = 'bd'))::text
  || '/' || coalesce(daikome.dk_te_gyou_shift((select o from t), 'TGA', '2099-12-06')::text, 'null');
insert into e values ('L11 日本時間の23:30は その日', 'true/null');
insert into k select 'L12 手で入れた日に請求書の額が在っても結ぶ(M1 3b)', (daikome.dk_te_gyou_shift((select o from t), 'TGM', '2099-12-25') = (select id from sh where na = 'mm'))::text;
insert into e values ('L12 手で入れた日に請求書の額が在っても結ぶ(M1 3b)', 'true');
insert into k select 'L13 手で入れた日の請求書が0＝結ぶ', (daikome.dk_te_gyou_shift((select o from t), 'TGM0', '2099-12-26') = (select id from sh where na = 'mm0'))::text;
insert into e values ('L13 手で入れた日の請求書が0＝結ぶ', 'true');

-- ■ 窓（authenticated の 役で＝RLS と 関数の 実行権が 効く 本当の 道）
set local role authenticated;
insert into k select 'V01 手の行が窓に出る(te・seq null・回a2)',
  (select count(*) from public.dk_meisai_gyou g where g.id = (select id from me where na = 'm1') and g.te and g.seq is null and g.shift_id = (select id from sh where na = 'a2'))::text;
insert into e values ('V01 手の行が窓に出る(te・seq null・回a2)', '1');
insert into k select 'V02 ごみ箱・dk_ref付き・他人・結べない行は出ない',
  (select count(*) from public.dk_meisai_gyou g where g.id in (select id from me where na in ('m1del','mref','mo2','mN','mold','mx')))::text;
insert into e values ('V02 ごみ箱・dk_ref付き・他人・結べない行は出ない', '0');
insert into k select 'V03 業務の合計＝メーター3000＋手の行1800・2件',
  (select g.goukei || '/' || g.kensuu from public.dk_meisai_gyoumu_goukei g where g.shift_id = (select id from sh where na = 'a2'));
insert into e values ('V03 業務の合計＝メーター3000＋手の行1800・2件', '4800/2');
insert into k select 'V04 ダイコメ発の行は te=false・seq=1',
  (select g.te || '/' || g.seq from public.dk_meisai_gyou g where g.id = (select id from me where na = 'mdk'));
insert into e values ('V04 ダイコメ発の行は te=false・seq=1', 'false/1');
insert into k select 'V06 手で入れた日の車の手の行も窓に出る・業務の合計に入る(M1 3b)',
  (select count(*) from public.dk_meisai_gyou g where g.id = (select id from me where na = 'mm1'))
  || '/' || coalesce((select g.goukei::text from public.dk_meisai_gyoumu_goukei g where g.shift_id = (select id from sh where na = 'mm')), 'none');
insert into e values ('V06 手で入れた日の車の手の行も窓に出る・業務の合計に入る(M1 3b)', '1/3500');
reset role;
-- 打った 額＋手の行で 二重に ならない（事務所の 欄＝打った 額が 置き換える・入力 seikyuMi／集計 1852 の 決まりを 倉庫の 値で 組む）
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = 'a2'), (select c from t), 4800;
insert into k select 'V05 打った4800＋手の行＝事務所の額4800(6600でない)',
  (select coalesce(sum(e2.seikyu_yen), max(g.goukei))::text
     from public.dk_meisai_gyoumu_goukei g
     left join daikome.dk_shift_edits e2 on e2.shift_id = g.shift_id
    where g.shift_id = (select id from sh where na = 'a2'));
insert into e values ('V05 打った4800＋手の行＝事務所の額4800(6600でない)', '4800');

-- ■ rpc dk_te_gyou_hazusu
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = 'a1'), (select c from t), 0;
insert into k select 'P01 外す(同じ車×日の2回・うち0が1)',
  (select r->>'ok' || '/' || (r->>'n') || '/' || (r->>'n0') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'm1')], '[]'::jsonb)::jsonb r) x);
update k set v = v || '/' || (select count(*) from daikome.dk_shift_edits where shift_id in ((select id from sh where na = 'a1'), (select id from sh where na = 'a2')) and seikyu_yen is not null)
 where n = 'P01 外す(同じ車×日の2回・うち0が1)';
insert into e values ('P01 外す(同じ車×日の2回・うち0が1)', 'true/1/0/0');
insert into k select 'P02 結べない(回なし)＝ok n0',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'mN')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P02 結べない(回なし)＝ok n0', 'true/0');
insert into k select 'P03 古い名前＝old_name',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'mold')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P03 古い名前＝old_name', 'false/old_name');
update daikome.dk_shift_edits set seikyu_yen = 1000 where shift_id = (select id from sh where na = 'a2');
insert into k select 'P04 ごみ箱の行のidでも今の車×日で外す',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'm1del')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P04 ごみ箱の行のidでも今の車×日で外す', 'true/1');
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = 'a3'), (select c from t), 1000;
insert into k select 'P05 前の車×日(p_mae)で外す',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[]::uuid[], '[{"car":"TGA","date":"2099-12-02"}]'::jsonb)::jsonb r) x);
insert into e values ('P05 前の車×日(p_mae)で外す', 'true/1');
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = 'x1'), (select c from t2), 1000;
insert into k select 'P06 他人の行のid＝読まない',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'mo2')], '[]'::jsonb)::jsonb r) x)
  || '/' || (select seikyu_yen from daikome.dk_shift_edits where shift_id = (select id from sh where na = 'x1'));
insert into e values ('P06 他人の行のid＝読まない', 'true/0/1000');
insert into k select 'P07 読めない形(p_mae が字)＝ok n0',
  (select r->>'ok' || '/' || (r->>'n') from (select public.dk_te_gyou_hazusu(null, '"x"'::jsonb)::jsonb r) x);
insert into e values ('P07 読めない形(p_mae が字)＝ok n0', 'true/0');
select set_config('request.jwt.claims', json_build_object('sub', (select o from t3), 'role', 'authenticated')::text, true);
insert into k select 'P08 会社の無い人＝no_company',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'm1')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P08 会社の無い人＝no_company', 'false/no_company');
select set_config('request.jwt.claims', '', true);
insert into k select 'P09 ログインなし＝no_user',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'm1')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P09 ログインなし＝no_user', 'false/no_user');

-- ■ 入力の 直し dk_meisai_naosu（手の行の 枝）
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
update daikome.dk_shift_edits set seikyu_yen = 4800 where shift_id = (select id from sh where na = 'a2');
update daikome.dk_shift_edits set seikyu_yen = 0 where shift_id = (select id from sh where na = 'a1');
insert into k select 'N01 手の行の額を直す(te・外した2・うち0が1)',
  (select r->>'ok' || '/' || (r->>'te') || '/' || (r->>'seikyu_hazushita') || '/' || (r->>'seikyu_zero_hazushita') || '/' || (r->>'uriage_hazushita')
     from (select public.dk_meisai_naosu((select id from me where na = 'm1'), 2000, 1800)::jsonb r) x);
update k set v = v
  || '/' || (select amount from daikou.meisai where id = (select id from me where na = 'm1'))
  || '/' || (select fare_total_yen from daikome.dk_shifts where shift_id = (select id from sh where na = 'a2'))
  || '/' || (select count(*) from daikome.dk_shift_edits where shift_id in ((select id from sh where na = 'a1'), (select id from sh where na = 'a2')) and seikyu_yen is not null)
 where n = 'N01 手の行の額を直す(te・外した2・うち0が1)';
insert into e values ('N01 手の行の額を直す(te・外した2・うち0が1)', 'true/true/1/0/0/2000/3000/0');
insert into k select 'N02 控えと違う＝chigau',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_meisai_naosu((select id from me where na = 'm1'), 2500, 1800)::jsonb r) x);
insert into e values ('N02 控えと違う＝chigau', 'false/chigau');
insert into k select 'N03 結べない手の行＝no_shift',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_meisai_naosu((select id from me where na = 'mN'), 600, 500)::jsonb r) x);
insert into e values ('N03 結べない手の行＝no_shift', 'false/no_shift');
insert into k select 'N04 dk_ref付き(手の行でない・ダイコメ発でない)＝not_daikome',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_meisai_naosu((select id from me where na = 'mref'), 1000, 900)::jsonb r) x);
insert into e values ('N04 dk_ref付き(手の行でない・ダイコメ発でない)＝not_daikome', 'false/not_daikome');

-- ■ K2（回を 外す）と 手の行
insert into k select 'K01 手の行が移る先の在る回＝外せる',
  (select r->>'ok' from (select public.dk_shift_hazusu((select id from sh where na = 'k1'), true)::jsonb r) x);
update k set v = v || '/' || ((select shift_id from public.dk_meisai_gyou where id = (select id from me where na = 'mk1')) = (select id from sh where na = 'k2'))::text
 where n = 'K01 手の行が移る先の在る回＝外せる';
insert into e values ('K01 手の行が移る先の在る回＝外せる', 'true/true');
insert into k select 'K02 移る先の無い回＝has_trips',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_shift_hazusu((select id from sh where na = 'k2'), true)::jsonb r) x);
insert into e values ('K02 移る先の無い回＝has_trips', 'false/has_trips');
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = 'k3'), (select c from t), 0;
insert into k select 'K03 手の行を0と打った回＝has_edits',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_shift_hazusu((select id from sh where na = 'k3'), true)::jsonb r) x);
insert into e values ('K03 手の行を0と打った回＝has_edits', 'false/has_edits');
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen)
  select (select id from sh where na = 'k5'), (select c from t), 0;
insert into k select 'K04 手の行なしで0＝今まで通り外せる',
  (select r->>'ok' from (select public.dk_shift_hazusu((select id from sh where na = 'k5'), true)::jsonb r) x);
insert into e values ('K04 手の行なしで0＝今まで通り外せる', 'true');
insert into k select 'K05 ダイコメ発の明細の在る回＝has_trips(今まで通り)',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_shift_hazusu((select id from sh where na = 'a2'), true)::jsonb r) x);
insert into e values ('K05 ダイコメ発の明細の在る回＝has_trips(今まで通り)', 'false/has_trips');

-- ■ 車の 名前の 引き金（v5.1 X1）
select set_config('request.jwt.claims', '', true);
update daikome.dk_device_labels set sort_order = 9 where company_id = (select c from t) and device_id = 'zz-tg-r';
insert into k select 'R01 並び替え＝断らない・変えない', (select count(*) from daikou.meisai where extra->>'dk_car' = 'TGR' and id in (select id from me))::text;
insert into e values ('R01 並び替え＝断らない・変えない', '3');
update daikome.dk_device_labels set label = ' TGR ' where company_id = (select c from t) and device_id = 'zz-tg-r';
insert into k select 'R02 同じ名前(空白だけ)＝断らない・変えない', (select count(*) from daikou.meisai where extra->>'dk_car' = 'TGR' and id in (select id from me))::text;
insert into e values ('R02 同じ名前(空白だけ)＝断らない・変えない', '3');
do $d$ begin
  update daikome.dk_device_labels set label = '' where company_id = (select c from t) and device_id = 'zz-tg-r';
  insert into k values ('R03 空の名前＝断る', 'tooshita');
exception when others then insert into k values ('R03 空の名前＝断る', sqlerrm); end $d$;
insert into e values ('R03 空の名前＝断る', 'この車の名前は請求書アプリの明細で使っています。空や他の車と同じ名前にはできません');
do $d$ begin
  update daikome.dk_device_labels set label = 'TGR2' where company_id = (select c from t) and device_id = 'zz-tg-r';
  insert into k values ('R04 他の車と重なる＝断る', 'tooshita');
exception when others then insert into k values ('R04 他の車と重なる＝断る', 'kotowatta'); end $d$;
insert into e values ('R04 他の車と重なる＝断る', 'kotowatta');
do $d$ begin
  update daikome.dk_device_labels set label = 'TGDEL' where company_id = (select c from t) and device_id = 'zz-tg-r';
  insert into k values ('R05 消した車と重なる＝断る', 'tooshita');
exception when others then insert into k values ('R05 消した車と重なる＝断る', 'kotowatta'); end $d$;
insert into e values ('R05 消した車と重なる＝断る', 'kotowatta');
do $d$ begin
  update daikome.dk_device_labels set label = '' where company_id = (select c from t) and device_id = 'zz-tg-t';
  insert into k values ('R06 ごみ箱の行だけでも＝断る', 'tooshita');
exception when others then insert into k values ('R06 ごみ箱の行だけでも＝断る', 'kotowatta'); end $d$;
insert into e values ('R06 ごみ箱の行だけでも＝断る', 'kotowatta');
do $d$ begin
  update daikome.dk_device_labels set label = 'TGQ' where company_id = (select c from t) and device_id = 'zz-tg-p';
  insert into k values ('R07 入れ替え(相手の名前へ)＝断る', 'tooshita');
exception when others then insert into k values ('R07 入れ替え(相手の名前へ)＝断る', 'kotowatta'); end $d$;
insert into e values ('R07 入れ替え(相手の名前へ)＝断る', 'kotowatta');
update daikome.dk_device_labels set label = '' where company_id = (select c from t) and device_id = 'zz-tg-n';
insert into k select 'R08 行なし＝空にしても断らない', (select label from daikome.dk_device_labels where company_id = (select c from t) and device_id = 'zz-tg-n');
insert into e values ('R08 行なし＝空にしても断らない', '');
insert into daikome.dk_device_labels (company_id, device_id, label) select (select c from t), 'zz-tg-new', 'TGR';
insert into k select 'R09 新規(同じ名前の行を足す)＝断らない', (select count(*) from daikome.dk_device_labels where company_id = (select c from t) and device_id = 'zz-tg-new')::text;
insert into e values ('R09 新規(同じ名前の行を足す)＝断らない', '1');
delete from daikome.dk_device_labels where company_id = (select c from t) and device_id = 'zz-tg-new';
update daikome.dk_device_labels set label = 'TGR-new' where company_id = (select c from t) and device_id = 'zz-tg-r';
insert into k select 'R10 名前を変える＝手の行3本(ごみ箱・回なしの日も)が新しい名前',
  (select count(*) from daikou.meisai where extra->>'dk_car' = 'TGR-new' and id in (select id from me where na in ('mr1','mr2','mr3')))::text
  || '/' || ((select shift_id from public.dk_meisai_gyou where id = (select id from me where na = 'mr1')) = (select id from sh where na = 'r1'))::text;
insert into e values ('R10 名前を変える＝手の行3本(ごみ箱・回なしの日も)が新しい名前', '3/true');
update daikome.dk_device_labels set label = 'TGH1' where company_id = (select c from t) and device_id = 'zz-tg-h1';
insert into k select 'R11 古い名前の車が他にも在る＝この車の日の行だけ',
  (select string_agg(m.extra->>'dk_car', ',' order by m.date) from daikou.meisai m where m.id in (select id from me where na in ('mh1','mh2','mh3')));
insert into e values ('R11 古い名前の車が他にも在る＝この車の日の行だけ', 'TGH1,TGH,TGH');
update daikome.dk_device_labels set label = 'TGX2' where company_id = (select c from t2) and device_id = 'zz-tg-x';
insert into k select 'R12 他人の会社の車の名前替え＝自分の行は変えない', (select extra->>'dk_car' from daikou.meisai where id = (select id from me where na = 'mx'));
insert into e values ('R12 他人の会社の車の名前替え＝自分の行は変えない', 'TGX');

-- ■ 止めた 会社（最後に＝止めると 他の 書きも 断られる）
select set_config('request.jwt.claims', json_build_object('sub', (select o from t), 'role', 'authenticated')::text, true);
update daikome.dk_companies set status = 'off' where company_id = (select c from t);
insert into k select 'P10 止めた会社＝off',
  (select r->>'ok' || '/' || (r->>'reason') from (select public.dk_te_gyou_hazusu(array[(select id from me where na = 'm1')], '[]'::jsonb)::jsonb r) x);
insert into e values ('P10 止めた会社＝off', 'false/off');

-- ■ 呼べる 人（proacl：anon・PUBLIC が 無い）
insert into k select 'A01 anon・PUBLIC が呼べる関数の数(5本)',
  (select count(*) from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid in (to_regprocedure('daikome.dk_te_gyou_shift(uuid,text,date)'), to_regprocedure('daikome.dk_te_gyou_namae()'),
                    to_regprocedure('public.dk_te_gyou_hazusu(uuid[],jsonb)'), to_regprocedure('public.dk_meisai_naosu(uuid,integer,integer)'),
                    to_regprocedure('public.dk_shift_hazusu(uuid,boolean)'))
      and a.privilege_type = 'EXECUTE' and (a.grantee = 0 or a.grantee = (select oid from pg_roles where rolname = 'anon')))::text;
insert into e values ('A01 anon・PUBLIC が呼べる関数の数(5本)', '0');

select 'ALL' as n, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select count(*) from e join k using (n) where k.v is not distinct from e.kitai) = (select count(*) from e) and (select count(*) from k) = (select count(*) from e) as ok
union all
select * from (select e.n, k.v, e.kitai, k.v is not distinct from e.kitai from e left join k using (n) order by e.n) z;
rollback;
