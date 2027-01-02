-- ============================================================
-- ★請求書＝車×日に 1額：書く 口・知らせる 口・額の 判じと、順の 表を 見る 今ある 口 4つ★ 2027-01-02（B2・B3・B4・B8）
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_b2_v7.md・b3_v7・b4_v7・b8_v7・b10_v10
--   額は daikome.dk_manual_days.seikyu_yen だけ。書くのは public.dk_seikyu_hi だけ（★閉じて 作る★＝開けるのは B10 の ⑤）
--   ★当てる 順★ apply-te-jun.sql → ★これ★ を 1つの 取引で（B10 の ①・道具＝scripts/apply-te-jun.mjs）
--   ★下の 4つの 関数の 今の 形は ここ★（前の ファイルを ①の 後に 流すと 前の 形に 戻る）：
--     public.dk_shift_hazusu（前＝apply-k2-shift-hazusu.sql）・public.dk_meisai_naosu（apply-meisai-naosu.sql）
--     public.dk_te_gyou_hazusu（apply-te-gyou.sql）・daikome.dk_torikeshi_ireru（apply-torikeshi-ireru.sql）
--   呼べる 人は 前の まま（create or replace は 権限を 変えない）。戻す＝modosu-te-jun.sql（引き金と 同じ 取引で 4つとも 前の 形に）
-- ============================================================

-- 倉庫の 時計（画面が 打った 時刻を 倉庫の 時計に 直す 為）
create or replace function public.dk_ima()
returns timestamptz language sql volatile security invoker set search_path = '' as $fn$
  select clock_timestamp();
$fn$;
revoke all on function public.dk_ima() from public, anon, service_role;
grant execute on function public.dk_ima() to authenticated;

-- ★車日の 鍵を 全部★：乗車 → 勤務（id 順・外した 回も）→ 回の 直し（id 順）→ 手の 行 → 車日の 鍵
--   p_tsukuru＝手の 行が 無ければ 空の 行を 作る。返り＝自分が 作ったか
create or replace function daikome.dk_te_hi_kagi(p_company uuid, p_date date, p_device text, p_tsukuru boolean)
returns boolean language plpgsql security definer set search_path = '' as $fn$
declare
  v_kara timestamptz := p_date::timestamp at time zone 'Asia/Tokyo';
  v_made timestamptz := (p_date + 1)::timestamp at time zone 'Asia/Tokyo';
  v_n integer := 0;
begin
  perform 1 from daikome.dk_trips t
    where t.shift_id in (select s.shift_id from daikome.dk_shifts s
      where s.company_id = p_company and s.device_id = p_device and s.started_at >= v_kara and s.started_at < v_made)
    order by t.shift_id, t.trip_id for no key update;
  perform 1 from daikome.dk_shifts s
    where s.company_id = p_company and s.device_id = p_device and s.started_at >= v_kara and s.started_at < v_made
    order by s.shift_id for no key update;
  perform 1 from daikome.dk_shift_edits e
    where e.shift_id in (select s.shift_id from daikome.dk_shifts s
      where s.company_id = p_company and s.device_id = p_device and s.started_at >= v_kara and s.started_at < v_made)
    order by e.shift_id for update;
  if p_tsukuru then
    insert into daikome.dk_manual_days (company_id, work_date, device_id) values (p_company, p_date, p_device)
    on conflict (company_id, work_date, device_id) do nothing;
    get diagnostics v_n = row_count;
  end if;
  perform 1 from daikome.dk_manual_days m
    where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device for update;
  perform daikome.dk_te_kagi(p_company, p_date, p_device);
  return v_n > 0;
end;
$fn$;

-- ★★書く 口（車×日の 請求書の 額）★★
--   p_yen＝0〜99,999,999 の 整数・null＝消す／p_uchi＝打った 時刻（倉庫の 時計）／p_mita＝画面が 見た 最後の 番号（窓の seikyu_ban・無ければ null）
--   返り {ok, reason, yen, koto, ban, okureta, ima}。reason＝dame（頼みが おかしい）・ato（後の 直しが 在る＝何も 書いて いない・yen と ban は 今の 物）
--     okureta＝打った 時刻より 後の 事が 在った（ato で false＝見ていない 額を 消そうとした）
create or replace function public.dk_seikyu_hi(p_date date, p_device text, p_yen numeric, p_uchi timestamptz, p_mita bigint)
returns json language plpgsql security definer set search_path = '' as $fn$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_ima timestamptz := clock_timestamp();
  v_tsukutta boolean;
  v_yen integer; -- 今の 手の 額
  v_ban bigint; -- 最後の 番号と 時刻（nao も 含む）
  v_toki timestamptz;
  v_okureta boolean;
  v_koto text;
