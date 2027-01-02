-- ============================================================
-- ★請求書＝車×日に 1額：B10 の ④（門 → 窓の 古い 名を 式に → 手の行を 車に 結ぶ）★ 2027-01-02
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_b10_v10.md・b12_v10・b2_v7 の 6
--   ★1つの 取引で★（begin は 道具が 付ける）。★順★ ①（apply-te-jun.sql＋apply-seikyu-hi-kuchi.sql）→ ②dk-fix-fare → ③請求書アプリ → ★これ★ → 画面
--   走行中の 車が 無い 時に。この 後 ⑤（apply-seikyu-hi-hikkoshi.sql）までの 数分は 請求書だけ 打てない（口が 閉じて いる）
--   門の 字＝apply-tebiki-mon.sql・結ぶ 字＝apply-te-gyou-musubu.sql と 同じ（tests/unit/seikyu-hi-sql.test.js が 縛る）
--   窓＝新しい 画面は seikyu_hi_yen だけを 読む。古い 名 seikyu_yen＝外していない 勤務が 在る 車日は null（前の 画面が メーターに 足さない）・書くと 0A000
--   戻す（⑤ の 前だけ）＝modosu-te-gyou-musubu.sql → 画面を 前へ → modosu-seikyu-hi-mado.sql
-- ============================================================

set local lock_timeout = '3s';
do $do$
begin
  if to_regprocedure('public.dk_seikyu_hi(date,text,numeric,timestamptz,bigint)') is null then
    raise exception '先に ①（apply-te-jun.sql・apply-seikyu-hi-kuchi.sql）を 当てる';
  end if;
end;
$do$;

-- ── 門 ────────────────────────────────────────────────────
create or replace function daikome.dk_tebiki_mon()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_shirushi boolean := coalesce(current_setting('dk.seikyu_hi', true), '') = '1';
begin
  if tg_op = 'UPDATE' then
    if coalesce(old.denshi_yen, 0) = coalesce(new.denshi_yen, 0)
       and (v_shirushi or coalesce(old.seikyu_yen, 0) = coalesce(new.seikyu_yen, 0)) then
      return new;
    end if;
  else
    if coalesce(new.denshi_yen, 0) = 0 and coalesce(new.seikyu_yen, 0) = 0 then
      return new;
    end if;
    if exists (
      select 1
        from daikome.dk_manual_days m
       where m.company_id = new.company_id
         and m.work_date = new.work_date
         and m.device_id = new.device_id
    ) then
      return new;
    end if;
  end if;

  if exists (
    select 1
      from daikome.dk_shifts s
     where s.company_id = new.company_id
       and s.device_id = new.device_id
       and s.excluded is not true
       and s.started_at >= (new.work_date::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((new.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
  ) then
    raise exception using errcode = 'DK001', message = 'dk_tebiki_meter';
  end if;
  return new;
end;
$fn$;

-- ★呼べる 人・引き金★（scripts/apply-tebiki-mon.mjs が この 字の まま 書く＝MON_KENGEN・MON_HIKIGANE）
revoke all on function daikome.dk_tebiki_mon() from public, anon, authenticated;
drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;
create trigger dk_tebiki_mon before insert or update on daikome.dk_manual_days for each row execute function daikome.dk_tebiki_mon();

-- ── 窓（古い 名 seikyu_yen だけ 式に・他は ①と 同じ）─────────
create or replace view public.dk_manual_days with (security_invoker=true) as
select m.company_id, m.work_date, m.device_id, m.sales_yen, m.hours, m.toll_yen, m.bridge_yen, m.other_yen, m.trip_count,
  m.note, m.updated_at, m.expenses, m.denshi_yen, m.actual_total_m, m.total_distance_m,
  (case when exists (select 1 from daikome.dk_shifts s where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
      and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo'))
    then null else m.seikyu_yen end)::integer as seikyu_yen,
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

-- ── 手の行を 車に 結ぶ（★窓の 後★＝先に 当てると 前の 画面が 二重に 足す）──
create or replace function daikome.dk_te_gyou_shift(p_user uuid, p_car text, p_date date)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_car text := btrim(coalesce(p_car, ''));
  v_kara timestamptz;
  v_made timestamptz;
  v_n integer;
  v_co text;
  v_dev text;
  v_sh uuid;
begin
  if p_user is null or p_date is null or v_car = '' then
    return null;
  end if;
  if auth.uid() is not null and auth.uid() is distinct from p_user then
    return null;
  end if;
  v_kara := p_date::timestamp at time zone 'Asia/Tokyo';
  v_made := (p_date + 1)::timestamp at time zone 'Asia/Tokyo';

  select count(*)::integer, min(x.company_id::text), min(x.device_id)
    into v_n, v_co, v_dev
    from (
      select l.company_id, l.device_id
        from daikome.dk_device_labels l
        join daikome.dk_companies c
          on c.company_id = l.company_id
         and c.owner_id = p_user
       where btrim(coalesce(l.label, '')) = v_car
         and exists (
           select 1
             from daikome.dk_shifts s
            where s.company_id = l.company_id
              and s.device_id = l.device_id
              and s.excluded is not true
              and s.started_at >= v_kara
              and s.started_at < v_made
         )
    ) x;
  if v_n is distinct from 1 then
    return null;
  end if;

  select s.shift_id into v_sh
    from daikome.dk_shifts s
   where s.company_id = v_co::uuid
     and s.device_id = v_dev
     and s.excluded is not true
     and s.started_at >= v_kara
     and s.started_at < v_made
   order by (coalesce(s.trip_count, 0) > 0) desc, s.started_at, s.shift_id
   limit 1;
  return v_sh;
end;
$fn$;

-- ★呼べる 人★（道具が 同じ 字を 書く・apply-te-gyou.sql と 同じ）
revoke all on function daikome.dk_te_gyou_shift(uuid, text, date) from public, anon;
grant execute on function daikome.dk_te_gyou_shift(uuid, text, date) to authenticated;
