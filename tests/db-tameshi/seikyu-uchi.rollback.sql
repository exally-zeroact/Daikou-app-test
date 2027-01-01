-- ★M2b2b 打った 請求書を 書く 関数 public.dk_seikyu_uchi の 確かめ★ 2027-01-02（定め＝sadame_m2b2b_kansuu_v6.md の 出来事の 表）
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。前の 物が まだ 当たって いない 倉庫でも 同じ 取引の 中で 当てて 試せる：
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/seikyu-uchi.rollback.sql supabase/apply-tebiki-mon.sql supabase/apply-te-gyou-musubu.sql supabase/apply-dk-meisai-gyoumu-goukei.sql supabase/apply-seikyu-mita.sql supabase/apply-seikyu-mita-hikigane.sql supabase/apply-seikyu-uchi.sql
--   （全部 当たった 後は 後ろの SQL は 要らない）
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 場合ごとに n・v（出た 値）・kitai（期待・手で 書いた）・ok
-- 日は 2099-11-01（日本）・端末は zz-su-<車>。<車>1・<車>2＝同じ 車日の 2回。メーターの 合計は どの 車も 5,000（回1の 明細）
-- 出た 値＝「返り｜回1の 額/控え 回2の 額/控え」（控えは 4つ目＝時刻を T に・「-」＝行なし）
-- 2つの 画面が 本当に 同時の 場合は tests/db-tameshi/seikyu-uchi-douji.mjs（2つの 繋ぎ・確定が 要る）
begin;
create temp table t as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.status = 'on'
     and c.owner_id not in (select account_id from daikome.dk_admins where account_id is not null) -- 運営は 止めた 会社でも 書ける＝22が 確かめに ならない
   order by c.created_at limit 1;
create temp table t2 as
  select c.company_id c, c.owner_id o from daikome.dk_companies c
   where c.owner_id is not null and c.owner_id <> (select o from t) order by c.created_at limit 1;
create temp table e (i int generated always as identity, n text, v text, kitai text);
create temp table mita (na text primary key, j jsonb); -- 前に 見た 物
create temp table sh (na text primary key, dev text, st timestamptz, hazu boolean default false, id uuid default gen_random_uuid());
insert into sh (na, dev, st, hazu)
  select d || i, 'zz-su-' || d, ('2099-11-01T' || (case i when 1 then '09' else '12' end) || ':00:00+09:00')::timestamptz,
         d || i in ('i2', 'j2', 's2', 'x2')
    from unnest(array['a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q','s','u','v','w','x','z']) d, generate_series(1, 2) i;
-- 日の 境（日本の 0時）：r1＝0:00・r2＝23:59:59.999・r3＝次の 日 0:00
insert into sh (na, dev, st) values ('r1', 'zz-su-r', '2099-11-01T00:00:00+09:00'), ('r2', 'zz-su-r', '2099-11-01T23:59:59.999+09:00'), ('r3', 'zz-su-r', '2099-11-02T00:00:00+09:00');
-- y1＝別の 会社（車の 名前と 日は q と 同じ）
insert into sh (na, dev, st) values ('y1', 'zz-su-q', '2099-11-01T10:00:00+09:00');
insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, actual_total_m, excluded)
  select id, case when na = 'y1' then (select c from t2) else (select c from t) end, dev, st, st + interval '20 minutes', 1200,
         case when na = 'j2' then 0 else 1 end, case when na = 'j2' then 0 else 30000 end, 1000, hazu from sh;
insert into daikome.dk_device_labels (company_id, device_id, label) values ((select c from t), 'zz-su-f', 'TGSUF'), ((select c from t), 'zz-su-g', 'TGSUG');
create temp table uchi (na text primary key, y int, m text);
insert into uchi values
    ('b1', 4000, '4500@@4000@1'), ('c1', 3000, null), ('c2', 1000, '4000@@1000@1'), ('d2', 1000, '5000@@1000@1'),
    ('g1', 4000, '5000@@4000@1'), ('m1', 4000, '5000@@4000@1'), ('m2', 1000, '5000@@1000@1'),
    ('o1', 4000, '5000@@4000@1'), ('o2', 1000, null), ('v1', 4000, '5000@@4000@1'), ('v2', 1000, null), ('z1', 4000, '5000@@4000@1');
insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen, toll_yen, note)
  select (select id from sh where na = u.na), (select c from t), u.y, 700, 'nokoru' from uchi u;
-- 控えは 後から 入れる（額と 一緒だと 引き金が 控えなしの 回の 隣を 外す）
update daikome.dk_shift_edits x set seikyu_mita = u.m from uchi u join sh on sh.na = u.na where x.shift_id = sh.id and u.m is not null;
-- メーターの 明細。at＝dk_meter_at・del＝消した 時刻
create function pg_temp.meisai(x text, nan int, hi date, n int, at text, del timestamptz) returns void language sql as $f$
  insert into daikou.meisai (user_id, company, date, amount, extra, deleted_at)
  select (select o from t), 'SU客', hi, n, jsonb_strip_nulls(jsonb_build_object('dk_source', 'daikome',
    'dk_ref', s.dev || ':' || floor(extract(epoch from s.st) * 1000)::bigint || ':' || nan, 'dk_meter_at', at)), del from sh s where s.na = x $f$;
select pg_temp.meisai(na, 1, '2099-11-01', 5000, case when na = 'b1' then '4097178000678' end, null) from sh where na ~ '1$' and na <> 'y1';
select pg_temp.meisai('k1', 2, '2099-11-01', 800, null, '2099-11-01T10:00:00.678912+09:00'); -- 消した 明細（時刻に 端数）
select pg_temp.meisai('l1', 2, '2099-11-02', 900, '4097999999999', null); -- 日を 次の 日へ 動かした 明細
select pg_temp.meisai('s2', 1, '2099-11-01', 700, '4097999999999', null); -- 外した 回の 明細
-- 手の 行（請求書アプリで 車を 付けて 足した 行）
create function pg_temp.te(label text, n int) returns void language sql as $f$
  insert into daikou.meisai (user_id, company, date, destination, amount, extra) values ((select o from t), 'SU客', '2099-11-01', 'SU行き', n, jsonb_build_object('dk_car', label)) $f$;

create function pg_temp.sid(x text) returns uuid language sql as $f$ select id from sh where na = x $f$;
-- 画面が 今 見る 物（画面と 同じ 窓から）。合計と saigo は 手で 渡す
create function pg_temp.miru(d text, g bigint, s bigint, ak text[]) returns jsonb language sql as $f$
  select jsonb_build_object('gyou', jsonb_agg(jsonb_build_object('id', x.shift_id, 'hazu', x.excluded, 'yen', y.seikyu_yen, 'mita', y.seikyu_mita) order by h.na desc),
    'goukei', g, 'saigo', s, 'akeru', (select coalesce(jsonb_agg(id), '[]'::jsonb) from sh where na = any (ak)))
    from sh h join public.dk_shifts x on x.shift_id = h.id left join public.dk_shift_edits y on y.shift_id = h.id where h.na ~ d $f$;
create function pg_temp.sugata(d text) returns text language sql as $f$
  select string_agg(case when y.shift_id is null then '-' else coalesce(y.seikyu_yen::text, '空') || '/' || coalesce(regexp_replace(y.seikyu_mita, '@[0-9]{13}$', '@T'), '無') end, ' ' order by h.na)
    from sh h left join public.dk_shift_edits y on y.shift_id = h.id where h.na ~ ('^' || d || '[0-9]$') $f$;
-- 控えの 表の 全部の 行（definer＝どの 会社の 行も 見る）。触って よい 3列は 別に
create function pg_temp.zenbu() returns table (id uuid, san jsonb, hoka jsonb) language sql security definer as $f$
  select e.shift_id, jsonb_build_array(e.seikyu_yen, e.seikyu_mita, e.updated_at), to_jsonb(e) - 'seikyu_yen' - 'seikyu_mita' - 'updated_at' from daikome.dk_shift_edits e $f$;
