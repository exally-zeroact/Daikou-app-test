-- ★2027-01-02★ public.dk_shift_hazusu の 今の 形は apply-seikyu-hi-kuchi.sql（B10 の ① を 当てた 倉庫に この 紙の この 関数を 流すと 前の 形に 戻る）
-- ============================================================
-- ★K2 入力の「この回を外す／戻す」と、外した回に乗車が来たら自動で戻す★（2026-12-04）
--
--   頼み：11/27 運転手が夜を 1回目(18:58〜 0.25h 0円 0回)／2回目 に間違って分けた。
--         間違いの回を 入力から 外したい（消さない＝dk_shifts.excluded／note だけ）。
--   定め：memory daikome_k1k2_sadame_2026-12-04.md v5 の K2 定め 1〜6。
--
--   ① public.dk_shift_hazusu(p_shift_id, p_hazusu)
--      security definer・search_path ''・authenticated だけ。
--      auth.uid() が 所有者（dk_companies.owner_id）の 会社の 回だけ。
--      書くのは excluded と note だけ。同じ値なら 何もせず ok。
--      外す時の 断り（戻す時は 断らない）：
--        running   … ended_at が null（まだ 走っている）
--        has_trips … dk_trips が在る／回数・実車距離（直しが在れば 直し）が >0 か 不明／
--                     fare_total_yen が null か >0／請求書の 明細（dk_meisai_gyou）に 行
--        has_edits … edits の 売上・請求書・電子・回数/実車/総距離の直しが >0、
--                     か 実費（3列＋expenses の 足した物）>0。★0 は 断りに 使わない★
--        総距離（メーター）は 断りに 使わない（0円0回でも 現場へ 走る）。
--      ★2026-12-13 TEGYOU v5.1★ 手の行（窓 dk_meisai_gyou の te）は 同じ 車・同じ 日に 外していない 別の 回が 在る 時だけ
--        has_trips に 使わない（外すと そちらへ 結び直る）。has_edits は 手の行が 在る 時 seikyu_yen=0 も 数える。
--        ★窓の 後に 当て直す★（scripts/apply-te-gyou.mjs --k2 は 窓に te が 無いと 当てない）
--      ★2026-12-18 TORIKESHI v8 件1★ 取り消した 乗車の 跡（daikome.dk_torikeshi）が 在る 回も has_trips（跡を 残す＝全部 取消の 回も 外せない）。
--        ★apply-torikeshi.sql の 後に 当てる★（表が 無いと 中の 問いが 割れる）
--   ★2026-12-19 DENSHI1★ 打った 電子決済（dk_shift_edits.denshi_uchi_yen）が 在る 回も has_edits（0 も 外させない）。
--     ★apply-denshi-uchi.sql（列）の 後に 当てる★（列が 無いと v_e.denshi_uchi_yen が 割れる）
--   ② dk_shifts の before update 引き金 dk_hazushi_modosu
--      外した回（old.excluded）に 乗車（trip_count>0 か fare>0）が 来るか、
--      ended_at／elapsed_sec が 変わった（［続ける］の 上げ直し）ら 自動で 戻す。
--   ③ dk_trips の after insert 引き金 dk_hazushi_modosu_trip
--      明細だけ 先に 来る順でも 戻す。★中で 例外を 出さない★（転ぶと dk-sync-jobs が
--      受け取らないまま 残る）。where shift_id = new.shift_id and excluded に 絞る。
-- ============================================================

