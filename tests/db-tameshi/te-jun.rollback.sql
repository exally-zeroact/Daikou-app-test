-- ★M1c-a0〜a2 手の 額と メーターの どちらが 後の 修正か の 確かめ★ 2027-01-02
-- テスト線の 倉庫だけ・必ず rollback。まだ 当てて いない 時は SQL を 後ろに 並べる（手の行を 結ぶ 直しも 要る＝★① の 後★・先に 並べると ① が 止まる）：
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/te-jun.rollback.sql supabase/apply-te-jun.sql supabase/apply-seikyu-hi-kuchi.sql supabase/apply-te-gyou-musubu.sql
-- ★2027-01-02 B1・B5★ 額0でも 後の 額を 数える（null に しない）・乗車の 無い 明細は 古い 物＝0 と 数え 直せば make（前は ochi・null）。請求書の 表は seikyu-hi.rollback.sql
-- 出し：ALL＝合った 数/全部、続けて 場合ごと。値＝電子の事/請求の事/電子の後/請求の後（期待は 定めの 表から 手で 書いた）
-- 1場合＝1日（2020-10-NN）・端末 zz-tj-a／zz-tj-b。前の 乗車＝その 日の 夜、後の 乗車＝明日の 時刻
begin;
create temp table t as select c.company_id c, c.owner_id o from daikome.dk_companies c
  where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table k (n text, v text, kitai text);
grant select on t to authenticated, anon;
grant select, insert on k to authenticated, anon;
insert into daikome.dk_device_labels (company_id, device_id, label)
  select t.c, x.d, x.l from t, (values ('zz-tj-a', 'TJA'), ('zz-tj-b', 'TJB')) x(d, l);

create function pg_temp.dare(p text) returns void language sql as $f$
  select set_config('request.jwt.claims', case p when 'sync' then '{"role":"service_role"}'
    else json_build_object('sub', (select o from t), 'role', 'authenticated')::text end, true); $f$;
create function pg_temp.hi(n int) returns date language sql as $f$ select '2020-09-30'::date + n; $f$;
create function pg_temp.hj(n int, kai int default 1) returns timestamptz language sql as $f$
  select (pg_temp.hi(n)::text || 'T18:00:00+09:00')::timestamptz + (kai - 1) * interval '2 hours'; $f$;
create function pg_temp.sid(n int, d text default 'zz-tj-a', kai int default 1) returns uuid language sql as $f$
  select s.shift_id from daikome.dk_shifts s where s.device_id = d and s.started_at = pg_temp.hj(n, kai); $f$;
-- 乗車＝'支払 額 [後]' を , で 並べる（seq は 並び順＝送る 度に 振り直る）
create function pg_temp.okuru(n int, p text, d text default 'zz-tj-a', kai int default 1, tc int default null) returns void language plpgsql as $f$
declare v uuid; v_tc int := coalesce(tc, case when p = '' then 0 else cardinality(string_to_array(p, ',')) end);
begin
  insert into daikome.dk_shifts (shift_id, company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, excluded)
  select gen_random_uuid(), t.c, d, pg_temp.hj(n, kai), pg_temp.hj(n, kai) + interval '1 hour', 3600, v_tc, case when v_tc = 0 then 0 else 20000 end, false from t
  on conflict (company_id, device_id, started_at) do update set trip_count = excluded.trip_count, fare_total_yen = excluded.fare_total_yen;
  v := pg_temp.sid(n, d, kai);
  delete from daikome.dk_trips where shift_id = v;
  if p <> '' then
    insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, payment_type, fare_yen, started_at)
    select v, t.c, x.i, 1000, split_part(x.s, ' ', 1), split_part(x.s, ' ', 2)::int,
      case when x.s like '% ato' then now() + interval '1 day' else pg_temp.hj(n, kai) + x.i * interval '1 minute' end
      from t, unnest(string_to_array(p, ',')) with ordinality x(s, i);
  end if;
