-- ============================================================
-- ★手入力の 電子決済・請求書と メーターの どちらが 後の 修正かを 倉庫が 覚える★ 2027-01-02 M1c-a → 請求書＝車×日に 1額（B1・B5・B7）
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_b1_v7.md・b5_v7・b7_v10・b12_v10（電子決済の 元＝sadame_m1c_a0_v4〜a2_v4）
--   事：gaku＝手の 額を 打った（手が 勝つ・0円も）／keshi＝請求書の 額を 消した／make＝打つ 前に 精算した 仕事を 後で 直した（手が 負ける）
--       nao＝打った 後に 精算した 仕事を 直した（額は 負けない・遅れて 着いた 古い 額を 断る 為だけ）／ochi＝分からない
--   線＝coalesce(精算の 時刻, 開始の 時刻)。v_toki＝最後の gaku の toki（無ければ infinity）。線 <= v_toki ＝打つ 前
--   ★額の 判じ・v_toki・maketa_yen は nao を 飛ばす★。窓の seikyu_ban だけ nao も 含む（書く 口の「見た 番号」）
--   鍵の 順（全部の 口で）＝乗車 → 勤務（id 順）→ 回の 直し（id 順）→ 明細 → 手の 行 → ★車日の 鍵（最後）★
--   ★当てる 順★ この ファイル → apply-seikyu-hi-kuchi.sql を ★1つの 取引★で（B10 の ①・道具＝scripts/apply-te-jun.mjs）
--     apply-te-gyou-musubu.sql は ★入れない・先に 当てない★（前の 画面が 手の 額と 手の 行を 二重に 足す）＝B10 の ④（apply-seikyu-hi-mado.sql）で
--   何度 流しても 同じ（④の 前まで）。戻す＝modosu-te-jun.sql
-- ============================================================

set local lock_timeout = '3s';
-- ④（窓の 古い 名が 式）の 後に 流すと 窓が 前の 形に 戻る＝止める。④ の 見分け＝門 dk_tebiki_mon が 在る（modosu-te-jun.sql と 同じ）
do $do$
begin
  if to_regprocedure('daikome.dk_tebiki_mon()') is not null then
    raise exception 'B10 の ④ の 後に この 紙は 流さない（窓が 前の 形に 戻る）';
  end if;
  -- ★手の行を 結ぶ 直し（apply-te-gyou-musubu.sql）だけが 先に 当たって いる★＝前の 画面が 手の 額と 手の 行を 二重に 足す（3,500 が 7,000）。見分け＝modosu-seikyu-hi-mado.sql と 同じ
  if exists (select 1 from pg_catalog.pg_proc p where p.oid = to_regprocedure('daikome.dk_te_gyou_shift(uuid,text,date)')
      and p.prosrc not like '%md.seikyu_yen%') then
    raise exception '先に 手の行を 結ぶ 直しを 戻す（modosu-te-gyou-musubu.sql）';
  end if;
end;
$do$;
-- 控えを 取ってから 引き金が 付く までの 間に 入った 乗車・手の 額が 抜けない ように、先に 書き込みを 止める（読むのは 止めない）
lock table daikome.dk_trips, daikome.dk_shifts, daikome.dk_shift_edits, daikou.meisai, daikome.dk_manual_days in share row exclusive mode;

create table if not exists daikome.dk_te_jun (
  ban bigint generated always as identity primary key,
  company_id uuid not null references daikome.dk_companies (company_id) on delete cascade,
  work_date date not null,
  device_id text not null,
  koumoku text not null check (koumoku in ('denshi', 'seikyu')),
  koto text not null check (koto in ('gaku', 'keshi', 'make', 'nao', 'ochi')),
  toki timestamptz not null default clock_timestamp(),
  maketa_yen integer, -- この make が 負かした 手の 額（0も）。負かして いない＝null
  moto uuid, -- 明細の 直しから なら その 明細の id
  tsugeta boolean not null default false -- 負かした 事を 人に 知らせた
);
create index if not exists dk_te_jun_idx on daikome.dk_te_jun (company_id, work_date, device_id, koumoku, ban desc);
create index if not exists dk_te_jun_shirase_idx on daikome.dk_te_jun (company_id, ban) where maketa_yen is not null and not tsugeta;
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
  ended_at timestamptz,
  payment_type text not null,
  fare_yen integer not null
);
create index if not exists dk_trips_mae_idx on daikome.dk_trips_mae (shift_id);
alter table daikome.dk_trips_mae enable row level security;
revoke all on daikome.dk_trips_mae from public, anon, authenticated, service_role;

