-- ============================================================
-- ★打った 請求書を 1つの 取引で 書く 関数 public.dk_seikyu_uchi★ 2027-01-02 M2b2b
--   定め＝reports/daikome_kotoba_2027-01-01/sadame_m2b2b_kansuu_v6.md（司さん「最後に直した物が正」）
--   ★どの 額を 使うかの 判じは 画面（js/kane-hi.js seikyuMitaHantei）★。ここは「画面が 見た 物と 倉庫が 今も 同じか」だけを 見る
--   p_shift＝打った 回（null＝akeru だけ）・p_yen＝額（null＝空に する・0〜99,999,999）
--   p_mita＝見た 物 { gyou:[{ id, hazu（外した 印）, yen（額）, mita（控え） }…その 車日の 全部の 回・外した 回も],
--                     goukei（窓の 合計）, saigo（ミリ秒・無ければ null）, akeru:[空に する 回の id] }
--   返り＝{ ok:true, gyou（書いた 後・同じ 形） }／{ ok:false, reason:'dame'（頼みが おかしい）・'chigau'（見た 後に 変わった） }＝何も 書いて いない
--   書く 列は seikyu_yen・seikyu_mita・updated_at だけ。控え＝「合計@saigo@打った額@今の ミリ秒」
--   鍵＝dk_shifts（shift_id 順）→ ★別の 文で★ dk_shift_edits（shift_id 順）。比べは 鍵の 後の 別の 文＝先に 書いた 人の 後の 姿を 見る
--   definer＝窓と 表を 持ち主の 権限の 外で 読むので 会社の 持ち主か（auth.uid()）を 中で 見る・search_path は 空・呼べるのは authenticated だけ
--   止めた 会社は 引き金 dk_kaisha_on_dake が 断る（全部 戻る）
--   ★当てる 順★ apply-dk-meisai-gyoumu-goukei.sql → apply-seikyu-mita.sql → apply-seikyu-mita-hikigane.sql → ★これ★ → 画面（M2b2c）
--   当て方：node scripts/apply-seikyu-uchi.mjs --ateru ／ 戻す＝画面の 後に modosu-seikyu-uchi.sql（--modosu）
-- ============================================================

create or replace function public.dk_seikyu_uchi(p_shift uuid, p_yen integer, p_mita jsonb)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  c_id constant text := '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$';
  c_dame constant json := json_build_object('ok', false, 'reason', 'dame');
  v_uid uuid := auth.uid();
  v_ids uuid[];   -- 見た 回
  v_akeru uuid[]; -- 空に する 回（p_shift は 除く）
  v_co uuid;
  v_dev text;
  v_hi date;      -- 車日（日本の 日）
  v_kara timestamptz;
  v_made timestamptz;
  v_mita jsonb;
  v_ima jsonb;
  v_goukei bigint;
  v_saigo bigint;