end; $f$;
create function pg_temp.te(n int, den int, sei int, d text default 'zz-tj-a') returns void language sql as $f$
  insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen, seikyu_yen, updated_at)
  select t.c, pg_temp.hi(n), d, den, sei, now() from t
  on conflict (company_id, work_date, device_id) do update set denshi_yen = excluded.denshi_yen, seikyu_yen = excluded.seikyu_yen; $f$;
create function pg_temp.mei(n int, na text, yen int, p_extra jsonb, dest text default 'TJ行き') returns void language sql as $f$
  insert into daikou.meisai (id, user_id, company, date, destination, amount, note, extra)
  select gen_random_uuid(), t.o, 'TJ客', pg_temp.hi(n), dest, yen, na, p_extra from t; $f$;
-- 同期が 書く ダイコメ発の 明細
create function pg_temp.dk(n int, na text, yen int, seq int default 1, kai int default 1) returns void language plpgsql as $f$
begin
  perform pg_temp.dare('sync');
  perform pg_temp.mei(n, na, yen, jsonb_build_object('dk_source', 'daikome', 'dk_car', 'TJA',
    'dk_ref', 'zz-tj-a:' || floor(extract(epoch from pg_temp.hj(n, kai)) * 1000)::bigint || ':' || seq));
  perform pg_temp.dare('own');
end; $f$;
create function pg_temp.miru(p_n text, n int, p_kitai text, d text default 'zz-tj-a') returns void language sql as $f$
  insert into k select p_n, (select coalesce(m.denshi_jun, '-') || '/' || coalesce(m.seikyu_jun, '-') || '/' || coalesce(m.denshi_ato::text, '-') || '/' || coalesce(m.seikyu_ato::text, '-')
    from public.dk_manual_days m where m.work_date = pg_temp.hi(n) and m.device_id = d), p_kitai; $f$;
-- 届いた 後に 手の 額が 在る 形（手 電子3,000・請求3,000 → 現金の 回＋請求の 明細）
create function pg_temp.moto(n int, p text default 'cash 1000,invoice 2000') returns void language plpgsql as $f$
begin perform pg_temp.te(n, 3000, 3000); perform pg_temp.okuru(n, p); end; $f$;
select pg_temp.dare('own');

do $d$
declare v uuid;
begin
-- a0
  perform pg_temp.te(1, 3000, 0); perform pg_temp.miru('a0-01 手の額を入れる', 1, 'gaku/-/0/0');
  perform pg_temp.okuru(1, 'denshi 500'); perform pg_temp.okuru(1, 'denshi 700'); perform pg_temp.miru('a0-02 負けた後', 1, 'make/-/0/0');
  perform pg_temp.te(1, 3500, 0); perform pg_temp.miru('a0-03 額を変える＝また手が勝つ', 1, 'gaku/-/0/0');
  perform pg_temp.te(1, 0, 0); perform pg_temp.miru('a0-04 0にする', 1, 'gaku/-/0/0');
  perform pg_temp.moto(2); update daikome.dk_manual_days set hours = 5, updated_at = now() where device_id = 'zz-tj-a' and work_date = pg_temp.hi(2);
  insert into k select 'a0-05 時間だけの保存は gaku を足さない', (select count(*)::text from daikome.dk_te_jun where device_id = 'zz-tj-a' and work_date = pg_temp.hi(2)), '2';
  perform pg_temp.te(3, 3000, 3000); perform pg_temp.okuru(3, '', tc => 5); perform pg_temp.miru('a0-06 trip_count>0 で乗車0件＝null', 3, 'gaku/gaku/-/-');
  perform pg_temp.okuru(3, 'denshi 5000'); perform pg_temp.miru('a0-07 再送で戻る', 3, 'gaku/gaku/0/0');
