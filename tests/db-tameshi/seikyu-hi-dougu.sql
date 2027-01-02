-- ★請求書＝車×日に 1額 の 試しの 道具★ 2027-01-02（seikyu-hi.rollback.sql・seikyu-hi-hikkoshi.rollback.sql の 前に 並べる・一緒に 巻き戻る）
--   1場合＝1日（2020-10-01＋n・端末 zz-sh-a）。時刻は 本物の 倉庫の 時計：「打つ 前」の 乗車＝その 日の 夜、「打った 後」＝その 時の 時計
--   nori＝運転手の 端末の 中の 乗車。okuru＝dk-sync-jobs と 同じ 順（勤務 → 乗車を 消す → 入れる → 明細）
set local check_function_bodies = off; -- ① の 前にも 並べられる（中の 関数は ① で できる）
create temp table t as select c.company_id c, c.owner_id o from daikome.dk_companies c
  where c.owner_id is not null and c.status = 'on' order by c.created_at limit 1;
create temp table k (i int generated always as identity, n text, v text, kitai text);
create temp table nori (n int, kai int, na text, seq int, pay text, yen int, st timestamptz, en timestamptz);
create temp table oboe (na text primary key, v jsonb);
grant select on t to authenticated, anon;
grant select, insert, update, delete on k, oboe to authenticated, anon;
insert into daikome.dk_company_devices (company_id, device_id) select t.c, x from t, unnest(array['zz-sh-a', 'zz-sh-b']) x;
insert into daikome.dk_device_labels (company_id, device_id, label) select t.c, x.d, x.l from t, (values ('zz-sh-a', 'SHA'), ('zz-sh-b', 'SHB')) x(d, l);
create function pg_temp.dare(p text) returns void language sql as $f$
  select set_config('request.jwt.claims', case p when 'sync' then '{"role":"service_role"}' when 'nai' then ''
    else json_build_object('sub', (select o from t), 'role', 'authenticated')::text end, true); $f$;
create function pg_temp.hi(n int) returns date language sql as $f$ select '2020-10-01'::date + n; $f$;
create function pg_temp.hj(n int, kai int default 1) returns timestamptz language sql as $f$
  select (pg_temp.hi(n)::text || 'T18:00:00+09:00')::timestamptz + (kai - 1) * interval '1 hour'; $f$;
create function pg_temp.sid(n int, kai int default 1) returns uuid language sql as $f$
  select s.shift_id from daikome.dk_shifts s where s.device_id = 'zz-sh-a' and s.started_at = pg_temp.hj(n, kai); $f$;
create function pg_temp.mei(n int, p_na text) returns uuid language sql as $f$
  select m.id from daikou.meisai m where m.note = 'zzsh' || n || p_na and m.user_id = (select o from t); $f$;
create function pg_temp.ima() returns timestamptz language plpgsql as $f$ begin perform pg_sleep(0.001); return clock_timestamp(); end; $f$;
-- 乗車を 足す。p_en＝'mae'（打つ 前に 精算）・'ima'（今 精算）・'nashi'（まだ 走っている）
create function pg_temp.nore(n int, p_na text, p_pay text, p_yen int, p_en text default 'mae', p_kai int default 1) returns void language plpgsql as $f$
declare s int := (select coalesce(max(x.seq), 0) + 1 from nori x where x.n = nore.n and x.kai = p_kai); a timestamptz := pg_temp.hj(n, p_kai) + s * interval '1 minute';
begin insert into nori values (n, p_kai, p_na, s, p_pay, p_yen, a, case p_en when 'mae' then a + interval '30 seconds' when 'ima' then pg_temp.ima() end); end; $f$;
-- 送る 1歩目（勤務 → 乗車を 消す）と 2歩目（乗車 → 明細）
create function pg_temp.okuru1(n int, p_kai int default 1) returns void language plpgsql as $f$
declare v_n int; v_g int; v_d int;
begin
  perform pg_temp.dare('sync');
  select count(*), coalesce(sum(yen), 0), coalesce(sum(yen) filter (where pay = 'denshi'), 0) into v_n, v_g, v_d from nori x where x.n = okuru1.n and x.kai = p_kai;
  insert into daikome.dk_shifts (company_id, device_id, started_at, ended_at, elapsed_sec, trip_count, fare_total_yen, denshi_meter_yen, actual_total_m)
  select t.c, 'zz-sh-a', pg_temp.hj(n, p_kai), pg_temp.hj(n, p_kai) + interval '50 minutes', 3000, v_n, v_g, v_d, 0 from t
  on conflict (company_id, device_id, started_at) do update set trip_count = excluded.trip_count, fare_total_yen = excluded.fare_total_yen, denshi_meter_yen = excluded.denshi_meter_yen;
  delete from daikome.dk_trips where shift_id = pg_temp.sid(n, p_kai);
  perform pg_temp.dare('own');
