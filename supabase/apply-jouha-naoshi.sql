-- ============================================================
-- ★JOUHA 事務所の 乗車の 履歴で 現金・電子決済 の 乗車の 売上の 額を 直す（表・権限・窓・関数・直しの 履歴の 仕掛け）★ 2026-12-21
--   紙＝C:/Users/zeroa/reports/daikome_jimusho_jouha_rireki_v3.md（倉庫）・_v4.md（関数 ⑥ の「効いている」）
--     受け口＝_v3c.md・_v4.md（supabase/functions/dk-sync-jobs/index.ts の R1〜R5）・画面＝_v1b.md（nyuryoku.html）
--   決め（司さん 10-14・10-21／コンサル 12-21）：
--     ・直せるのは 現金・電子決済（denshi）の 乗車の 額だけ（0以上の 整数）。請求書の 乗車は dk_meisai_naosu の まま
--     ・最後に 直した 方が 勝つ／変えずに 送り直しなら 事務所の 額が 残る／未送信の 端末の 直しは 後で 届けば 勝つ
--     ・現金の 直しは fare_total_yen に 差＝その 日の 現金も 直る
--     ・電子決済（denshi）は denshi_meter_yen に 差＝今の 引き金 dk_denshi_uchi_kara が 打った 電子決済を 空に（今の 決まりの まま）
--   表 daikome.dk_jouha_naoshi の 行の 意味＝「事務所の 直しが 効いている」。運転手が 勝ったら 受け口が 行を 消す
--   ・書くのは 関数 public.dk_jouha_naosu（authenticated・持ち主の 会社だけ）と 受け口（service_role）だけ
--   ・事務所は 窓 public.dk_jouha_naoshi を 読むだけ（security_invoker＝持ち主の RLS）
--   ・★1つの 取引★（表だけ 出来て 誰でも 読める 間を 作らない）／★2回 流しても 落ちない★
--   ★出す 順★ この SQL を テスト・本番に 当て、本番に 表が 在るのを 読んで 確かめてから 受け口を 出す
--     （受け口は 表の 読みの 失敗で 勤務を 受け取らない＝順が 逆だと 同期が 止まる）
--   ★当てる 道具★ node scripts/apply-jouha-naoshi.mjs（見るだけ）→ --ateru（テスト線）→ --ateru --honban（本番）
--     ★道具の 順★ apply-jouha-naoshi.mjs → apply-naoshi-rireki.mjs（あちらは 表が 在る 前提で 仕掛け 66本を 数える）
--   ★直しの 履歴★ 仕掛け 3本は scripts/apply-naoshi-rireki.mjs の 名簿（TAISHO）に 足した 物と 同じ 字
--     ＝この SQL の 後で apply-naoshi-rireki.mjs を 流しても 同じ（表が 無い 倉庫で あの 道具を 流すと 1つの 取引ごと 落ちる）
--   打ち消し：受け口・画面を 先に 戻す → drop function public.dk_jouha_naosu(uuid, integer, integer, integer)
--     → drop view public.dk_jouha_naoshi → 表は 残す（中身＝事務所の 直しの 跡）
-- ============================================================
begin;

-- 1 表（鍵＝会社・端末・業務の 始め・乗車の 席）
create table if not exists daikome.dk_jouha_naoshi (
  company_id uuid not null references daikome.dk_companies(company_id) on delete cascade,
  device_id text not null,
  shift_started_at timestamptz not null,
  seq integer not null,
  trip_started_at timestamptz not null,
  amount integer not null check (amount >= 0),
  meter_yen integer not null,
  updated_at timestamptz not null default now(),
  primary key (company_id, device_id, shift_started_at, seq)
);

-- 2 権限・RLS（持ち主は 自分の 会社を select だけ・書くのは 関数と service_role だけ）
alter table daikome.dk_jouha_naoshi enable row level security;
revoke all on daikome.dk_jouha_naoshi from public, anon, authenticated;
grant select on daikome.dk_jouha_naoshi to authenticated;
grant select, insert, update, delete on daikome.dk_jouha_naoshi to service_role;
drop policy if exists dk_jouha_naoshi_owner_sel on daikome.dk_jouha_naoshi;
create policy dk_jouha_naoshi_owner_sel on daikome.dk_jouha_naoshi for select to authenticated
  using (company_id in (select c.company_id from daikome.dk_companies c where c.owner_id = auth.uid()));

