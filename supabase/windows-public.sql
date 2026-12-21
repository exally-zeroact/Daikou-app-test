-- ============================================================
-- ★倉庫の「窓」= public から daikome の部屋を見せている view★
--
--   ★なぜこの紙が要るか（2026-08-09 実際に踏んだ）★
--     部屋(daikome.dk_companies)に列 home_city を足しただけで、
--     ★窓に足すのを忘れた★。アプリは窓ごしにしか見えないので、
--     その列を読みに行った途端 ★同期が丸ごと db_error で落ちた★。
--     文法チェックもテストも通る。★実際に叩いて初めて分かった★。
--     → 窓の中身をここに書いておき、CI で列の食い違いを止める
--       (tests/unit/public-window-columns.test.js)
--
--   ★HARD: create or replace view は security_invoker を落とす★
--     落ちると窓が「作った人の権限」で開き、RLS を素通りする。
--     必ず alter view ... set (security_invoker = true) を続けて当て、
--     当てた後に reloptions を数えること。
-- ============================================================
create or replace view public.dk_admins as
SELECT account_id,
    email,
    note,
    created_at
   FROM daikome.dk_admins;
alter view public.dk_admins set (security_invoker = true);

create or replace view public.dk_companies as
SELECT company_id,
    url_token,
    name,
    status,
    seat_limit,
    plan,
    created_at,
    contact,
    owner_id,
    home_city
   FROM daikome.dk_companies;
alter view public.dk_companies set (security_invoker = true);

create or replace view public.dk_company_devices as
SELECT company_id,
    device_id,
    vin,
    last_seen,
    created_at
   FROM daikome.dk_company_devices;
alter view public.dk_company_devices set (security_invoker = true);

create or replace view public.dk_device_labels as
SELECT company_id,
    device_id,
    label,
    updated_at,
    sort_order,
    show_in_slip,
    owner_in_slip
   FROM daikome.dk_device_labels;
alter view public.dk_device_labels set (security_invoker = true);

create or replace view public.dk_meisai_hazushi as
SELECT meisai_id,
    dk_ref,
    hidden_at
   FROM daikome.dk_meisai_hazushi;
alter view public.dk_meisai_hazushi set (security_invoker = true);

-- K3+K5 2026-12-04（apply-k3k5-kuruma-kesu.sql・持ち主は select だけ）
create or replace view public.dk_kuruma_kesu_mado as
SELECT company_id,
    device_id,
    deleted_on
   FROM daikome.dk_kuruma_kesu;
alter view public.dk_kuruma_kesu_mado set (security_invoker = true);

-- TORIKESHI 件1 2026-12-18（apply-torikeshi.sql・取り消した 乗車の 跡・持ち主は select だけ）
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

-- 2026-12-21 JOUHA 事務所の 乗車の 履歴の 直し（当てる 紙＝apply-jouha-naoshi.sql と 同じ 字）
create or replace view public.dk_jouha_naoshi as
SELECT company_id,
    device_id,
    shift_started_at,
    seq,
    trip_started_at,
    amount,
    meter_yen,
    updated_at
   FROM daikome.dk_jouha_naoshi;
alter view public.dk_jouha_naoshi set (security_invoker = true);

create or replace view public.dk_employees as
SELECT employee_id,
    company_id,
    name,
    role,
    active,
    sort_order,
    note,
    created_at,
    updated_at,
    pay_rate,
    pay_floor,
    slip_cars,
    retired_on
   FROM daikome.dk_employees;
alter view public.dk_employees set (security_invoker = true);

create or replace view public.dk_license_codes as
SELECT code,
    tenant_id,
    label,
    seat_limit,
    expires_at,
    created_at
   FROM daikome.dk_license_codes;
alter view public.dk_license_codes set (security_invoker = true);

create or replace view public.dk_licensed_devices as
SELECT device_id,
    tenant_id,
    expires_at,
    activated_at,
    label,
    vin,
    created_at,
    code
   FROM daikome.dk_licensed_devices;
alter view public.dk_licensed_devices set (security_invoker = true);

create or replace view public.dk_manual_days as
SELECT company_id,
    work_date,
    device_id,
    sales_yen,
    hours,
    toll_yen,
    bridge_yen,
    other_yen,
    expenses,
    trip_count,
    note,
    updated_at
   FROM daikome.dk_manual_days;
alter view public.dk_manual_days set (security_invoker = true);