begin
  select c.company_id into v_co from daikome.dk_companies c where c.owner_id = v_uid;
  if v_uid is null or v_co is null
     or p_date is null or not isfinite(p_date)
     or (p_yen is not null and (p_yen between 0 and 99999999 and p_yen = trunc(p_yen)) is not true)
     or p_uchi is null or not isfinite(p_uchi)
     or p_uchi < v_ima - interval '1 day' or p_uchi > v_ima + interval '5 minutes'
     -- 居ない 車＝端末・車の 名前・勤務の どれにも 無い（消した 車の 前の 日は 直せる）
     or not (exists (select 1 from daikome.dk_company_devices d where d.company_id = v_co and d.device_id = p_device)
       or exists (select 1 from daikome.dk_device_labels l where l.company_id = v_co and l.device_id = p_device)
       or exists (select 1 from daikome.dk_shifts s where s.company_id = v_co and s.device_id = p_device)) then
    return json_build_object('ok', false, 'reason', 'dame', 'yen', null, 'koto', null, 'ban', null, 'okureta', false, 'ima', v_ima);
  end if;

  v_tsukutta := daikome.dk_te_hi_kagi(v_co, p_date, p_device, true);
  -- ★鍵の 後の 別の 文で 読む★
  select m.seikyu_yen into v_yen from daikome.dk_manual_days m
   where m.company_id = v_co and m.work_date = p_date and m.device_id = p_device;
  select j.ban, j.toki into v_ban, v_toki from daikome.dk_te_jun j
   where j.company_id = v_co and j.work_date = p_date and j.device_id = p_device and j.koumoku = 'seikyu'
   order by j.ban desc limit 1;
  v_ima := clock_timestamp();
  v_okureta := coalesce(v_toki > p_uchi, false);

  -- 見た 番号が 最後の 番号と 同じ＝通す。違う 時：消す＝今の 額が 在れば 断る／額＝後の 直しが 在れば 断る
  if v_ban is distinct from p_mita and (case when p_yen is null then v_yen is not null else v_okureta end) then
    if v_tsukutta then
      perform set_config('dk.seikyu_hi', '1', true);
      delete from daikome.dk_manual_days m where m.company_id = v_co and m.work_date = p_date and m.device_id = p_device;
      perform set_config('dk.seikyu_hi', '', true);
    end if;
    return json_build_object('ok', false, 'reason', 'ato', 'yen', v_yen,
      'koto', daikome.dk_te_saigo(v_co, p_date, p_device, 'seikyu'), 'ban', v_ban, 'okureta', v_okureta, 'ima', v_ima);
  end if;

  perform set_config('dk.seikyu_hi', '1', true);
  if p_yen is null and v_tsukutta then
    delete from daikome.dk_manual_days m where m.company_id = v_co and m.work_date = p_date and m.device_id = p_device;
  else
    update daikome.dk_manual_days m set seikyu_yen = p_yen::integer, updated_at = now()
     where m.company_id = v_co and m.work_date = p_date and m.device_id = p_device;
  end if;
  -- ★0行＝書けて いない のに ok を 返さない★（鍵を 取る 間に 他の 画面が 行を 消した）。raise＝全部 戻る・画面は「保存できませんでした」。perform が found を 変える ので すぐ 後で 見る
  if not found then
    raise exception 'dk_seikyu_hi: 手の 行が 無い（他の 画面が 消した）';
  end if;
  perform set_config('dk.seikyu_hi', '', true);
  -- 回の 古い 額は 外した 回も 全部 空（回の 額が 残ると そちらが 勝つ）
  update daikome.dk_shift_edits e set seikyu_yen = null
   where e.seikyu_yen is not null
     and e.shift_id in (select s.shift_id from daikome.dk_shifts s
       where s.company_id = v_co and s.device_id = p_device
         and s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo'));
  v_koto := case when p_yen is null then 'keshi' else 'gaku' end;
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto, toki)
  values (v_co, p_date, p_device, 'seikyu', v_koto, greatest(v_toki, least(p_uchi, v_ima)))
  returning ban into v_ban;
  return json_build_object('ok', true, 'reason', null, 'yen', p_yen::integer, 'koto', v_koto, 'ban', v_ban, 'okureta', v_okureta, 'ima', v_ima);
end;
$fn$;
revoke all on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) from public, anon, authenticated, service_role;

-- ── 知らせ（直しで 負けた 額）────────────────────────────
-- 「知らせる 行」を 取る＝maketa_yen が 在る・まだ 知らせて いない・最後の gaku・keshi より 後の make。
--   当たる 行＝moto が p_moto に 在る 物 または 車日が p_hi（[{d,v}]）に 在る 物。返り＝車日ごとに 1行（zero＝負けた 額が 0円）
create or replace function daikome.dk_te_shirase_toru(p_company uuid, p_hi jsonb, p_moto uuid[])
returns table (work_date date, device_id text, zero boolean)
language plpgsql security definer set search_path = '' as $fn$
begin
  return query
  with ateru as (
    select j.ban from daikome.dk_te_jun j
     where j.company_id = p_company and j.koumoku = 'seikyu' and j.koto = 'make' and j.maketa_yen is not null and not j.tsugeta
       and (j.moto = any (p_moto)
         or exists (select 1 from jsonb_to_recordset(coalesce(p_hi, '[]'::jsonb)) h(d date, v text) where h.d = j.work_date and h.v = j.device_id))
       and not exists (select 1 from daikome.dk_te_jun g
         where g.company_id = j.company_id and g.work_date = j.work_date and g.device_id = j.device_id
           and g.koumoku = 'seikyu' and g.koto in ('gaku', 'keshi') and g.ban > j.ban)
     order by j.ban for update
  ), toru as (
    update daikome.dk_te_jun j set tsugeta = true from ateru a where j.ban = a.ban
    returning j.work_date as d, j.device_id as v, j.maketa_yen as y
  )
  select t.d, t.v, bool_and(t.y = 0) from toru t group by 1, 2;
end;
$fn$;

