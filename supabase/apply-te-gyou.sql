-- ============================================================
-- ★★請求書アプリで 手で 足した 車つきの 行（手の行）を 事務所の 車ごとの 請求書に 結ぶ★★ 2026-12-13 TEGYOU v5.1
--
--   司さん（12-13）「代行請求書アプリの方を編集してもダイコメの事務所の方に反映されんど」
--   定め＝memory daikome_te_gyou_sadame_2026-12-13.md（v5.1・taiketsu 3回＋naoshi 止め0）
--
--   手の行＝daikou.meisai の 生きた 行で dk_source も dk_ref も 無く、extra.dk_car（車の 名前）が 空で ない 物。
--   ★結びの 決まりは 1本★＝daikome.dk_te_gyou_shift（窓 2本・rpc・入力の 直し・K2 が 皆 これを 呼ぶ）
--     その 持ち主の 会社の 車で 名前（前後の 空白を 外す）が 同じ ＋ その 日（日本時間）に 外していない 回が 在る 車が
--     ★ちょうど 1台★の 時だけ 結ぶ。回＝その 車の その 日の 回で 乗車（trip_count>0）が 在る 最初の 回、無ければ 一番 早い 回。
--     結べない 行は 今まで 通り 日の 合計（dk_meisai_hi_goukei）にだけ 入る。
--
--   この ファイルの 関数 4本（⓪ 駐車場代の 見分け 2026-12-14 を 足した）は scripts/apply-te-gyou.mjs が 切り出して 当てる（sql-guard は 関数を 通さない）。
--   呼べる 人の 文・引き金の 文は 道具が 決まった 字で 書く（下の 末尾の 文と 同じ字・試験が 縛る）。
--   当てる 順：この 関数 → apply-meisai-naosu.sql（手の行の 枝）→ 窓 2本（apply-supabase-sql.mjs）→ K2（apply-te-gyou.mjs --k2）
-- ============================================================

-- ⓪ 駐車場代の 行か（6番 件⑨ 2026-12-14・定め memory daikome_chusha_sadame_2026-12-14.md v2）
--   司さん 12-14「建て替えて客に後から請求するから売上から引く必要はないやろ」
--   ＝請求書アプリの 手の 行で 行き先が「駐車場代」ちょうど（前後の 半角空白を 外す）の 行は 立替＝請求書の 額・現金に 入れない。
--   見分けは ★ここ 1本★（窓 3本・rpc・入力の 直しが 皆 これを 呼ぶ）。★必ず true/false を 返す（NULL を 返さない）★
create or replace function daikome.dk_chusha(p_dest text, p_extra jsonb)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $fn$
  select coalesce(
    btrim(p_dest) = '駐車場代'
    and coalesce(p_extra ->> 'dk_source', '') = ''
    and coalesce(p_extra ->> 'dk_ref', '') = '',
    false
  );
$fn$;

-- ① 結びの 決まり（手の行 → 回）。持ち主の 確かめは 中で（definer の 中では RLS が 効かない）
--   auth.uid() が 在る 時＝その 人の 行だけ 結ぶ（daikome は API に 出ている＝他人の 回を 探らせない）
--   auth.uid() が 無い 時＝倉庫の 道具（数え直し）からの 呼び
create or replace function daikome.dk_te_gyou_shift(p_user uuid, p_car text, p_date date)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_car text := btrim(coalesce(p_car, ''));
  v_kara timestamptz;
  v_made timestamptz;
  v_n integer;
  v_co text;
  v_dev text;
  v_sh uuid;