-- a1
  perform pg_temp.moto(4, 'cash 1000'); perform pg_temp.miru('a1-01 届く（電子0）', 4, 'gaku/gaku/0/0');
  perform pg_temp.moto(5, 'denshi 5000,cash 100'); perform pg_temp.miru('a1-02 届く（電子5,000）', 5, 'gaku/gaku/0/0');
  perform pg_temp.okuru(5, 'denshi 5000,cash 100'); perform pg_temp.miru('a1-03 同じ中身の送り直し', 5, 'gaku/gaku/0/0');
  update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(5);
  update daikome.dk_shifts set excluded = false where shift_id = pg_temp.sid(5); perform pg_temp.miru('a1-04 外す・戻す', 5, 'gaku/gaku/0/0');
  perform pg_temp.okuru(6, ''); update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(6);
  perform pg_temp.te(6, 3000, 3000); perform pg_temp.okuru(6, 'denshi 5000'); perform pg_temp.miru('a1-05 空の回→外す→手の額→届いて戻る', 6, 'gaku/gaku/0/0');
  insert into k select 'a1-06 その回は戻っている', (select excluded::text from daikome.dk_shifts where shift_id = pg_temp.sid(6)), 'false';
  perform pg_temp.moto(7); perform pg_temp.okuru(7, 'denshi 4000,invoice 2000'); perform pg_temp.miru('a1-07 前の乗車 現金→電子4,000（運転手）', 7, 'make/gaku/0/0');
  perform pg_temp.moto(8, 'denshi 1000,cash 500'); update daikome.dk_trips set fare_yen = 4000 where shift_id = pg_temp.sid(8) and seq = 1;
  perform pg_temp.miru('a1-08 前の乗車の電子を直す（事務所）', 8, 'make/gaku/0/0');
  perform pg_temp.moto(9, 'denshi 1000'); perform pg_temp.okuru(9, 'invoice 1000'); perform pg_temp.miru('a1-09 電子→請求書', 9, 'make/make/0/0');
  perform pg_temp.moto(10, 'cash 1000'); perform pg_temp.okuru(10, 'cash 1000,denshi 5000 ato'); perform pg_temp.miru('a1-10 後の乗車 電子5,000', 10, 'gaku/gaku/5000/0');
  perform pg_temp.okuru(10, 'cash 1000,denshi 4000 ato'); perform pg_temp.miru('a1-11 後の乗車を4,000に', 10, 'gaku/gaku/4000/0');
  perform pg_temp.moto(11, 'denshi 1000'); perform pg_temp.okuru(11, ''); perform pg_temp.miru('a1-12 前の乗車を全部消す（元に電子）', 11, 'make/gaku/0/0');
  perform pg_temp.moto(12); insert into daikome.dk_shift_edits (shift_id, company_id, denshi_uchi_yen) select pg_temp.sid(12), t.c, 1000 from t;
  perform pg_temp.miru('a1-13 電子の欄に1,000', 12, 'make/gaku/0/0');
  perform pg_temp.moto(13); insert into daikome.dk_shift_edits (shift_id, company_id, denshi_uchi_yen) select pg_temp.sid(13), t.c, 0 from t;
  perform pg_temp.miru('a1-14 電子の欄に0', 13, 'make/gaku/0/0');
  perform pg_temp.moto(14); insert into daikome.dk_shift_edits (shift_id, company_id, toll_yen) select pg_temp.sid(14), t.c, 500 from t;
  update daikome.dk_shift_edits set toll_yen = 600, denshi_uchi_yen = null, seikyu_yen = null where shift_id = pg_temp.sid(14);
  perform pg_temp.miru('a1-15 別の欄だけ保存', 14, 'gaku/gaku/0/0');
  update daikome.dk_shift_edits set seikyu_yen = 1 where shift_id = pg_temp.sid(14); perform pg_temp.miru('a1-16 請求の欄に打つ', 14, 'gaku/make/0/0');
  perform pg_temp.te(14, 3000, 3100); update daikome.dk_shift_edits set seikyu_yen = 1, toll_yen = 700 where shift_id = pg_temp.sid(14);
  perform pg_temp.miru('a1-17 同じ値を送っただけ', 14, 'gaku/gaku/0/0');
  update daikome.dk_shift_edits set seikyu_yen = null where shift_id = pg_temp.sid(14); perform pg_temp.miru('a1-18 欄が空になる', 14, 'gaku/gaku/0/0');
  perform pg_temp.moto(15, 'denshi 1000'); perform pg_temp.okuru(15, 'cash 100', kai => 2);
  update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(15);
  update daikome.dk_trips set fare_yen = 4000 where shift_id = pg_temp.sid(15); perform pg_temp.miru('a1-19 外した回の前の乗車を直す', 15, 'gaku/gaku/0/0');
