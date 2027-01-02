-- ============================================================
-- 料金表の 段（距離で変わる料金）の 門 2027-01-02
--   段が 重なると その分を 二重に 請求する。画面が 古くても・service_role でも、ここで 断る（DKF01）。
--   正しい形＝先頭の「から」は 基本の距離・次からは 前の「まで」・「ずっと」（null）は 最後だけ。
--   js/fare-config-store.js の danKatachi と 同じ 事を 別の 字で 見る（試験が 同じ 例で 突き合わせる）。
--   当てる 道具＝node scripts/apply-fare-dan-mon.mjs（この 紙を 直に 当てない）
-- ============================================================
create or replace function daikome.dk_fare_dan_yoi(c jsonb) returns boolean
  language plpgsql immutable set search_path to ''
as $fn$
declare
  li jsonb := c->'tiers';
  kara jsonb := c->'base_distance_m';
  t jsonb;
  made jsonb;
  n int;
begin
  -- 段を 使わない（計算も 見ない）
  if jsonb_typeof(li) is distinct from 'array' then return true; end if;
  n := jsonb_array_length(li);
  if n = 0 or c->'tiersEnabled' = 'false'::jsonb then return true; end if;
  if jsonb_typeof(kara) is distinct from 'number' or kara < '0'::jsonb then return false; end if;
  for i in 0 .. n - 1 loop
    t := li->i;
    made := t->'to_m';
    if jsonb_typeof(t) is distinct from 'object'
      or t->'from_m' is distinct from kara
      or jsonb_typeof(t->'add_distance_m') is distinct from 'number'
      or t->'add_distance_m' <= '0'::jsonb
      or jsonb_typeof(t->'add_fare') is distinct from 'number'
      or t->'add_fare' < '0'::jsonb
    then return false; end if;
    if made is null or made = 'null'::jsonb then
      return i = n - 1;
    end if;
    if jsonb_typeof(made) is distinct from 'number' or made <= kara then return false; end if;
    kara := made;
  end loop;
  return true;
end
$fn$;

create or replace function daikome.dk_fare_dan_mon() returns trigger
  language plpgsql set search_path to ''
as $fn$
begin
  if daikome.dk_fare_dan_yoi(new.config) is not true then
    raise exception 'dk_fare_dan' using errcode = 'DKF01';
  end if;
  return new;
end
$fn$;

grant execute on function daikome.dk_fare_dan_yoi(jsonb) to authenticated, service_role;

drop trigger if exists dk_fare_dan_mon on daikome.dk_fare_config;
create trigger dk_fare_dan_mon before insert or update on daikome.dk_fare_config
  for each row execute function daikome.dk_fare_dan_mon();