begin
  if p_user is null or p_date is null or v_car = '' then
    return null;
  end if;
  if auth.uid() is not null and auth.uid() is distinct from p_user then
    return null;
  end if;
  v_kara := p_date::timestamp at time zone 'Asia/Tokyo';
  v_made := (p_date + 1)::timestamp at time zone 'Asia/Tokyo';

  select count(*)::integer, min(x.company_id::text), min(x.device_id)
    into v_n, v_co, v_dev
    from (
      select l.company_id, l.device_id
        from daikome.dk_device_labels l
        join daikome.dk_companies c
          on c.company_id = l.company_id
         and c.owner_id = p_user
       where btrim(coalesce(l.label, '')) = v_car
         and exists (
           select 1
             from daikome.dk_shifts s
            where s.company_id = l.company_id
              and s.device_id = l.device_id
              and s.excluded is not true
              and s.started_at >= v_kara
              and s.started_at < v_made
         )
    ) x;
  if v_n is distinct from 1 then
    return null;
  end if;
  -- v5.2（12-13 本番前の 数え直し）：その 車の その 日に 手で 入れた 日（dk_manual_days）の 請求書の 額が 在れば 結ばない
  --   集計（shukei 1876）は 手で 入れた 日の 額を 車の メーターに 足す＝結ぶと 同じ 額が 二重（本番 11-07 車1173 3500）。
  --   条件は 集計と 同じ（0 と 空は 打っていない）。結ばない 手の行は 今まで 通り 日の 合計にだけ 入る。
  if exists (
    select 1
      from daikome.dk_manual_days md
     where md.company_id = v_co::uuid
       and md.device_id = v_dev
       and md.work_date = p_date
       and coalesce(md.seikyu_yen, 0) <> 0
  ) then
    return null;
  end if;

  select s.shift_id into v_sh
    from daikome.dk_shifts s
   where s.company_id = v_co::uuid
     and s.device_id = v_dev
     and s.excluded is not true
     and s.started_at >= v_kara
     and s.started_at < v_made
   order by (coalesce(s.trip_count, 0) > 0) desc, s.started_at, s.shift_id
   limit 1;
  return v_sh;
end;
$fn$;

-- ② 車の 名前を 変えたら 手の行の 名前も 変える（dk_device_labels の after update of label 引き金）v5.1 X1
--   変える 行＝持ち主の 手の行（ごみ箱の 行も）で 古い 名前の 物のうち、古い 名前で この 車に 結ばれていた 物：
--     その 日 この 車に 外していない 回が 在り、古い 名前を 持つ 他の 車（消した 車も）には 無い 行
--     ＋ 古い 名前を 持つのが この 車だけ なら、その 日 回が 無い 行も
--   そんな 行が 在って 新しい 名前が 空か 他の 車（消した 車も）と 同じ なら ★名前の 保存を 断る★
--   そんな 行が 無ければ 今まで 通り（何も 変えない）。直しの 記録は dk_naoshi_kiroku が 残す
create or replace function daikome.dk_te_gyou_namae()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_old text := btrim(coalesce(old.label, ''));
  v_new text := btrim(coalesce(new.label, ''));
  v_owner uuid;
  v_hoka boolean;
  v_n integer := 0;
  v_patch jsonb;
