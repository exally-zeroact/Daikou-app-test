'use strict';
// ★止めた会社（on で ない）の 事務所の 書きを 倉庫で 断る★ 2026-11-29（T1・麻雀の本番の前提）
//   off の会社の 持ち主は 事務所の表に PostgREST・RPC で 直に 書けた（policy に status の 条件 0）。
//   直し＝supabase/apply-kaisha-on-dake.sql の 行 trigger（誰の頼みかで 見る）。
//   ★倉庫は ここで 走らせられない★＝SQL の字を 読み、表の一覧と 通す／止める 分けを 確かめる。
//   本物の確かめ＝khaw で 取引ごと戻す 試し 14本＋HTTP の service_role 2本（紙 t1-sadame.md v2）。
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'apply-kaisha-on-dake.sql'), 'utf8');
const FIX = fs.readFileSync(
  path.join(ROOT, 'supabase', 'functions', 'dk-fix-fare', 'index.ts'),
  'utf8'
);
// 注の行を 外した 中身（注の字に 騙されない）
const code = SQL.split('\n')
  .filter((l) => !/^\s*--/.test(l))
  .join('\n');

// ★持ち主が 書ける policy を 持つ 表（pg_policies 2026-11-29・tnfw＝khaw）＋ RPC／dk-fix-fare の 書き先★
const MUST = [
  'dk_day_extras',
  'dk_device_labels',
  'dk_employees',
  'dk_expense_kinds',
  'dk_fare_config',
  'dk_fare_config_history',
  'dk_hito_rireki',
  'dk_kyuryo_pub',
  'dk_manual_days',
  'dk_month_extras',
  'dk_pay_adjustments',
  'dk_payroll_settings',
  'dk_sales_settings',
  'dk_shift_edits',
  'dk_shime_rireki',
  'dk_uriage_rireki',
  'dk_vehicle_backup',
  'dk_work_hours',
  'dk_yaku_rireki',
  'dk_trips',
  'dk_shifts',
  'dk_jibun_ritsu_rireki', // 自分の車の率 2027-01-02
];

function tableList() {
  const m = code.match(/foreach t in array array\[([\s\S]*?)\]/);
  if (!m) return null;
  return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
}

describe('T1 止めた会社の 事務所の 書きを 断る trigger', () => {
  it('対象の表は 22枚 ちょうど（取りこぼし・重なり 0）', () => {
    const got = tableList();
    expect(got).not.toBeNull();
    expect([...got].sort()).toEqual([...MUST].sort());
    expect(new Set(got).size).toBe(got.length);
  });

  it('dk_companies・dk_company_devices は 外す（住む市・端末を外す だけ）', () => {
    const got = tableList();
    expect(got).not.toContain('dk_companies');
    expect(got).not.toContain('dk_company_devices');
  });

  it('BEFORE の 行 trigger で 3つの 書き全部（読みは 止めない）', () => {
    expect(code).toMatch(/before insert or update or delete on daikome\.%I/);
    expect(code).toMatch(/for each row execute function daikome\.dk_kaisha_on_dake\(\)/);
    expect(code).not.toMatch(/\bselect\b[^;]*on daikome\.%I/);
  });

  it('止めは P0001（PostgREST 400＝ログアウトしない）で 字は dk_company_off', () => {
    expect(code).toMatch(/errcode = 'P0001', message = 'dk_company_off'/);
    expect(code).not.toMatch(/42501/);
  });

  it('on で ない・会社が 無い・id が null は 全部 断る（閉じる 側）', () => {
    expect(code).toMatch(/v_cid is null or not exists \(/);
    expect(code).toMatch(/c\.status = 'on'/);
  });

  it('UPDATE は 古い会社と 新しい会社の 両方を 見る（on の会社へ 書き換えて 逃げない）', () => {
    expect(code).toMatch(/v_cids := array\[old\.company_id, new\.company_id\]/);
  });

  it('通す／止める の 分け：authenticated と service_role の jimusho: だけ 止める', () => {
    expect(code).toMatch(/if v_role = 'service_role' then/);
    expect(code).toMatch(/left\(v_dare, 8\) <> 'jimusho:'/);
    expect(code).toMatch(/elsif v_role <> 'authenticated' then/);
    expect(code).toMatch(/if daikome\.is_dk_admin\(\) then/);
  });

  it('dk-fix-fare は 頭の 字に 頼らず 自分でも 止めた 会社を 断る（本番は 頭 x-dk-dare が まだ 無い）', () => {
    const fixCode = FIX.split('\n')
      .filter((l) => !/^\s*\/\//.test(l))
      .join('\n');
    expect(fixCode).toMatch(/\.select\('company_id, status'\)/);
    expect(fixCode).toMatch(
      /if \(co\.status !== 'on'\) return json\(\{ ok: false, reason: 'off' \}, 409\);/
    );
  });

  it('関数は definer・search_path 固定・誰にも 直に 呼ばせない', () => {
    expect(code).toMatch(/security definer\s+set search_path to ''/);
    expect(code).toMatch(
      /revoke all on function daikome\.dk_kaisha_on_dake\(\) from public, anon, authenticated/
    );
  });
});