-- 打つ。断りなら 行が 1字も 変わらない・書いたなら ①返りの gyou＝今の 姿 ②触った 回の 他に 変わった 行が 無い ③3列の 他が 変わらない を 一緒に 見る
create function pg_temp.utsu(x text, n int, m jsonb) returns text language plpgsql as $f$
declare r jsonb; a text; ids text; begin
  create temp table mae as select * from pg_temp.zenbu();
  r := public.dk_seikyu_uchi(pg_temp.sid(x), n, m)::jsonb;
  a := case when (r ->> 'ok')::boolean then 'ok' else r ->> 'reason' end;
  if a = 'ok' then
    select string_agg(g ->> 'id', ',') into ids from jsonb_array_elements(m -> 'gyou') g;
    if r -> 'gyou' is distinct from (select jsonb_agg(jsonb_build_object('id', s.shift_id, 'hazu', s.excluded, 'yen', y.seikyu_yen, 'mita', y.seikyu_mita) order by s.shift_id)
         from public.dk_shifts s left join public.dk_shift_edits y on y.shift_id = s.shift_id where position(s.shift_id::text in ids) > 0)
      then a := a || '・返りが 違う'; end if;
    if exists (select 1 from mae full join pg_temp.zenbu() z using (id)
         where (mae.san is distinct from z.san and id is distinct from pg_temp.sid(x) and not (m -> 'akeru') ? id::text)
            or (mae.hoka is distinct from z.hoka and not (mae.hoka is null and id = pg_temp.sid(x))))
      then a := a || '・他を 触った'; end if;
  elsif (r - 'ok' - 'reason') <> '{}' or exists (select 1 from mae full join pg_temp.zenbu() z using (id) where mae.san is distinct from z.san or mae.hoka is distinct from z.hoka)
    then a := a || '・書いた'; end if;
  drop table mae;
  return a;
end $f$;
create function pg_temp.hito(o uuid) returns void language sql as $f$ select set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true) $f$;
grant select on t, t2, sh to authenticated;
grant select, insert on e, mita to authenticated;
select pg_temp.hito((select o from t));
set local role authenticated;

