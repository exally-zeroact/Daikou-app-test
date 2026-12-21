-- ============================================================
-- ★★経費の 種類ごとの 払い方（GENKIN-KEIHI A）★★ 2026-12-21
--   その場で 現金（genkin）／会社が 後払い（atobarai）。会社設定で 選ぶ。初め＝後払い（今と 同じ 数）。
--   計算（現金＝メーター合計−請求書−電子決済−その場で現金の 経費）は js 側（B）。給料・売上は 1円も 変えない。
--   紙＝reports/daikome_genkin_keihi_v11A.md・v7B.md
--   窓は apply-jippi-kesu.sql の 列（deleted_at 込み）の 後ろに pay_how を 足す。
--   窓を 作り直すと security_invoker が 落ちる＝with で 付け直す。
--   check は 列と 一緒に 付ける。当て直しで 列が 在れば 飛ぶ＝後の 確かめ（apply-supabase-sql.mjs）が check の 在るかを 数える。
--   戻す時：列は 置いたままで 害が 無い（古い コードは select=* で 無視）＝戻さない。
-- ============================================================

alter table if exists daikome.dk_expense_kinds
  add column if not exists pay_how text not null default 'atobarai'
    constraint dk_expense_kinds_pay_how_check check (pay_how in ('genkin', 'atobarai'));

create or replace view public.dk_expense_kinds
  with (security_invoker = true) as
  select company_id, kind_id, label, sort_order, active, updated_at, deleted_at, pay_how
    from daikome.dk_expense_kinds;
