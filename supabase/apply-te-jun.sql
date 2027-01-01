-- ============================================================
-- ★手入力の 電子決済・請求書と メーターの どちらが 後の 修正かを 倉庫が 覚える★ 2027-01-02 M1c-a0〜a2
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_m1c_a0_v4.md・a1_v4・a2_v4（司さん「最後に修正した物が正・足さない」）
--   事：gaku＝手の 額を 打った（手が 勝つ）／make＝後で 乗車・明細・回の 欄を 直した（手が 負ける）／ochi＝分からない
--   ★届いた・外した・戻した・同期の 書きは 修正で ない★。お金は まだ 変わらない（読むのは b の 画面）
--   ★当てる 順★ apply-te-gyou-musubu.sql（M1）・apply-seikyu-uchi.sql の 後・b の 画面の 前。全部 1つの 取引（begin は 道具が 付ける）
--   何度 流しても 同じ（控えは 作り直す・事が 無い 手の 額だけ gaku を 足す）。戻す＝modosu-te-jun.sql
-- ============================================================

set local lock_timeout = '3s';
-- 控えを 取ってから 引き金が 付く までの 間に 入った 乗車・手の 額が 抜けない ように、先に 書き込みを 止める（読むのは 止めない）
lock table daikome.dk_shifts, daikome.dk_trips, daikome.dk_shift_edits, daikome.dk_manual_days, daikou.meisai in share row exclusive mode;
lock table daikou.meisai, daikome.dk_shifts, daikome.dk_trips, daikome.dk_shift_edits, daikome.dk_manual_days in share row exclusive mode;

create table if not exists daikome.dk_te_jun (
  ban bigint generated always as identity primary key,
  company_id uuid not null references daikome.dk_companies (company_id) on delete cascade,
  work_date date not null,
  device_id text not null,
  koumoku text not null check (koumoku in ('denshi', 'seikyu')),
  koto text not null check (koto in ('gaku', 'make', 'ochi')),
  toki timestamptz not null default clock_timestamp()
);
create index if not exists dk_te_jun_idx on daikome.dk_te_jun (company_id, work_date, device_id, koumoku, ban desc);
alter table daikome.dk_te_jun enable row level security;
revoke all on daikome.dk_te_jun from public, anon, authenticated, service_role;
grant select on daikome.dk_te_jun to anon, authenticated, service_role;
drop policy if exists dk_te_jun_owner_sel on daikome.dk_te_jun;
create policy dk_te_jun_owner_sel on daikome.dk_te_jun for select
  using (company_id in (select c.company_id from daikome.dk_companies c where c.owner_id = auth.uid()));

-- 乗車の 控え（比べる 為だけ・誰も 読めない）
create table if not exists daikome.dk_trips_mae (
  shift_id uuid not null references daikome.dk_shifts (shift_id) on delete cascade,
  started_at timestamptz,
  payment_type text not null,
  fare_yen integer not null
);
create index if not exists dk_trips_mae_idx on daikome.dk_trips_mae (shift_id);
alter table daikome.dk_trips_mae enable row level security;
revoke all on daikome.dk_trips_mae from public, anon, authenticated, service_role;

-- ── a0 事を 足す ──────────────────────────────────────────
create or replace function daikome.dk_te_gaku(p_company uuid, p_date date, p_device text, p_koumoku text)
returns void language sql security definer set search_path = '' as $fn$
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
  values (p_company, p_date, p_device, p_koumoku, 'gaku');
$fn$;

-- make を 足す：手の 額が 0でない・外していない 勤務が 在る・今が make で ない 時だけ
create or replace function daikome.dk_te_make(p_company uuid, p_date date, p_device text, p_koumoku text[])
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_den numeric;
  v_sei numeric;
  k text;
begin
  select coalesce(m.denshi_yen, 0), coalesce(m.seikyu_yen, 0) into v_den, v_sei
    from daikome.dk_manual_days m
   where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device
     for no key update;
  if not found or not exists (
    select 1 from daikome.dk_shifts s
     where s.company_id = p_company and s.device_id = p_device and s.excluded is not true
       and s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo')
  ) then
    return;
  end if;
  foreach k in array p_koumoku loop
    if (case k when 'denshi' then v_den else v_sei end) <> 0
       and (select j.koto from daikome.dk_te_jun j
             where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device and j.koumoku = k
             order by j.ban desc limit 1) is distinct from 'make' then
      insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
      values (p_company, p_date, p_device, k, 'make');
    end if;
  end loop;
