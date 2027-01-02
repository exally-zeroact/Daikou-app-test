-- ============================================================
-- ★B10 の ① の 戻し★ 2027-01-02：窓を 前の 16列に・引き金を 外す・★置き換えた 口 4つも 同じ 取引で 前の 形に 戻す★
--   ★1つの 取引で★（begin は 道具が 付ける＝scripts/apply-te-jun.mjs --modosu）。表（dk_te_jun・dk_trips_mae）と ① で 足した 関数は 残す（書く 口 dk_seikyu_hi は 閉じた まま）
--   ★④ が 当たって いる 間は 先に ④ を 戻す★
--   ★口 4つを 残すと 額が 消える★ 引き金が 無いと 打った 事が 残らない＝新しい dk_shift_hazusu は その 額を「分からない 額」と 見て、
--     空の 回を 外した 時に 手の 請求書の 額 7,500 を 消す（倉庫の 試し seikyu-hi-hikkoshi の「①戻し」の 行が 見張る）
--   口 4つの 字＝apply-k2-shift-hazusu.sql・apply-meisai-naosu.sql・apply-te-gyou.sql・apply-torikeshi-ireru.sql と 同じ（tests/unit/seikyu-hi-sql.test.js が 縛る）
--   ★先に 画面（b）を 前へ 戻して から★。窓は 列を 減らせない ので drop→作り直し→権限と security_invoker を 書き直す
--   当て直す 時は apply-te-jun.sql（外して いた 間に 打った 額は 事が 前の まま＝先に dk_te_jun を 見て 決める）
-- ============================================================
set local lock_timeout = '3s';
do $do$
begin
  if to_regprocedure('daikome.dk_tebiki_mon()') is not null then
    raise exception '先に ④ を 戻す（modosu-te-gyou-musubu.sql → 画面 → modosu-seikyu-hi-mado.sql）';
  end if;
  -- 前の 口が 呼ぶ 物（無ければ 戻した 口が 動かない）
  if to_regprocedure('daikome.dk_te_gyou_shift(uuid,text,date)') is null or to_regprocedure('daikome.dk_chusha(text,jsonb)') is null
    or to_regclass('public.dk_meisai_gyou') is null or to_regclass('daikome.dk_torikeshi') is null then
    raise exception '前の 口が 呼ぶ 物が 無い（dk_te_gyou_shift・dk_chusha・dk_meisai_gyou・dk_torikeshi）';
  end if;
end;
$do$;

-- ── 口 4つを 前の 形に ──────────────────────────────────
-- ★引き金を 外す 前に★＝取引に しないで 流して 途中で 止まっても、新しい 口だけが 残る 事は 無い
-- apply-k2-shift-hazusu.sql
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

  select s.shift_id, s.excluded, s.ended_at, s.trip_count, s.actual_total_m, s.fare_total_yen,
         s.device_id, s.started_at
    into v_sh
    from daikome.dk_shifts s
   where s.shift_id = p_shift_id
     and s.company_id = v_co
   for no key update;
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
  end if;

  update daikome.dk_shifts s
     set excluded = p_hazusu,
         note = coalesce(nullif(s.note, '') || ' / ', '') ||
                case when p_hazusu then '入力で外した ' else '入力で戻した ' end || v_ji
   where s.shift_id = p_shift_id;

  return json_build_object('ok', true, 'changed', true);
end;
$fn$;
revoke all on function public.dk_shift_hazusu(uuid, boolean) from public, anon;
grant execute on function public.dk_shift_hazusu(uuid, boolean) to authenticated;

