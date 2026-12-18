-- ============================================================
-- ★DENSHI1a メーターの 電子決済が 変わったら 打った 額を 空に 戻す 引き金と、印を 消す 口★ 2026-12-19
--   定め＝reports/daikome_denshi1a_v6.md §2・§3
--   ★当て方★ node scripts/apply-denshi-uchi.mjs --ateru（この ファイルからは 関数の 塊だけ 切り出す。
--     呼べる 人と 引き金は 道具が 決まった 字で 書く＝下の 末尾と 同じ 字・試験が 縛る）
--   ★apply-denshi-uchi.sql（列）の 後に 当てる★（関数は 列を 名指しで 書く）
--
--   ① daikome.dk_denshi_uchi_kara()＝dk_shifts の after insert or update of denshi_meter_yen（行ごと）
--      update の old=new（coalesce 0）・insert の 0／null は 何も しない。
--      他は 変わった 回 自身も 含め、同じ 会社・端末・日本時間の 日の 回（★excluded も 含め 全部★）の
--      dk_shift_edits を 1本の update で denshi_uchi_kieta=denshi_uchi_yen, denshi_uchi_yen=null
--      （請求書だけの 変化では 空に しない＝引き金は denshi_meter_yen だけ）。
--      中は begin…exception。転んだら 同じ 回に denshi_uchi_ochi_at=now()（それも 転べば warning）。
--      通ったら ochi_at が 在る 時だけ null に。★業務の 保存（dk-sync-jobs）は 落とさない★。
--      lock_timeout を 関数に 付ける（長く 待って 業務の 保存を 止めない）。
--   ② public.dk_denshi_uchi_mita(p_shift_id uuid)＝印を 消す 口（authenticated だけ）
--      auth.uid() が 所有者（dk_companies.owner_id）の 会社の 回だけ（K2 dk_shift_hazusu と 同じ 判じ）。
--      その 車日の ★全部の 回（excluded も）★の dk_shifts.denshi_uchi_ochi_at と
--      dk_shift_edits.denshi_uchi_kieta を null。ochi_at が 在った 時は 保存した 回 以外の
--      denshi_uchi_yen も null（転んだ 空に するを 仕上げる）。
-- ============================================================

create or replace function daikome.dk_denshi_uchi_kara()
returns trigger
language plpgsql
security definer
set search_path = ''
set lock_timeout = '3s'
as $fn$
declare
  v_hi date;
begin
  if tg_op = 'UPDATE' then
    if coalesce(old.denshi_meter_yen, 0) = coalesce(new.denshi_meter_yen, 0) then
      return null;
    end if;
  elsif coalesce(new.denshi_meter_yen, 0) = 0 then
    return null;
  end if;

  v_hi := (new.started_at at time zone 'Asia/Tokyo')::date;
  begin
    update daikome.dk_shift_edits e
       set denshi_uchi_kieta = e.denshi_uchi_yen,
           denshi_uchi_yen = null
      from daikome.dk_shifts s
     where s.shift_id = e.shift_id
       and s.company_id = new.company_id
       and s.device_id = new.device_id
       and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
       and e.denshi_uchi_yen is not null;
    if new.denshi_uchi_ochi_at is not null then
      update daikome.dk_shifts
         set denshi_uchi_ochi_at = null
       where shift_id = new.shift_id;
    end if;
  exception when others then
    begin
      update daikome.dk_shifts
         set denshi_uchi_ochi_at = now()
       where shift_id = new.shift_id;
    exception when others then
      raise warning 'dk_denshi_uchi_kara: %', sqlstate;
    end;
  end;
  return null;
end;
$fn$;

create or replace function public.dk_denshi_uchi_mita(p_shift_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_sh record;
  v_hi date;
  v_ochi boolean := false;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_shift_id is null then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  select c.company_id into v_co
    from daikome.dk_companies c
   where c.owner_id = v_uid;
  if v_co is null then
    return json_build_object('ok', false, 'reason', 'no_company');
  end if;

  select s.shift_id, s.device_id, s.started_at
    into v_sh
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id
     and s.company_id = v_co;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  v_hi := (v_sh.started_at at time zone 'Asia/Tokyo')::date;

  -- その 車日の 回（外した 回も 含め 全部）に 空に 戻せなかった 印が 在るか
  v_ochi := exists (
    select 1 from daikome.dk_shifts s
     where s.company_id = v_co
       and s.device_id = v_sh.device_id
       and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
       and s.denshi_uchi_ochi_at is not null
  );

  update daikome.dk_shift_edits e
     set denshi_uchi_kieta = null,
         denshi_uchi_yen = case when v_ochi and e.shift_id <> p_shift_id then null else e.denshi_uchi_yen end
    from daikome.dk_shifts s
   where s.shift_id = e.shift_id
     and s.company_id = v_co
     and s.device_id = v_sh.device_id
     and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
     and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
     and (e.denshi_uchi_kieta is not null
          or (v_ochi and e.shift_id <> p_shift_id and e.denshi_uchi_yen is not null));

  if v_ochi then
    update daikome.dk_shifts s
       set denshi_uchi_ochi_at = null
     where s.company_id = v_co
       and s.device_id = v_sh.device_id
       and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
       and s.denshi_uchi_ochi_at is not null;
  end if;

  return json_build_object('ok', true, 'ochi', v_ochi);
end;
$fn$;

-- ★呼べる 人と 引き金（道具 scripts/apply-denshi-uchi.mjs が 同じ 字を 書く）★
revoke all on function daikome.dk_denshi_uchi_kara() from public, anon, authenticated;
revoke all on function public.dk_denshi_uchi_mita(uuid) from public, anon;
grant execute on function public.dk_denshi_uchi_mita(uuid) to authenticated;
drop trigger if exists dk_denshi_uchi_kara on daikome.dk_shifts;
create trigger dk_denshi_uchi_kara after insert or update of denshi_meter_yen on daikome.dk_shifts for each row execute function daikome.dk_denshi_uchi_kara();
