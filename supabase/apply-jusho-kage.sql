-- ============================================================
-- ★住所の 裏の 比べの 数を 受ける 倉庫（表 2つ・関数 3つ・定時 1本）★ 2026-12-25 K1a・K1d
--   定め＝reports/daikome_shadow_k1a_kura_v3_2026-12-25.md・期限の 消し＝daikome_shadow_k1d_jidou_kesu_v2_2026-12-25.md
--   当てる 道具＝scripts/apply-jusho-kage.mjs だけ（1つの 取引・読み戻し付き）。何度 当てても 同じ・行は 消えない
--   ★会社・人・車・住所・位置・IP の 欄は 作らない★（端末の 番号は 公開ごとに 作り直す 乱数）
--   字を 変えたら 道具の SQL_SHA256 も 直す
-- ============================================================
create table if not exists daikome.dk_jusho_kage_kou (
  set text not null,
  at text not null,
  run text not null,
  afure integer not null default 0,
  tsukuri timestamptz not null default now(),
  primary key (set, at)
);
create table if not exists daikome.dk_jusho_kage (
  set text not null,
  at text not null,
  run text not null,
  dev text not null,
  msg text not null,
  why text not null default '',
  os text not null,
  n integer,
  throw integer,
  diff integer,
  town integer,
  hajime timestamptz not null default now(),
  saigo timestamptz not null default now(),
  primary key (set, at, run, dev, msg, why),
  foreign key (set, at) references daikome.dk_jusho_kage_kou (set, at) on delete cascade
);
alter table daikome.dk_jusho_kage_kou enable row level security;
alter table daikome.dk_jusho_kage enable row level security;
revoke all on daikome.dk_jusho_kage_kou, daikome.dk_jusho_kage from public, anon, authenticated, service_role;
grant select, insert, update, delete on daikome.dk_jusho_kage_kou, daikome.dk_jusho_kage to service_role;

-- 入れたら true・入れなければ false（外から 表は 読めない・直に 書けない）
create or replace function public.dk_jusho_kage_ireru(
  p_set text, p_at text, p_run text, p_dev text, p_os text, p_msg text, p_why text,
  p_n integer, p_throw integer, p_diff integer, p_town integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
set lock_timeout = '300ms'
as $fn$
declare
  yoi boolean;
begin
  -- ★null は 比べが null に なる＝coalesce で false に 倒す★
  yoi := coalesce(
    p_set ~ '^[0-9a-f]{16}$' and p_dev ~ '^[0-9a-f]{16}$' and p_run ~ '^[0-9a-f]{64}$'
    and p_at is not null and p_os in ('ios', 'android', 'other') and p_why is not null
    and case p_msg
      when 'start' then p_why = '' and num_nonnulls(p_n, p_throw, p_diff, p_town) = 0
      when 'why' then p_why ~ '^[a-z0-9-]{1,24}$' and num_nonnulls(p_n, p_throw, p_diff, p_town) = 0
      when 'sum' then p_why = '' and p_n between 1 and 1000000
        and p_throw between 0 and p_n and p_diff between 0 and p_n and p_town between 0 and p_n
      else false end, false);
  if not yoi then
    return false;
  end if;
  -- この 公開の 行を 鍵で 取る＝同時に 来ても 上限と 数が 狂わない
  perform 1 from daikome.dk_jusho_kage_kou k where k.set = p_set and k.at = p_at for update;
  if not found then
    return false;
  end if;
  update daikome.dk_jusho_kage g
     set n = greatest(g.n, p_n), throw = greatest(g.throw, p_throw),
         diff = greatest(g.diff, p_diff), town = greatest(g.town, p_town), saigo = now()
   where g.set = p_set and g.at = p_at and g.run = p_run and g.dev = p_dev
     and g.msg = p_msg and g.why = p_why;
  if found then
    return true;
  end if;
  if (select count(*) from daikome.dk_jusho_kage g where g.set = p_set and g.at = p_at) >= 10000
    or (select count(*) from daikome.dk_jusho_kage g
         where g.set = p_set and g.at = p_at and g.dev = p_dev) >= 40
    or (not exists (select 1 from daikome.dk_jusho_kage g
                     where g.set = p_set and g.at = p_at and g.dev = p_dev)
        and (select count(distinct g.dev) from daikome.dk_jusho_kage g
              where g.set = p_set and g.at = p_at) >= 2000) then
    update daikome.dk_jusho_kage_kou k set afure = k.afure + 1 where k.set = p_set and k.at = p_at;
    return false;
  end if;
  insert into daikome.dk_jusho_kage (set, at, run, dev, msg, why, os, n, throw, diff, town)
  values (p_set, p_at, p_run, p_dev, p_msg, p_why, p_os, p_n, p_throw, p_diff, p_town);
  return true;
end;
$fn$;
revoke all on function public.dk_jusho_kage_ireru(text, text, text, text, text, text, text, integer, integer, integer, integer) from public;
grant execute on function public.dk_jusho_kage_ireru(text, text, text, text, text, text, text, integer, integer, integer, integer) to anon, authenticated;

-- ★K1d 期限の 消し★ 客への 約束＝最初に 受け取った 日から 90日 以内に 消す。人が 忘れても 倉庫が 毎日 自分で 消す
--   公開ごとに 消す（数の 行は 外部鍵で 一緒に 消える）。受け取りは 必ず tsukuri の 後＝80日で 消せば 余り 10日
create or replace function daikome.dk_jusho_kage_kigen()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  n integer;
begin
  delete from daikome.dk_jusho_kage_kou where tsukuri < now() - interval '80 days';
  get diagnostics n = row_count;
  return n;
end;
$fn$;
revoke all on function daikome.dk_jusho_kage_kigen() from public, anon, authenticated, service_role;

-- 定時の 様子を 返す（読むだけ・席の 鍵だけ）。席の 鍵は cron を 直に 読めない
create or replace function public.dk_jusho_kage_mihari()
returns json
language sql
stable
security definer
set search_path = ''
as $fn$
  select json_build_object(
    'hon', (select count(*) from cron.job j where j.jobname = 'dk-jusho-kage-kigen'),
    'active', (select bool_and(j.active) from cron.job j where j.jobname = 'dk-jusho-kage-kigen'),
    'meirei', (select min(j.command) from cron.job j where j.jobname = 'dk-jusho-kage-kigen'),
    'jikoku', (select min(j.schedule) from cron.job j where j.jobname = 'dk-jusho-kage-kigen'),
    'seikou', (select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                where j.jobname = 'dk-jusho-kage-kigen' and d.status = 'succeeded'),
    'shippai', (select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                 where j.jobname = 'dk-jusho-kage-kigen' and d.status = 'failed'),
    'furui', (select min(k.tsukuri) from daikome.dk_jusho_kage_kou k));
$fn$;
revoke all on function public.dk_jusho_kage_mihari() from public, anon, authenticated, service_role;
grant execute on function public.dk_jusho_kage_mihari() to service_role;

-- 毎日 18:23（UTC）＝3:23（日本）。同じ 名なら 上書き＝何度 当てても 1本。止めて あっても 当てれば また 動く
--   字を 変えたら scripts/jusho-kigen.mjs も 直す
select cron.schedule('dk-jusho-kage-kigen', '23 18 * * *', 'select daikome.dk_jusho_kage_kigen()');
select cron.alter_job(
  job_id := (select j.jobid from cron.job j where j.jobname = 'dk-jusho-kage-kigen'),
  active := true);
notify pgrst, 'reload schema';