end; $f$;
create function pg_temp.okuru2(n int, p_kai int default 1) returns void language plpgsql as $f$
begin
  perform pg_temp.dare('sync');
  insert into daikome.dk_trips (shift_id, company_id, seq, distance_m, payment_type, fare_yen, started_at, ended_at)
  select pg_temp.sid(x.n, x.kai), t.c, x.seq, 1000, x.pay, x.yen, x.st, x.en from nori x, t where x.n = okuru2.n and x.kai = p_kai;
  update daikou.meisai m set amount = x.yen from nori x
   where x.n = okuru2.n and x.kai = p_kai and x.pay = 'invoice' and m.id = pg_temp.mei(x.n, x.na) and m.amount <> x.yen;
  update daikou.meisai m set deleted_at = now()
   where m.user_id = (select o from t) and m.deleted_at is null and m.extra ->> 'dk_source' = 'daikome'
     and m.extra ->> 'dk_ref' like 'zz-sh-a:' || floor(extract(epoch from pg_temp.hj(n, p_kai)) * 1000)::bigint || ':%'
     and m.note <> 'zzsh' || n || 'furui' -- 乗車の 無い 古い 明細
     and not exists (select 1 from nori x where x.n = okuru2.n and x.kai = p_kai and x.pay = 'invoice' and m.note = 'zzsh' || x.n || x.na);
  insert into daikou.meisai (user_id, company, date, destination, amount, note, extra)
  select t.o, 'ZZ客', pg_temp.hi(x.n), 'ZZ行き', x.yen, 'zzsh' || x.n || x.na, jsonb_build_object('dk_source', 'daikome', 'dk_car', 'SHA',
      'dk_ref', 'zz-sh-a:' || floor(extract(epoch from pg_temp.hj(x.n, x.kai)) * 1000)::bigint || ':' || x.seq)
    from nori x, t where x.n = okuru2.n and x.kai = p_kai and x.pay = 'invoice' and pg_temp.mei(x.n, x.na) is null;
  perform pg_temp.dare('own');
end; $f$;
create function pg_temp.okuru(n int, p_kai int default 1) returns void language sql as $f$ select pg_temp.okuru1(n, p_kai); select pg_temp.okuru2(n, p_kai); $f$;
-- 乗車の 無い 古い 明細（何本目＝99）
create function pg_temp.furui(n int, p_yen int) returns void language plpgsql as $f$
begin
  perform pg_temp.dare('sync');
  insert into daikou.meisai (user_id, company, date, destination, amount, note, extra)
  select t.o, 'ZZ客', pg_temp.hi(n), 'ZZ行き', p_yen, 'zzsh' || n || 'furui', jsonb_build_object('dk_source', 'daikome', 'dk_car', 'SHA',
    'dk_ref', 'zz-sh-a:' || floor(extract(epoch from pg_temp.hj(n)) * 1000)::bigint || ':99') from t;
  perform pg_temp.dare('own');
end; $f$;
create function pg_temp.moto(n int) returns void language sql as $f$
  select pg_temp.nore(n, 'r1', 'invoice', 5000); select pg_temp.nore(n, 'r2', 'invoice', 3000); select pg_temp.okuru(n); $f$;
-- 運転手の 端末で 直して 送る（p_yen が null＝消して 送る）
create function pg_temp.untensha(n int, p_na text, p_yen int, p_pay text default null) returns void language plpgsql as $f$
begin
  if p_yen is null then delete from nori x where x.n = untensha.n and x.na = p_na;
  else update nori x set yen = p_yen, pay = coalesce(p_pay, x.pay) where x.n = untensha.n and x.na = p_na; end if;
  perform pg_temp.okuru(n);
