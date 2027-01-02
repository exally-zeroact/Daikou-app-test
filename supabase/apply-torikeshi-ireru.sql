-- ★2027-01-02★ daikome.dk_torikeshi_ireru の 今の 形は apply-seikyu-hi-kuchi.sql（B10 の ① を 当てた 倉庫に この 紙の この 関数を 流すと 前の 形に 戻る）
-- ============================================================
-- ★TORIKESHI 件2 EDGE 取り消した 乗車を 入れる 関数★ 2026-12-18
--   定め＝reports/daikome_torikeshi_v8_2edge.md §3（taiketsu 止め0）・件1（apply-torikeshi.sql）の 後に 当てる
--   daikome.dk_torikeshi_ireru(p_company, p_device, p_started, p_rows jsonb)
--   ・p_rows＝[{trip_start_ms, distance_m, fare_yen, customer_name, payment_type, torikeshi_at}]
--   ・★1つの 取引★：入れる と 事務所の 直しを 外す は 一緒に 通るか 一緒に 落ちる
--   ・入れるのは 1回だけ（on conflict do nothing）＝送り直しは 新しい 行 0＝2回目の 外しは 無い
--   ・新しく 入った 行が 在る 時だけ：
--       この 業務の dk_shift_edits の uriage_yen/uriage_at・trip_count_naoshi・actual_total_m_naoshi を 空に
--       新しい 行に 請求書払い（invoice）が 在れば seikyu_yen も 空に＝範囲は dk-fix-fare ⑥ と 同じ
--         （同じ 会社・同じ 端末・日本時間の 同じ 日・excluded で ない 回＋この 回／この 回が excluded なら 外さない）
--       何か 空に した 時だけ 新しい 行に jimusho_hazushi=true
--   ・返り＝この 業務の dk_torikeshi の 全部の 行（jsonb の 配列・trip_start_ms 順）
--   ・実行は service_role だけ（Edge dk-sync-jobs）。PostgREST は public の 関数しか 呼べない＝
--     public.dk_torikeshi_ireru は 同じ 引数で daikome の 関数を 呼ぶだけの 口（security invoker・service_role だけ）
--   打ち消し：drop function public.dk_torikeshi_ireru(...)・daikome.dk_torikeshi_ireru(...)（表 dk_torikeshi は 残す）
--     ★Edge を 戻すのは select count(*) from daikome.dk_torikeshi = 0 の 間だけ★（§9）
-- ============================================================
begin;

