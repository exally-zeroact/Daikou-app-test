-- ============================================================
-- ★B10 の ① の 戻し★ 2027-01-02：窓を 前の 16列に・引き金を 外す。表（dk_te_jun・dk_trips_mae）と 関数は 残す
--   ★④ が 当たって いる 間は 先に ④ を 戻す★。今ある 口 4つ（回を 外す・明細を 直す・手の行の 後・取消）は 前の ファイルを 流すと 前の 形に 戻る
--     （apply-k2-shift-hazusu.sql・apply-meisai-naosu.sql・apply-te-gyou.sql の dk_te_gyou_hazusu・apply-torikeshi-ireru.sql。新しい 形の ままでも 額は 変わらない）
--   ★先に 画面（b）を 前へ 戻して から★。窓は 列を 減らせない ので drop→作り直し→権限と security_invoker を 書き直す
--   当て直す 時は apply-te-jun.sql（外して いた 間に 打った 額は 事が 前の まま＝先に dk_te_jun を 見て 決める）
-- ============================================================
set local lock_timeout = '3s';
do $do$
begin
  if to_regprocedure('daikome.dk_tebiki_mon()') is not null then
    raise exception '先に ④ を 戻す（modosu-te-gyou-musubu.sql → 画面 → modosu-seikyu-hi-mado.sql）';
  end if;
end;
$do$;
drop trigger if exists dk_te_jun_manual on daikome.dk_manual_days;
drop trigger if exists dk_te_jun_trips_i on daikome.dk_trips;
drop trigger if exists dk_te_jun_trips_u on daikome.dk_trips;
drop trigger if exists dk_te_jun_shifts on daikome.dk_shifts;
drop trigger if exists dk_te_jun_edits on daikome.dk_shift_edits;
drop trigger if exists dk_te_jun_meisai on daikou.meisai;
drop view public.dk_manual_days;
create view public.dk_manual_days as
select company_id, work_date, device_id, sales_yen, hours, toll_yen, bridge_yen, other_yen, trip_count,
  note, updated_at, expenses, denshi_yen, actual_total_m, total_distance_m, seikyu_yen
  from daikome.dk_manual_days;
alter view public.dk_manual_days set (security_invoker = true);
grant all on public.dk_manual_days to anon, authenticated, service_role;
