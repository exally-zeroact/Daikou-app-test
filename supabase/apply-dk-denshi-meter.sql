-- ============================================================
-- ★メーターで 電子決済を 押した 額（業務ごと）★ 2026-12-15 B（メーターの 電子決済・司さん ア決定）
--
--   dk_shifts に 列 denshi_meter_yen（既定 null）を 足す。
--   書くのは 新しい dk-sync-jobs＝業務の upsert（fare_total_yen と 同じ 1行・同じ 1回）。
--   null＝この件より 前の 業務・古い 端末（メーターに 電子決済の 釦が 無い）＝0円。
--   事務所（shukei・nyuryoku）は 業務の 読みの select に 列を 足すだけ。
--
--   ★出す 順★ この SQL を 両方の 倉庫へ 当てる → 事務所の 画面 → Edge → 端末。
--     列が 無いと 新しい Edge の upsert が 全部 転ぶ・事務所の 業務の 読みも 転ぶ。
--   ★両方の 倉庫に 当てます★（本番は --honban・テスト khawdrnvssdenumbiwfg）
-- ============================================================

alter table daikome.dk_shifts
  add column if not exists denshi_meter_yen integer;

comment on column daikome.dk_shifts.denshi_meter_yen is 'メーターで電子決済を押した代行の料金の和（業務ごと）2026-12-15';

-- 受け皿（view）＝列を 名指し している ので 作り直す・security_invoker は 付け直す
create or replace view public.dk_shifts as
SELECT shift_id,
    company_id,
    device_id,
    driver_id,
    started_at,
    ended_at,
    elapsed_sec,
    total_distance_m,
    actual_total_m,
    empty_distance_m,
    fare_total_yen,
    trip_count,
    created_at,
    excluded,
    note,
    mienai_kaisuu,
    mienai_byou,
    mienai_m,
    denshi_meter_yen
   FROM daikome.dk_shifts;
alter view public.dk_shifts set (security_invoker = true);