create or replace function daikome.dk_torikeshi_ireru(
  p_company uuid,
  p_device text,
  p_started timestamptz,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_new_ids bigint[];
  v_invoice boolean;
  v_shift uuid;
  v_ex boolean;
  v_hi timestamptz;
  v_ids uuid[];
  v_n integer;
  v_cleared integer := 0;
  v_out jsonb;
begin
  if p_company is null or coalesce(p_device, '') = '' or p_started is null then
    raise exception 'dk_torikeshi_ireru: missing key';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'dk_torikeshi_ireru: p_rows is not an array';
  end if;

  -- 1 入れる（1回だけ）。trip_start_ms が 数で ない 行は 入れない（Edge も 落としている）
  with ins as (
    insert into daikome.dk_torikeshi (
      company_id, device_id, shift_started_at, trip_start_ms,
      distance_m, fare_yen, customer_name, payment_type, torikeshi_at
    )
    select
      p_company,
      p_device,
      p_started,
      round((r ->> 'trip_start_ms')::numeric)::bigint,
      case when jsonb_typeof(r -> 'distance_m') = 'number'
        then round((r ->> 'distance_m')::numeric)::integer end,
      case when jsonb_typeof(r -> 'fare_yen') = 'number'
        then round((r ->> 'fare_yen')::numeric)::integer end,
      nullif(left(coalesce(r ->> 'customer_name', ''), 300), ''),
      case when r ->> 'payment_type' in ('invoice', 'denshi', 'cash') then r ->> 'payment_type' end,
      coalesce(
        case when jsonb_typeof(r -> 'torikeshi_at') = 'string'
          then (r ->> 'torikeshi_at')::timestamptz end,
        now()
      )
    from jsonb_array_elements(p_rows) as r
    where jsonb_typeof(r -> 'trip_start_ms') = 'number'
    on conflict (company_id, device_id, shift_started_at, trip_start_ms) do nothing
    returning id, payment_type
  )
  select array_agg(id), coalesce(bool_or(payment_type = 'invoice'), false)
    into v_new_ids, v_invoice
    from ins;

  if v_new_ids is not null and array_length(v_new_ids, 1) > 0 then
    select s.shift_id, s.excluded into v_shift, v_ex
      from daikome.dk_shifts s
     where s.company_id = p_company and s.device_id = p_device and s.started_at = p_started;

    -- 2 外す 行を 先に 掴む（事務所の 保存と 重ならない・順は shift_id）
    v_ids := case when v_shift is null then array[]::uuid[] else array[v_shift] end;
    if v_invoice and v_ex is not true then
      -- 日の 境＝dk-fix-fare ⑥（+9時間で 切る 日本時間 0時）
      v_hi := date_trunc('day', p_started at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
      select coalesce(array_agg(s.shift_id), array[]::uuid[]) into v_ids
        from daikome.dk_shifts s
       where s.company_id = p_company
         and s.device_id = p_device
         and s.started_at >= v_hi
         and s.started_at < v_hi + interval '1 day'
         and s.excluded is not true;
      if v_shift is not null and not (v_shift = any (v_ids)) then
        v_ids := v_ids || v_shift;
      end if;
    end if;
    perform 1 from daikome.dk_shift_edits e
      where e.shift_id = any (v_ids)
      order by e.shift_id
      for update;

    -- 3 この 業務の 事務所の 直し（売上・回数・実車距離）を 外す
    --   1本の update（直しの 履歴の 引き金が 1回で 済む）。uriage_at は uriage_yen を 外す 時だけ（dk-fix-fare ⑤ と 同じ）
    if v_shift is not null then
      update daikome.dk_shift_edits e
         set uriage_yen = null,
             uriage_at = case when e.uriage_yen is not null then null else e.uriage_at end,
             trip_count_naoshi = null,
             actual_total_m_naoshi = null
       where e.shift_id = v_shift
         and (e.uriage_yen is not null
              or e.trip_count_naoshi is not null
              or e.actual_total_m_naoshi is not null);
      get diagnostics v_n = row_count;
      v_cleared := v_cleared + v_n;
    end if;

    -- 4 請求書払いの 取消＝車×日の 入力の 請求書の 額を 外す（0＝請求書なし も）
    if v_invoice and v_ex is not true then
      update daikome.dk_shift_edits e
         set seikyu_yen = null
       where e.shift_id = any (v_ids) and e.seikyu_yen is not null;
      get diagnostics v_n = row_count;
      v_cleared := v_cleared + v_n;
    end if;

    -- 5 何か 外した 時だけ 新しい 行に 印（事務所の 灰色の 行の「事務所の直しを外しました」）
    if v_cleared > 0 then
      update daikome.dk_torikeshi t
         set jimusho_hazushi = true
       where t.id = any (v_new_ids);
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.trip_start_ms), '[]'::jsonb) into v_out
    from daikome.dk_torikeshi t
   where t.company_id = p_company and t.device_id = p_device and t.shift_started_at = p_started;
  return v_out;
end;
$fn$;

revoke all on function daikome.dk_torikeshi_ireru(uuid, text, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function daikome.dk_torikeshi_ireru(uuid, text, timestamptz, jsonb) to service_role;

-- PostgREST の 口（public）＝daikome の 関数を 呼ぶだけ
create or replace function public.dk_torikeshi_ireru(
  p_company uuid,
  p_device text,
  p_started timestamptz,
  p_rows jsonb
)
returns jsonb
language sql
security invoker
set search_path to ''
as $fn$
  select daikome.dk_torikeshi_ireru(p_company, p_device, p_started, p_rows);
$fn$;

revoke all on function public.dk_torikeshi_ireru(uuid, text, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.dk_torikeshi_ireru(uuid, text, timestamptz, jsonb) to service_role;

-- Edge（service_role）が 取消の 無い 送りで 読む 窓（件1 は authenticated だけ 名指し・既定の 権限に 頼らない）
grant select on public.dk_torikeshi_mado to service_role;

notify pgrst, 'reload schema';

commit;