-- 3 窓（事務所は 読むだけ・受け口は 読む と 消す）
--   ★create or replace view は security_invoker を 落とす★＝必ず alter を 続ける（windows-public.sql と 同じ）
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
revoke all on public.dk_jouha_naoshi from public, anon, authenticated;
grant select on public.dk_jouha_naoshi to authenticated;
grant select, delete on public.dk_jouha_naoshi to service_role;

-- 3b 止めた 会社の 書きを 断る 引き金（今 在る daikome.dk_kaisha_on_dake を 使う・apply-kaisha-on-dake.sql と 同じ 形）
--   端末の 送り（service_role・x-dk-dare device:）は 通る＝受け口の 消すは 止めない。関数が 無い 倉庫では ここで 取引ごと 落ちる
drop trigger if exists dk_kaisha_on_dake on daikome.dk_jouha_naoshi;
create trigger dk_kaisha_on_dake before insert or update or delete on daikome.dk_jouha_naoshi
  for each row execute function daikome.dk_kaisha_on_dake();

-- 4 関数（事務所の 押し 1回＝1つの 取引）
--   鍵の 順 dk_shifts（FOR NO KEY UPDATE）→ dk_trips → 表 → dk_shift_edits（shift_id の 順）
--   ① 人の 会社の 勤務か（not_yours）② 乗車が 在り payment_type が cash／denshi（invoice）
--   ③ 乗車の started_at が null＝断る（no_key）④ 勤務の fare_total_yen が null＝断る（no_total）⑤ fare_yen≠p_hikae＝chigau
--   ⑥ 表に upsert：amount・trip_started_at＝乗車の started_at・meter_yen＝
--      「効いている」行（trip_started_at＝乗車の started_at かつ amount＝今の fare_yen）が 在れば 残す／無い・効いていない＝今の fare_yen
--   ⑦ dk_trips.fare_yen ⑧ fare_total_yen に 差 ⑨ denshi なら denshi_meter_yen に 差 ⑩ その 回の uriage_yen の 手打ちを 外す
--   ★距離・件数・料金表・他の 会社の 物には 触らない★。マイナスの 額は 断る。
--   ★守り★ security definer・search_path ''（名前は 全部 書く）・anon と PUBLIC には 呼ばせない（authenticated だけ）
create or replace function public.dk_jouha_naosu(p_shift_id uuid, p_seq integer, p_amount integer, p_hikae integer)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_sh record;
  v_t record;
  v_r record;
  v_meter integer;
  v_sa integer;
  v_goukei integer;
  v_hi date;
  n_u integer := 0;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_shift_id is null or p_seq is null or p_amount is null or p_amount < 0 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;

  -- ① 人の 会社の 勤務か（鍵を 取る 前に 会社を 見る＝人の 行に 鍵を 取らない）
  select s.company_id into v_co
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id;
  if v_co is null then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;
  if not exists (
    select 1 from daikome.dk_companies c
     where c.company_id = v_co and c.owner_id = v_uid
  ) then
    return json_build_object('ok', false, 'reason', 'not_yours');
  end if;
  select s.shift_id, s.company_id, s.device_id, s.started_at, s.fare_total_yen
    into v_sh
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id
     and s.company_id = v_co
   for no key update;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  -- ② 乗車（鍵を 取る）・現金と 電子決済 だけ
  select t.trip_id, t.fare_yen, t.payment_type, t.started_at
    into v_t
    from daikome.dk_trips t
   where t.shift_id = v_sh.shift_id and t.seq = p_seq
   for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_trip');
  end if;
  if v_t.payment_type is null or v_t.payment_type not in ('cash', 'denshi') then
    return json_build_object('ok', false, 'reason', 'invoice');
  end if;
  -- ③ 始めの 時刻が 無い＝取り違えの 元（受け口は seq＋trip_started_at の 両方で 合わせる）
  if v_t.started_at is null then
    return json_build_object('ok', false, 'reason', 'no_key');
  end if;
  -- ④ 合計が 無い 勤務（古い 端末）＝受け口が 表を 効かせない
  if v_sh.fare_total_yen is null then
    return json_build_object('ok', false, 'reason', 'no_total');
  end if;
  -- ⑤ 別の 画面で 直されていた（送り直しで 変わった も 同じ）
  if v_t.fare_yen is distinct from p_hikae then
    return json_build_object('ok', false, 'reason', 'chigau', 'ima', v_t.fare_yen);
  end if;
  -- 同じ 額は 書かない（行を 作らない・手打ちを 黙って 外さない）
  if p_amount = v_t.fare_yen then
    return json_build_object('ok', true, 'updated', 0, 'shift_total', v_sh.fare_total_yen, 'uriage_hazushita', 0);
  end if;

  -- ⑥ 表の 行（鍵を 取る）。効いている 行だけ meter_yen を 残す（_v4 止め1）
  select n.trip_started_at, n.amount, n.meter_yen
    into v_r
    from daikome.dk_jouha_naoshi n
   where n.company_id = v_sh.company_id
     and n.device_id = v_sh.device_id
     and n.shift_started_at = v_sh.started_at
     and n.seq = p_seq
   for update;
  v_meter := v_t.fare_yen;
  if found then
    if v_r.trip_started_at = v_t.started_at and v_r.amount = v_t.fare_yen then
      v_meter := v_r.meter_yen;
    end if;
  end if;

  -- dk_shift_edits の 鍵（最後・shift_id の 順）。電子決済の 引き金が 同じ 車×日本時間の 日の 回を 書く＝その 範囲を 取る
  v_hi := (v_sh.started_at at time zone 'Asia/Tokyo')::date;
  perform 1
     from daikome.dk_shift_edits e
     join daikome.dk_shifts s on s.shift_id = e.shift_id
    where s.company_id = v_sh.company_id
      and s.device_id = v_sh.device_id
      and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
      and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
    order by e.shift_id
    for update of e;

  -- ★ここから 書く★（この 先の 失敗は raise＝全部 戻る・return で 返さない）
  insert into daikome.dk_jouha_naoshi
    (company_id, device_id, shift_started_at, seq, trip_started_at, amount, meter_yen, updated_at)
  values
    (v_sh.company_id, v_sh.device_id, v_sh.started_at, p_seq, v_t.started_at, p_amount, v_meter, clock_timestamp())
  on conflict (company_id, device_id, shift_started_at, seq) do update
     set trip_started_at = excluded.trip_started_at,
         amount = excluded.amount,
         meter_yen = excluded.meter_yen,
         updated_at = excluded.updated_at;

  v_sa := p_amount - v_t.fare_yen;
  -- ⑦ 乗車の 額（距離には 触らない）
  update daikome.dk_trips t set fare_yen = p_amount where t.trip_id = v_t.trip_id;
  -- ⑧ 業務の 合計に 差（請求書の 行と 別の 乗車＝合計の 他の 部分を 触らない・_v4 その他）
  update daikome.dk_shifts s
     set fare_total_yen = s.fare_total_yen + v_sa
   where s.shift_id = v_sh.shift_id
  returning s.fare_total_yen into v_goukei;
  -- ⑨ 電子決済（denshi）なら メーターの 電子決済に 差（引き金 dk_denshi_uchi_kara が 打った 電子決済を 空に＝今の 決まり）
  if v_t.payment_type = 'denshi' then
    update daikome.dk_shifts s
       set denshi_meter_yen = coalesce(s.denshi_meter_yen, 0) + v_sa
     where s.shift_id = v_sh.shift_id;
  end if;
  -- ⑩ その 回の 売上の 手打ちを 外す（10-14「最後に 直した 方が 勝つ」・dk_meisai_naosu ⑦と 同じ）
  update daikome.dk_shift_edits e
     set uriage_yen = null, uriage_at = null
   where e.shift_id = v_sh.shift_id
     and e.uriage_yen is not null;
  get diagnostics n_u = row_count;

  return json_build_object(
    'ok', true,
    'updated', 1,
    'shift_total', v_goukei,
    'meter_yen', v_meter,
    'denshi', v_t.payment_type = 'denshi',
    'uriage_hazushita', n_u
  );
end;
$fn$;

revoke all on function public.dk_jouha_naosu(uuid, integer, integer, integer) from public, anon;
grant execute on function public.dk_jouha_naosu(uuid, integer, integer, integer) to authenticated;

-- 5 直しの 履歴の 仕掛け（scripts/apply-naoshi-rireki.mjs の shikake() と 同じ 字）
create or replace trigger dk_naoshi_dk_jouha_naoshi_i after insert on daikome.dk_jouha_naoshi referencing new table as naoshi_ato for each statement execute function daikome.dk_naoshi_kiroku();
create or replace trigger dk_naoshi_dk_jouha_naoshi_u after update on daikome.dk_jouha_naoshi referencing old table as naoshi_mae new table as naoshi_ato for each statement execute function daikome.dk_naoshi_kiroku();
create or replace trigger dk_naoshi_dk_jouha_naoshi_d after delete on daikome.dk_jouha_naoshi referencing old table as naoshi_mae for each statement execute function daikome.dk_naoshi_kiroku();

-- 6 窓を 倉庫の API に 知らせる
notify pgrst, 'reload schema';

commit;