-- 取消の 所（dk_torikeshi_ireru）で 控えを 見て 判じ済みの 印（B8）
alter table daikome.dk_torikeshi add column if not exists hanjita boolean not null default false;

-- ── 鍵と 読み ─────────────────────────────────────────────
-- 車日の 鍵（一番 最後に 取る）
create or replace function daikome.dk_te_kagi(p_company uuid, p_date date, p_device text)
returns void language sql security definer set search_path = '' as $fn$
  select pg_advisory_xact_lock(hashtextextended('dk_te/' || p_company || '/' || p_date || '/' || p_device, 0));
$fn$;

-- 手の 行（在れば）→ 車日の 鍵
create or replace function daikome.dk_te_gyou_kagi(p_company uuid, p_date date, p_device text)
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  perform 1 from daikome.dk_manual_days m
    where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device for no key update;
  perform daikome.dk_te_kagi(p_company, p_date, p_device);
end;
$fn$;

-- 最後に 手の 額を 打った 時刻（v_toki の 元）。★鍵の 後の 別の 文で 呼ぶ★
create or replace function daikome.dk_te_gaku_toki(p_company uuid, p_date date, p_device text, p_koumoku text)
returns timestamptz language sql stable security definer set search_path = '' as $fn$
  select j.toki from daikome.dk_te_jun j
   where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device
     and j.koumoku = p_koumoku and j.koto = 'gaku'
   order by j.ban desc limit 1;
$fn$;

-- 最後の 事（nao を 飛ばす）
create or replace function daikome.dk_te_saigo(p_company uuid, p_date date, p_device text, p_koumoku text)
returns text language sql stable security definer set search_path = '' as $fn$
  select j.koto from daikome.dk_te_jun j
   where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device
     and j.koumoku = p_koumoku and j.koto <> 'nao'
   order by j.ban desc limit 1;
$fn$;

-- その 車日に 外していない 勤務が 在るか
create or replace function daikome.dk_te_kinmu(p_company uuid, p_date date, p_device text)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select exists (select 1 from daikome.dk_shifts s
    where s.company_id = p_company and s.device_id = p_device and s.excluded is not true
      and s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
      and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo'));
$fn$;

-- ── 事を 足す ─────────────────────────────────────────────
create or replace function daikome.dk_te_gaku(p_company uuid, p_date date, p_device text, p_koumoku text, p_koto text)
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  perform daikome.dk_te_kagi(p_company, p_date, p_device);
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
  values (p_company, p_date, p_device, p_koumoku, p_koto);
end;
$fn$;

-- make：外していない 勤務が 在る 車日だけ
--   請求書＝額・最後の 事が 何でも 必ず 新しい 1行（遅れて 着いた 古い 額に 勝つ）。maketa_yen＝直前（ochi・nao を 飛ばす）が gaku の 時だけ その 額
--   電子決済＝今まで 通り（手の 額が 0でない・最後が make で ない 時だけ）
create or replace function daikome.dk_te_make(p_company uuid, p_date date, p_device text, p_koumoku text[], p_moto uuid default null)
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_den numeric;
  v_sei integer;
  v_mae text;
  k text;
begin
  if not daikome.dk_te_kinmu(p_company, p_date, p_device) then
    return;
  end if;
  perform daikome.dk_te_gyou_kagi(p_company, p_date, p_device);
  select m.denshi_yen, m.seikyu_yen into v_den, v_sei
    from daikome.dk_manual_days m
   where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device;
  foreach k in array p_koumoku loop
    if k = 'seikyu' then
      select j.koto into v_mae from daikome.dk_te_jun j
       where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device
         and j.koumoku = k and j.koto not in ('ochi', 'nao')
       order by j.ban desc limit 1;
      insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto, maketa_yen, moto)
      values (p_company, p_date, p_device, k, 'make', case when v_mae = 'gaku' then v_sei end, p_moto);
    elsif coalesce(v_den, 0) <> 0 and daikome.dk_te_saigo(p_company, p_date, p_device, k) is distinct from 'make' then
      insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
      values (p_company, p_date, p_device, k, 'make');
    end if;
  end loop;
end;
$fn$;