create or replace function public.dk_shift_hazusu(p_shift_id uuid, p_hazusu boolean)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_sh record;
  v_e record;
  v_soto boolean := false;
  v_kv record;
  v_n numeric;
  v_kazu numeric;
  v_jissha numeric;
  v_ji text := to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI');
  v_te boolean := false;  -- この 回に 結んだ 手の行（請求書アプリで 手で 足した 行）が 在る 2026-12-13 TEGYOU
  v_utsuru boolean := false;  -- 同じ 車・同じ 日に 外していない 別の 回が 在る（外すと 手の行は そちらへ 結び直る）
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_shift_id is null or p_hazusu is null then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  select c.company_id into v_co
    from daikome.dk_companies c
   where c.owner_id = v_uid;
  if v_co is null then
    return json_build_object('ok', false, 'reason', 'no_company');
  end if;

  select s.shift_id, s.excluded, s.ended_at, s.trip_count, s.actual_total_m, s.fare_total_yen,
         s.device_id, s.started_at
    into v_sh
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id
     and s.company_id = v_co
   for no key update;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  -- 同じ値なら 何もしない（2度押し・2タブ）
  if v_sh.excluded is not distinct from p_hazusu then
    return json_build_object('ok', true, 'changed', false);
  end if;

  if p_hazusu then
    if v_sh.ended_at is null then
      return json_build_object('ok', false, 'reason', 'running');
    end if;

    select e.* into v_e
      from daikome.dk_shift_edits e
     where e.shift_id = p_shift_id;

    -- ★手の行★ 2026-12-13 TEGYOU v5.1 K2：手の行は 移る 先（同じ 車・同じ 日の 外していない 別の 回）が 在る 時だけ 断りに 使わない
    v_te := exists (select 1 from public.dk_meisai_gyou g where g.shift_id = p_shift_id and g.te is true);
    v_utsuru := exists (
      select 1 from daikome.dk_shifts s
       where s.company_id = v_co
         and s.device_id = v_sh.device_id
         and s.shift_id <> p_shift_id
         and s.excluded is not true
         and s.started_at >= (((v_sh.started_at at time zone 'Asia/Tokyo')::date)::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((((v_sh.started_at at time zone 'Asia/Tokyo')::date) + 1)::timestamp at time zone 'Asia/Tokyo')
    );

    -- 回数・実車距離は 事務所の 直しが在れば 直し（UriageAgg.kazuOf と 同じ）
    v_kazu := coalesce(v_e.trip_count_naoshi, v_sh.trip_count);
    v_jissha := coalesce(v_e.actual_total_m_naoshi, v_sh.actual_total_m);

    if exists (select 1 from daikome.dk_trips t where t.shift_id = p_shift_id)
       or v_kazu is null or v_kazu > 0
       or v_jissha is null or v_jissha > 0
       or v_sh.fare_total_yen is null or v_sh.fare_total_yen > 0
       or exists (select 1 from public.dk_meisai_gyou g where g.shift_id = p_shift_id and g.te is not true)
       or (v_te and not v_utsuru)
       or exists (select 1 from daikome.dk_torikeshi x where x.company_id = v_co and x.device_id = v_sh.device_id and x.shift_started_at = v_sh.started_at)
    then
      return json_build_object('ok', false, 'reason', 'has_trips');
    end if;

    if v_e.shift_id is not null then
      if coalesce(v_e.expenses, '{}'::jsonb) <> '{}'::jsonb then
        if jsonb_typeof(v_e.expenses) <> 'object' then
          v_soto := true;  -- 読めない形＝在る 側に 倒す
        else
          for v_kv in select k, v from jsonb_each(v_e.expenses) as x(k, v) loop
            continue when v_kv.k in ('toll', 'bridge', 'other');
            if jsonb_typeof(v_kv.v) = 'null' then
              continue;
            elsif jsonb_typeof(v_kv.v) = 'number' then
              v_n := (v_kv.v #>> '{}')::numeric;
            elsif jsonb_typeof(v_kv.v) = 'string' and (v_kv.v #>> '{}') ~ '^\s*$' then
              continue;
            elsif jsonb_typeof(v_kv.v) = 'string' and (v_kv.v #>> '{}') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then
              v_n := trim(v_kv.v #>> '{}')::numeric;
            else
              v_soto := true;  -- 読めない値＝在る 側に 倒す
              exit;
            end if;
            if v_n > 0 then
              v_soto := true;
              exit;
            end if;
          end loop;
        end if;
      end if;

      if coalesce(v_e.uriage_yen, 0) > 0
         or coalesce(v_e.seikyu_yen, 0) > 0
         or (v_e.seikyu_yen = 0 and v_te)  -- 手の行を 0（請求書 なし）と 打った 印 2026-12-13 TEGYOU
         or coalesce(v_e.denshi_yen, 0) > 0
         or coalesce(v_e.trip_count_naoshi, 0) > 0
         or coalesce(v_e.actual_total_m_naoshi, 0) > 0
         or coalesce(v_e.total_distance_m_naoshi, 0) > 0
         or v_e.denshi_uchi_yen is not null  -- 打った 電子決済（0 も 外させない）2026-12-19 DENSHI1
         or coalesce(v_e.toll_yen, 0) > 0
         or coalesce(v_e.bridge_yen, 0) > 0
         or coalesce(v_e.other_yen, 0) > 0
         or v_soto
      then
        return json_build_object('ok', false, 'reason', 'has_edits');
      end if;
    end if;
  end if;

  update daikome.dk_shifts s
     set excluded = p_hazusu,
         note = coalesce(nullif(s.note, '') || ' / ', '') ||
                case when p_hazusu then '入力で外した ' else '入力で戻した ' end || v_ji
   where s.shift_id = p_shift_id;

  return json_build_object('ok', true, 'changed', true);
end;
$fn$;

revoke all on function public.dk_shift_hazusu(uuid, boolean) from public, anon;
grant execute on function public.dk_shift_hazusu(uuid, boolean) to authenticated;

-- ② 外した回に 乗車・上げ直しが 来たら 自動で 戻す（dk_shifts before update）
create or replace function daikome.dk_hazushi_modosu()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if old.excluded and new.excluded
     and (coalesce(new.trip_count, 0) > 0
          or coalesce(new.fare_total_yen, 0) > 0
          or new.ended_at is distinct from old.ended_at
          or new.elapsed_sec is distinct from old.elapsed_sec)
  then
    new.excluded := false;
    new.note := coalesce(nullif(new.note, '') || ' / ', '') ||
                '乗車が 来たので 自動で 戻した ' ||
                to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI');
  end if;
  return new;
end;
$fn$;

revoke all on function daikome.dk_hazushi_modosu() from public, anon, authenticated;

drop trigger if exists dk_hazushi_modosu on daikome.dk_shifts;
create trigger dk_hazushi_modosu before update on daikome.dk_shifts
  for each row execute function daikome.dk_hazushi_modosu();

-- ③ 明細が 先に 来ても 戻す（dk_trips after insert・例外を 外へ 出さない）
create or replace function daikome.dk_hazushi_modosu_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  begin
    update daikome.dk_shifts s
       set excluded = false,
           note = coalesce(nullif(s.note, '') || ' / ', '') ||
                  '乗車が 来たので 自動で 戻した ' ||
                  to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI')
     where s.shift_id = new.shift_id
       and s.excluded;
  exception when others then
    raise warning 'dk_hazushi_modosu_trip: % %', sqlstate, sqlerrm;
  end;
  return null;
end;
$fn$;

revoke all on function daikome.dk_hazushi_modosu_trip() from public, anon, authenticated;

drop trigger if exists dk_hazushi_modosu_trip on daikome.dk_trips;
create trigger dk_hazushi_modosu_trip after insert on daikome.dk_trips
  for each row execute function daikome.dk_hazushi_modosu_trip();