create or replace view public.dk_month_extras as
SELECT company_id,
    ym,
    denshi_yen,
    note,
    updated_at
   FROM daikome.dk_month_extras;
alter view public.dk_month_extras set (security_invoker = true);

create or replace view public.dk_payroll_settings as
SELECT company_id,
    pool_mode,
    deduct_reserve_before_rate,
    reserve_pool_rate,
    reserve_owner_rate,
    period_start_day,
    period_end_mode,
    period_days,
    owner_device_id,
    roles,
    updated_at,
    show_car_sales,
    pay_extra,
    period_shime
   FROM daikome.dk_payroll_settings;
alter view public.dk_payroll_settings set (security_invoker = true);

create or replace view public.dk_sales_settings as
SELECT company_id,
    deduct_toll,
    deduct_bridge,
    deduct_other,
    other_label,
    updated_at,
    kaisha_shime_hi
   FROM daikome.dk_sales_settings;
alter view public.dk_sales_settings set (security_invoker = true);

create or replace view public.dk_shift_edits as
SELECT shift_id,
    company_id,
    toll_yen,
    bridge_yen,
    other_yen,
    other_label,
    note,
    updated_at,
    hours
   FROM daikome.dk_shift_edits;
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

create or replace view public.dk_trips as
SELECT trip_id,
    shift_id,
    company_id,
    seq,
    distance_m,
    fare_yen,
    customer_id,
    customer_name,
    payment_type,
    started_at,
    ended_at,
    start_address,
    end_address,
    waypoints,
    created_at,
    customer_note
   FROM daikome.dk_trips;
alter view public.dk_trips set (security_invoker = true);

create or replace view public.dk_work_hours as
SELECT company_id,
    work_date,
    employee_id,
    device_id,
    hours,
    updated_at
   FROM daikome.dk_work_hours;
alter view public.dk_work_hours set (security_invoker = true);

-- ★★料金表の 窓（Firebase → Supabase の 引っ越し）★★ 2026-08-30
--   ★司さんの指示★「全部Supabaseに引越ししたろが」「★Firebaseは2度と使うな★」「引っ越しもしろよ」
--   ★お金に 直結する棚★です。値は 引っ越し前と ★1円も 変えていません★
--   （787通りの 距離で 前後の 料金が 同じ事を tests/unit/fare-config-store.test.js が 見ています）。
create or replace view public.dk_fare_config as
SELECT company_id,
    config,
    updated_at,
    updated_by
   FROM daikome.dk_fare_config;
alter view public.dk_fare_config set (security_invoker = true);

-- ★変えた記録の 窓★（前は 上書き 1件だけで ★戻せませんでした★）
create or replace view public.dk_fare_config_history as
SELECT id,
    company_id,
    changed_at,
    changed_by,
    before_config,
    after_config,
    is_revert
   FROM daikome.dk_fare_config_history;
alter view public.dk_fare_config_history set (security_invoker = true);

-- ★★実費の 名前の 窓★★ 2026-09-06（司さん
--   「この項目ってユーザーは自由に決めれるん？追加や削除できる？」→「ウ（自由に）」）
--   ★前は 高速代・橋代・その他の 3つ 固定★（dk_shift_edits の 列が 3本 だった）
--   ⇒ 会社ごとに 足す／消す／並べ替えが 出来る 一覧を 持つ。
--   ★中身を 当てたのは supabase/apply-jippi-jiyuu.sql★／ここは ★元の 定義★として 残す。
--   2026-12-21 deleted_at（apply-jippi-kesu.sql）・pay_how（apply-jippi-pay-how.sql・GENKIN-KEIHI）を 紙に 足した（当てたのは 各 apply）。
create or replace view public.dk_expense_kinds as
SELECT company_id,
    kind_id,
    label,
    sort_order,
    active,
    updated_at,
    deleted_at,
    pay_how
   FROM daikome.dk_expense_kinds;
alter view public.dk_expense_kinds set (security_invoker = true);

-- ★止まった側の数え（RSLOG・一度きりの測り）★ 2026-12-17
--   ★中身を 当てたのは supabase/apply-dk-stop-side.sql★／RLS 入・policy 無し＝anon・authenticated は 0行。
--   ★RSLOG-X で 外す★（他社へ 売る前に 必ず）
create or replace view public.dk_stop_side as
SELECT id,
    day,
    d_hash,
    press,
    kind,
    off,
    diff,
    ver
   FROM daikome.dk_stop_side;
alter view public.dk_stop_side set (security_invoker = true);