begin
  -- 頼みの 形
  if v_uid is null or p_yen < 0 or p_yen > 99999999
     or jsonb_typeof(p_mita -> 'gyou') is distinct from 'array'
     or jsonb_typeof(p_mita -> 'akeru') is distinct from 'array' then
    return c_dame;
  end if;
  if exists (select 1 from jsonb_array_elements(p_mita -> 'gyou') x where (x ->> 'id') ~ c_id is not true)
     or exists (select 1 from jsonb_array_elements_text(p_mita -> 'akeru') x where x ~ c_id is not true) then
    return c_dame;
  end if;
  select array_agg((x ->> 'id')::uuid), jsonb_agg(x order by (x ->> 'id')::uuid) into v_ids, v_mita
    from jsonb_array_elements(p_mita -> 'gyou') x;
  select coalesce(array_agg(x::uuid) filter (where x::uuid is distinct from p_shift), '{}') into v_akeru
    from jsonb_array_elements_text(p_mita -> 'akeru') x;
  if v_ids is null or not v_akeru <@ v_ids or (p_shift is not null and not p_shift = any (v_ids)) then
    return c_dame;
  end if;

  -- 持ち主の 会社の・同じ 車・同じ 日の 回だけか（同じ id が 2つ 在る 頼みも ここで 数が 合わない）
  select s.company_id, s.device_id, (s.started_at at time zone 'Asia/Tokyo')::date into v_co, v_dev, v_hi
    from daikome.dk_shifts s
    join daikome.dk_companies c on c.company_id = s.company_id and c.owner_id = v_uid
   where s.shift_id = v_ids[1];
  if v_co is null then
    return c_dame;
  end if;
  v_kara := v_hi::timestamp at time zone 'Asia/Tokyo';
  v_made := (v_hi + 1)::timestamp at time zone 'Asia/Tokyo';
  if (select count(*) from daikome.dk_shifts s
       where s.shift_id = any (v_ids) and s.company_id = v_co and s.device_id = v_dev
         and s.started_at >= v_kara and s.started_at < v_made) <> cardinality(v_ids) then
    return c_dame;
  end if;

  -- 鍵（行の 無い 回は dk_shifts の 鍵で 守る）
  perform 1 from daikome.dk_shifts s
    where s.company_id = v_co and s.device_id = v_dev and s.started_at >= v_kara and s.started_at < v_made
    order by s.shift_id for no key update;
  perform 1 from daikome.dk_shift_edits e
    where e.shift_id in (select s.shift_id from daikome.dk_shifts s
      where s.company_id = v_co and s.device_id = v_dev and s.started_at >= v_kara and s.started_at < v_made)
    order by e.shift_id for update;

  -- 外した 回には 打たない・空にも しない
  if exists (select 1 from daikome.dk_shifts s
              where s.excluded and (s.shift_id = p_shift or s.shift_id = any (v_akeru))) then
    return c_dame;
  end if;

  -- 比べ：見た 物と 今が 全部 同じか
  select jsonb_agg(jsonb_build_object('id', s.shift_id, 'hazu', s.excluded, 'yen', e.seikyu_yen, 'mita', e.seikyu_mita) order by s.shift_id)
    into v_ima
    from daikome.dk_shifts s
    left join daikome.dk_shift_edits e on e.shift_id = s.shift_id
   where s.company_id = v_co and s.device_id = v_dev and s.started_at >= v_kara and s.started_at < v_made;
  select coalesce(sum(g.goukei), 0)::bigint, floor(extract(epoch from max(g.saigo)) * 1000)::bigint into v_goukei, v_saigo
    from public.dk_meisai_gyoumu_goukei g
    join daikome.dk_shifts s on s.shift_id = g.shift_id
   where s.shift_id = any (v_ids) and not s.excluded and g.date = v_hi;
  if v_ima is distinct from v_mita
     or p_mita -> 'goukei' is distinct from to_jsonb(v_goukei)
     or p_mita -> 'saigo' is distinct from coalesce(to_jsonb(v_saigo), 'null'::jsonb) then
    return json_build_object('ok', false, 'reason', 'chigau');
  end if;

  -- 書く
  update daikome.dk_shift_edits e
     set seikyu_yen = null, seikyu_mita = null, updated_at = now()
   where e.shift_id = any (v_akeru);
  if p_shift is not null then
    insert into daikome.dk_shift_edits as e (shift_id, company_id, seikyu_yen, seikyu_mita, updated_at)
    values (p_shift, v_co, p_yen,
      -- p_yen が null なら 字も null
      v_goukei || '@' || coalesce(v_saigo::text, '') || '@' || p_yen || '@' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
      now())
    on conflict (shift_id) do update
      set seikyu_yen = excluded.seikyu_yen, seikyu_mita = excluded.seikyu_mita, updated_at = excluded.updated_at;
  end if;

  select jsonb_agg(jsonb_build_object('id', s.shift_id, 'hazu', s.excluded, 'yen', e.seikyu_yen, 'mita', e.seikyu_mita) order by s.shift_id)
    into v_ima
    from daikome.dk_shifts s
    left join daikome.dk_shift_edits e on e.shift_id = s.shift_id
   where s.company_id = v_co and s.device_id = v_dev and s.started_at >= v_kara and s.started_at < v_made;
  return json_build_object('ok', true, 'gyou', v_ima);
end;
$fn$;

revoke all on function public.dk_seikyu_uchi(uuid, integer, jsonb) from public, anon, service_role;
grant execute on function public.dk_seikyu_uchi(uuid, integer, jsonb) to authenticated;
