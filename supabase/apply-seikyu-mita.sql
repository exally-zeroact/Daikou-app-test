-- ============================================================
-- ★打った 請求書の 控え（打った 時に 見ていた メーター）の 列★ 2027-01-02 M2b1
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b1_v2.md（司さん「最後に直した物が正」）
--   足す 列 dk_shift_edits.seikyu_mita … 「合計@saigo@打った額@送った時刻」（時刻は ミリ秒・saigo は 無ければ 空）
--     null＝控えなし＝今まで 通り 打った 額を 使う。前からの 行は null（書き換えない）。判じは js/kane-hi.js seikyuMitaHantei
--   窓（public の view）は 列を 最後に 足す（前の 並び＝apply-denshi-uchi.sql の 19列）・security_invoker は 付け直す
--   何度 流しても 同じ
--   ★当てる 順★ ①apply-dk-meisai-gyoumu-goukei.sql（窓の saigo）②この 紙（node scripts/apply-supabase-sql.mjs supabase/apply-seikyu-mita.sql）
--     ③履歴（node scripts/apply-naoshi-rireki.mjs --ateru）④画面。戻す 時は 画面だけ
-- ============================================================

alter table daikome.dk_shift_edits
  add column if not exists seikyu_mita text;

comment on column daikome.dk_shift_edits.seikyu_mita is '請求書を打った時に見ていたメーター（合計@saigo@打った額@送った時刻・null＝控えなし）M2b1 2027-01-02';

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
  denshi_uchi_kieta,
  seikyu_mita
from daikome.dk_shift_edits;

alter view public.dk_shift_edits set (security_invoker = true);