-- a2
  perform pg_temp.moto(16); perform pg_temp.dk(16, 'm16', 2000, 2); perform pg_temp.miru('a2-01 同期の明細が入る', 16, 'gaku/gaku/0/0');
  update daikou.meisai set note = 'm16', distance = 3 where note = 'm16'; perform pg_temp.miru('a2-02 メモなど額の無い直し', 16, 'gaku/gaku/0/0');
  update daikou.meisai set amount = 2500 where note = 'm16'; perform pg_temp.miru('a2-03 明細を2,500に', 16, 'gaku/make/0/0');
  perform pg_temp.moto(17); perform pg_temp.dk(17, 'm17', 2000, 2); update daikou.meisai set deleted_at = now() where note = 'm17'; perform pg_temp.miru('a2-04 明細を消す', 17, 'gaku/make/0/0');
  perform pg_temp.te(17, 3000, 3200); update daikou.meisai set amount = 1 where note = 'm17'; perform pg_temp.miru('a2-05 ごみ箱の中を直す', 17, 'gaku/gaku/0/0');
  update daikou.meisai set deleted_at = null where note = 'm17'; perform pg_temp.miru('a2-06 ごみ箱から戻す', 17, 'gaku/make/0/0');
  update daikou.meisai set deleted_at = now() where note = 'm17'; perform pg_temp.te(17, 3000, 3300); delete from daikou.meisai where note = 'm17'; perform pg_temp.miru('a2-07 ごみ箱から本当に消す', 17, 'gaku/gaku/0/0');
  perform pg_temp.moto(18); perform pg_temp.moto(19); perform pg_temp.dk(18, 'm18', 2000, 2);
  update daikou.meisai set date = pg_temp.hi(19) where note = 'm18'; perform pg_temp.miru('a2-08 日を次の日へ＝元の日', 18, 'gaku/make/0/0'); perform pg_temp.miru('a2-09 日を次の日へ＝先の日', 19, 'gaku/gaku/0/0');
  perform pg_temp.moto(20); perform pg_temp.te(20, 3000, 3000, 'zz-tj-b'); perform pg_temp.okuru(20, 'cash 1', 'zz-tj-b');
  perform pg_temp.dare('sync'); perform pg_temp.mei(20, 'm20', 500, '{"dk_car":"TJA"}'); perform pg_temp.dare('own');
  update daikou.meisai set extra = '{"dk_car":"TJB"}' where note = 'm20'; perform pg_temp.miru('a2-10 手の行を車A→B＝A', 20, 'gaku/make/0/0'); perform pg_temp.miru('a2-11 手の行を車A→B＝B', 20, 'gaku/make/0/0', 'zz-tj-b');
  perform pg_temp.moto(21); perform pg_temp.mei(21, 'm21', 500, '{"dk_car":"TJA"}'); perform pg_temp.miru('a2-12 手の行500が入る（勤務あり）', 21, 'gaku/make/0/0');
  perform pg_temp.te(22, 3000, 3000); perform pg_temp.mei(22, 'm22', 500, '{"dk_car":"TJA"}'); perform pg_temp.miru('a2-13 手の行500が入る（勤務なし）', 22, 'gaku/gaku/0/0');
  perform pg_temp.moto(23); perform pg_temp.mei(23, 'm23', 500, '{"dk_car":"TJA"}', '駐車場代'); update daikou.meisai set amount = 600 where note = 'm23'; update daikou.meisai set deleted_at = now() where note = 'm23';
  perform pg_temp.miru('a2-14 駐車場代を足す・直す・消す', 23, 'gaku/gaku/0/0');
  update daikou.meisai set deleted_at = null where note = 'm23'; update daikou.meisai set destination = 'TJ他' where note = 'm23'; perform pg_temp.miru('a2-15 行き先 駐車場代→他', 23, 'gaku/make/0/0');
  perform pg_temp.te(23, 3000, 3100); update daikou.meisai set destination = '駐車場代' where note = 'm23'; perform pg_temp.miru('a2-16 行き先 他→駐車場代', 23, 'gaku/make/0/0');
  perform pg_temp.moto(24); perform pg_temp.dk(24, 'm24', 2000, 2); perform pg_temp.dare('sync');
  update daikou.meisai set deleted_at = now() where note = 'm24'; update daikou.meisai set deleted_at = null, amount = 2600 where note = 'm24'; perform pg_temp.dare('own');
  perform pg_temp.miru('a2-17 同期が外す・戻す・額（頭なし）', 24, 'gaku/gaku/0/0');
  perform pg_temp.moto(25, 'cash 1000,invoice 5000 ato'); perform pg_temp.dk(25, 'm25', 5000, 2); update daikou.meisai set amount = 4000 where note = 'm25';
  perform pg_temp.miru('a2-18 後の乗車の明細を直す', 25, 'gaku/gaku/0/4000');
  perform pg_temp.moto(26); perform pg_temp.dk(26, 'm26', 2000, 2); perform pg_temp.okuru(26, 'cash 1', kai => 2);
  update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(26); update daikou.meisai set amount = 2100 where note = 'm26'; perform pg_temp.miru('a2-19 外した回の明細を直す', 26, 'gaku/gaku/0/0');
  perform pg_temp.moto(27); perform pg_temp.dk(27, 'm27', 2000, 9); perform pg_temp.miru('a2-20 明細の乗車が無い＝後の額に数えない', 27, 'gaku/gaku/0/0');
  update daikou.meisai set amount = 2100 where note = 'm27'; perform pg_temp.miru('a2-21 乗車の無い明細を直す＝古い物の直し', 27, 'gaku/make/0/0');
  perform pg_temp.te(27, 3000, 3300); perform pg_temp.miru('a2-22 打ち直せばまた手が勝つ', 27, 'gaku/gaku/0/0');
