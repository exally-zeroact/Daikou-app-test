-- ============================================================
-- ★請求書＝車×日に 1額：B10 の ⑤（回の 古い 額の 引っ越し → DK002 → 書く 口を 開ける）★ 2027-01-02
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_b11_v10.md・b10_v10 の 2・b2_v7 の 7
--   ★1つの 取引で・1度だけ★（begin は 道具が 付ける）。④（apply-seikyu-hi-mado.sql）と 画面の 後
--   ★止める 条件は raise＝全部 戻る・口は 閉じた まま★：外した 回に 古い 額／その 車日に 走行中の 回／上限 超え・読めない 額／
--     前後で どれか 1日でも 請求書・電子決済・現金が 違う
--   前の 値は daikome.dk_seikyu_hikkoshi に 全部 残す。⑤ の 後は 前の 画面へ 戻さない（tojiru-seikyu-hi.sql）
-- ============================================================

set local lock_timeout = '3s';
do $do$
begin
  if not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'daikome' and p.proname = 'dk_tebiki_mon' and p.prosrc like '%dk.seikyu_hi%')
    or not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = 'daikome.dk_manual_days'::regclass and t.tgname = 'dk_tebiki_mon' and t.tgenabled = 'O')
    or exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'dk_manual_days'
      and c.column_name = 'seikyu_yen' and c.is_updatable = 'YES') then
    raise exception '先に ④（apply-seikyu-hi-mado.sql）を 当てる';
  end if;
end;
$do$;

-- 前の 値（誰も 読めない・書けない）
create table if not exists daikome.dk_seikyu_hikkoshi (
  id bigint generated always as identity primary key,
  toki timestamptz not null default clock_timestamp(),
  company_id uuid not null,
  work_date date not null,
  device_id text not null,
  kai jsonb not null, -- 回の 古い 額 [{shift_id, seikyu_yen}]
  te_aru boolean not null, -- 手の 行が 前から 在ったか
  te_yen integer, -- 手の 行の 前の 額
  yen integer not null -- 引っ越した 額
);
alter table daikome.dk_seikyu_hikkoshi enable row level security;
revoke all on daikome.dk_seikyu_hikkoshi from public, anon, authenticated, service_role;

create or replace function daikome.dk_seikyu_hikkosu()
returns integer language plpgsql security definer set search_path = '' as $fn$
declare
  v_mae jsonb;
  v_ato jsonb;
  v_chigau text;
  v_tsukutta boolean;
  v_yen numeric;
  v_n integer := 0;
  r record;
