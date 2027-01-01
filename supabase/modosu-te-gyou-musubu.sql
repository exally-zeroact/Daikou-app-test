-- ============================================================
-- ★M1 3b を 戻す★ 2027-01-02（dk_te_gyou_shift を v5.2＝手入力の 請求書が 在れば 結ばない に 戻す）
--   ★戻す 順は 逆★ この ファイル → 画面 → 門（modosu-tebiki-mon.sql）
--   当て方：node scripts/apply-tebiki-mon.mjs --musubu-modosu --ateru
-- ============================================================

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

  -- v5.2（12-13 本番前の 数え直し）：その 車の その 日に 手で 入れた 日（dk_manual_days）の 請求書の 額が 在れば 結ばない
  --   集計（shukei 1876）は 手で 入れた 日の 額を 車の メーターに 足す＝結ぶと 同じ 額が 二重。
  --   条件は 集計と 同じ（0 と 空は 打っていない）。結ばない 手の行は 今まで 通り 日の 合計にだけ 入る。
  if exists (
    select 1
      from daikome.dk_manual_days md
     where md.company_id = v_co::uuid
       and md.device_id = v_dev
       and md.work_date = p_date
       and coalesce(md.seikyu_yen, 0) <> 0
  ) then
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

-- ★呼べる 人★（道具が 同じ 字を 書く）
revoke all on function daikome.dk_te_gyou_shift(uuid, text, date) from public, anon;
grant execute on function daikome.dk_te_gyou_shift(uuid, text, date) to authenticated;