-- 改名
  perform pg_temp.moto(28); perform pg_temp.dare('sync'); perform pg_temp.mei(28, 'm28', 500, '{"dk_car":"TJA"}'); perform pg_temp.dare('own');
  update daikome.dk_device_labels set label = 'TJC' where device_id = 'zz-tj-a'; perform pg_temp.miru('a2-23 車の改名', 28, 'gaku/gaku/0/0');
  insert into k select 'a2-24 改名は明細に届いている', (select extra ->> 'dk_car' from daikou.meisai where note = 'm28'), 'TJC';
  update daikome.dk_device_labels set label = 'TJA' where device_id = 'zz-tj-a';
end; $d$;

-- 人と 権限
set local role authenticated;
insert into k select 'r1 持ち主は 窓で 読める', (select count(*)::text from public.dk_manual_days where device_id = 'zz-tj-a' and denshi_jun is not null), '28';
update public.dk_manual_days set denshi_yen = 9000 where device_id = 'zz-tj-a' and work_date = pg_temp.hi(7);
select pg_temp.miru('r2 持ち主が 窓から 直す', 7, 'gaku/gaku/0/0');
do $d$ begin insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto) select c, '2020-10-01', 'zz-tj-a', 'denshi', 'make' from t;
  insert into k values ('r3 事を じかに 書けない', '書けた', '拒む'); exception when insufficient_privilege then insert into k values ('r3 事を じかに 書けない', '拒む', '拒む'); end; $d$;