end; $f$;
-- 入力の 画面から 直す（dk_meisai_naosu）。返り＝知らせの 数 n/n0
create function pg_temp.naosu(n int, p_na text, p_yen int) returns text language plpgsql as $f$
declare r jsonb; begin
  r := public.dk_meisai_naosu(pg_temp.mei(n, p_na), p_yen, (select m.amount from daikou.meisai m where m.id = pg_temp.mei(n, p_na)))::jsonb;
  update nori x set yen = p_yen where x.n = naosu.n and x.na = p_na;
  return coalesce((r ->> 'seikyu_hazushita') || '/' || (r ->> 'seikyu_zero_hazushita'), r::text);
end; $f$;
-- 請求書アプリで 直す（明細を 直に → dk-fix-fare：乗車・合計 → 知らせの 口）
create function pg_temp.apuri(n int, p_na text, p_yen int) returns text language plpgsql as $f$
declare r jsonb; v_seq int; v_kai int; begin
  update daikou.meisai set amount = p_yen where id = pg_temp.mei(n, p_na);
  update nori x set yen = p_yen where x.n = apuri.n and x.na = p_na returning x.seq, x.kai into v_seq, v_kai;
  perform pg_temp.dare('sync');
  update daikome.dk_trips set fare_yen = p_yen where shift_id = pg_temp.sid(n, v_kai) and seq = v_seq;
  update daikome.dk_shifts s set fare_total_yen = (select sum(x.fare_yen) from daikome.dk_trips x where x.shift_id = s.shift_id) where s.shift_id = pg_temp.sid(n, v_kai);
  r := public.dk_seikyu_shirase_hi((select c from t), 'zz-sh-a', pg_temp.hi(n))::jsonb;
  perform pg_temp.dare('own');
  return (r ->> 'n') || '/' || (r ->> 'n0');
end; $f$;
create function pg_temp.shirase(n int, p_na text) returns text language plpgsql as $f$
declare r jsonb := public.dk_seikyu_shirase(array[pg_temp.mei(n, p_na)])::jsonb; begin return coalesce((r ->> 'n') || '/' || (r ->> 'n0'), r::text); end; $f$;
-- 窓の 番号（手の 行が 無い＝null）
create function pg_temp.ban(n int) returns bigint language sql as $f$
  select m.seikyu_ban from public.dk_manual_days m where m.work_date = pg_temp.hi(n) and m.device_id = 'zz-sh-a'; $f$;
-- 打つ（番号を 渡さない＝今の 窓の 番号＝読み直した 画面）
create function pg_temp.utsu(n int, p_yen numeric, p_uchi timestamptz default null, p_mita bigint default -1) returns text language plpgsql as $f$
declare r jsonb; begin
  r := public.dk_seikyu_hi(pg_temp.hi(n), 'zz-sh-a', p_yen, coalesce(p_uchi, pg_temp.ima()), case when p_mita = -1 then pg_temp.ban(n) else p_mita end)::jsonb;
  perform pg_sleep(0.001);
  return case when (r ->> 'ok')::boolean then 'ok' else r ->> 'reason' end;
end; $f$;
create function pg_temp.torikesu(n int, p_na text, p_pay text, p_yen int default null, p_nokosu boolean default false) returns void language plpgsql as $f$
declare x nori; begin
  select * into x from nori z where z.n = torikesu.n and z.na = p_na;
  perform pg_temp.dare('sync');
  perform public.dk_torikeshi_ireru((select c from t), 'zz-sh-a', pg_temp.hj(n, x.kai), jsonb_build_array(jsonb_build_object(
    'trip_start_ms', round(extract(epoch from x.st) * 1000), 'distance_m', 1000, 'fare_yen', coalesce(p_yen, x.yen), 'customer_name', '', 'payment_type', p_pay)));
  perform pg_temp.dare('own');
  delete from nori z where z.n = torikesu.n and z.na = p_na;
  if not p_nokosu then perform pg_temp.okuru(n, x.kai); end if;