-- 1つの 車日の「事務所の 額が 外れた」：回の 古い 額（p_ids の 回）を 空に ＋ 知らせる 行を 取る。返り＝null（何も 無い）・0（0円だけ）・1
create or replace function daikome.dk_te_hazushi(p_company uuid, p_date date, p_device text, p_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $fn$
declare
  v_zero boolean;
  v_shirase boolean;
begin
  perform 1 from daikome.dk_shift_edits e where e.shift_id = any (p_ids) order by e.shift_id for update;
  select bool_and(e.seikyu_yen = 0) into v_zero
    from daikome.dk_shift_edits e where e.shift_id = any (p_ids) and e.seikyu_yen is not null;
  update daikome.dk_shift_edits e set seikyu_yen = null where e.shift_id = any (p_ids) and e.seikyu_yen is not null;
  select bool_and(t.zero) into v_shirase
    from daikome.dk_te_shirase_toru(p_company, jsonb_build_array(jsonb_build_object('d', p_date, 'v', p_device)), null) t;
  return case when v_zero is null and v_shirase is null then null
    when coalesce(v_zero, true) and coalesce(v_shirase, true) then 0 else 1 end;
end;
$fn$;

-- ★知らせるだけの 口★（請求書アプリが 保存の 後に 呼ぶ）：額は 何も 消さない・車名は 使わない
--   車日＝p_ids の ダイコメ発の 明細の 勤務の 日（消した 行・日を 移した 行・車名 なしでも 引く）。1度 出したら 2度は 出ない
create or replace function public.dk_seikyu_shirase(p_ids uuid[])
returns json language plpgsql security definer set search_path = '' as $fn$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_hi jsonb;
  v_n integer;
  v_n0 integer;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  begin
    select c.company_id into v_co from daikome.dk_companies c where c.owner_id = v_uid and c.status = 'on';
    if v_co is null then
      return json_build_object('ok', true, 'n', 0, 'n0', 0);
    end if;
    select jsonb_agg(distinct jsonb_build_object('d', (s.started_at at time zone 'Asia/Tokyo')::date, 'v', s.device_id)) into v_hi
      from (
        select split_part(m.extra ->> 'dk_ref', ':', 1) as dev,
            'epoch'::timestamptz + (case when m.extra ->> 'dk_ref' ~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$'
              then split_part(m.extra ->> 'dk_ref', ':', 2)::bigint end) * interval '1 millisecond' as t0
          from daikou.meisai m
         where m.id = any (p_ids) and m.user_id = v_uid and m.extra ->> 'dk_source' = 'daikome'
      ) r
      join daikome.dk_shifts s on s.company_id = v_co and s.device_id = r.dev
       and s.started_at >= r.t0 and s.started_at < r.t0 + interval '1 millisecond';
    select count(*), count(*) filter (where t.zero) into v_n, v_n0 from daikome.dk_te_shirase_toru(v_co, v_hi, p_ids) t;
    return json_build_object('ok', true, 'n', v_n, 'n0', v_n0);
  exception when others then
    return json_build_object('ok', false, 'reason', 'error'); -- 印は 戻る＝次の 口で 出る
  end;
end;
$fn$;
revoke all on function public.dk_seikyu_shirase(uuid[]) from public, anon, service_role;
grant execute on function public.dk_seikyu_shirase(uuid[]) to authenticated;

-- Edge dk-fix-fare の ⑥（service_role だけ）：回の 古い 額を 空に ＋ 知らせる 行を 取る（1取引・車日で 1）
create or replace function public.dk_seikyu_shirase_hi(p_company uuid, p_device text, p_date date)
returns json language plpgsql security definer set search_path = '' as $fn$
declare
  v_ids uuid[];
  v_r integer;
begin
  select array_agg(s.shift_id) into v_ids from daikome.dk_shifts s
   where s.company_id = p_company and s.device_id = p_device and s.excluded is not true
     and s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
     and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo');
  v_r := daikome.dk_te_hazushi(p_company, p_date, p_device, v_ids);
  return json_build_object('n', (v_r is not null)::integer, 'n0', (v_r is not distinct from 0)::integer);
end;
$fn$;
revoke all on function public.dk_seikyu_shirase_hi(uuid, text, date) from public, anon, authenticated;
grant execute on function public.dk_seikyu_shirase_hi(uuid, text, date) to service_role;

-- ── 今ある 口（順の 表を 見る 形に）─────────────────────
-- ★手の行を 保存した 後★：消す 物・条件・早い 帰りは 今の まま。数は 車日で 1（回の 古い 額と 知らせる 行を 合わせて）
create or replace function public.dk_te_gyou_hazusu(p_ids uuid[], p_mae jsonb)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_k record;
  v_shid uuid;
  v_sh record;
  v_hi date;
  v_ids uuid[];
  v_c integer;
  v_n integer := 0;
  v_n0 integer := 0;
  v_old boolean := false;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  begin
    if not exists (select 1 from daikome.dk_companies c where c.owner_id = v_uid) then
      return json_build_object('ok', false, 'reason', 'no_company');
    end if;
    if not exists (select 1 from daikome.dk_companies c where c.owner_id = v_uid and c.status = 'on') then
      return json_build_object('ok', false, 'reason', 'off');
    end if;

    for v_k in
      select x.car, x.hi, bool_or(x.ima) as ima
        from (
          select btrim(m.extra ->> 'dk_car') as car, m.date as hi, true as ima
            from daikou.meisai m
           where m.id = any (coalesce(p_ids, array[]::uuid[]))
             and m.user_id = v_uid
             and coalesce(m.extra ->> 'dk_source', '') = ''
             and coalesce(m.extra ->> 'dk_ref', '') = ''
             and btrim(coalesce(m.extra ->> 'dk_car', '')) <> ''
             and m.date is not null
             -- 駐車場代の 行は 請求書の 額に 入らない＝外さない（6番・行ごとに 決める。前が 駐車場代の 行は 請求書アプリが p_mae に 入れない）
             and not daikome.dk_chusha(m.destination, m.extra)
          union all
          select btrim(e ->> 'car'), (e ->> 'date')::date, false
            from jsonb_array_elements(
                   case when jsonb_typeof(p_mae) = 'array' then p_mae else '[]'::jsonb end
                 ) e
           where jsonb_typeof(e) = 'object'
             and btrim(coalesce(e ->> 'car', '')) <> ''
             and coalesce(e ->> 'date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        ) x
       group by x.car, x.hi
       order by x.hi, x.car
    loop
      -- 今の 行の 車の 名前が 持ち主の どの 車（消した 車も）にも 無い＝請求書アプリの 名前が 古い
      if v_k.ima and not exists (
        select 1
          from daikome.dk_device_labels l
          join daikome.dk_companies c on c.company_id = l.company_id and c.owner_id = v_uid
         where btrim(coalesce(l.label, '')) = v_k.car
      ) then
        v_old := true;
        continue;
      end if;
      v_shid := daikome.dk_te_gyou_shift(v_uid, v_k.car, v_k.hi);
      continue when v_shid is null;
      select s.company_id, s.device_id into v_sh
        from daikome.dk_shifts s
       where s.shift_id = v_shid;
      v_hi := v_k.hi;
      select array_agg(s.shift_id order by s.shift_id) into v_ids
        from daikome.dk_shifts s
       where s.company_id = v_sh.company_id
         and s.device_id = v_sh.device_id
         and s.excluded is not true
         and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo');
      v_c := daikome.dk_te_hazushi(v_sh.company_id, v_hi, v_sh.device_id, v_ids);
      v_n := v_n + (v_c is not null)::integer;
      v_n0 := v_n0 + (v_c is not distinct from 0)::integer;
    end loop;
  exception when others then
    return json_build_object(
      'ok', false,
      'reason', case when sqlerrm = 'dk_company_off' then 'off' else 'error' end
    );
  end;
  if v_old then
    return json_build_object('ok', false, 'reason', 'old_name', 'n', v_n, 'n0', v_n0);
  end if;
  return json_build_object('ok', true, 'n', v_n, 'n0', v_n0);
end;
$fn$;

-- ★入力から 明細を 直す★：鍵の 順＝乗車 → 勤務 → 回の 直し → 明細（前は 明細が 先＝電子決済の 保存・dk-fix-fare と 輪に なった）
create or replace function public.dk_meisai_naosu(p_meisai_id uuid, p_amount integer, p_hikae integer)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_m record;
  v_ref text;
  v_dev text;
  v_ms bigint;
  v_seq integer;
  v_co uuid;
  v_sh record;
  v_trip uuid;
  v_goukei integer;
  v_extra jsonb;
  v_hi date;
  v_ids uuid[];
  n_u integer := 0;
  n_s integer := 0;
  n_s0 integer := 0; -- うち 0円 2026-11-15
  v_zen uuid[]; -- その 車日の 全部の 回（鍵）
  v_ato record; -- 鍵の 後の 明細
  v_hz integer; -- dk_te_hazushi の 返り
  v_te_sh uuid; -- 手の行の 回 2026-12-13 TEGYOU
  v_te record;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_meisai_id is null or p_amount is null or p_amount < 0 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;

  -- ① 明細の 行。★ここでは 鍵を 取らない★（順＝乗車→勤務→回の 直し→明細。鍵の 後に もう1度 読んで 比べる）
  select m.id, m.user_id, m.amount, m.extra, m.deleted_at, m.date, m.destination
    into v_m
    from daikou.meisai m
   where m.id = p_meisai_id;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_row');
  end if;
  if v_m.user_id is distinct from v_uid then
    return json_build_object('ok', false, 'reason', 'not_yours');
  end if;
  if v_m.deleted_at is not null then
    return json_build_object('ok', false, 'reason', 'deleted');
  end if;
  -- ② 別の 画面で 直されていた
  if v_m.amount is distinct from p_hikae then
    return json_build_object('ok', false, 'reason', 'chigau', 'ima', v_m.amount);
  end if;

  v_extra := coalesce(v_m.extra, '{}'::jsonb);

  -- ★手の行の 枝★ 2026-12-13 TEGYOU v5.1（dk_source の 判じより 前）
  --   請求書アプリで 手で 足した 車つきの 行（dk_source・dk_ref 無し・dk_car 在り）＝結びの 決まり daikome.dk_te_gyou_shift で 回を 探す
  --   直すのは 明細の 額だけ（代行・業務の 合計・売上は 触らない）＋ その 車×日の 請求書の 手打ちを 自分で 外して 数える
  if coalesce(v_extra ->> 'dk_source', '') = ''
     and coalesce(v_extra ->> 'dk_ref', '') = ''
     and btrim(coalesce(v_extra ->> 'dk_car', '')) <> '' then
    v_te_sh := daikome.dk_te_gyou_shift(v_uid, v_extra ->> 'dk_car', v_m.date);
    if v_te_sh is null then
      return json_build_object('ok', false, 'reason', 'no_shift');
    end if;
    select s.company_id, s.device_id into v_te
      from daikome.dk_shifts s
     where s.shift_id = v_te_sh;
    perform 1
       from daikome.dk_shifts s
      where s.company_id = v_te.company_id
        and s.device_id = v_te.device_id
        and s.started_at >= (v_m.date::timestamp at time zone 'Asia/Tokyo')
        and s.started_at < ((v_m.date + 1)::timestamp at time zone 'Asia/Tokyo')
      order by s.shift_id
      for no key update;
    select array_agg(s.shift_id order by s.shift_id) into v_ids
      from daikome.dk_shifts s
     where s.company_id = v_te.company_id
       and s.device_id = v_te.device_id
       and s.excluded is not true
       and s.started_at >= (v_m.date::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((v_m.date + 1)::timestamp at time zone 'Asia/Tokyo');
    perform 1
       from daikome.dk_shift_edits e
      where e.shift_id = any (v_ids)
      order by e.shift_id
      for update;
    -- 明細の 鍵を 取って もう1度 読む（待っている 間に 直された・消された＝何も しない）
    select m.amount, m.extra, m.deleted_at, m.date, m.destination into v_ato
      from daikou.meisai m
     where m.id = p_meisai_id
     for update;
    if not found then
      return json_build_object('ok', false, 'reason', 'no_row');
    end if;
    if v_ato.deleted_at is not null then
      return json_build_object('ok', false, 'reason', 'deleted');
    end if;
    if v_ato.amount is distinct from v_m.amount or v_ato.extra is distinct from v_m.extra
       or v_ato.date is distinct from v_m.date or v_ato.destination is distinct from v_m.destination then
      return json_build_object('ok', false, 'reason', 'chigau', 'ima', v_ato.amount);
    end if;
    -- ★ここから 書く★（失敗は raise＝全部 戻る）
    update daikou.meisai m
       set amount = p_amount
     where m.id = p_meisai_id;
    -- 駐車場代の 行（6番 2026-12-14）は 請求書の 額に 入らない＝直しても 手打ちの 請求書の 額は 外さない
    if daikome.dk_chusha(v_m.destination, v_extra) then
      n_s := 0;
      n_s0 := 0;
    else
      v_hz := daikome.dk_te_hazushi(v_te.company_id, v_m.date, v_te.device_id, v_ids);
      n_s := (v_hz is not null)::integer;
      n_s0 := (v_hz is not distinct from 0)::integer;
    end if;
    return json_build_object(
      'ok', true,
      'te', true,
      'updated', 1,
      'uriage_hazushita', 0,
      'seikyu_hazushita', n_s,
      'seikyu_zero_hazushita', n_s0
    );
  end if;

  -- ③ ダイコメから 来た 行か・dk_ref の 形（窓 dk_meisai_gyoumu_goukei と 同じ 形）
  if (v_extra ->> 'dk_source') is distinct from 'daikome' then
    return json_build_object('ok', false, 'reason', 'not_daikome');
  end if;
  v_ref := v_extra ->> 'dk_ref';
  if v_ref is null or v_ref !~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$' then
    return json_build_object('ok', false, 'reason', 'bad_ref');
  end if;
  v_dev := split_part(v_ref, ':', 1);
  v_ms := split_part(v_ref, ':', 2)::bigint;
  v_seq := split_part(v_ref, ':', 3)::integer;

  select c.company_id into v_co
    from daikome.dk_companies c
   where c.owner_id = v_uid;
  if v_co is null then
    return json_build_object('ok', false, 'reason', 'no_company');
  end if;
  if not exists (
    select 1 from daikome.dk_company_devices d
     where d.company_id = v_co and d.device_id = v_dev
  ) then
    return json_build_object('ok', false, 'reason', 'unknown_device');
  end if;

  -- 業務（端末＋業務開始の 瞬間＝dk-fix-fare の new Date(ms).toISOString() の eq と 同じ）
  select s.shift_id, s.started_at, s.excluded
    into v_sh
    from daikome.dk_shifts s
   where s.company_id = v_co
     and s.device_id = v_dev
     and s.started_at = 'epoch'::timestamptz + v_ms * interval '1 millisecond';
  if not found then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  select t.trip_id into v_trip
    from daikome.dk_trips t
   where t.shift_id = v_sh.shift_id and t.seq = v_seq
   for update;
  if v_trip is null then
    return json_build_object('ok', false, 'reason', 'no_trip');
  end if;
  -- 勤務（その 車日の 全部の 回）→ 回の 直し → 明細
  v_hi := (v_sh.started_at at time zone 'Asia/Tokyo')::date;
  select array_agg(x.shift_id) into v_zen from (
    select s.shift_id
      from daikome.dk_shifts s
     where s.company_id = v_co
       and s.device_id = v_dev
       and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
       and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
     order by s.shift_id
     for no key update
  ) x;
  select s.shift_id, s.started_at, s.excluded into v_sh
    from daikome.dk_shifts s where s.shift_id = v_sh.shift_id;
  perform 1
     from daikome.dk_shift_edits e
    where e.shift_id = any (v_zen)
    order by e.shift_id
    for update;
  -- 明細の 鍵を 取って もう1度 読む（待っている 間に 直された・消された＝何も しない）
  select m.amount, m.extra, m.deleted_at, m.date, m.destination into v_ato
    from daikou.meisai m
   where m.id = p_meisai_id
   for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_row');
  end if;
  if v_ato.deleted_at is not null then
    return json_build_object('ok', false, 'reason', 'deleted');
  end if;
  if v_ato.amount is distinct from v_m.amount or v_ato.extra is distinct from v_m.extra
     or v_ato.date is distinct from v_m.date or v_ato.destination is distinct from v_m.destination then
    return json_build_object('ok', false, 'reason', 'chigau', 'ima', v_ato.amount);
  end if;

  -- ★ここから 書く★（この 先の 失敗は raise＝全部 戻る・return で 返さない）
  -- ④ 明細の 額（0円に した＝0円と 決めた 印・前から 0 なら 触らない・0 で なければ 外す＝saveEdit と 同じ）
  update daikou.meisai m
     set amount = p_amount,
         extra = case
                   when p_amount <> 0 then v_extra - 'ryokin_0_kimeta'
                   when p_hikae is distinct from 0 then v_extra || '{"ryokin_0_kimeta": true}'::jsonb
                   else v_extra
                 end
   where m.id = p_meisai_id;

  -- ⑤ 代行の 額（距離には 触らない）
  update daikome.dk_trips t set fare_yen = p_amount where t.trip_id = v_trip;

  -- ⑥ 業務の 合計（鍵を 取った 後の 別の 文で 数える）
  select coalesce(sum(t.fare_yen), 0)::integer into v_goukei
    from daikome.dk_trips t
   where t.shift_id = v_sh.shift_id;
  update daikome.dk_shifts s set fare_total_yen = v_goukei where s.shift_id = v_sh.shift_id;

  -- 外す 先の 回（その 回＋ excluded で なければ 同じ 車×日本時間の 日の excluded で ない 回）
  if v_sh.excluded is true then
    v_ids := array[v_sh.shift_id];
  else
    select array_agg(x.shift_id order by x.shift_id) into v_ids
      from (
        select s.shift_id
          from daikome.dk_shifts s
         where s.company_id = v_co
           and s.device_id = v_dev
           and s.started_at >= (v_hi::timestamp at time zone 'Asia/Tokyo')
           and s.started_at < ((v_hi + 1)::timestamp at time zone 'Asia/Tokyo')
           and s.excluded is not true
        union
        select v_sh.shift_id
      ) x;
  end if;

  -- ⑦ その 回の 売上の 手打ちを 外す（10-14「最後に 直した 方が 勝つ」）
  update daikome.dk_shift_edits e
     set uriage_yen = null, uriage_at = null
   where e.shift_id = v_sh.shift_id
     and e.uriage_yen is not null;
  get diagnostics n_u = row_count;

  -- ⑧ 請求書の 手打ちを 外す（入力の 請求書の 欄は 車×日＝その 日の 回 全部・excluded の 回は 欄に 入らない＝外さない）
  --   ★うち 0 の 数★ 2026-11-15 司さん「0 も 外す・知らせで 分ける」（行は 上の for update で 錠を 取った 後＝間に 変わらない）
  if v_sh.excluded is not true then
    v_hz := daikome.dk_te_hazushi(v_co, v_hi, v_dev, v_ids);
    n_s := (v_hz is not null)::integer;
    n_s0 := (v_hz is not distinct from 0)::integer;
  end if;

  return json_build_object(
    'ok', true,
    'updated', 1,
    'shift_total', v_goukei,
    'uriage_hazushita', n_u,
    'seikyu_hazushita', n_s,
    'seikyu_zero_hazushita', n_s0
  );
end;
$fn$;

-- ★回を 外す／戻す★：その 車日の 鍵を 全部 取り、外すと 有効な 回が 0に なる 時だけ 手の 請求書の 額を 見る
create or replace function public.dk_shift_hazusu(p_shift_id uuid, p_hazusu boolean)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_sh record;
  v_e record;
  v_soto boolean := false;
  v_kv record;
  v_n numeric;
  v_kazu numeric;
  v_jissha numeric;
  v_ji text := to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI');
  v_te boolean := false;  -- この 回に 結んだ 手の行（請求書アプリで 手で 足した 行）が 在る 2026-12-13 TEGYOU
  v_hi date; -- 車日（日本の 日）
  v_md record; -- 手の 行
  v_koto text; -- 請求書の 最後の 事（nao を 飛ばす）
  v_utsuru boolean := false;  -- 同じ 車・同じ 日に 外していない 別の 回が 在る（外すと 手の行は そちらへ 結び直る）
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_shift_id is null or p_hazusu is null then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  select c.company_id into v_co
    from daikome.dk_companies c
   where c.owner_id = v_uid;
  if v_co is null then
    return json_build_object('ok', false, 'reason', 'no_company');
  end if;

  select s.device_id, (s.started_at at time zone 'Asia/Tokyo')::date as hi into v_sh
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id
     and s.company_id = v_co;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;
  -- ★その 車日の 全部の 回の 鍵★（2画面で r1・r2 を 同時に 外しても 1つずつ）。読むのは 鍵の 後
  v_hi := v_sh.hi;
  perform daikome.dk_te_hi_kagi(v_co, v_hi, v_sh.device_id, false);
  select s.shift_id, s.excluded, s.ended_at, s.trip_count, s.actual_total_m, s.fare_total_yen,
         s.device_id, s.started_at
    into v_sh
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id
     and s.company_id = v_co;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_shift');
  end if;

  -- 同じ値なら 何もしない（2度押し・2タブ）
  if v_sh.excluded is not distinct from p_hazusu then
    return json_build_object('ok', true, 'changed', false);
  end if;

  if p_hazusu then
    if v_sh.ended_at is null then
      return json_build_object('ok', false, 'reason', 'running');
    end if;

    select e.* into v_e
      from daikome.dk_shift_edits e
     where e.shift_id = p_shift_id;

    -- ★手の行★ 2026-12-13 TEGYOU v5.1 K2：手の行は 移る 先（同じ 車・同じ 日の 外していない 別の 回）が 在る 時だけ 断りに 使わない
    v_te := exists (select 1 from public.dk_meisai_gyou g where g.shift_id = p_shift_id and g.te is true);
    v_utsuru := exists (
      select 1 from daikome.dk_shifts s
       where s.company_id = v_co
         and s.device_id = v_sh.device_id
         and s.shift_id <> p_shift_id
         and s.excluded is not true
         and s.started_at >= (((v_sh.started_at at time zone 'Asia/Tokyo')::date)::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((((v_sh.started_at at time zone 'Asia/Tokyo')::date) + 1)::timestamp at time zone 'Asia/Tokyo')
    );

    -- 回数・実車距離は 事務所の 直しが在れば 直し（UriageAgg.kazuOf と 同じ）
    v_kazu := coalesce(v_e.trip_count_naoshi, v_sh.trip_count);
    v_jissha := coalesce(v_e.actual_total_m_naoshi, v_sh.actual_total_m);

    if exists (select 1 from daikome.dk_trips t where t.shift_id = p_shift_id)
       or v_kazu is null or v_kazu > 0
       or v_jissha is null or v_jissha > 0
       or v_sh.fare_total_yen is null or v_sh.fare_total_yen > 0
       or exists (select 1 from public.dk_meisai_gyou g where g.shift_id = p_shift_id and g.te is not true)
       or (v_te and not v_utsuru)
       or exists (select 1 from daikome.dk_torikeshi x where x.company_id = v_co and x.device_id = v_sh.device_id and x.shift_started_at = v_sh.started_at)
    then
      return json_build_object('ok', false, 'reason', 'has_trips');
    end if;

    if v_e.shift_id is not null then
      if coalesce(v_e.expenses, '{}'::jsonb) <> '{}'::jsonb then
        if jsonb_typeof(v_e.expenses) <> 'object' then
          v_soto := true;  -- 読めない形＝在る 側に 倒す
        else
          for v_kv in select k, v from jsonb_each(v_e.expenses) as x(k, v) loop
            continue when v_kv.k in ('toll', 'bridge', 'other');
            if jsonb_typeof(v_kv.v) = 'null' then
              continue;
            elsif jsonb_typeof(v_kv.v) = 'number' then
              v_n := (v_kv.v #>> '{}')::numeric;
            elsif jsonb_typeof(v_kv.v) = 'string' and (v_kv.v #>> '{}') ~ '^\s*$' then
              continue;
            elsif jsonb_typeof(v_kv.v) = 'string' and (v_kv.v #>> '{}') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then
              v_n := trim(v_kv.v #>> '{}')::numeric;
            else
              v_soto := true;  -- 読めない値＝在る 側に 倒す
              exit;
            end if;
            if v_n > 0 then
              v_soto := true;
              exit;
            end if;
          end loop;
        end if;
      end if;

      if coalesce(v_e.uriage_yen, 0) > 0
         or coalesce(v_e.seikyu_yen, 0) > 0
         or (v_e.seikyu_yen = 0 and v_te)  -- 手の行を 0（請求書 なし）と 打った 印 2026-12-13 TEGYOU
         or coalesce(v_e.denshi_yen, 0) > 0
         or coalesce(v_e.trip_count_naoshi, 0) > 0
         or coalesce(v_e.actual_total_m_naoshi, 0) > 0
         or coalesce(v_e.total_distance_m_naoshi, 0) > 0
         or v_e.denshi_uchi_yen is not null  -- 打った 電子決済（0 も 外させない）2026-12-19 DENSHI1
         or coalesce(v_e.toll_yen, 0) > 0
         or coalesce(v_e.bridge_yen, 0) > 0
         or coalesce(v_e.other_yen, 0) > 0
         or v_soto
      then
        return json_build_object('ok', false, 'reason', 'has_edits');
      end if;
    end if;

    -- ★外すと 有効な 回が 0に なる 時だけ★ 手の 請求書の 額を 見る（B4）＝勤務が 無い 日は 手の 額が そのまま 効く
    --   打った 額（gaku・0より 大きい）＝手の 売上も 在れば 残す・無ければ 断る／0円は 残す／負けた 額・分からない 額＝消して 外す
    if not v_utsuru then
      select m.seikyu_yen, coalesce(m.sales_yen, 0) as uriage into v_md
        from daikome.dk_manual_days m
       where m.company_id = v_co and m.work_date = v_hi and m.device_id = v_sh.device_id;
      if found and coalesce(v_md.seikyu_yen, 0) <> 0 then
        v_koto := daikome.dk_te_saigo(v_co, v_hi, v_sh.device_id, 'seikyu');
        if v_koto = 'gaku' then
          -- 読めない 売上（NaN・無限）も 断る
          if v_md.uriage not between 0.000001 and 1e15 then
            return json_build_object('ok', false, 'reason', 'has_edits');
          end if;
        else
          perform set_config('dk.seikyu_hi', '1', true);
          update daikome.dk_manual_days m set seikyu_yen = null
           where m.company_id = v_co and m.work_date = v_hi and m.device_id = v_sh.device_id;
          perform set_config('dk.seikyu_hi', '', true);
          insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto)
          values (v_co, v_hi, v_sh.device_id, 'seikyu', 'keshi');
        end if;
      end if;
    end if;
  end if;

  update daikome.dk_shifts s
     set excluded = p_hazusu,
         note = coalesce(nullif(s.note, '') || ' / ', '') ||
                case when p_hazusu then '入力で外した ' else '入力で戻した ' end || v_ji
   where s.shift_id = p_shift_id;

  return json_build_object('ok', true, 'changed', true);
end;
$fn$;

-- ★取り消した 乗車★：控えの 乗車で 判じる（B8）
create or replace function daikome.dk_torikeshi_ireru(
  p_company uuid,
  p_device text,
  p_started timestamptz,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_new_ids bigint[];
  v_invoice boolean;
  v_shift uuid;
  v_ex boolean;
  v_hi timestamptz;
  v_ids uuid[];
  v_n integer;
  v_cleared integer := 0;
  v_out jsonb;
  v_date date := (p_started at time zone 'Asia/Tokyo')::date;
  v_r record;
  v_m record; -- 控えの 乗車
  v_k text;
  v_toki timestamptz;
begin
  if p_company is null or coalesce(p_device, '') = '' or p_started is null then
    raise exception 'dk_torikeshi_ireru: missing key';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'dk_torikeshi_ireru: p_rows is not an array';
  end if;

  -- 1 入れる（1回だけ）。trip_start_ms が 数で ない 行は 入れない（Edge も 落としている）
  with ins as (
    insert into daikome.dk_torikeshi (
      company_id, device_id, shift_started_at, trip_start_ms,
      distance_m, fare_yen, customer_name, payment_type, torikeshi_at
    )
    select
      p_company,
      p_device,
      p_started,
      round((r ->> 'trip_start_ms')::numeric)::bigint,
      case when jsonb_typeof(r -> 'distance_m') = 'number'
        then round((r ->> 'distance_m')::numeric)::integer end,
      case when jsonb_typeof(r -> 'fare_yen') = 'number'
        then round((r ->> 'fare_yen')::numeric)::integer end,
      nullif(left(coalesce(r ->> 'customer_name', ''), 300), ''),
      case when r ->> 'payment_type' in ('invoice', 'denshi', 'cash') then r ->> 'payment_type' end,
      coalesce(
        case when jsonb_typeof(r -> 'torikeshi_at') = 'string'
          then (r ->> 'torikeshi_at')::timestamptz end,
        now()
      )
    from jsonb_array_elements(p_rows) as r
    where jsonb_typeof(r -> 'trip_start_ms') = 'number'
    on conflict (company_id, device_id, shift_started_at, trip_start_ms) do nothing
    returning id, payment_type
  )
  select array_agg(id), coalesce(bool_or(payment_type = 'invoice'), false)
    into v_new_ids, v_invoice
    from ins;

  if v_new_ids is not null and array_length(v_new_ids, 1) > 0 then
    -- ★その 車日の 鍵を 全部★（乗車→勤務→回の 直し→手の 行→車日の 鍵）。読むのは 鍵の 後
    perform daikome.dk_te_hi_kagi(p_company, v_date, p_device, false);
    select s.shift_id, s.excluded into v_shift, v_ex
      from daikome.dk_shifts s
     where s.company_id = p_company and s.device_id = p_device and s.started_at = p_started;

    -- 2 外す 行を 先に 掴む（事務所の 保存と 重ならない・順は shift_id）
    v_ids := case when v_shift is null then array[]::uuid[] else array[v_shift] end;
    if v_invoice and v_ex is not true then
      -- 日の 境＝dk-fix-fare ⑥（+9時間で 切る 日本時間 0時）
      v_hi := date_trunc('day', p_started at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
      select coalesce(array_agg(s.shift_id), array[]::uuid[]) into v_ids
        from daikome.dk_shifts s
       where s.company_id = p_company
         and s.device_id = p_device
         and s.started_at >= v_hi
         and s.started_at < v_hi + interval '1 day'
         and s.excluded is not true;
      if v_shift is not null and not (v_shift = any (v_ids)) then
        v_ids := v_ids || v_shift;
      end if;
    end if;

    -- 2' ★控え（dk_trips_mae）の 同じ 開始の 乗車で 判じる★（B8）。払い方・額は 控えの 物＝送られて きた 値は 使わない
    --    線 <= v_toki → make（打った 額が 負ける）／後 → nao。現金・届いていない 乗車＝何も しない。外した 回は 印だけ
    for v_r in select t.id, t.trip_start_ms, t.fare_yen from daikome.dk_torikeshi t where t.id = any (v_new_ids) order by t.trip_start_ms loop
      select a.payment_type, coalesce(a.ended_at, a.started_at) as sen into v_m
        from daikome.dk_trips_mae a
       where a.shift_id = v_shift and round(extract(epoch from a.started_at) * 1000)::bigint = v_r.trip_start_ms
       order by (a.fare_yen = v_r.fare_yen) desc nulls last, coalesce(a.ended_at, a.started_at) nulls first, a.fare_yen
       limit 1;
      continue when not found;
      update daikome.dk_torikeshi t set hanjita = true where t.id = v_r.id;
      v_k := case v_m.payment_type when 'invoice' then 'seikyu' when 'denshi' then 'denshi' end;
      continue when v_k is null or v_ex is true;
      v_toki := coalesce(daikome.dk_te_gaku_toki(p_company, v_date, p_device, v_k), 'infinity'::timestamptz);
      if v_m.sen > v_toki then
        perform daikome.dk_te_nao(p_company, v_date, p_device, array[v_k]);
      else
        perform daikome.dk_te_make(p_company, v_date, p_device, array[v_k]);
        if v_k = 'seikyu' then
          -- 負かした 事は 灰色の 行の 印（5）で 知らせる＝ほかの 口では もう 出さない
          update daikome.dk_te_jun j set tsugeta = true
           where j.maketa_yen is not null and not j.tsugeta
             and j.ban = (select max(x.ban) from daikome.dk_te_jun x
               where x.company_id = p_company and x.work_date = v_date and x.device_id = p_device and x.koumoku = 'seikyu');
          get diagnostics v_n = row_count;
          v_cleared := v_cleared + v_n;
        end if;
      end if;
    end loop;

    -- 3 この 業務の 事務所の 直し（売上・回数・実車距離）を 外す
    --   1本の update（直しの 履歴の 引き金が 1回で 済む）。uriage_at は uriage_yen を 外す 時だけ（dk-fix-fare ⑤ と 同じ）
    if v_shift is not null then
      update daikome.dk_shift_edits e
         set uriage_yen = null,
             uriage_at = case when e.uriage_yen is not null then null else e.uriage_at end,
             trip_count_naoshi = null,
             actual_total_m_naoshi = null
       where e.shift_id = v_shift
         and (e.uriage_yen is not null
              or e.trip_count_naoshi is not null
              or e.actual_total_m_naoshi is not null);
      get diagnostics v_n = row_count;
      v_cleared := v_cleared + v_n;
    end if;

    -- 4 請求書払いの 取消＝車×日の 入力の 請求書の 額を 外す（0＝請求書なし も）
    if v_invoice and v_ex is not true then
      update daikome.dk_shift_edits e
         set seikyu_yen = null
       where e.shift_id = any (v_ids) and e.seikyu_yen is not null;
      get diagnostics v_n = row_count;
      v_cleared := v_cleared + v_n;
    end if;

    -- 5 何か 外した 時だけ 新しい 行に 印（事務所の 灰色の 行の「事務所の直しを外しました」）
    if v_cleared > 0 then
      update daikome.dk_torikeshi t
         set jimusho_hazushi = true
       where t.id = any (v_new_ids);
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.trip_start_ms), '[]'::jsonb) into v_out
    from daikome.dk_torikeshi t
   where t.company_id = p_company and t.device_id = p_device and t.shift_started_at = p_started;
  return v_out;
end;
$fn$;

-- ── 額の 判じ（倉庫の 側の 1か所・js/kane-hi.js teJunBan と 同じ 順）─────────
--   車日ごとの 請求書・電子決済・現金（売上 − 請求書 − 電子決済）。分からない＝null（画面は 止める）。null の 引数＝全部
--   請求書＝勤務なし→手の 額／回の 古い 額→打った 和／手の 額 null→メーター／0 で 事なし→メーター／keshi・make→メーター
--     ／額≠0 で 事なし・ochi・ato null→分からない／gaku→額＋ato（0円も）
create or replace function daikome.dk_te_hantei(p_company uuid, p_date date, p_device text)
returns table (company_id uuid, work_date date, device_id text, seikyu numeric, denshi numeric, genkin numeric)
language sql stable security definer set search_path = '' as $fn$
  with kai as (
    select s.shift_id, s.company_id as c, (s.started_at at time zone 'Asia/Tokyo')::date as d, s.device_id as v,
        s.excluded is not true as iki, coalesce(e.uriage_yen, s.fare_total_yen, 0) as uri, s.denshi_meter_yen as den,
        e.seikyu_yen as sei, e.denshi_uchi_yen as uchi, coalesce(e.denshi_yen, 0) as furui
      from daikome.dk_shifts s left join daikome.dk_shift_edits e on e.shift_id = s.shift_id
     where (p_company is null or s.company_id = p_company) and (p_device is null or s.device_id = p_device)
       and (p_date is null or (s.started_at >= (p_date::timestamp at time zone 'Asia/Tokyo')
         and s.started_at < ((p_date + 1)::timestamp at time zone 'Asia/Tokyo')))
  ), mei as (
    select k.c, k.d, k.v, sum(g.goukei) as yen
      from kai k join public.dk_meisai_gyoumu_goukei g on g.shift_id = k.shift_id and g.date = k.d
     where k.iki group by 1, 2, 3
  ), hi as (
    select k.c, k.d, k.v, bool_or(k.iki) as kinmu, sum(k.uri) filter (where k.iki) as uri, sum(k.den) filter (where k.iki) as den,
        sum(k.sei) filter (where k.iki) as sei, sum(k.uchi) filter (where k.iki) as uchi, sum(k.furui) as furui
      from kai k group by 1, 2, 3
  ), te as (
    select * from public.dk_manual_days m
     where (p_company is null or m.company_id = p_company) and (p_date is null or m.work_date = p_date) and (p_device is null or m.device_id = p_device)
  ), gaku as (
    select coalesce(h.c, t.company_id) as c, coalesce(h.d, t.work_date) as d, coalesce(h.v, t.device_id) as v,
        case when h.kinmu is not true then coalesce(t.seikyu_hi_yen, 0)
          when h.sei is not null then h.sei
          when t.seikyu_hi_yen is null or (t.seikyu_hi_yen = 0 and t.seikyu_jun is null) or t.seikyu_jun in ('keshi', 'make') then coalesce(m.yen, 0)
          when t.seikyu_jun = 'gaku' then t.seikyu_hi_yen + t.seikyu_ato end::numeric as sei,
        case when h.kinmu is not true then coalesce(t.denshi_yen, 0) + coalesce(h.furui, 0)
          when h.uchi is not null then h.uchi + h.furui
          when coalesce(t.denshi_yen, 0) = 0 or h.furui <> 0 or t.denshi_jun = 'make' then coalesce(h.den, 0) + h.furui
          when t.denshi_jun = 'gaku' then t.denshi_yen + t.denshi_ato end::numeric as den,
        coalesce(h.uri, 0) + coalesce(t.sales_yen, 0)::numeric as uri
      from hi h full join te t on t.company_id = h.c and t.work_date = h.d and t.device_id = h.v
      left join mei m on m.c = h.c and m.d = h.d and m.v = h.v
  )
  select g.c, g.d, g.v, g.sei, g.den, g.uri - g.sei - g.den from gaku g;
$fn$;

revoke all on function daikome.dk_te_hi_kagi(uuid, date, text, boolean), daikome.dk_te_shirase_toru(uuid, jsonb, uuid[]),
  daikome.dk_te_hazushi(uuid, date, text, uuid[]), daikome.dk_te_hantei(uuid, date, text)
  from public, anon, authenticated, service_role;
