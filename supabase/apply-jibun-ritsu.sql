-- ============================================================
-- 自分の車の率の記録（何日から）2027-01-02
--
--   1行＝会社の「この日から、自分の車で走った人の歩合はこの率」（0.5＝50%）。
--   使うのは母数が「乗った車ごと」の会社だけ（js/payroll-daily.js）。行が無い日は給料を止めて知らせる。
--   ・from_date は 2000-01-01 以後。最初の行はいつも 2000-01-01（画面が決める）
--   ・同じ会社・同じ日は1行だけ。★deferrable にしない★＝2つの画面が同じ日を足すと後の方をその場で断る
--   ・RLS・権限・窓は dk_yaku_rireki の写し（会社の持ち主だけ 読める／書ける／消せる）
--   ★当てる順★
--     1 このファイル
--     2 supabase/apply-kaisha-on-dake.sql（★当て直す★＝止めた会社の書きを断る引き金がこの表にも付く）
--     3 supabase/apply-jibun-ritsu-kyuryo-get.sql（本人の画面の関数）
--     4 画面
--   ★1回だけ流す★（create policy は2回目に「もう在る」で止まる＝それでよい）
--   試し＝tests/db-tameshi/jibun-ritsu.rollback.sql
-- ============================================================

create table if not exists daikome.dk_jibun_ritsu_rireki (
  rireki_id   uuid        primary key default gen_random_uuid(),
  company_id  uuid        not null references daikome.dk_companies (company_id) on delete cascade,
  from_date   date        not null constraint dk_jibun_ritsu_rireki_from_ck check (from_date >= date '2000-01-01'),
  value       numeric     not null constraint dk_jibun_ritsu_rireki_value_ck check (value >= 0 and value <= 1),
  created_at  timestamptz not null default now(),
  constraint dk_jibun_ritsu_rireki_uq unique (company_id, from_date)
);

alter table daikome.dk_jibun_ritsu_rireki enable row level security;

create policy dk_jibun_ritsu_rireki_owner_sel on daikome.dk_jibun_ritsu_rireki
  for select using (
    company_id in (select company_id from daikome.dk_companies where owner_id = auth.uid())
  );

create policy dk_jibun_ritsu_rireki_owner_ins on daikome.dk_jibun_ritsu_rireki
  for insert with check (
    company_id in (select company_id from daikome.dk_companies where owner_id = auth.uid())
  );

create policy dk_jibun_ritsu_rireki_owner_upd on daikome.dk_jibun_ritsu_rireki
  for update using (
    company_id in (select company_id from daikome.dk_companies where owner_id = auth.uid())
  ) with check (
    company_id in (select company_id from daikome.dk_companies where owner_id = auth.uid())
  );

create policy dk_jibun_ritsu_rireki_owner_del on daikome.dk_jibun_ritsu_rireki
  for delete using (
    company_id in (select company_id from daikome.dk_companies where owner_id = auth.uid())
  );

grant select, insert, update, delete on daikome.dk_jibun_ritsu_rireki to authenticated;

create or replace view public.dk_jibun_ritsu_rireki
  with (security_invoker = true) as
  select rireki_id, company_id, from_date, value, created_at
    from daikome.dk_jibun_ritsu_rireki;

-- 窓（public）の鍵は書かない＝public の窓は倉庫の既定の鍵で配られる（SQL の門は public への grant を止める）