insert into e (n, v, kitai) select '01 何も 無い→回1に 4,000', pg_temp.utsu('a1', 4000, pg_temp.miru('^a', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '01 姿', pg_temp.sugata('a'), '4000/5000@@4000@T -';
insert into e (n, v, kitai) select '02 回1が 古い 4,000→回2に 3,000・回1を 空に', pg_temp.utsu('b2', 3000, pg_temp.miru('^b', 5000, 4097178000678, '{b1}')), 'ok';
insert into e (n, v, kitai) select '02 姿', pg_temp.sugata('b'), '空/無 3000/5000@4097178000678@3000@T';
insert into e (n, v, kitai) select '03 打つ 前', pg_temp.sugata('c'), '3000/無 1000/4000@@1000@1';
insert into e (n, v, kitai) select '03 控えなし 3,000＋回2 古い 1,000→回2に 2,000・回1を 空に', pg_temp.utsu('c2', 2000, pg_temp.miru('^c', 5000, null, '{c1}')), 'ok';
insert into e (n, v, kitai) select '03 姿', pg_temp.sugata('c'), '空/無 2000/5000@@2000@T';

insert into mita select 'd', pg_temp.miru('^d', 5000, null, '{}');
insert into e (n, v, kitai) select '04 別の 画面が 回2に 3,000', pg_temp.utsu('d2', 3000, pg_temp.miru('^d', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '04 前に 見た 画面が 回1に 4,000', pg_temp.utsu('d1', 4000, (select j from mita where na = 'd')), 'chigau';
insert into e (n, v, kitai) select '04 姿', pg_temp.sugata('d'), '- 3000/5000@@3000@T';
insert into mita select 'e', pg_temp.miru('^e', 5000, null, '{}');
insert into e (n, v, kitai) select '05 同じ 物を 見た 2つ（どちらも 行なし）先', pg_temp.utsu('e1', 4000, (select j from mita where na = 'e')), 'ok';
insert into e (n, v, kitai) select '05 後', pg_temp.utsu('e2', 1000, (select j from mita where na = 'e')), 'chigau';
insert into e (n, v, kitai) select '05 姿', pg_temp.sugata('e'), '4000/5000@@4000@T -';

insert into mita select 'f', pg_temp.miru('^f', 5000, null, '{}');
insert into mita select 'g', pg_temp.miru('^g', 5000, null, '{}');
insert into mita select 'h', pg_temp.miru('^h', 5000, null, '{}');
insert into mita select 'i', pg_temp.miru('^i', 5000, null, '{}');
insert into mita select 'j', pg_temp.miru('^j', 5000, null, '{}');
reset role;
select pg_temp.te('TGSUF', 1000), pg_temp.te('TGSUG', 1000);
set local role authenticated;
insert into e (n, v, kitai) select '06 見た 後に 手の 行 1,000', pg_temp.utsu('f1', 4000, (select j from mita where na = 'f')), 'chigau';
insert into e (n, v, kitai) select '06 姿', pg_temp.sugata('f'), '- -';
insert into e (n, v, kitai) select '06 見直して 打つ（合計 6,000）', pg_temp.utsu('f1', 4000, pg_temp.miru('^f', 6000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '06 姿', pg_temp.sugata('f'), '4000/6000@@4000@T -';
insert into e (n, v, kitai) select '07 手の 行が 在る 間', pg_temp.utsu('g2', 1000, (select j from mita where na = 'g')), 'chigau';
reset role;
update daikou.meisai set deleted_at = now() where extra ->> 'dk_car' = 'TGSUG' and date = '2099-11-01';
update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid('h2');
update daikome.dk_shifts set excluded = false where shift_id = pg_temp.sid('i2');
update daikome.dk_shifts set trip_count = 1, fare_total_yen = 1000 where shift_id = pg_temp.sid('j2');
set local role authenticated;
insert into e (n, v, kitai) select '07 手の 行を 消した 後（合計も 時刻も 元）', pg_temp.utsu('g2', 1000, (select j from mita where na = 'g')), 'ok';
insert into e (n, v, kitai) select '07 姿＝使われて いる 額は 残る', pg_temp.sugata('g'), '4000/5000@@4000@1 1000/5000@@1000@T';
insert into e (n, v, kitai) select '08 見た 後に 回2を 外した', pg_temp.utsu('h1', 4000, (select j from mita where na = 'h')), 'chigau';
insert into e (n, v, kitai) select '09 見た 後に 回2を 戻した', pg_temp.utsu('i1', 4000, (select j from mita where na = 'i')), 'chigau';
insert into e (n, v, kitai) select '10 乗車で 戻った（戻って いる）', (select excluded::text from public.dk_shifts where shift_id = pg_temp.sid('j2')), 'false';
insert into e (n, v, kitai) select '10 見た 後に 乗車で 戻った', pg_temp.utsu('j1', 4000, (select j from mita where na = 'j')), 'chigau';
insert into e (n, v, kitai) select '08-10 姿', pg_temp.sugata('h') || '｜' || pg_temp.sugata('i') || '｜' || pg_temp.sugata('j'), '- -｜- -｜- -';

insert into e (n, v, kitai) select '11 消した 明細（時刻に 端数）', pg_temp.utsu('k1', 4000, pg_temp.miru('^k', 5000, 4097178000678, '{}')), 'ok';
insert into e (n, v, kitai) select '11 姿', pg_temp.sugata('k'), '4000/5000@4097178000678@4000@T -';
insert into e (n, v, kitai) select '12 日を 動かした 明細は 足さない', pg_temp.utsu('l1', 4000, pg_temp.miru('^l', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '12 姿', pg_temp.sugata('l'), '4000/5000@@4000@T -';
insert into e (n, v, kitai) select '13 空に する', pg_temp.utsu('m1', null, pg_temp.miru('^m', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '13 姿', pg_temp.sugata('m'), '空/無 1000/5000@@1000@1';
insert into e (n, v, kitai) select '14 0', pg_temp.utsu('n1', 0, pg_temp.miru('^n', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '14 姿', pg_temp.sugata('n'), '0/5000@@0@T -';
insert into e (n, v, kitai) select '15 p_shift なし・2行 空に（消す）', pg_temp.utsu(null, null, pg_temp.miru('^o', 5000, null, '{o1,o2}')), 'ok';
insert into e (n, v, kitai) select '15 姿', pg_temp.sugata('o'), '空/無 空/無';
insert into e (n, v, kitai) select '16 同じ 額 1度目', pg_temp.utsu('p1', 4000, pg_temp.miru('^p', 5000, null, '{}')), 'ok';
insert into mita select 'p', pg_temp.miru('^p', 5000, null, '{}');
select pg_sleep(0.01);
insert into e (n, v, kitai) select '16 2度目（自分も akeru に 入って いる）', pg_temp.utsu('p1', 4000, pg_temp.miru('^p', 5000, null, '{p1}')), 'ok';
insert into e (n, v, kitai) select '16 姿＝控えは 消えない', pg_temp.sugata('p'), '4000/5000@@4000@T -';
insert into e (n, v, kitai) select '16 4つ目だけ 変わった', (select count(*)::text from (select j from mita where na = 'p' intersect select pg_temp.miru('^p', 5000, null, '{}')) x), '0';

insert into e (n, v, kitai) select '17 別の 日を 混ぜる', pg_temp.utsu('r1', 1, pg_temp.miru('^r', 5000, null, '{}')), 'dame';
insert into e (n, v, kitai) select '17 別の 車を 混ぜる', pg_temp.utsu('q1', 1, pg_temp.miru('^[qz]', 5000, null, '{}')), 'dame';
insert into e (n, v, kitai) select '17 別の 会社の 回を 混ぜる', pg_temp.utsu('q1', 1, jsonb_set(pg_temp.miru('^q', 5000, null, '{}'), '{gyou,9}', jsonb_build_object('id', pg_temp.sid('y1'), 'hazu', false, 'yen', null, 'mita', null), true)), 'dame';
insert into e (n, v, kitai) select '17 別の 会社の 回だけ', pg_temp.utsu('y1', 1, jsonb_build_object('gyou', jsonb_build_array(jsonb_build_object('id', pg_temp.sid('y1'), 'hazu', false, 'yen', null, 'mita', null)), 'goukei', 0, 'saigo', null, 'akeru', '[]'::jsonb)), 'dame';
insert into e (n, v, kitai) select '17 打つ 回が 見た 物に 無い', pg_temp.utsu('z1', 1, pg_temp.miru('^q', 5000, null, '{}')), 'dame';
insert into e (n, v, kitai) select '17 空に する 回が 見た 物に 無い', pg_temp.utsu('q1', 1, pg_temp.miru('^q', 5000, null, '{z1}')), 'dame';
insert into e (n, v, kitai) select '17 外した 回に 打つ', pg_temp.utsu('x2', 1, pg_temp.miru('^x', 5000, null, '{}')), 'dame';
insert into e (n, v, kitai) select '17 外した 回を 空に する', pg_temp.utsu('x1', 1, pg_temp.miru('^x', 5000, null, '{x2}')), 'dame';
insert into e (n, v, kitai) select '17 同じ 回が 2つ', pg_temp.utsu('q1', 1, jsonb_set(pg_temp.miru('^q', 5000, null, '{}'), '{gyou,9}', pg_temp.miru('^q', 5000, null, '{}') #> '{gyou,0}', true)), 'dame';
insert into e (n, v, kitai) select '17 回が 0', pg_temp.utsu('q1', 1, '{"gyou":[],"goukei":0,"saigo":null,"akeru":[]}'), 'dame';
insert into e (n, v, kitai) select '17 形が 崩れた 頼み', string_agg(pg_temp.utsu('q1', 1, j), ' '), 'dame dame dame dame dame' from (values
  (null::jsonb), ('{}'), ('[1]'), ('{"gyou":[1],"akeru":[]}'), ('{"gyou":[{"id":"x"}],"akeru":[null]}')) x(j);
insert into e (n, v, kitai) select '17 額 -1／100,000,000', pg_temp.utsu('q1', -1, pg_temp.miru('^q', 5000, null, '{}')) || ' ' || pg_temp.utsu('q1', 100000000, pg_temp.miru('^q', 5000, null, '{}')), 'dame dame';
insert into mita select 'q', pg_temp.miru('^q', 5000, null, '{}');
select pg_temp.hito((select o from t2));
insert into e (n, v, kitai) select '17 別の 会社の 持ち主が 呼ぶ', pg_temp.utsu('q1', 1, (select j from mita where na = 'q')), 'dame';
select pg_temp.hito(null);
insert into e (n, v, kitai) select '17 誰か 分からない', pg_temp.utsu('q1', 1, (select j from mita where na = 'q')), 'dame';
select pg_temp.hito((select o from t));
insert into e (n, v, kitai) select '17 姿', pg_temp.sugata('q') || '｜' || pg_temp.sugata('x') || '｜' || pg_temp.sugata('r'), '- -｜- -｜- - -';
insert into e (n, v, kitai) select '18 額の 上限 99,999,999', pg_temp.utsu('q1', 99999999, pg_temp.miru('^q', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '18 姿', pg_temp.sugata('q'), '99999999/5000@@99999999@T -';

insert into e (n, v, kitai) select '19 日の 境：0:00 の 回を 見て いない', pg_temp.utsu('r2', 4000, pg_temp.miru('^r2', 0, null, '{}')), 'chigau';
insert into e (n, v, kitai) select '19 日の 境：0:00 と 23:59:59.999 で 1日', pg_temp.utsu('r2', 4000, pg_temp.miru('^r[12]', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '19 姿', pg_temp.sugata('r'), '- 4000/5000@@4000@T -';
insert into e (n, v, kitai) select '20 外した 回の 明細は 足さない', pg_temp.utsu('s1', 4000, pg_temp.miru('^s', 5000, null, '{}')), 'ok';
insert into e (n, v, kitai) select '20 姿', pg_temp.sugata('s'), '4000/5000@@4000@T -';
insert into e (n, v, kitai) select '21 合計だけ 違う／時刻だけ 違う／時刻の 欄が 無い', pg_temp.utsu('u1', 1, pg_temp.miru('^u', 5001, null, '{}')) || ' ' || pg_temp.utsu('u1', 1, pg_temp.miru('^u', 5000, 1, '{}')) || ' ' || pg_temp.utsu('u1', 1, pg_temp.miru('^u', 5000, null, '{}') - 'saigo'), 'chigau chigau chigau';

-- 止めた 会社：今の 引き金が 断る。v1 を 空に して v2 に 打つ 途中で 転び 全部 戻る
reset role;
update daikome.dk_companies set status = 'off' where company_id = (select c from t);
set local role authenticated;
create function pg_temp.tometa() returns text language plpgsql as $f$ begin
  return public.dk_seikyu_uchi(pg_temp.sid('v2'), 2000, pg_temp.miru('^v', 5000, null, '{v1}'))::text;
exception when others then return sqlstate || ' ' || sqlerrm; end $f$;
insert into e (n, v, kitai) select '22 止めた 会社', pg_temp.tometa(), 'P0001 dk_company_off';
insert into e (n, v, kitai) select '22 姿', pg_temp.sugata('v'), '4000/5000@@4000@1 1000/無';
reset role;
update daikome.dk_companies set status = 'on' where company_id = (select c from t);
-- 書き始めた 後の 失敗：v1 を 空に した 後、v2 の 行で 転ばせる ⇒ v1 も 戻る
create function daikome.zz_su_korobu() returns trigger language plpgsql as $f$ begin raise exception 'korobu'; end $f$;
create trigger zz_su_korobu before insert or update on daikome.dk_shift_edits for each row when (new.seikyu_yen = 2000) execute function daikome.zz_su_korobu();
set local role authenticated;
insert into e (n, v, kitai) select '23 書いて いる 途中で 転ぶ', pg_temp.tometa(), 'P0001 korobu';
insert into e (n, v, kitai) select '23 姿', pg_temp.sugata('v'), '4000/5000@@4000@1 1000/無';
insert into e (n, v, kitai) select '24 触って いない 車', pg_temp.sugata('z') || '｜' || pg_temp.sugata('w'), '4000/5000@@4000@1 -｜- -';
reset role;
insert into e (n, v, kitai) select '25 呼べる 人（authenticated・anon・service_role・誰でも）', concat_ws(' ', has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('service_role', p.oid, 'execute'),
  exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)), 't f f f' from pg_proc p where p.proname = 'dk_seikyu_uchi';

select 'ALL' as n, (select count(*) from e where v is not distinct from kitai) || '/' || (select count(*) from e) as v, '' as kitai, (select bool_and(v is not distinct from kitai) from e) as ok
union all
select * from (select n, v, kitai, v is not distinct from kitai from e order by i) z;
rollback;
