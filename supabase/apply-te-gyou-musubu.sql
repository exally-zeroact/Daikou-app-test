-- ============================================================
-- ★M1 3b 手で 足した 請求書の 行（手の行）を、手入力の 日が 在る 車にも 結ぶ★ 2027-01-02
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_m1_v4.md 決め 3b
--   dk_te_gyou_shift から「手入力の 請求書が 在れば 結ばない」（v5.2）を 外した だけ。関数は apply-te-gyou.sql と 同じ 字（試験が 縛る）
--   訳：集計（js/kane-hi.js）は メーターの 勤務が 在る 車×日の 手入力の 額を 数えない。結ばないと その 手の行が どこにも 入らず 消える。
--   この 関数は 外していない 勤務の 在る 車しか 返さない＝手入力を 数えない 日と 同じ 条件。
--   ★当てる 順★ 門（apply-tebiki-mon.sql）→ 画面 → ★この ファイル★（先に すると 古い 画面が 二重に 足す）
--   当て方：node scripts/apply-tebiki-mon.mjs --musubu --ateru ／ 戻す＝supabase/modosu-te-gyou-musubu.sql（--musubu-modosu）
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