-- nao：打った 後に 精算した 仕事の 直し（額は 負かさない）
create or replace function daikome.dk_te_nao(p_company uuid, p_date date, p_device text, p_koumoku text[])
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  if not daikome.dk_te_kinmu(p_company, p_date, p_device) then
    return;
  end if;
  perform daikome.dk_te_gyou_kagi(p_company, p_date, p_device);
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
  select p_company, p_date, p_device, k, 'nao' from unnest(p_koumoku) k;
end;
$fn$;

-- 印の 関数が 転んだ 時の ochi（短く 別に 持つ＝make が 壊れても 動く）。請求書は 0円の 手の 額も 分からなく なる＝書く
create or replace function daikome.dk_te_ochi(p_company uuid, p_date date, p_device text, p_koumoku text[])
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  perform 1 from daikome.dk_manual_days m
    where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device for no key update;
  perform pg_advisory_xact_lock(hashtextextended('dk_te/' || p_company || '/' || p_date || '/' || p_device, 0));
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
  select m.company_id, m.work_date, m.device_id, k, 'ochi'
    from daikome.dk_manual_days m cross join unnest(p_koumoku) k
   where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device
     and case k when 'denshi' then coalesce(m.denshi_yen, 0) <> 0 else m.seikyu_yen is not null end
     and exists (select 1 from daikome.dk_shifts s
       where s.company_id = p_company and s.device_id = p_device and s.excluded is not true
         and s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo'))
     and (select j.koto from daikome.dk_te_jun j
           where j.company_id = p_company and j.work_date = p_date and j.device_id = p_device and j.koumoku = k and j.koto <> 'nao'
           order by j.ban desc limit 1) is distinct from 'make';
end;
$fn$;

-- 手の 行：電子決済＝額が 変われば gaku（今まで 通り）。請求書＝0以外は gaku・0と 空は keshi・行を 消した 時も keshi
--   請求書の 事は 印 dk.seikyu_hi が 在る 時（書く 口の 関数の 中）は 書かない＝関数が 自分で 1つ 書く
create or replace function daikome.dk_te_jun_manual()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  v_shirushi boolean := coalesce(current_setting('dk.seikyu_hi', true), '') = '1';
  v_onaji boolean := false; -- 前と 同じ 車日の 行の 直し
  v_mae numeric := 0;
  v_sei integer;
  v_koto text;
begin
  if tg_op = 'UPDATE' then
    v_onaji := old.company_id = new.company_id and old.work_date = new.work_date and old.device_id = new.device_id;
  end if;
  if tg_op <> 'INSERT' and not v_onaji and not v_shirushi
     and exists (select 1 from daikome.dk_companies c where c.company_id = old.company_id) then
    perform daikome.dk_te_gaku(old.company_id, old.work_date, old.device_id, 'seikyu', 'keshi');
  end if;
  if tg_op = 'DELETE' then
    return null;
  end if;
  if v_onaji then
    v_mae := coalesce(old.denshi_yen, 0);
    v_sei := old.seikyu_yen;
  end if;
  if v_mae is distinct from coalesce(new.denshi_yen, 0)::numeric then
    begin
      perform daikome.dk_te_gaku(new.company_id, new.work_date, new.device_id, 'denshi', 'gaku');
    exception when deadlock_detected then raise;
    when others then
      insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
      values (new.company_id, new.work_date, new.device_id, 'denshi', 'ochi');
    end;
  end if;
  -- 空と 0 の 間＝0円（打った 0）を 空に した 時だけ 事に する（空 → 0 は どちらも メーター＝変わって いない）
  if (coalesce(v_sei, 0) <> coalesce(new.seikyu_yen, 0) or (v_sei is not null and new.seikyu_yen is null)) and not v_shirushi then
    v_koto := case when coalesce(new.seikyu_yen, 0) = 0 then 'keshi' else 'gaku' end;
    begin
      perform daikome.dk_te_gaku(new.company_id, new.work_date, new.device_id, 'seikyu', v_koto);
    exception when deadlock_detected then raise;
    when others then
      insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
      values (new.company_id, new.work_date, new.device_id, 'seikyu', 'ochi');
    end;
  end if;
  return null;
end;
$fn$;

-- ── 乗車・回の 欄 ─────────────────────────────────────────
-- 控えと 今の 乗車を 比べる（p_zero＝乗車 0件の 送り）
--   控えの 組（開始・その 項目の 額〔払い方が 違えば 0〕）が 今の 乗車に 無く、前の 額か 同じ 開始の 今の 額が 0より 大きい 時だけ 直し
--   線 <= v_toki → make／後 → nao。控えに 無い 乗車＝届いた だけ。控えで 精算前・今は 精算済み＝比べない（走行中に 打った）
--   消えた 乗車で dk_torikeshi の hanjita＝取消の 所で 判じ済み＝数えない
create or replace function daikome.dk_te_trips_kurabe(p_shift uuid, p_zero boolean)
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  s record;
  v_date date;
  v_toki timestamptz;
  v_mae boolean;
  v_ato boolean;
  v_make text[] := '{}';
  v_nao text[] := '{}';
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
    perform daikome.dk_te_gyou_kagi(s.company_id, v_date, s.device_id);
    foreach k in array array['denshi', 'seikyu'] loop
      v_pay := case k when 'denshi' then 'denshi' else 'invoice' end;
      v_toki := coalesce(daikome.dk_te_gaku_toki(s.company_id, v_date, s.device_id, k), 'infinity'::timestamptz);
      with ima as (
        select t.started_at, t.ended_at, case when t.payment_type = v_pay then t.fare_yen else 0 end as yen
          from daikome.dk_trips t where t.shift_id = p_shift and not p_zero
      ), mae as (
        select a.started_at, a.fare_yen, case when a.payment_type = v_pay then a.fare_yen else 0 end as yen,
            coalesce(a.ended_at, a.started_at) as sen
          from daikome.dk_trips_mae a
         where a.shift_id = p_shift
           and not (a.ended_at is null
             and exists (select 1 from ima i where i.started_at is not distinct from a.started_at and i.ended_at is not null))
      ), ban as (
        select m.*, row_number() over (partition by m.started_at, m.yen order by m.sen nulls first, m.fare_yen) as n,
            count(*) over (partition by m.started_at) as kai
          from mae m
      ), nai as (
        select b.started_at, b.yen, b.sen, x.id as torikeshi,
            row_number() over (partition by b.started_at order by (b.fare_yen = x.fare_yen) desc nulls last, b.sen nulls first, b.fare_yen) as j
          from ban b
          left join daikome.dk_torikeshi x
            on x.company_id = s.company_id and x.device_id = s.device_id and x.shift_started_at = s.started_at and x.hanjita
           and x.trip_start_ms = round(extract(epoch from b.started_at) * 1000)::bigint
           and (select count(*) from ima i where i.started_at is not distinct from b.started_at) < b.kai
         where b.n > (select count(*) from ima i where i.started_at is not distinct from b.started_at and i.yen = b.yen)
      )
      select coalesce(bool_or(z.sen is null or z.sen <= v_toki), false), coalesce(bool_or(z.sen > v_toki), false)
        into v_mae, v_ato
        from nai z
       where not (z.torikeshi is not null and z.j = 1)
         and (z.yen > 0 or exists (select 1 from ima i where i.started_at is not distinct from z.started_at and i.yen > 0));
      if v_mae then
        v_make := v_make || k;
      elsif v_ato then
        v_nao := v_nao || k;
      end if;
    end loop;
    if v_make <> '{}' then
      perform daikome.dk_te_make(s.company_id, v_date, s.device_id, v_make);
    end if;
    if v_nao <> '{}' then
      perform daikome.dk_te_nao(s.company_id, v_date, s.device_id, v_nao);
    end if;
  end if;
  delete from daikome.dk_trips_mae a where a.shift_id = p_shift;
  if not p_zero then
    insert into daikome.dk_trips_mae (shift_id, started_at, ended_at, payment_type, fare_yen)
    select t.shift_id, t.started_at, t.ended_at, t.payment_type, t.fare_yen from daikome.dk_trips t where t.shift_id = p_shift;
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
  v_ids uuid[];
begin
  select array_agg(distinct a.shift_id order by a.shift_id) into v_ids from ato a;
  -- 回が 2つ 以上の 文＝勤務（id 順）と 手の 行を 先に 全部 取る（車日の 鍵は 最後）
  if cardinality(v_ids) > 1 then
    perform 1 from daikome.dk_shifts s where s.shift_id = any (v_ids) order by s.shift_id for no key update;
    perform 1 from daikome.dk_manual_days m
      where exists (select 1 from daikome.dk_shifts s where s.shift_id = any (v_ids) and s.company_id = m.company_id
        and s.device_id = m.device_id and (s.started_at at time zone 'Asia/Tokyo')::date = m.work_date)
      order by m.company_id, m.work_date, m.device_id for no key update;
  end if;
  foreach v_id in array coalesce(v_ids, '{}') loop
    begin
      perform daikome.dk_te_trips_kurabe(v_id, false);
    exception when deadlock_detected then raise;
    when others then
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
  exception when deadlock_detected then raise;
  when others then
    perform daikome.dk_te_ochi_shift(new.shift_id, array['denshi', 'seikyu']);
  end;
  return null;
end;
$fn$;

-- 回の 欄（請求書の 古い 額は B10 の ⑤ の 後は 入らない＝それまでの 前の 画面の 為に 残す）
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
  exception when deadlock_detected then raise;
  when others then
    perform daikome.dk_te_ochi_shift(new.shift_id, v_k);
  end;
  return null;
end;
$fn$;

-- ── 明細 ──────────────────────────────────────────────────
-- 1行が どの 車日に いくら 効くか（効かない 行＝0行）。sen＝その 乗車の 線（null＝古い 物＝打つ 前：乗車が 無い 明細・手で 足した 行）
create or replace function daikome.dk_te_kikime(p_user uuid, p_date date, p_dest text, p_amount integer, p_extra jsonb, p_del timestamptz)
returns table (company_id uuid, work_date date, device_id text, yen integer, sen timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_ref text := p_extra ->> 'dk_ref';
  v_t0 timestamptz;
  v_sen timestamptz;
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
    select coalesce(t.ended_at, t.started_at) into v_sen
      from daikome.dk_trips t where t.shift_id = s.shift_id and t.seq = split_part(v_ref, ':', 3)::integer;
    return query select s.company_id, s.hi, s.device_id, p_amount, v_sen;
  elsif coalesce(p_extra ->> 'dk_source', '') = '' and coalesce(v_ref, '') = ''
    and btrim(coalesce(p_extra ->> 'dk_car', '')) <> '' and not daikome.dk_chusha(p_dest, p_extra) then
    return query
      select x.company_id, p_date, x.device_id, p_amount, null::timestamptz
        from daikome.dk_shifts x
       where x.shift_id = daikome.dk_te_gyou_shift(p_user, p_extra ->> 'dk_car', p_date);
  end if;
end;
$fn$;

-- 前と 後で 効く 額が 違う 車日：線 <= v_toki → make（moto＝この 明細）／後 → nao
create or replace function daikome.dk_te_meisai_kurabe(p_mae daikou.meisai, p_ato daikou.meisai)
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_sa jsonb;
  v_toki timestamptz;
  r record;
begin
  select jsonb_agg(jsonb_build_object('c', z.company_id, 'd', z.work_date, 'v', z.device_id, 's', z.sen)
      order by z.company_id, z.work_date, z.device_id) into v_sa
    from (
      select y.company_id, y.work_date, y.device_id, y.sen
        from (
          select a.company_id, a.work_date, a.device_id, -a.yen as yen, a.sen
            from daikome.dk_te_kikime(p_mae.user_id, p_mae.date, p_mae.destination, p_mae.amount, p_mae.extra, p_mae.deleted_at) a
          union all
          select b.company_id, b.work_date, b.device_id, b.yen, b.sen
            from daikome.dk_te_kikime(p_ato.user_id, p_ato.date, p_ato.destination, p_ato.amount, p_ato.extra, p_ato.deleted_at) b
        ) y
       group by 1, 2, 3, 4 having sum(y.yen) <> 0
    ) z;
  if v_sa is null then
    return;
  end if;
  -- 手の 行を 全部 → 車日の 鍵を 全部（会社・日・端末の 順）
  perform 1 from daikome.dk_manual_days m
    where (m.company_id, m.work_date, m.device_id) in (select x.c, x.d, x.v from jsonb_to_recordset(v_sa) x(c uuid, d date, v text))
    order by m.company_id, m.work_date, m.device_id for no key update;
  for r in select distinct x.c, x.d, x.v from jsonb_to_recordset(v_sa) x(c uuid, d date, v text) order by 1, 2, 3 loop
    perform daikome.dk_te_kagi(r.c, r.d, r.v);
  end loop;
  for r in select x.c, x.d, x.v, array_agg(x.s) as sen from jsonb_to_recordset(v_sa) x(c uuid, d date, v text, s timestamptz)
    group by 1, 2, 3 order by 1, 2, 3
  loop
    v_toki := coalesce(daikome.dk_te_gaku_toki(r.c, r.d, r.v, 'seikyu'), 'infinity'::timestamptz);
    if exists (select 1 from unnest(r.sen) x where x is null or x <= v_toki) then
      perform daikome.dk_te_make(r.c, r.d, r.v, array['seikyu'], coalesce(p_ato.id, p_mae.id));
    else
      perform daikome.dk_te_nao(r.c, r.d, r.v, array['seikyu']);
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
   where m.work_date = p_gyou.date and m.seikyu_yen is not null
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
  exception when deadlock_detected then raise;
  when others then
    perform daikome.dk_te_ochi_meisai(v_mae);
    perform daikome.dk_te_ochi_meisai(v_ato);
  end;
  return null;
end;
$fn$;

revoke all on function daikome.dk_te_kagi(uuid, date, text), daikome.dk_te_gyou_kagi(uuid, date, text),
  daikome.dk_te_gaku_toki(uuid, date, text, text), daikome.dk_te_saigo(uuid, date, text, text), daikome.dk_te_kinmu(uuid, date, text),
  daikome.dk_te_gaku(uuid, date, text, text, text), daikome.dk_te_make(uuid, date, text, text[], uuid),
  daikome.dk_te_nao(uuid, date, text, text[]), daikome.dk_te_ochi(uuid, date, text, text[]), daikome.dk_te_jun_manual(),
  daikome.dk_te_trips_kurabe(uuid, boolean), daikome.dk_te_ochi_shift(uuid, text[]), daikome.dk_te_jun_trips(),
  daikome.dk_te_jun_shifts(), daikome.dk_te_jun_edits(), daikome.dk_te_kikime(uuid, date, text, integer, jsonb, timestamptz),
  daikome.dk_te_meisai_kurabe(daikou.meisai, daikou.meisai), daikome.dk_te_ochi_meisai(daikou.meisai), daikome.dk_te_jun_meisai()
  from public, anon, authenticated, service_role;

-- ── 当てる 時の 1回（控え→初めの gaku→初めの make）──────────
--   0円・空の 手の 額には 何も 書かない。初めの make は maketa_yen＝null＝知らせを 出さない
delete from daikome.dk_trips_mae;
insert into daikome.dk_trips_mae (shift_id, started_at, ended_at, payment_type, fare_yen)
select t.shift_id, t.started_at, t.ended_at, t.payment_type, t.fare_yen from daikome.dk_trips t;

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
create trigger dk_te_jun_manual after insert or update or delete on daikome.dk_manual_days for each row execute function daikome.dk_te_jun_manual();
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

-- ── 窓（末に 8列 足す）────────────────────────────────────
--   ato＝打った 後（線 > v_toki）の 乗車の 額の 和。null は「回数が 在るのに 乗車が 0行」だけ（送り直しの 途中）。請求書＝その 乗車に 結ぶ 明細の 和
--   seikyu_ban＝請求書の 最後の 番号（★nao も 含む★）。seikyu_hi_yen＝本体の 額 そのまま（古い 名 seikyu_yen は ④ で 式に 替わる）
--   ★create or replace view には 毎回 with (security_invoker=true)★（書かないと 消えて 他社の 行が 見える）
drop table if exists pg_temp.dk_te_mado_mae;
create temp table dk_te_mado_mae as
  select c.relacl::text as acl, (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_attribute a
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      and a.attname not in ('denshi_at', 'seikyu_at', 'denshi_jun', 'seikyu_jun', 'denshi_ato', 'seikyu_ato', 'seikyu_ban', 'seikyu_hi_yen')) as retsu
    from pg_catalog.pg_class c where c.oid = 'public.dk_manual_days'::regclass;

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

do $do$
begin
  if not exists (
    select 1 from pg_catalog.pg_class c cross join dk_te_mado_mae b
     where c.oid = 'public.dk_manual_days'::regclass and c.relacl::text is not distinct from b.acl
       and c.reloptions = array['security_invoker=true']
       and (select string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_attribute a
         where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)
         = b.retsu || ',denshi_at,seikyu_at,denshi_jun,seikyu_jun,denshi_ato,seikyu_ato,seikyu_ban,seikyu_hi_yen'
  ) then
    raise exception 'dk_manual_days の 窓の 権限・列の 並びが 前と 違う';
  end if;
end;
$do$;
drop table pg_temp.dk_te_mado_mae;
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