-- apply-meisai-naosu.sql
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
  n_s0 integer := 0; -- うち 0（＝請求書 なし）と 打っていた 数 2026-11-15
  v_te_sh uuid; -- 手の行の 回 2026-12-13 TEGYOU
  v_te record;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_meisai_id is null or p_amount is null or p_amount < 0 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;

  -- ① 明細の 行（鍵を 取る＝請求書アプリの 守りつきの 書きと ぶつからない）
  select m.id, m.user_id, m.amount, m.extra, m.deleted_at, m.date, m.destination
    into v_m
    from daikou.meisai m
   where m.id = p_meisai_id
   for update;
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
    -- ★ここから 書く★（失敗は raise＝全部 戻る）
    update daikou.meisai m
       set amount = p_amount
     where m.id = p_meisai_id;
    -- 駐車場代の 行（6番 2026-12-14）は 請求書の 額に 入らない＝直しても 手打ちの 請求書の 額は 外さない
    if daikome.dk_chusha(v_m.destination, v_extra) then
      n_s := 0;
      n_s0 := 0;
    else
      select count(*) into n_s0
        from daikome.dk_shift_edits e
       where e.shift_id = any (v_ids)
         and e.seikyu_yen = 0;
      update daikome.dk_shift_edits e
         set seikyu_yen = null
       where e.shift_id = any (v_ids)
         and e.seikyu_yen is not null;
      get diagnostics n_s = row_count;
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
     and s.started_at = 'epoch'::timestamptz + v_ms * interval '1 millisecond'
   for no key update;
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
    v_hi := (v_sh.started_at at time zone 'Asia/Tokyo')::date;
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
  perform 1
     from daikome.dk_shift_edits e
    where e.shift_id = any (v_ids)
    order by e.shift_id
    for update;

  -- ⑦ その 回の 売上の 手打ちを 外す（10-14「最後に 直した 方が 勝つ」）
  update daikome.dk_shift_edits e
     set uriage_yen = null, uriage_at = null
   where e.shift_id = v_sh.shift_id
     and e.uriage_yen is not null;
  get diagnostics n_u = row_count;

  -- ⑧ 請求書の 手打ちを 外す（入力の 請求書の 欄は 車×日＝その 日の 回 全部・excluded の 回は 欄に 入らない＝外さない）
  --   ★うち 0 の 数★ 2026-11-15 司さん「0 も 外す・知らせで 分ける」（行は 上の for update で 錠を 取った 後＝間に 変わらない）
  if v_sh.excluded is not true then
    select count(*) into n_s0
      from daikome.dk_shift_edits e
     where e.shift_id = any (v_ids)
       and e.seikyu_yen = 0;
    update daikome.dk_shift_edits e
       set seikyu_yen = null
     where e.shift_id = any (v_ids)
       and e.seikyu_yen is not null;
    get diagnostics n_s = row_count;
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
revoke all on function public.dk_meisai_naosu(uuid, integer, integer) from public, anon;
grant execute on function public.dk_meisai_naosu(uuid, integer, integer) to authenticated;

-- apply-te-gyou.sql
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
  v_c0 integer;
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
      perform 1
         from daikome.dk_shift_edits e
        where e.shift_id = any (v_ids)
        order by e.shift_id
        for update;
      select count(*)::integer into v_c0
        from daikome.dk_shift_edits e
       where e.shift_id = any (v_ids)
         and e.seikyu_yen = 0;
      update daikome.dk_shift_edits e
         set seikyu_yen = null
       where e.shift_id = any (v_ids)
         and e.seikyu_yen is not null;
      get diagnostics v_c = row_count;
      v_n := v_n + v_c;
      v_n0 := v_n0 + v_c0;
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
revoke all on function public.dk_te_gyou_hazusu(uuid[], jsonb) from public, anon;
grant execute on function public.dk_te_gyou_hazusu(uuid[], jsonb) to authenticated;

-- apply-torikeshi-ireru.sql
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
    perform 1 from daikome.dk_shift_edits e
      where e.shift_id = any (v_ids)
      order by e.shift_id
      for update;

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
revoke all on function daikome.dk_torikeshi_ireru(uuid, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function daikome.dk_torikeshi_ireru(uuid, text, timestamptz, jsonb) to service_role;

-- ── 引き金を 外す・窓を 前の 16列に ──────────────────────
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
