-- ============================================================
-- ★足した 経費を 鍵 1つだけ 直す 関数 2つ★ 2027-01-02 T2
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_tebiki_1ran_v3_T2.md
--   穴：expenses（{ 名前の id: 額 }）を 丸ごと 書くと、後の 画面が 先の 画面の 額を 古い 額に 戻す
--   dk_keihi_kuruma＝手入力の 日（public.dk_manual_days）／dk_keihi_kai＝メーターの 回（public.dk_shift_edits）
--   返り＝{ ok:true }＝書いた ／{ ok:false }＝何も 書いて いない（鍵・額が おかしい・今の expenses が 読めない 形・回が 会社の 物で ない）
--   ★中身は 1文★＝今の 行を 読んでから 書く 2文に しない（同時に 2本 来ても 後の 文は 先の 文が 終わった 行に 足す）
--   今の expenses が SQL の null・JSON の null なら {} と 見る。0 は 鍵を 0 で 残す
--   ★security invoker★＝今の 保存と 同じ 権限（RLS・窓の security_invoker・止めた 会社の 引き金）が そのまま 効く。呼べるのは authenticated だけ
--   当て方：node scripts/apply-keihi-1kagi.mjs --ateru ／ 戻す＝画面の 後に modosu-keihi-1kagi.sql（--modosu）
-- ============================================================

create or replace function public.dk_keihi_kuruma(p_company uuid, p_hi date, p_device text, p_kagi text, p_yen integer)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  with kaku as (
    insert into public.dk_manual_days as m (company_id, work_date, device_id, expenses, updated_at)
    select p_company, p_hi, p_device, jsonb_build_object(p_kagi, p_yen), now()
     where char_length(p_kagi) between 1 and 64
       and p_kagi not in ('toll', 'bridge', 'other', 'sales', 'trip_count', 'hours')
       and p_kagi !~ '_(yen|m|km)$'
       and p_yen >= 0
    on conflict (company_id, work_date, device_id) do update
      set expenses = case when jsonb_typeof(m.expenses) = 'object' then m.expenses else '{}'::jsonb end || excluded.expenses,
          updated_at = now()
      where m.expenses is null or jsonb_typeof(m.expenses) in ('object', 'null')
    returning 1
  )
  select jsonb_build_object('ok', exists (select 1 from kaku));
$fn$;

create or replace function public.dk_keihi_kai(p_company uuid, p_shift uuid, p_kagi text, p_yen integer)
returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  with kaku as (
    insert into public.dk_shift_edits as m (shift_id, company_id, expenses, updated_at)
    select s.shift_id, s.company_id, jsonb_build_object(p_kagi, p_yen), now()
      from public.dk_shifts s
     where s.shift_id = p_shift and s.company_id = p_company
       and char_length(p_kagi) between 1 and 64
       and p_kagi not in ('toll', 'bridge', 'other', 'sales', 'trip_count', 'hours')
       and p_kagi !~ '_(yen|m|km)$'
       and p_yen >= 0
    on conflict (shift_id) do update
      set expenses = case when jsonb_typeof(m.expenses) = 'object' then m.expenses else '{}'::jsonb end || excluded.expenses,
          updated_at = now()
      where m.expenses is null or jsonb_typeof(m.expenses) in ('object', 'null')
    returning 1
  )
  select jsonb_build_object('ok', exists (select 1 from kaku));
$fn$;

revoke all on function public.dk_keihi_kuruma(uuid, date, text, text, integer) from public, anon, service_role;
grant execute on function public.dk_keihi_kuruma(uuid, date, text, text, integer) to authenticated;
revoke all on function public.dk_keihi_kai(uuid, uuid, text, integer) from public, anon, service_role;
grant execute on function public.dk_keihi_kai(uuid, uuid, text, integer) to authenticated;
