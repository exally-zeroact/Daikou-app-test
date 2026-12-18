-- ============================================================
-- ★TORIKESHI 件1 KURA 取り消した 乗車の 跡（表・権限・窓・引き金）★ 2026-12-18
--   定め＝reports/daikome_torikeshi_v8_1kura.md A§1〜4・6（taiketsu 止め0）
--   司さん 12-18：取り消した 乗車は 売上・請求書・歩合・回数に 残す＋事務所の 乗車一覧（入力の 日の 画面）に「取消」の 跡。
--   ・書くのは 件2 の 関数（service_role・Edge）だけ。事務所からは 書かない＝public の 書く 窓は 作らない
--   ・事務所は 窓 public.dk_torikeshi_mado を 読むだけ（持ち主は 自分の 会社だけ・管理者は 全部）
--   ・K2（dk_shift_hazusu）の 断りは supabase/apply-k2-shift-hazusu.sql（A§5・同じ push）
--   ・★1つの 取引★（表だけ 出来て 誰でも 読める 間を 作らない）／★2回 流しても 落ちない★
--   打ち消し：画面を 先に 戻す（古い 画面は res[16] を 読まない）。表は 残す（中身＝跡）
-- ============================================================
begin;

-- 1 表（鍵＝会社・端末・業務の 始め・乗車の 始め＝同じ 取消を 何度 送っても 1行）
create table if not exists daikome.dk_torikeshi (
  id bigserial primary key,
  company_id uuid not null references daikome.dk_companies(company_id) on delete cascade,
  device_id text not null,
  shift_started_at timestamptz not null,
  trip_start_ms bigint not null,
  distance_m integer,
  fare_yen integer,
  customer_name text,
  payment_type text,
  torikeshi_at timestamptz not null default now(),
  jimusho_hazushi boolean not null default false,
  unique (company_id, device_id, shift_started_at, trip_start_ms)
);

-- 2 権限・RLS（持ち主は 自分の 会社を select だけ・管理者は 読む・書くのは service_role だけ）
alter table daikome.dk_torikeshi enable row level security;
revoke all on daikome.dk_torikeshi from public, anon, authenticated;
grant select on daikome.dk_torikeshi to authenticated;
grant select, insert, update on daikome.dk_torikeshi to service_role;
revoke all on sequence daikome.dk_torikeshi_id_seq from public, anon, authenticated;
grant usage, select on sequence daikome.dk_torikeshi_id_seq to service_role;
drop policy if exists dk_torikeshi_owner_sel on daikome.dk_torikeshi;
create policy dk_torikeshi_owner_sel on daikome.dk_torikeshi for select to authenticated
  using (company_id in (select c.company_id from daikome.dk_companies c where c.owner_id = auth.uid()));
drop policy if exists dk_torikeshi_admin_read on daikome.dk_torikeshi;
create policy dk_torikeshi_admin_read on daikome.dk_torikeshi for select to authenticated
  using (daikome.is_dk_admin());

-- 3 窓（読むだけ・shift_id は 業務の 表から 引く＝業務が まだ 来ていない 時は null）
--   ★create or replace view は security_invoker を 落とす★＝必ず alter を 続ける（windows-public.sql と 同じ）
create or replace view public.dk_torikeshi_mado as
SELECT t.id,
    t.company_id,
    t.device_id,
    s.shift_id,
    t.shift_started_at,
    t.trip_start_ms,
    t.distance_m,
    t.fare_yen,
    t.customer_name,
    t.payment_type,
    t.torikeshi_at,
    t.jimusho_hazushi
   FROM daikome.dk_torikeshi t
     LEFT JOIN daikome.dk_shifts s ON s.company_id = t.company_id AND s.device_id = t.device_id AND s.started_at = t.shift_started_at;
alter view public.dk_torikeshi_mado set (security_invoker = true);
revoke all on public.dk_torikeshi_mado from public, anon, authenticated;
grant select on public.dk_torikeshi_mado to authenticated;

-- 4 止めた 会社の 書きを 断る 引き金（今 在る daikome.dk_kaisha_on_dake を 使う＝new.company_id だけ 読む）
drop trigger if exists dk_kaisha_on_dake on daikome.dk_torikeshi;
create trigger dk_kaisha_on_dake before insert or update or delete on daikome.dk_torikeshi
  for each row execute function daikome.dk_kaisha_on_dake();

-- 6 窓を 倉庫の API に 知らせる
notify pgrst, 'reload schema';

commit;
