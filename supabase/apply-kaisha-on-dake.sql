-- ============================================================
-- ★★止めた会社（status が on でない）の 事務所の 書きを 倉庫で 断る★★ 2026-11-29（T1）
--
--   ★今の 穴★
--     持ち主の policy（owner_id = auth.uid()）に 会社の status の 条件が 0＝
--     v16-2 で 新しい 会社は off 固定に したが、off の 会社の 持ち主は 事務所の 表に
--     PostgREST・RPC で 直に 書けた（手入力→集計→給与 が ただで 回る）。
--
--   ★policy で なく trigger に した 訳★
--     restrictive policy だと INSERT は 403（＝dk-session.js isAuthError が ログイン切れと 取り違える）、
--     UPDATE/DELETE は USING で 0行の 200（＝保存した 様に 見えて 黙って 消える）。
--     trigger の raise（P0001）は PostgREST で 400＝ログアウトしない・黙って 消えない。
--
--   ★誰の 頼みか で 見る★（DEFINER の 関数の 中でも request.jwt.claims は 呼んだ 人の まま）
--     止める：role authenticated（RPC 経由も）／service_role で 頭 x-dk-dare が 'jimusho:'（dk-fix-fare＝持ち主の 頼みの 代行）
--     通す　：is_dk_admin()／service_role の device:・kansu（dk-sync-jobs・dk-fare-config 等）／anon（従業員の 給与の 窓）／postgres（claims 無し）
--     ★dk-fix-fare は 頭の 字に 頼らず 自分でも status を 見て 409 off で 断る（本番の dk-fix-fare は 頭が まだ 無い）★
--
--   ★読み（SELECT）は 止めない★（止めた 会社も 自分の データを 見る・出す）
--   ★外す 表★ dk_companies（dk_set_home_city の 住む市＝設定だけ）・dk_company_devices（持ち主の DELETE＝端末を 外すだけ）
--   ★dk_kyuryo_pub★ は authenticated に 直の 書き権限 なし＝効くのは RPC（dk_kyuryo_haifu 等）経由だけ
--
--   2027-01-02 dk_jibun_ritsu_rireki（自分の車の率）を足した＝先に supabase/apply-jibun-ritsu.sql を当てる（表が無いと下の一覧で転ぶ）
--
--   定め＝T1 出来上がりの定め v2（taiketsu 設計前 止め1 → naoshi 止め0）
-- ============================================================

create or replace function daikome.dk_kaisha_on_dake()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_claims jsonb;
  v_hdr jsonb;
  v_role text;
  v_dare text;
  v_cids uuid[];
  v_cid uuid;
begin
  v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_role := coalesce(v_claims ->> 'role', '');
  if v_role = 'service_role' then
    v_hdr := nullif(current_setting('request.headers', true), '')::jsonb;
    v_dare := coalesce(v_hdr ->> 'x-dk-dare', '');
    if left(v_dare, 8) <> 'jimusho:' then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
  elsif v_role <> 'authenticated' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if daikome.is_dk_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    v_cids := array[new.company_id];
  elsif tg_op = 'UPDATE' then
    v_cids := array[old.company_id, new.company_id];
  else
    v_cids := array[old.company_id];
  end if;

  foreach v_cid in array v_cids loop
    -- ★会社が 無い・読めない・on で ない は 全部 断る（閉じる 側に 倒す）★
    if v_cid is null or not exists (
      select 1 from daikome.dk_companies c where c.company_id = v_cid and c.status = 'on'
    ) then
      raise exception using errcode = 'P0001', message = 'dk_company_off',
        hint = 'この会社は今止まっています。保存できません（管理者に連絡してください）';
    end if;
  end loop;

  return case when tg_op = 'DELETE' then old else new end;
end;
$fn$;

revoke all on function daikome.dk_kaisha_on_dake() from public, anon, authenticated;

do $do$
declare
  t text;
begin
  foreach t in array array[
    'dk_day_extras', 'dk_device_labels', 'dk_employees', 'dk_expense_kinds',
    'dk_fare_config', 'dk_fare_config_history', 'dk_hito_rireki', 'dk_kyuryo_pub',
    'dk_manual_days', 'dk_month_extras', 'dk_pay_adjustments', 'dk_payroll_settings',
    'dk_sales_settings', 'dk_shift_edits', 'dk_shime_rireki', 'dk_uriage_rireki',
    'dk_vehicle_backup', 'dk_work_hours', 'dk_yaku_rireki', 'dk_trips', 'dk_shifts',
    'dk_jibun_ritsu_rireki'
  ] loop
    execute format('drop trigger if exists dk_kaisha_on_dake on daikome.%I', t);
    execute format(
      'create trigger dk_kaisha_on_dake before insert or update or delete on daikome.%I '
      'for each row execute function daikome.dk_kaisha_on_dake()', t);
  end loop;
end
$do$;