end;
$fn$;

-- 印の 関数が 転んだ 時の ochi（条件は make と 同じ・短く 別に 持つ＝make が 壊れても 動く）
create or replace function daikome.dk_te_ochi(p_company uuid, p_date date, p_device text, p_koumoku text[])
returns void language sql security definer set search_path = '' as $fn$
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
  select m.company_id, m.work_date, m.device_id, k, 'ochi'
    from daikome.dk_manual_days m cross join unnest(p_koumoku) k
   where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device
     and coalesce(case k when 'denshi' then m.denshi_yen else m.seikyu_yen end, 0) <> 0
     and exists (select 1 from daikome.dk_shifts s
       where s.company_id = p_company and s.device_id = p_device and s.excluded is not true
         and s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo'))
     and (select j.koto from daikome.dk_te_jun j
           where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device and j.koumoku = k
           order by j.ban desc limit 1) is distinct from 'make';
$fn$;

-- 最後に 手の 額を 打った 時刻
create or replace function daikome.dk_te_gaku_toki(p_company uuid, p_date date, p_device text, p_koumoku text)
returns timestamptz language sql stable security definer set search_path = '' as $fn$
  select j.toki from daikome.dk_te_jun j
   where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device
     and j.koumoku = p_koumoku and j.koto = 'gaku'
   order by j.ban desc limit 1;
$fn$;

create or replace function daikome.dk_te_jun_manual()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  k text;
  v_mae numeric;
  v_ato numeric;
begin
  foreach k in array array['denshi', 'seikyu'] loop
    v_ato := coalesce(case k when 'denshi' then new.denshi_yen else new.seikyu_yen end, 0);
    v_mae := 0;
    if tg_op = 'UPDATE' then
      if old.company_id = new.company_id and old.work_date = new.work_date and old.device_id = new.device_id then
        v_mae := coalesce(case k when 'denshi' then old.denshi_yen else old.seikyu_yen end, 0);
      end if;
    end if;
    if v_mae is distinct from v_ato then
      begin
        perform daikome.dk_te_gaku(new.company_id, new.work_date, new.device_id, k);
      exception when others then
        insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
        values (new.company_id, new.work_date, new.device_id, k, 'ochi');
      end;
    end if;
  end loop;
  return null;
end;
$fn$;

-- ── a1 乗車・回の 欄 ──────────────────────────────────────
-- 控えと 今の 乗車を 比べる（p_zero＝乗車 0件の 送り）。控えが 無い・0件＝届いただけ
create or replace function daikome.dk_te_trips_kurabe(p_shift uuid, p_zero boolean)
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  s record;
  v_date date;
  v_toki timestamptz;
  v_mae text;
  v_ima text;
  v_make text[] := '{}';
  k text;
  v_pay text;
begin
  select x.company_id, x.device_id, x.started_at, x.excluded into s
    from daikome.dk_shifts x where x.shift_id = p_shift for no key update;
  if not found then
    return;
  end if;
  v_date := (s.started_at at time zone 'Asia/Tokyo')::date;
  if s.excluded is not true and exists (select 1 from daikome.dk_trips_mae a where a.shift_id = p_shift) then
    foreach k in array array['denshi', 'seikyu'] loop
      v_pay := case k when 'denshi' then 'denshi' else 'invoice' end;
      v_toki := coalesce(daikome.dk_te_gaku_toki(s.company_id, v_date, s.device_id, k), 'infinity'::timestamptz);
      select string_agg(coalesce(extract(epoch from a.started_at)::text, '-') || '/' || a.fare_yen, ',' order by a.started_at, a.fare_yen)
        into v_mae from daikome.dk_trips_mae a
       where a.shift_id = p_shift and a.payment_type = v_pay and a.fare_yen <> 0
         and (a.started_at is null or a.started_at <= v_toki);
      select string_agg(coalesce(extract(epoch from t.started_at)::text, '-') || '/' || t.fare_yen, ',' order by t.started_at, t.fare_yen)
        into v_ima from daikome.dk_trips t
       where t.shift_id = p_shift and not p_zero and t.payment_type = v_pay and t.fare_yen <> 0
         and (t.started_at is null or t.started_at <= v_toki);
      if v_mae is distinct from v_ima then
        v_make := v_make || k;
      end if;
    end loop;
    if v_make <> '{}' then
      perform daikome.dk_te_make(s.company_id, v_date, s.device_id, v_make);
    end if;
  end if;
  delete from daikome.dk_trips_mae a where a.shift_id = p_shift;
  if not p_zero then
    insert into daikome.dk_trips_mae (shift_id, started_at, payment_type, fare_yen)
    select t.shift_id, t.started_at, t.payment_type, t.fare_yen from daikome.dk_trips t where t.shift_id = p_shift;
  end if;
end;
$fn$;

-- 転んだ 時の 回の ochi
create or replace function daikome.dk_te_ochi_shift(p_shift uuid, p_koumoku text[])
returns void language sql security definer set search_path = '' as $fn$
  select daikome.dk_te_ochi(s.company_id, (s.started_at at time zone 'Asia/Tokyo')::date, s.device_id, p_koumoku)
    from daikome.dk_shifts s where s.shift_id = p_shift and s.excluded is not true;
$fn$;

create or replace function daikome.dk_te_jun_trips()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_id uuid;
begin
  for v_id in select distinct a.shift_id from ato a order by 1 loop
    begin
      perform daikome.dk_te_trips_kurabe(v_id, false);
    exception when others then
      perform daikome.dk_te_ochi_shift(v_id, array['denshi', 'seikyu']);
    end;
  end loop;
  return null;
end;
$fn$;

create or replace function daikome.dk_te_jun_shifts()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  begin
    perform daikome.dk_te_trips_kurabe(new.shift_id, true);
  exception when others then
    perform daikome.dk_te_ochi_shift(new.shift_id, array['denshi', 'seikyu']);
  end;
  return null;
end;
$fn$;

create or replace function daikome.dk_te_jun_edits()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_k text[] := '{}';
  s record;
begin
  if new.denshi_uchi_yen is not null and (tg_op = 'INSERT' or new.denshi_uchi_yen is distinct from old.denshi_uchi_yen) then
    v_k := v_k || 'denshi'::text;
  end if;
  if new.seikyu_yen is not null and (tg_op = 'INSERT' or new.seikyu_yen is distinct from old.seikyu_yen) then
    v_k := v_k || 'seikyu'::text;
  end if;
  if v_k = '{}' then
    return null;
  end if;
  begin
    select x.company_id, x.device_id, x.started_at into s
      from daikome.dk_shifts x where x.shift_id = new.shift_id and x.excluded is not true;
    if found then
      perform daikome.dk_te_make(s.company_id, (s.started_at at time zone 'Asia/Tokyo')::date, s.device_id, v_k);
    end if;
  exception when others then
    perform daikome.dk_te_ochi_shift(new.shift_id, v_k);
  end;
  return null;
end;
$fn$;

-- ── a2 明細 ──────────────────────────────────────────────
-- 1行が どの 車日に いくら 効くか（効かない 行＝0行）。mitsukaranai＝ダイコメ発で 乗車が 無い
create or replace function daikome.dk_te_kikime(p_user uuid, p_date date, p_dest text, p_amount integer, p_extra jsonb, p_del timestamptz)
returns table (company_id uuid, work_date date, device_id text, yen integer, mitsukaranai boolean)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_ref text := p_extra ->> 'dk_ref';
  v_t0 timestamptz;
  v_trip timestamptz;
  v_aru boolean;
  s record;
begin
  if p_del is not null or coalesce(p_amount, 0) = 0 or p_date is null then
    return;
  end if;
  if coalesce(p_extra ->> 'dk_source', '') = 'daikome' and v_ref ~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$' then
    v_t0 := 'epoch'::timestamptz + split_part(v_ref, ':', 2)::bigint * interval '1 millisecond';
    select x.shift_id, x.company_id, x.device_id, x.excluded, (x.started_at at time zone 'Asia/Tokyo')::date as hi into s
      from daikome.dk_shifts x join daikome.dk_companies c on c.company_id = x.company_id and c.owner_id = p_user
     where x.device_id = split_part(v_ref, ':', 1)
       and x.started_at >= v_t0 and x.started_at < v_t0 + interval '1 millisecond'
     limit 1;
    if not found or s.excluded or s.hi is distinct from p_date then
      return;
    end if;
    select t.started_at, true into v_trip, v_aru
      from daikome.dk_trips t where t.shift_id = s.shift_id and t.seq = split_part(v_ref, ':', 3)::integer;
    if v_trip > daikome.dk_te_gaku_toki(s.company_id, s.hi, s.device_id, 'seikyu') then
      return; -- 後の 乗車は 後の 額で 数える
    end if;
    return query select s.company_id, s.hi, s.device_id, p_amount, v_aru is not true;
  elsif coalesce(p_extra ->> 'dk_source', '') = '' and coalesce(v_ref, '') = ''
    and btrim(coalesce(p_extra ->> 'dk_car', '')) <> '' and not daikome.dk_chusha(p_dest, p_extra) then
    return query
      select x.company_id, p_date, x.device_id, p_amount, false
        from daikome.dk_shifts x
       where x.shift_id = daikome.dk_te_gyou_shift(p_user, p_extra ->> 'dk_car', p_date);
  end if;
end;
$fn$;

-- 前と 後で 効く 額が 違う 車日に make（見つからない 乗車なら ochi）
create or replace function daikome.dk_te_meisai_kurabe(p_mae daikou.meisai, p_ato daikou.meisai)
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  r record;
begin
  for r in
    select z.company_id, z.work_date, z.device_id, bool_or(z.mitsukaranai) as nai
      from (
        select a.company_id, a.work_date, a.device_id, -a.yen as yen, a.mitsukaranai
          from daikome.dk_te_kikime(p_mae.user_id, p_mae.date, p_mae.destination, p_mae.amount, p_mae.extra, p_mae.deleted_at) a
        union all
        select b.company_id, b.work_date, b.device_id, b.yen, b.mitsukaranai
          from daikome.dk_te_kikime(p_ato.user_id, p_ato.date, p_ato.destination, p_ato.amount, p_ato.extra, p_ato.deleted_at) b
      ) z
     group by 1, 2, 3 having sum(z.yen) <> 0 order by 1, 2, 3
  loop
    if r.nai then
      perform daikome.dk_te_ochi(r.company_id, r.work_date, r.device_id, array['seikyu']);
    else
      perform daikome.dk_te_make(r.company_id, r.work_date, r.device_id, array['seikyu']);
    end if;
  end loop;
end;
$fn$;

-- 転んだ 時：その 行の 日と 車（端末か 車名）で 手の 額が 在る 車日を ochi に
create or replace function daikome.dk_te_ochi_meisai(p_gyou daikou.meisai)
returns void language sql security definer set search_path = '' as $fn$
  select daikome.dk_te_ochi(m.company_id, m.work_date, m.device_id, array['seikyu'])
    from daikome.dk_manual_days m
    join daikome.dk_companies c on c.company_id = m.company_id and c.owner_id = p_gyou.user_id
   where m.work_date = p_gyou.date and coalesce(m.seikyu_yen, 0) <> 0
     and (m.device_id = split_part(p_gyou.extra ->> 'dk_ref', ':', 1)
       or exists (select 1 from daikome.dk_device_labels l
         where l.company_id = m.company_id and l.device_id = m.device_id
           and btrim(l.label) = btrim(p_gyou.extra ->> 'dk_car')));
$fn$;

create or replace function daikome.dk_te_jun_meisai()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_mae daikou.meisai;
  v_ato daikou.meisai;
begin
  -- 同期（service_role）と 車の 改名（引き金から）は 修正で ない
  if pg_trigger_depth() > 1
     or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' then
    return null;
  end if;
  if tg_op <> 'INSERT' then v_mae := old; end if;
  if tg_op <> 'DELETE' then v_ato := new; end if;
  -- ダイコメと 関係の 無い 行（他の 客の 請求書）は すぐ 帰る
  if coalesce(v_mae.extra ->> 'dk_ref', v_mae.extra ->> 'dk_car', v_ato.extra ->> 'dk_ref', v_ato.extra ->> 'dk_car') is null then
    return null;
  end if;
  if tg_op = 'INSERT' and coalesce(new.extra ->> 'dk_source', '') = 'daikome' then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if old.user_id = new.user_id and old.amount = new.amount and old.date is not distinct from new.date
       and old.destination is not distinct from new.destination
       and (old.deleted_at is null) = (new.deleted_at is null)
       and old.extra ->> 'dk_ref' is not distinct from new.extra ->> 'dk_ref'
       and old.extra ->> 'dk_source' is not distinct from new.extra ->> 'dk_source'
       and old.extra ->> 'dk_car' is not distinct from new.extra ->> 'dk_car' then
      return null;
    end if;
  end if;
  begin
    perform daikome.dk_te_meisai_kurabe(v_mae, v_ato);
  exception when others then
    perform daikome.dk_te_ochi_meisai(v_mae);
    perform daikome.dk_te_ochi_meisai(v_ato);
  end;
  return null;
end;
$fn$;

revoke all on function daikome.dk_te_gaku(uuid, date, text, text), daikome.dk_te_make(uuid, date, text, text[]),
  daikome.dk_te_ochi(uuid, date, text, text[]), daikome.dk_te_gaku_toki(uuid, date, text, text), daikome.dk_te_jun_manual(),
  daikome.dk_te_trips_kurabe(uuid, boolean), daikome.dk_te_ochi_shift(uuid, text[]), daikome.dk_te_jun_trips(),
  daikome.dk_te_jun_shifts(), daikome.dk_te_jun_edits(), daikome.dk_te_kikime(uuid, date, text, integer, jsonb, timestamptz),
  daikome.dk_te_meisai_kurabe(daikou.meisai, daikou.meisai), daikome.dk_te_ochi_meisai(daikou.meisai), daikome.dk_te_jun_meisai()
  from public, anon, authenticated, service_role;

-- ── 当てる 時の 1回（控え→初めの gaku→初めの make）──────────
delete from daikome.dk_trips_mae;
insert into daikome.dk_trips_mae (shift_id, started_at, payment_type, fare_yen)
select t.shift_id, t.started_at, t.payment_type, t.fare_yen from daikome.dk_trips t;

with hajime as (
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto, toki)
  select m.company_id, m.work_date, m.device_id, k, 'gaku', coalesce(m.updated_at, now())
    from daikome.dk_manual_days m cross join unnest(array['denshi', 'seikyu']) k
   where coalesce(case k when 'denshi' then m.denshi_yen else m.seikyu_yen end, 0) <> 0
     and not exists (select 1 from daikome.dk_te_jun j
       where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id and j.koumoku = k)
  returning company_id, work_date, device_id, koumoku, toki
)
-- 初めの make＝回の 欄に 額が 在る 車日／手の 額より 後に ダイコメ発の 明細が 消された 車日（請求）
insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
select h.company_id, h.work_date, h.device_id, h.koumoku, 'make'
  from hajime h
 where exists (
   select 1 from daikome.dk_shifts s
     join daikome.dk_companies c on c.company_id = s.company_id
     left join daikome.dk_shift_edits e on e.shift_id = s.shift_id
    where s.company_id = h.company_id and s.device_id = h.device_id and s.excluded is not true
      and s.started_at >= (h.work_date::timestamp at time zone 'Asia/Tokyo')
      and s.started_at < ((h.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
      and (case h.koumoku when 'denshi' then e.denshi_uchi_yen else e.seikyu_yen end is not null
        or (h.koumoku = 'seikyu' and exists (
          select 1 from daikou.meisai d
           where d.user_id = c.owner_id and d.date = h.work_date and d.extra ->> 'dk_source' = 'daikome' and d.deleted_at > h.toki
             and split_part(d.extra ->> 'dk_ref', ':', 1) = s.device_id
             and split_part(d.extra ->> 'dk_ref', ':', 2) = floor(extract(epoch from s.started_at) * 1000)::bigint::text)))
 );

-- ── 引き金 ────────────────────────────────────────────────
drop trigger if exists dk_te_jun_manual on daikome.dk_manual_days;
create trigger dk_te_jun_manual after insert or update on daikome.dk_manual_days for each row execute function daikome.dk_te_jun_manual();
drop trigger if exists dk_te_jun_trips_i on daikome.dk_trips;
create trigger dk_te_jun_trips_i after insert on daikome.dk_trips referencing new table as ato for each statement execute function daikome.dk_te_jun_trips();
drop trigger if exists dk_te_jun_trips_u on daikome.dk_trips;
create trigger dk_te_jun_trips_u after update on daikome.dk_trips referencing new table as ato for each statement execute function daikome.dk_te_jun_trips();
drop trigger if exists dk_te_jun_shifts on daikome.dk_shifts;
create trigger dk_te_jun_shifts after insert or update of trip_count on daikome.dk_shifts for each row when (new.trip_count = 0) execute function daikome.dk_te_jun_shifts();
drop trigger if exists dk_te_jun_edits on daikome.dk_shift_edits;
create trigger dk_te_jun_edits after insert or update of denshi_uchi_yen, seikyu_yen on daikome.dk_shift_edits for each row execute function daikome.dk_te_jun_edits();
drop trigger if exists dk_te_jun_meisai on daikou.meisai;
create trigger dk_te_jun_meisai after insert or update or delete on daikou.meisai for each row execute function daikome.dk_te_jun_meisai();

-- ── 窓（末に 6列だけ 足す）─────────────────────────────────
drop table if exists pg_temp.dk_te_mado_mae;
create temp table dk_te_mado_mae as
  select c.relacl::text as acl, (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_attribute a
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      and a.attname not in ('denshi_at', 'seikyu_at', 'denshi_jun', 'seikyu_jun', 'denshi_ato', 'seikyu_ato')) as retsu
    from pg_catalog.pg_class c where c.oid = 'public.dk_manual_days'::regclass;

create or replace view public.dk_manual_days as
select m.company_id, m.work_date, m.device_id, m.sales_yen, m.hours, m.toll_yen, m.bridge_yen, m.other_yen, m.trip_count,
  m.note, m.updated_at, m.expenses, m.denshi_yen, m.actual_total_m, m.total_distance_m, m.seikyu_yen,
  (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'denshi' and j.koto = 'gaku' order by j.ban desc limit 1) as denshi_at,
  (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'seikyu' and j.koto = 'gaku' order by j.ban desc limit 1) as seikyu_at,
  (select j.koto from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'denshi' order by j.ban desc limit 1) as denshi_jun,
  (select j.koto from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date and j.device_id = m.device_id
     and j.koumoku = 'seikyu' order by j.ban desc limit 1) as seikyu_jun,
  case when coalesce(m.denshi_yen, 0) = 0 then null
    when exists (select 1 from daikome.dk_shifts s where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
      and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
      and s.trip_count > 0 and not exists (select 1 from daikome.dk_trips t where t.shift_id = s.shift_id)) then null
    else (select coalesce(sum(t.fare_yen), 0)::integer
      from daikome.dk_shifts s join daikome.dk_trips t on t.shift_id = s.shift_id and t.payment_type = 'denshi'
      where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
        and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
        and t.started_at > (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id and j.work_date = m.work_date
          and j.device_id = m.device_id and j.koumoku = 'denshi' and j.koto = 'gaku' order by j.ban desc limit 1)) end as denshi_ato,
  case when coalesce(m.seikyu_yen, 0) = 0 then null
    when exists (select 1 from daikome.dk_shifts s where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
      and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')
      and s.trip_count > 0 and not exists (select 1 from daikome.dk_trips t where t.shift_id = s.shift_id)) then null
    else (select case when coalesce(bool_or(t.trip_id is null), false) then null
        else coalesce(sum(d.amount) filter (where t.started_at > (select j.toki from daikome.dk_te_jun j where j.company_id = m.company_id
          and j.work_date = m.work_date and j.device_id = m.device_id and j.koumoku = 'seikyu' and j.koto = 'gaku' order by j.ban desc limit 1)), 0)::integer end
      from daikome.dk_shifts s
      join daikome.dk_companies c on c.company_id = s.company_id
      join daikou.meisai d on d.user_id = c.owner_id and d.date = m.work_date and d.deleted_at is null
        and d.extra ->> 'dk_source' = 'daikome' and split_part(d.extra ->> 'dk_ref', ':', 1) = s.device_id
        and split_part(d.extra ->> 'dk_ref', ':', 2) = floor(extract(epoch from s.started_at) * 1000)::bigint::text
      left join daikome.dk_trips t on t.shift_id = s.shift_id and t.seq::text = split_part(d.extra ->> 'dk_ref', ':', 3)
      where s.company_id = m.company_id and s.device_id = m.device_id and s.excluded is not true
        and s.started_at >= (m.work_date::timestamp at time zone 'Asia/Tokyo') and s.started_at < ((m.work_date + 1)::timestamp at time zone 'Asia/Tokyo')) end as seikyu_ato
  from daikome.dk_manual_days m;
alter view public.dk_manual_days set (security_invoker = true);

do $do$
begin
  if not exists (
    select 1 from pg_catalog.pg_class c cross join dk_te_mado_mae b
     where c.oid = 'public.dk_manual_days'::regclass and c.relacl::text is not distinct from b.acl
       and c.reloptions = array['security_invoker=true']
       and (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_attribute a
         where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)
         = b.retsu || ',denshi_at,seikyu_at,denshi_jun,seikyu_jun,denshi_ato,seikyu_ato'
  ) then
    raise exception 'dk_manual_days の 窓の 権限・列の 並びが 前と 違う';
  end if;
end;
$do$;
drop table pg_temp.dk_te_mado_mae;
