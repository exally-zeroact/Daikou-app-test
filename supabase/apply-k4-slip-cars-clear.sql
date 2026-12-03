-- ============================================================
-- ★K4 人ごとの「明細に出す車」を 全員 消す★（2026-12-03 司さん）
--
--   司さん「車タブが勝つ・全員の slip_cars を消す（人ごとは上書きする時だけ）」
--   本番 12-03 測った：10人中 9人が slip_cars=[1466,4987,1173]（会社の車を全部
--   並べただけ）→ 車タブで 4987 を外しても 人の指定が勝って出ていた。
--
--   ★消す前に 写しの表を作る★（戻す時は この表から update する）
--   お金の数は変わらない（明細の 車ごとの売上の列が 車タブの通りになるだけ）。
-- ============================================================

create table if not exists daikome.dk_employees_slip_cars_bak_20261203 as
  select employee_id, company_id, slip_cars, now() as backed_up_at
    from daikome.dk_employees
   where slip_cars is not null;

alter table daikome.dk_employees_slip_cars_bak_20261203 enable row level security;
revoke all on daikome.dk_employees_slip_cars_bak_20261203 from anon, authenticated;

update daikome.dk_employees
   set slip_cars = null
 where slip_cars is not null;
