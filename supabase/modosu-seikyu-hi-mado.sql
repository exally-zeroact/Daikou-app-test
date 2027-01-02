-- ============================================================
-- ★B10 の ④ の 戻し（⑤ の 前だけ）★ 2027-01-02：窓の 古い 名を 生へ → 門を 外す
--   ★順★ ① modosu-te-gyou-musubu.sql → ② 画面を 前へ → ③ ★これ★（1つの 取引で）。写す 額は 無い（新しい 口は 閉じた まま）
--   ⑤ の 後は 前の 画面へ 戻さない（前の 画面は 1日 1額を 読めない）＝困ったら tojiru-seikyu-hi.sql で 書く 口を 閉じて 新しい 画面を 直す
-- ============================================================

set local lock_timeout = '3s';
do $do$
begin
  if to_regclass('daikome.dk_seikyu_hikkoshi') is not null then
    raise exception '⑤（引っ越し）の 後は 戻さない';
  end if;
  if (select p.prosrc from pg_catalog.pg_proc p where p.oid = 'daikome.dk_te_gyou_shift(uuid,text,date)'::regprocedure) not like '%md.seikyu_yen%' then
    raise exception '先に modosu-te-gyou-musubu.sql（と 画面）を 戻す';
  end if;
end;
$do$;

create or replace view public.dk_manual_days with (security_invoker=true) as
select m.company_id, m.work_date, m.device_id, m.sales_yen, m.hours, m.toll_yen, m.bridge_yen, m.other_yen, m.trip_count,
  m.note, m.updated_at, m.expenses, m.denshi_yen, m.actual_total_m, m.total_distance_m, m.seikyu_yen,
  (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'denshi' and j.koto = 'gaku' order by j.ban desc limit 1) as denshi_at,
  (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'seikyu' and j.koto = 'gaku' order by j.ban desc limit 1) as seikyu_at,
  (select j.koto from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'denshi' and j.koto <> 'nao' order by j.ban desc limit 1) as denshi_jun,
  (select j.koto from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'seikyu' and j.koto <> 'nao' order by j.ban desc limit 1) as seikyu_jun,
  case
    when exists (select 1 from daikome.dk_shifts s where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
      and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
      and s.trip_count > 0 and not exists (select 1 from daikome.dk_trips t where t.shift_id = s.shift_id)) then null
    else (select coalesce(sum(t.fare_yen), 0)::integer
      from daikome.dk_shifts s join daikome.dk_trips t on t.shift_id = s.shift_id and t.payment_type = 'denshi'
      where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
        and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
        and coalesce(t.ended_at, t.started_at) > (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date
          and j.device_id = m.device_id and j.koumoku = 'denshi' and j.koto = 'gaku' order by j.ban desc limit 1)) end as denshi_ato,
  case
    when exists (select 1 from daikome.dk_shifts s where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
      and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
      and s.trip_count > 0 and not exists (select 1 from daikome.dk_trips t where t.shift_id = s.shift_id)) then null
    else (select coalesce(sum(d.amount), 0)::integer
      from daikome.dk_shifts s
      join daikome.dk_companies c on c.company_id = s.company_id
      join daikou.meisai d on d.user_id = c.owner_id and d.date = m.work_date and d.deleted_at is null
        and d.extra ->> 'dk_source' = 'daikome' and split_part(d.extra ->> 'dk_ref', ':', 1) = s.device_id
        and split_part(d.extra ->> 'dk_ref', ':', 2) = floor(extract(epoch from s.started_at) * 1000)::bigint::text
      join daikome.dk_trips t on t.shift_id = s.shift_id and t.seq::text = split_part(d.extra ->> 'dk_ref', ':', 3)
      where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
        and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
        and coalesce(t.ended_at, t.started_at) > (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date
          and j.device_id = m.device_id and j.koumoku = 'seikyu' and j.koto = 'gaku' order by j.ban desc limit 1)) end as seikyu_ato,
  (select j.ban from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'seikyu' order by j.ban desc limit 1) as seikyu_ban,
  m.seikyu_yen as seikyu_hi_yen
  from daikome.dk_manual_days m;

-- ★窓の 確かめ（同じ 取引・違えば 全部 戻る）★：列・呼べる 人・security_invoker・関係の 無い 人では 0行
do $do$
declare
  v_mae text := coalesce(current_setting('request.jwt.claims', true), '');
  v_n bigint;
begin
  if (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_attribute a
      where a.attrelid = 'public.dk_manual_days'::regclass and a.attnum > 0 and not a.attisdropped)
      is distinct from 'company_id,work_date,device_id,sales_yen,hours,toll_yen,bridge_yen,other_yen,trip_count,note,updated_at,expenses,denshi_yen,actual_total_m,total_distance_m,seikyu_yen,denshi_at,seikyu_at,denshi_jun,seikyu_jun,denshi_ato,seikyu_ato,seikyu_ban,seikyu_hi_yen' then
    raise exception 'dk_manual_days の 窓の 列の 並びが 違う';
  end if;
  if (select c.reloptions from pg_catalog.pg_class c where c.oid = 'public.dk_manual_days'::regclass) is distinct from array['security_invoker=true'] then
    raise exception 'dk_manual_days の 窓の security_invoker が 無い';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.dk_manual_days;
  reset role;
  perform set_config('request.jwt.claims', v_mae, true);
  if v_n <> 0 then
    raise exception 'dk_manual_days の 窓で 関係の 無い 人に % 行 見える', v_n;
  end if;
end;
$do$;

drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;
drop function if exists daikome.dk_tebiki_mon();
