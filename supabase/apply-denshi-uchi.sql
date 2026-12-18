-- ============================================================
-- ★DENSHI1a 電子決済を 打つ 列（請求書と 同じ 形）★ 2026-12-19
--   定め＝reports/daikome_denshi1a_v6.md §1（司さん 12-18「請求書と同じにしろ」）
--   空＝メーター（dk_shifts.denshi_meter_yen）・打てば 置き換え・0＝なし。
--
--   足す 列
--     dk_shift_edits.denshi_uchi_yen   … 打った 電子決済の 額（null＝空＝メーターの 額）。負は check で 止める
--     dk_shift_edits.denshi_uchi_kieta … 引き金が 空に した 時の 打っていた 額（知らせ）。消すのは 口 dk_denshi_uchi_mita
--     dk_shifts.denshi_uchi_ochi_at    … 空に 戻せなかった 印（引き金の 中が 転んだ 時）
--   窓（public の view）は 列を 最後に 足す（create or replace は 末尾に 足すのだけ 許される）
--     テストの 今の 並び（2026-12-19 実測 information_schema）：
--       dk_shift_edits … 17列・最後 total_distance_m_naoshi（apply-kazu-naoshi.sql）
--       dk_shifts      … 19列・最後 denshi_meter_yen（apply-dk-denshi-meter.sql）
--   dk_manual_days は 触らない。security_invoker は 付け直す／何度 流しても 同じ
--
--   ★当てる 順（§4）★ ①この 紙（node scripts/apply-supabase-sql.mjs supabase/apply-denshi-uchi.sql）
--     ②引き金と 口（node scripts/apply-denshi-uchi.mjs --ateru）③履歴（apply-naoshi-rireki.mjs --ateru）
--     ④K2（apply-te-gyou.mjs --k2 --ateru）。本番は 同じ 順で 本番の 倉庫に 当ててから 画面を 写す。
--   戻す 道は 作らない（請求書と 同じ）。直しは 前へ。
-- ============================================================

alter table daikome.dk_shift_edits
  add column if not exists denshi_uchi_yen integer
    constraint dk_shift_edits_denshi_uchi_yen_ck
      check (denshi_uchi_yen >= 0);

alter table daikome.dk_shift_edits
  add column if not exists denshi_uchi_kieta integer;

alter table daikome.dk_shifts
  add column if not exists denshi_uchi_ochi_at timestamptz;

comment on column daikome.dk_shift_edits.denshi_uchi_yen is '打った電子決済の額（null＝空＝メーターの額・0＝なし）DENSHI1 2026-12-19';
comment on column daikome.dk_shift_edits.denshi_uchi_kieta is 'メーターが変わって空に戻した時の打っていた額（知らせ）DENSHI1 2026-12-19';
comment on column daikome.dk_shifts.denshi_uchi_ochi_at is '打った電子決済を空に戻せなかった印 DENSHI1 2026-12-19';

create or replace view public.dk_shift_edits as
select
  shift_id,
  company_id,
  toll_yen,
  bridge_yen,
  other_yen,
  other_label,
  note,
  updated_at,
  hours,
  expenses,
  denshi_yen,
  seikyu_yen,
  uriage_yen,
  uriage_at,
  trip_count_naoshi,
  actual_total_m_naoshi,
  total_distance_m_naoshi,
  denshi_uchi_yen,
  denshi_uchi_kieta
from daikome.dk_shift_edits;

alter view public.dk_shift_edits set (security_invoker = true);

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
    denshi_meter_yen,
    denshi_uchi_ochi_at
   FROM daikome.dk_shifts;
alter view public.dk_shifts set (security_invoker = true);