end; $f$;
-- 新しい 判じの 額（分からない＝止める）
create function pg_temp.sei(n int) returns text language sql as $f$
  select coalesce((select coalesce(h.seikyu::text, '止める') from daikome.dk_te_hantei((select c from t), pg_temp.hi(n), 'zz-sh-a') h), '行なし'); $f$;
create function pg_temp.den(n int) returns text language sql as $f$
  select coalesce((select coalesce(h.denshi::text, '止める') from daikome.dk_te_hantei((select c from t), pg_temp.hi(n), 'zz-sh-a') h), '行なし'); $f$;
create function pg_temp.te(n int) returns text language sql as $f$
  select coalesce((select coalesce(m.seikyu_yen::text, '空') from daikome.dk_manual_days m where m.work_date = pg_temp.hi(n) and m.device_id = 'zz-sh-a'), '行なし'); $f$;
-- 請求書の 事を 古い 順に
create function pg_temp.koto(n int, p_k text default 'seikyu') returns text language sql as $f$
  select coalesce(string_agg(j.koto, ',' order by j.ban), '') from daikome.dk_te_jun j where j.work_date = pg_temp.hi(n) and j.device_id = 'zz-sh-a' and j.koumoku = p_k; $f$;
create function pg_temp.miru(p_n text, p_v text, p_kitai text) returns void language sql as $f$ insert into k (n, v, kitai) values (p_n, p_v, p_kitai); $f$;
-- 誤りの 符号（通った＝'TOOTTA'・取引の 中の 取引＝元に 戻る のは 誤りの 時だけ）
create function pg_temp.yaru(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return 'TOOTTA'; exception when others then return sqlstate; end; $f$;
-- 紙を 途中で 当てる（止まった＝その 字・全部 戻る）
create function pg_temp.ateru(p_sql text) returns text language plpgsql as $f$
declare v_mae text := coalesce(current_setting('request.jwt.claims', true), '');
begin
  perform set_config('request.jwt.claims', '', true);
  execute p_sql;
  perform set_config('request.jwt.claims', v_mae, true);
  return 'OK';
exception when others then return sqlerrm; end; $f$;
-- 持ち主の 人として（authenticated）投げる。返り＝誤りの 符号
create function pg_temp.yaru_own(p_sql text) returns text language plpgsql as $f$
declare r text; begin perform set_config('role', 'authenticated', true); r := pg_temp.yaru(p_sql); perform set_config('role', 'postgres', true); return r; end; $f$;
-- ★前の 画面の 額★（本番の kane-hi.js）：回に 打った 額が 在れば その 和・無ければ メーター ＋ 手の 額（古い 名）。どちらも 無い 日＝明細の 日の 合計
create function pg_temp.mae(p_n int) returns text language sql as $f$
  select (case when u.ji is not null or coalesce(h.y, 0) <> 0 then coalesce(u.ji, g.y, 0) + coalesce(h.y, 0) else coalesce(a.y, 0) end)::text
    from (select sum(e.seikyu_yen) as ji from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id
        where s.device_id = 'zz-sh-a' and s.excluded is not true and (s.started_at at time zone 'Asia/Tokyo')::date = pg_temp.hi(p_n)) u,
      (select sum(x.goukei) as y from public.dk_meisai_gyoumu_goukei x join daikome.dk_shifts s on s.shift_id = x.shift_id
        where s.device_id = 'zz-sh-a' and s.excluded is not true and x.date = pg_temp.hi(p_n)) g,
      (select sum(m.seikyu_yen) as y from public.dk_manual_days m where m.device_id = 'zz-sh-a' and m.work_date = pg_temp.hi(p_n)) h,
      (select sum(d.amount) as y from daikou.meisai d where d.user_id = (select o from t) and d.date = pg_temp.hi(p_n) and d.deleted_at is null) a; $f$;
-- 紙を 当てて p_miru（1つの 字を 返す 問い）を 見て、★必ず 元へ 戻す★
create function pg_temp.kari(p_sql text[], p_miru text) returns text language plpgsql as $f$
declare q text; r text; v_mae text := coalesce(current_setting('request.jwt.claims', true), '');
begin
  perform set_config('request.jwt.claims', '', true);
  foreach q in array p_sql loop execute q; end loop;
  perform set_config('request.jwt.claims', v_mae, true);
  execute p_miru into r;
  raise exception using errcode = 'ZZ001', message = coalesce(r, 'null');
exception when sqlstate 'ZZ001' then return sqlerrm; when others then return 'NG ' || sqlstate || ' ' || sqlerrm; end; $f$;
-- ① で 置き換える 口 4つの 字（definer・search_path も 入る。注釈だけの 行は 投げる 道具が 外すので 見ない＝注釈も 含めた 字は 道具 apply-te-jun.mjs が 見る）と 呼べる 人
create function pg_temp.kuchi4() returns text language sql as $f$
  select string_agg(p.oid::regprocedure || ' ' || md5(regexp_replace(pg_get_functiondef(p.oid), '(^|\n)[ \t]*--[^\n]*', '', 'g')) || ' ' || p.proacl::text, E'\n' order by p.oid::regprocedure::text)
    from pg_proc p where p.oid in ('public.dk_shift_hazusu(uuid,boolean)'::regprocedure, 'public.dk_meisai_naosu(uuid,integer,integer)'::regprocedure,
      'public.dk_te_gyou_hazusu(uuid[],jsonb)'::regprocedure, 'daikome.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)'::regprocedure); $f$;
-- 手の 請求書の 額を 打つ → 乗車の 無い 空の 回が 届く → 事務所が その 回を 外す。返り＝外れたか・手の 額・前の 画面の 額
create function pg_temp.kara_hazusu(n int, p_yen int) returns text language plpgsql as $f$
declare r json; begin
  insert into daikome.dk_manual_days (company_id, work_date, device_id, seikyu_yen) select c, pg_temp.hi(n), 'zz-sh-a', p_yen from t;
  perform pg_temp.okuru(n);
  r := public.dk_shift_hazusu(pg_temp.sid(n), true);
  return (r ->> 'ok') || ' ' || pg_temp.te(n) || ' ' || pg_temp.mae(n);
end; $f$;
-- ほかの 口 3つを 1回ずつ（2＝入力で r1 を 6,000・5＝r2 を 取り消す・6＝手の 行の 後）。返り＝前の 画面の 額（回に 打った 古い 額 7,500 が 外れて メーターの 額）と、13＝手の 額だけの 日
create function pg_temp.hoka3() returns text language plpgsql as $f$
declare g json; begin
  insert into daikome.dk_manual_days (company_id, work_date, device_id, seikyu_yen) select c, pg_temp.hi(13), 'zz-sh-a', 7500 from t;
  perform pg_temp.naosu(2, 'r1', 6000);
  perform pg_temp.torikesu(5, 'r2', 'invoice');
  g := public.dk_te_gyou_hazusu(null, jsonb_build_array(jsonb_build_object('car', 'SHA', 'date', pg_temp.hi(6)), jsonb_build_object('car', 'SHA', 'date', pg_temp.hi(13))));
  return pg_temp.mae(2) || ',' || pg_temp.mae(5) || ',' || pg_temp.mae(6) || ' ' || (g ->> 'ok') || (g ->> 'n') || ' ' || pg_temp.te(13);
end; $f$;
-- この 端末の 全部の 行の 指紋（止まった 時に 何も 変わって いない 事）
create function pg_temp.yubi() returns text language sql as $f$
  select md5(coalesce((select jsonb_agg(to_jsonb(m) order by m.work_date)::text from daikome.dk_manual_days m where m.device_id = 'zz-sh-a'), '')
    || coalesce((select jsonb_agg(to_jsonb(j) order by j.ban)::text from daikome.dk_te_jun j where j.device_id = 'zz-sh-a'), '')
    || coalesce((select jsonb_agg(to_jsonb(e) order by e.shift_id)::text from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id where s.device_id = 'zz-sh-a'), '')); $f$;
-- 全部の 車日（ほかの 会社も）の 新しい 判じ
create function pg_temp.zenbu() returns jsonb language sql as $f$
  select jsonb_object_agg(h.company_id || '/' || h.work_date || '/' || h.device_id, jsonb_build_array(h.seikyu, h.denshi, h.genkin)) from daikome.dk_te_hantei(null, null, null) h; $f$;
select pg_temp.dare('own');