begin
  if v_old = v_new or v_old = '' then
    return null;
  end if;
  select c.owner_id into v_owner
    from daikome.dk_companies c
   where c.company_id = new.company_id;
  if v_owner is null then
    return null;
  end if;

  -- 古い 名前を まだ 持つ 他の 車（持ち主の 会社の 車・消した 車も）
  v_hoka := exists (
    select 1
      from daikome.dk_device_labels l
      join daikome.dk_companies c on c.company_id = l.company_id and c.owner_id = v_owner
     where btrim(coalesce(l.label, '')) = v_old
       and not (l.company_id = new.company_id and l.device_id = new.device_id)
  );

  select count(*)::integer into v_n
    from daikou.meisai m
   where m.user_id = v_owner
     and coalesce(m.extra ->> 'dk_source', '') = ''
     and coalesce(m.extra ->> 'dk_ref', '') = ''
     and btrim(coalesce(m.extra ->> 'dk_car', '')) = v_old
     and (
       not v_hoka
       or (
         exists (
           select 1 from daikome.dk_shifts s
            where s.company_id = new.company_id
              and s.device_id = new.device_id
              and s.excluded is not true
              and s.started_at >= (m.date::timestamp at time zone 'Asia/Tokyo')
              and s.started_at < ((m.date + 1)::timestamp at time zone 'Asia/Tokyo')
         )
         and not exists (
           select 1
             from daikome.dk_device_labels l
             join daikome.dk_companies c on c.company_id = l.company_id and c.owner_id = v_owner
             join daikome.dk_shifts s on s.company_id = l.company_id and s.device_id = l.device_id
            where btrim(coalesce(l.label, '')) = v_old
              and not (l.company_id = new.company_id and l.device_id = new.device_id)
              and s.excluded is not true
              and s.started_at >= (m.date::timestamp at time zone 'Asia/Tokyo')
              and s.started_at < ((m.date + 1)::timestamp at time zone 'Asia/Tokyo')
         )
       )
     );
  if v_n = 0 then
    return null;
  end if;

  if v_new = '' or exists (
    select 1
      from daikome.dk_device_labels l
      join daikome.dk_companies c on c.company_id = l.company_id and c.owner_id = v_owner
     where btrim(coalesce(l.label, '')) = v_new
       and not (l.company_id = new.company_id and l.device_id = new.device_id)
  ) then
    raise exception using errcode = 'P0001',
      message = 'この車の名前は請求書アプリの明細で使っています。空や他の車と同じ名前にはできません';
  end if;

  v_patch := jsonb_build_object('dk_car', v_new);
  update daikou.meisai m
     set extra = m.extra || v_patch
   where m.user_id = v_owner
     and coalesce(m.extra ->> 'dk_source', '') = ''
     and coalesce(m.extra ->> 'dk_ref', '') = ''
     and btrim(coalesce(m.extra ->> 'dk_car', '')) = v_old
     and (
       not v_hoka
       or (
         exists (
           select 1 from daikome.dk_shifts s
            where s.company_id = new.company_id
              and s.device_id = new.device_id
              and s.excluded is not true
              and s.started_at >= (m.date::timestamp at time zone 'Asia/Tokyo')
              and s.started_at < ((m.date + 1)::timestamp at time zone 'Asia/Tokyo')
         )
         and not exists (
           select 1
             from daikome.dk_device_labels l
             join daikome.dk_companies c on c.company_id = l.company_id and c.owner_id = v_owner
             join daikome.dk_shifts s on s.company_id = l.company_id and s.device_id = l.device_id
            where btrim(coalesce(l.label, '')) = v_old
              and not (l.company_id = new.company_id and l.device_id = new.device_id)
              and s.excluded is not true
              and s.started_at >= (m.date::timestamp at time zone 'Asia/Tokyo')
              and s.started_at < ((m.date + 1)::timestamp at time zone 'Asia/Tokyo')
         )
       )
     );
  return null;
end;
$fn$;

-- ③ 請求書アプリが 手の行を 保存した 後に 呼ぶ：その 車×日の 事務所の 手打ち（seikyu_yen）を 外す（最後に 直した 方が 勝つ）v5.1 X2
--   p_ids＝保存・足し・消し・戻しを した 明細の id（倉庫から 読み直し、今の dk_car・日を 使う＝ごみ箱の 行も）
--   p_mae＝保存の 前の 車×日（[{car,date}]・倉庫の 前の 値）
--   返り {ok:true,n,n0}／結べない・打っていない＝{ok:true,n:0}
--       {ok:false,reason}＝no_user／no_company／off／old_name（車の 名前が 今の 車に 無い）／error。★例外は 外へ 出さない★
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

-- ★呼べる 人・引き金★（scripts/apply-te-gyou.mjs が この 字の まま 書く＝KENGEN・HIKIGANE）
revoke all on function daikome.dk_te_gyou_shift(uuid, text, date) from public, anon;
grant execute on function daikome.dk_te_gyou_shift(uuid, text, date) to authenticated;
revoke all on function daikome.dk_te_gyou_namae() from public, anon, authenticated;
revoke all on function public.dk_te_gyou_hazusu(uuid[], jsonb) from public, anon;
grant execute on function public.dk_te_gyou_hazusu(uuid[], jsonb) to authenticated;
revoke all on function daikome.dk_chusha(text, jsonb) from public, anon;
grant execute on function daikome.dk_chusha(text, jsonb) to authenticated;
drop trigger if exists dk_te_gyou_namae on daikome.dk_device_labels;
create trigger dk_te_gyou_namae after update of label on daikome.dk_device_labels for each row execute function daikome.dk_te_gyou_namae();
