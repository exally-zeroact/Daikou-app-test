-- ============================================================
-- ★K4 つかさ（持ち主）の車を 給料明細に出す 印★（2026-12-03 司さん）
--
--   司さん「つかさ（持ち主の車）も 車タブの印で 明細に出せる」
--
--   ★show_in_slip（既定 true）を つかさに使わない訳★
--     つかさの行は 名前・並びを打っただけでも出来る。既定 true を読むと
--     付けた覚えの無い つかさ列が 黙って明細に出る。
--     ⇒ つかさ専用の列 owner_in_slip（既定 false＝出さない＝今と同じ）。
--   測った分母（12-03 読むだけ）：本番 つかさ行 1社1行 show_in_slip=false・
--   テスト線 0行 → 入れた瞬間に つかさ列が出る会社 0。
--
--   ★HARD: create or replace view は security_invoker を落とす★ → with で付け直す。
--   ★データは 1行も 触りません★（列を足して 窓に映すだけ）
-- ============================================================

alter table daikome.dk_device_labels
  add column if not exists owner_in_slip boolean not null default false;

comment on column daikome.dk_device_labels.owner_in_slip is
  'この車が 持ち主（つかさ）の車の時だけ使う。給料明細に その売上を出すか。既定 false=出さない。2026-12-03 司さん K4';

create or replace view public.dk_device_labels
  with (security_invoker = true) as
  select company_id, device_id, label, updated_at, sort_order, show_in_slip, owner_in_slip
    from daikome.dk_device_labels;
alter view public.dk_device_labels set (security_invoker = true);