begin
  lock table daikome.dk_shift_edits in share row exclusive mode;
  if exists (select 1 from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id
      where e.seikyu_yen is not null and s.excluded is true) then
    raise exception 'dk_seikyu_hikkosu: 外した 回に 古い 額が 在る';
  end if;
  if exists (select 1 from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id
      join daikome.dk_shifts h on h.company_id = s.company_id and h.device_id = s.device_id
       and (h.started_at at time zone 'Asia/Tokyo')::date = (s.started_at at time zone 'Asia/Tokyo')::date
      where e.seikyu_yen is not null and h.ended_at is null) then
    raise exception 'dk_seikyu_hikkosu: 古い 額の 在る 車日に 走行中の 回が 在る';
  end if;
  if exists (select 1 from daikome.dk_shift_edits e where e.seikyu_yen not between 0 and 99999999) then
    raise exception 'dk_seikyu_hikkosu: 読めない 額が 在る';
  end if;

  select jsonb_object_agg(h.company_id || '/' || h.work_date || '/' || h.device_id, jsonb_build_array(h.seikyu, h.denshi, h.genkin)) into v_mae
    from daikome.dk_te_hantei(null, null, null) h;

  for r in
    select s.company_id as c, (s.started_at at time zone 'Asia/Tokyo')::date as d, s.device_id as v
      from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id
     where e.seikyu_yen is not null group by 1, 2, 3 order by 1, 2, 3
  loop
    v_tsukutta := daikome.dk_te_hi_kagi(r.c, r.d, r.v, true);
    -- 額＝新しい 判じが 今 出して いる 額（打った 回が 在る 日は 打った 額の 和だけ）
    v_yen := (v_mae -> (r.c || '/' || r.d || '/' || r.v) ->> 0)::numeric;
    if v_yen is null or v_yen not between 0 and 99999999 then
      raise exception 'dk_seikyu_hikkosu: 上限を 超えたか 読めない 額（%）', r.d;
    end if;
    insert into daikome.dk_seikyu_hikkoshi (company_id, work_date, device_id, kai, te_aru, te_yen, yen)
    select r.c, r.d, r.v,
        (select jsonb_agg(jsonb_build_object('shift_id', e.shift_id, 'seikyu_yen', e.seikyu_yen) order by e.shift_id)
          from daikome.dk_shift_edits e join daikome.dk_shifts s on s.shift_id = e.shift_id
          where e.seikyu_yen is not null and s.company_id = r.c and s.device_id = r.v and (s.started_at at time zone 'Asia/Tokyo')::date = r.d),
        not v_tsukutta, m.seikyu_yen, v_yen::integer
      from daikome.dk_manual_days m where m.company_id = r.c and m.work_date = r.d and m.device_id = r.v;
    perform set_config('dk.seikyu_hi', '1', true);
    update daikome.dk_manual_days m set seikyu_yen = v_yen::integer
     where m.company_id = r.c and m.work_date = r.d and m.device_id = r.v;
    perform set_config('dk.seikyu_hi', '', true);
    insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto) values (r.c, r.d, r.v, 'seikyu', 'gaku');
    update daikome.dk_te_jun j set tsugeta = true
     where j.company_id = r.c and j.work_date = r.d and j.device_id = r.v and j.maketa_yen is not null and not j.tsugeta;
    update daikome.dk_shift_edits e set seikyu_yen = null
     where e.seikyu_yen is not null and e.shift_id in (select s.shift_id from daikome.dk_shifts s
       where s.company_id = r.c and s.device_id = r.v and (s.started_at at time zone 'Asia/Tokyo')::date = r.d);
    v_n := v_n + 1;
  end loop;

  select jsonb_object_agg(h.company_id || '/' || h.work_date || '/' || h.device_id, jsonb_build_array(h.seikyu, h.denshi, h.genkin)) into v_ato
    from daikome.dk_te_hantei(null, null, null) h;
  select count(*) || '日・' || min(split_part(k.k, '/', 2)) into v_chigau
    from (select jsonb_object_keys(coalesce(v_mae, '{}') || coalesce(v_ato, '{}')) as k) k
   where v_mae -> k.k is distinct from v_ato -> k.k having count(*) > 0;
  if v_chigau is not null then
    raise exception 'dk_seikyu_hikkosu: 前後で 請求書・電子決済・現金が 違う 日が 在る（%）', v_chigau;
  end if;
  if exists (select 1 from daikome.dk_shift_edits e where e.seikyu_yen is not null) then
    raise exception 'dk_seikyu_hikkosu: 回の 古い 額が 残った';
  end if;
  return v_n;
end;
$fn$;
revoke all on function daikome.dk_seikyu_hikkosu() from public, anon, authenticated, service_role;

select daikome.dk_seikyu_hikkosu();

-- ★DK002★ 回の 請求書の 額を 新しく 書く・別の 値へ 変えるのは 断る（空に するのと、値の 変わらない 他の 欄の 直しは 通る）
create or replace function daikome.dk_seikyu_kai_mon()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if new.seikyu_yen is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.seikyu_yen is not distinct from old.seikyu_yen then
      return new;
    end if;
  elsif exists (select 1 from daikome.dk_shift_edits e where e.shift_id = new.shift_id) then
    return new; -- 在る 行への upsert＝直す 側で 見る
  end if;
  raise exception using errcode = 'DK002', message = 'dk_seikyu_kai';
end;
$fn$;
revoke all on function daikome.dk_seikyu_kai_mon() from public, anon, authenticated, service_role;
drop trigger if exists dk_seikyu_kai_mon on daikome.dk_shift_edits;
create trigger dk_seikyu_kai_mon before insert or update of seikyu_yen on daikome.dk_shift_edits for each row execute function daikome.dk_seikyu_kai_mon();

-- ★書く 口を 開ける★
grant execute on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) to authenticated;