do $d$ begin perform 1 from daikome.dk_trips_mae; insert into k values ('r4 控えは 読めない', '読めた', '拒む'); exception when insufficient_privilege then insert into k values ('r4 控えは 読めない', '拒む', '拒む'); end; $d$;
do $d$ begin perform daikome.dk_te_make((select c from t), '2020-10-01', 'zz-tj-a', array['denshi']); insert into k values ('r5 関数を じかに 呼べない', '呼べた', '拒む'); exception when insufficient_privilege then insert into k values ('r5 関数を じかに 呼べない', '拒む', '拒む'); end; $d$;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
insert into k select 'r6 別の 人＝0行', (select count(*)::text from public.dk_manual_days where device_id = 'zz-tj-a') || '/' || (select count(*)::text from daikome.dk_te_jun where device_id = 'zz-tj-a'), '0/0';
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $d$ begin perform count(*) from public.dk_manual_days; insert into k values ('r7 anon は 今と 同じく 拒む', '読めた', '拒む'); exception when insufficient_privilege then insert into k values ('r7 anon は 今と 同じく 拒む', '拒む', '拒む'); end; $d$;
reset role;
select pg_temp.dare('own');

-- 当て直し：事は 増えない・止めた 会社でも 明細の 保存は 通る・印の 関数が 転んでも 元の 書きは 通る
do $d$
begin
  perform pg_temp.moto(29); perform pg_temp.dk(29, 'm29', 2000, 2);
  update daikome.dk_companies set status = 'off' where company_id = (select c from t);
  update daikou.meisai set amount = 2100 where note = 'm29'; update daikome.dk_companies set status = 'on' where company_id = (select c from t);
  perform pg_temp.miru('a2-25 止めた会社の明細を直す', 29, 'gaku/make/0/0');
  perform pg_temp.moto(30, 'denshi 1000,invoice 2000'); perform pg_temp.dk(30, 'm30', 2000, 2); perform pg_temp.moto(31); perform pg_temp.dk(31, 'm31', 2000, 2);
end; $d$;
create or replace function daikome.dk_te_make(p_company uuid, p_date date, p_device text, p_koumoku text[], p_moto uuid default null) returns void language plpgsql security definer set search_path = '' as $f$ begin raise exception 'わざと'; end; $f$;
do $d$
begin
  perform pg_temp.okuru(30, 'denshi 1500,invoice 2000'); perform pg_temp.miru('x1 乗車の印が転ぶ＝ochi', 30, 'ochi/ochi/0/0');
  insert into k select 'x2 乗車は入っている', (select sum(fare_yen)::text from daikome.dk_trips where shift_id = pg_temp.sid(30)), '3500';
  update daikou.meisai set amount = 2222 where note = 'm31'; perform pg_temp.miru('x3 明細の印が転ぶ＝ochi', 31, 'gaku/ochi/0/0');
  insert into k select 'x4 明細は入っている', (select amount::text from daikou.meisai where note = 'm31'), '2222';
  insert into daikome.dk_shift_edits (shift_id, company_id, denshi_uchi_yen) select pg_temp.sid(31), t.c, 5 from t; perform pg_temp.miru('x5 欄の印が転ぶ＝ochi', 31, 'ochi/ochi/0/0');
end; $d$;
create or replace function daikome.dk_te_gaku(p_company uuid, p_date date, p_device text, p_koumoku text, p_koto text) returns void language plpgsql security definer set search_path = '' as $f$ begin raise exception 'わざと'; end; $f$;
select pg_temp.te(16, 3000, 3900);
select pg_temp.miru('x6 手の額の印が転ぶ＝ochi', 16, 'gaku/ochi/0/0');

select 'ALL' as n, (select count(*) from k where v is not distinct from kitai) || '/' || (select count(*) from k) as v, '' as kitai, not exists (select 1 from k where v is distinct from kitai) as ok
union all select * from (select n, v, kitai, v is not distinct from kitai from k order by (v is not distinct from kitai), n) z;
rollback;
