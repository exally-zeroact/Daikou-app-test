-- ★K3+K5 車を 消す／戻す（消した 印は 別の 表）★ 2026-12-04（定め＝memory daikome_k3k5_sadame_2026-12-04.md v6）
--   K3：会社設定＞会社 で 外した 車が 車タブに 残り、車タブで 消せない。
--   K5：消した 車は その 月の 終わりまで 月の 画面に 出す・過去の データは 決して 消さない。
--   ・印は daikome.dk_kuruma_kesu（会社・端末・消した日）。★dk_device_labels は 触らない★
--     （行を 作ると「車N」の 番号と 過去の 列が 変わる）。
--   ・書くのは 関数 2本だけ（security definer・search_path ''・authenticated だけ）。表は 持ち主が select だけ。
--   ・関数は 渡した 会社の 持ち主か（owner_id = auth.uid()）を 中で 確かめる＝2社に 同じ 端末の 席が 在っても 渡した 会社だけ 動く。
--   ・止めた 会社：消すは 通す（T1 は 端末を 外すのを 通す 決まり）／戻すは dk_company_off（json で 返す）。
--   ・本人の 画面の 関数 dk_kyuryo_get に 'kesu'（その 会社の 印だけ）を 足す。
--     ★元は 倉庫の 今の 定義（pg_get_functiondef・12-04 テスト＝本番 md5 21b1716d…）★
--     （repo の apply-kyuryo-honnin-kansuu.sql は 倉庫と 違う＝そちらから 組むと 巻き戻る）。引数を 変えない＝権限は そのまま。
--   当てた 後：proacl を 引く（新しい 関数に anon・PUBLIC が 無い／dk_kyuryo_get は 前と 同じ）。
--   打ち消し＝tests/db-tameshi/k3k5-kuruma-kesu.rollback.sql（begin…rollback の 試し）

create table if not exists daikome.dk_kuruma_kesu (
  company_id uuid not null references daikome.dk_companies(company_id) on delete cascade,
  device_id text not null check (device_id <> ''),
  deleted_on date not null,
  created_at timestamptz not null default now(),
  primary key (company_id, device_id)
);
alter table daikome.dk_kuruma_kesu enable row level security;
revoke all on daikome.dk_kuruma_kesu from public, anon, authenticated;
grant select on daikome.dk_kuruma_kesu to authenticated;
grant select, insert, update, delete on daikome.dk_kuruma_kesu to service_role;
drop policy if exists dk_kuruma_kesu_owner_sel on daikome.dk_kuruma_kesu;
create policy dk_kuruma_kesu_owner_sel on daikome.dk_kuruma_kesu for select to authenticated
  using (company_id in (select c.company_id from daikome.dk_companies c where c.owner_id = auth.uid()));
drop policy if exists dk_kuruma_kesu_admin_read on daikome.dk_kuruma_kesu;
create policy dk_kuruma_kesu_admin_read on daikome.dk_kuruma_kesu for select to authenticated
  using (daikome.is_dk_admin());

-- 窓（関数と 同じ 名に しない＝/rpc と /表 の 取り違えを 避ける）
create or replace view public.dk_kuruma_kesu_mado as
SELECT company_id,
    device_id,
    deleted_on
   FROM daikome.dk_kuruma_kesu;
alter view public.dk_kuruma_kesu_mado set (security_invoker = true);
revoke all on public.dk_kuruma_kesu_mado from public, anon, authenticated;
grant select on public.dk_kuruma_kesu_mado to authenticated;

-- ［消す］：席を 空け、印を 書く。返り {ok, kesu: 印を 書いた 数 0/1, seki: 席を 消した 数 0/1}
create or replace function public.dk_kuruma_kesu(p_company_id uuid, p_device_id text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_seki int := 0;
  v_kesu int := 0;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_company_id is null or coalesce(p_device_id, '') = '' then
    return json_build_object('ok', false, 'reason', 'bad_arg');
  end if;
  if not exists (
    select 1 from daikome.dk_companies c
     where c.company_id = p_company_id and c.owner_id = v_uid
  ) then
    return json_build_object('ok', false, 'reason', 'not_owner');
  end if;
  delete from daikome.dk_company_devices d
   where d.company_id = p_company_id and d.device_id = p_device_id;
  get diagnostics v_seki = row_count;
  insert into daikome.dk_kuruma_kesu (company_id, device_id, deleted_on)
  values (p_company_id, p_device_id, v_today)
  on conflict (company_id, device_id) do nothing;
  get diagnostics v_kesu = row_count;
  -- 席を 取り直した 後の 二度目の 消し＝消した日を 今日へ（前へは 動かない＝出る 月が 延びる 向きだけ）
  --   席が 無く 印が 在る（二度押し）は 書き換えない
  if v_kesu = 0 and v_seki > 0 then
    update daikome.dk_kuruma_kesu k set deleted_on = greatest(k.deleted_on, v_today)
     where k.company_id = p_company_id and k.device_id = p_device_id;
  end if;
  return json_build_object('ok', true, 'kesu', v_kesu, 'seki', least(v_seki, 1));
end;
$$;
revoke all on function public.dk_kuruma_kesu(uuid, text) from public, anon;
grant execute on function public.dk_kuruma_kesu(uuid, text) to authenticated;

-- ［戻す］：印を 消す（席は 戻さない＝スマホで QR を 読み直す）。返り {ok, modoshita: 0/1}
create or replace function public.dk_kuruma_modosu(p_company_id uuid, p_device_id text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_n int := 0;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'reason', 'no_user');
  end if;
  if p_company_id is null or coalesce(p_device_id, '') = '' then
    return json_build_object('ok', false, 'reason', 'bad_arg');
  end if;
  select c.status into v_status from daikome.dk_companies c
   where c.company_id = p_company_id and c.owner_id = v_uid;
  if not found then
    return json_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_status is distinct from 'on' then
    return json_build_object('ok', false, 'reason', 'dk_company_off');
  end if;
  delete from daikome.dk_kuruma_kesu k
   where k.company_id = p_company_id and k.device_id = p_device_id;
  get diagnostics v_n = row_count;
  return json_build_object('ok', true, 'modoshita', v_n);
end;
$$;
revoke all on function public.dk_kuruma_modosu(uuid, text) from public, anon;
grant execute on function public.dk_kuruma_modosu(uuid, text) to authenticated;

-- 本人の 画面の 関数（倉庫の 今の 定義 ＋ 'kesu'）
CREATE OR REPLACE FUNCTION public.dk_kyuryo_get(p_token text, p_pw text, p_from date, p_to date)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'daikome', 'public', 'extensions'
AS $function$
declare
  r daikome.dk_kyuryo_pub;
  v_saigo date; -- 辞めた 人の 最後に 働いた 日
  v_saigo_a date; -- 辞めた 人の 最後に 働いた 日 か 手当・控除の 日 の 遅い 方
  v_kaisha_to date; -- 会社の 物（勤務・直し・勤務時間・同乗・手入力の日）を 返す 終わりの 日
  v_miss int; -- 続けて 間違えた 数
begin
  -- ★最初に 行を 鍵で 取る★ 2026-10-20（読むだけの 取引＝GET の rpc では 落ちる＝数えずに 照らせない・同時に 来ても 順に 並ぶ）
  select * into r from daikome.dk_kyuryo_pub where token = p_token for update;
  if not found or r.pw_hash is null then
    return json_build_object('ok', false, 'reason', 'no_token');
  end if;
  -- ★3回 続けて 間違えたら 止める★ 2026-10-20 司さん「3回 間違えたら」「続けて 3回」（戻すのは 事務所の 作り直し）
  if r.tomatta_at is not null then
    return json_build_object('ok', false, 'reason', 'tomatta');
  end if;
  -- ★★札（24時間 パスワード 無しで 見る）★★ 2026-10-21 司さん「パスワードなしで入れる時間を設けて」（24時間・会社の 倉庫が 札を 出す）
  --   p_pw が 'fuda:' で 始まる 時は 札で 照らす（パスワードは 数字 4桁＝ぶつからない）。
  --   札は dk_kyuryo_fuda が 出す 48桁の 乱数（192ビット＝当てられない）＝間違いを 数えない（古い 札で 本人を 止めない）。
  --   置き場は device_tokens（'札の sha256 の hex|期限の epoch 秒'）＝作り直しで '{}' に なり 札も 消える。
  --   材料の 中身は 下の 1か所の まま（別の 関数に 切り出さない＝外に 開く 口を 増やさない・対立役 S1）。
  if p_pw like 'fuda:%' then
    if not exists (
      select 1 from unnest(coalesce(r.device_tokens, '{}')) d
      where split_part(d, '|', 1) = encode(digest(substr(p_pw, 6), 'sha256'), 'hex')
        and split_part(d, '|', 2) ~ '^[0-9]{1,12}$'
        and split_part(d, '|', 2)::bigint > extract(epoch from now())
    ) then
      return json_build_object('ok', false, 'reason', 'fuda_kire');
    end if;
  else
    -- ★空（null）は 必ず 違う★ 2026-10-19（前は crypt(null) が null で、比べが 真に ならず 素通りした＝パスワード 無しで 開いた）
    if p_pw is null or r.pw_hash is distinct from crypt(p_pw, r.pw_hash) then
      update daikome.dk_kyuryo_pub
         set pw_miss = least(pw_miss + 1, 3),
             tomatta_at = case when pw_miss + 1 >= 3 then now() else tomatta_at end,
             updated_at = now()
       where token = p_token
      returning pw_miss into v_miss;
      if v_miss >= 3 then
        return json_build_object('ok', false, 'reason', 'tomatta');
      end if;
      return json_build_object('ok', false, 'reason', 'bad_pw', 'nokori', 3 - v_miss);
    end if;
    -- 合った＝続けての 数を 0 に（止めた 時刻には 触らない）
    if r.pw_miss <> 0 then
      update daikome.dk_kyuryo_pub set pw_miss = 0 where token = p_token;
    end if;
  end if;
  if p_from is null or p_to is null or p_to < p_from or (p_to - p_from) > 400 then
    return json_build_object('ok', false, 'reason', 'bad_range');
  end if;
  v_kaisha_to := p_to;
  -- ★★辞めた 人（今いる人で ない・名簿に 居ない）★★ 2026-10-16 → 10-17 司さん「向こうが URL 消すまで 見れないかん」
  --   辞めた 人も 自分の リンクで 明細を 見続けられる。ただし 頼む 窓は 93 日 以内で、その 窓に
  --   ★本人の 勤務時間 か 本人の 手当・控除★ が 在る 時だけ（前は 勤務時間 だけ＝手当・控除だけの 月が 見えなかった）。
  --   本人の 画面は 前の 月の 1日〜次の 月の 末日（最長 92 日）を 頼む（_honninHaba）。
  if not exists (
    select 1 from daikome.dk_employees e
    where e.employee_id = r.employee_id and e.company_id = r.company_id and e.active
  ) then
    if (p_to - p_from) > 93 or not (
      exists (
        select 1 from daikome.dk_work_hours w
        where w.company_id = r.company_id and w.employee_id = r.employee_id
          and w.work_date between p_from and p_to
      ) or exists (
        select 1 from daikome.dk_pay_adjustments a
        where a.company_id = r.company_id and a.employee_id = r.employee_id
          and a.work_date between p_from and p_to
      )
    ) then
      return json_build_object('ok', false, 'reason', 'taishoku');
    end if;
    -- ★返す 物ごとに 終わりの 日を 分ける★ 2026-10-17（対立役 S2）
    --   会社の 売上（勤務・直し・手入力の日）は 手当・控除の 計算に 要らない（node で 測った：売上 あり・無し とも 払う額 1,800）。
    --   ＝会社の 物は「最後に 働いた 月の 次の 月の 末日」まで。手当・控除は「最後に 働いたか 手当・控除が 在った 月の 次の 月の 末日」まで。
    --   最後に 働いた 日を 含む 給料の 期間（締めが 月を またいでも 1か月 以内）は 次の 月の 末日 までに 必ず 終わる＝最後の 明細の 額は 変わらない。
    --   ★働いた 日が 1日も 無い 人は 会社の 物を 返さない★（least(p_to, NULL) は p_to を 返し、黙って 93 日ぶん 全部 返る＝fail-open）
    select max(w.work_date) into v_saigo
      from daikome.dk_work_hours w
      where w.company_id = r.company_id and w.employee_id = r.employee_id;
    select greatest(v_saigo, max(a.work_date)) into v_saigo_a
      from daikome.dk_pay_adjustments a
      where a.company_id = r.company_id and a.employee_id = r.employee_id;
    v_saigo_a := coalesce(v_saigo_a, v_saigo);
    if v_saigo is null then
      v_kaisha_to := p_from - 1; -- 会社の 物は 0件
    else
      v_kaisha_to := least(p_to, (date_trunc('month', v_saigo) + interval '2 month' - interval '1 day')::date);
    end if;
    p_to := least(p_to, (date_trunc('month', v_saigo_a) + interval '2 month' - interval '1 day')::date);
  end if;

  return json_build_object(
    'ok', true,
    -- ★自分の 1行だけ★（他の人は 返さない）
    'emp', (
      select to_jsonb(e) from daikome.dk_employees e where e.employee_id = r.employee_id
    ),
    'settings', (
      select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
      from daikome.dk_payroll_settings s where s.company_id = r.company_id
    ),
    'labels', (
      select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb)
      from daikome.dk_device_labels l where l.company_id = r.company_id
    ),
    -- ★消した 車の 印★ 2026-12-04 K3+K5（この 会社の 分だけ・並べる 時に 絞る。番号と お金は 変えない）
    'kesu', (
      select coalesce(jsonb_agg(jsonb_build_object('device_id', k.device_id, 'deleted_on', k.deleted_on)), '[]'::jsonb)
      from daikome.dk_kuruma_kesu k where k.company_id = r.company_id
    ),
    -- ★★売上から 何を 引くか（会社の 設定）★★ 2026-10-02 夜（対立役が 見つけた）
    --   前は 返していなかった＝本人の 画面は ★既定（高速・橋を 引く／その他は 引かない）★ で 計算し、
    --   事務所は dk_sales_settings を 読む ⇒ ★会社が 設定を 変えると 本人と 事務所で 給料が ずれる★
    --   （本物の 計算に 通して：既定 8,000円 ／「何も 引かない」 8,835円）
    'salesSettings', (
      select to_jsonb(x) from (
        select ss.deduct_toll, ss.deduct_bridge, ss.deduct_other, ss.other_label
        from daikome.dk_sales_settings ss where ss.company_id = r.company_id
        limit 1
      ) x
    ),
    -- ★勤務は 会社ぶん 要ります★（売上の 分け方が「みんなの売上」を 使うので）
    --   ★ただし 返すのは 金額と 距離と 端末だけ★（人の 名前は 上の emp だけ）
    'shifts', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        select sh.shift_id, sh.device_id, sh.started_at, sh.ended_at, sh.elapsed_sec,
               sh.total_distance_m, sh.actual_total_m, sh.empty_distance_m,
               sh.fare_total_yen, sh.trip_count, sh.excluded
        from daikome.dk_shifts sh
        where sh.company_id = r.company_id
          and (sh.started_at at time zone 'Asia/Tokyo')::date between p_from and v_kaisha_to
      ) x
    ),
    -- ★★2026-10-02 直し＝★会社全部の 行を 列ごと 丸ごと 返していた★★★
    --   to_jsonb(行) は ★列を 全部★ 出す。画面に 出ない だけで 本人の 端末には 届いていた：
    --     dk_work_hours   … ★同僚の employee_id と 時間★
    --     dk_shift_edits  … ★同僚の 備考(note)・その他の 名前★
    --     dk_manual_days  … ★備考(note)★
    --   ★何が 要るかは 計算の 字で 数えた★
    --     ・edits      … 車ごとの 売上から 引く 額（uriage-agg.js deductOf）と 時数（carHoursOf）
    --                    ＝ shift_id / toll_yen / bridge_yen / other_yen / expenses / hours
    --                    ★みんなの売上に 効くので 行は 会社ぶん 要る★（列だけ 絞る）
    --     ・manualDays … 車ごとの 売上・時数・実費（payroll-daily.js buildCtx）
    --                    ★これも 行は 会社ぶん 要る★（列だけ 絞る）
    --     ・workHours  … ★本人の 分だけで よい★。buildCtx は empById に 居ない 人を
    --                    `if (!emp) return` で 読み捨てる。本人の 画面の empById は 本人 1人。
    --                    時給の 割り方（poolHours）は 車の 時数から 出す（daiko-payroll.js buildPool）
    --                    ＝★絞っても 金額は 1円も 変わらない★
    -- 売上の 直し（edits.uriage_yen）を 返す 版の 印 2026-10-14。画面は 印が 無ければ 止める
    --   （古い 関数の まま だと 本人だけ メーターの 額で 計算し 事務所と ずれる＝対立役）
    'uriageNaoshi', true,
    -- 手入力の 日の 会社が 足した 実費（manualDays.expenses）を 返す 版の 印 2026-10-20（司さん「揃えろ」）。
    --   画面は 印が 無ければ 止める（古い 関数の まま だと 本人だけ 引かれず 高く 出る＝対立役）
    'tebikiJippi', true,
    -- 回数・距離の 直し（edits.*_naoshi）を 返す 版の 印 2026-10-25。画面は 印が 無ければ 止める
    --   （古い 関数の まま だと 本人だけ メーターの 回数・距離で 計算し 事務所と ずれる）
    'kazuNaoshi', true,
    'edits', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        -- uriage_yen＝事務所が 直した 売上（2026-10-14・apply-uriage-naoshi.sql と 同じ 送りで 当てる）
        -- *_naoshi＝事務所が 直した 回数・距離（2026-10-25・apply-kazu-naoshi.sql を 先に 当てる）
        select ed.shift_id, ed.toll_yen, ed.bridge_yen, ed.other_yen, ed.expenses, ed.hours, ed.uriage_yen,
               ed.trip_count_naoshi, ed.actual_total_m_naoshi, ed.total_distance_m_naoshi
        from daikome.dk_shift_edits ed where ed.company_id = r.company_id
          -- ★返す 勤務（同じ 日付の 窓）の 直しだけ★ 2026-10-16（前は 会社の 直しを 全部 返し、辞めた 人も
          --   働いた 日の 窓を 1回 通れば 新しい 直しの 額を 見続けられた・対立役）。
          --   画面は 直しを 返した 勤務の shift_id からしか 引かない（payroll-daily.js editById）＝額は 変わらない
          and ed.shift_id in (
            select sh2.shift_id from daikome.dk_shifts sh2
            where sh2.company_id = r.company_id
              and (sh2.started_at at time zone 'Asia/Tokyo')::date between p_from and v_kaisha_to
          )
      ) x
    ),
    'workHours', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        select w.work_date, w.employee_id, w.device_id, w.hours
        from daikome.dk_work_hours w
        where w.company_id = r.company_id
          and w.employee_id = r.employee_id
          and w.work_date between p_from and v_kaisha_to
      ) x
    ),
    -- ★★その日 その車に 乗った 人の 役だけ★★ 2026-10-06（司さん「回数距離は1台としてやろが」）
    --   回数・距離の 1台の 額を 乗った 人で 分けるのに 相方の 役が 要る。★名前・ID・時間は 返さない★
    'crew', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        -- ★役は その 日の 役★ 2026-10-18（何日から＝dk_hito_rireki の from_date ≤ その日 の 一番 新しい 記録・無ければ 列）
        --   事務所の 画面（payroll-daily.js empOn）と 同じ 決まり。記録の value が null＝空
        select w.work_date, w.device_id,
               jsonb_agg(coalesce(hr.role, e.role, '') order by coalesce(hr.role, e.role, '')) as roles
        from daikome.dk_work_hours w
        join daikome.dk_employees e on e.employee_id = w.employee_id and e.company_id = w.company_id
        left join lateral (
          select coalesce(h.value #>> '{}', '') as role
            from daikome.dk_hito_rireki h
           where h.employee_id = w.employee_id and h.company_id = w.company_id
             and h.key = 'role' and h.from_date <= w.work_date
           order by h.from_date desc
           limit 1
        ) hr on true
        where w.company_id = r.company_id
          and w.work_date between p_from and v_kaisha_to
          and w.device_id is not null
          -- ★本人が 乗った 車と 日だけ★（他の 車の 乗り方は 返さない・対立役 10-06）
          and exists (
            select 1 from daikome.dk_work_hours w2
            where w2.company_id = r.company_id and w2.employee_id = r.employee_id
              and w2.work_date = w.work_date and w2.device_id = w.device_id
          )
        group by w.work_date, w.device_id
      ) x
    ),
    -- ★★自分の 歩合・最低保証・役割の 変えた 記録★★ 2026-10-18（何日から）＝本人の 分だけ・全部の 日付
    --   画面は 返りに rireki が 無ければ（古い 関数）止める
    'rireki', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.from_date), '[]'::jsonb) from (
        select h.employee_id, h.key, h.from_date, h.value
        from daikome.dk_hito_rireki h
        where h.company_id = r.company_id and h.employee_id = r.employee_id
      ) x
    ),
    -- ★★役割の 決まりの 変えた 記録（何日から）★★ 2026-10-18（docs/nannichi-kara-yaku.md）＝会社の 記録（決まりは 会社で 1つ）
    'yakuRireki', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.from_date), '[]'::jsonb) from (
        select y.yaku, y.key, y.from_date, y.value
        from daikome.dk_yaku_rireki y
        where y.company_id = r.company_id
      ) x
    ),
    -- ★★売上から 引く 物の 変えた 記録（何日から）★★ 2026-10-18（docs/nannichi-kara-uriage.md）＝会社の 記録
    'uriageRireki', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.from_date), '[]'::jsonb) from (
        select u.key, u.from_date, u.value
        from daikome.dk_uriage_rireki u
        where u.company_id = r.company_id
      ) x
    ),
    -- ★★締めの 形の 変えた 記録（何日から）★★ 2026-10-19（docs/nannichi-kara-shime.md）＝会社の 記録
    'shimeRireki', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.from_date), '[]'::jsonb) from (
        select k.from_date, k.value
        from daikome.dk_shime_rireki k
        where k.company_id = r.company_id
      ) x
    ),
    -- ★★自分の 手当・控除だけ★★ 2026-10-06（司さん「ア」）＝他の 人の 行は 返さない
    'adjustments', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        select a.work_date, a.employee_id, a.kind, a.label, a.yen
        from daikome.dk_pay_adjustments a
        where a.company_id = r.company_id
          and a.employee_id = r.employee_id
          and a.work_date between p_from and p_to
      ) x
    ),
    'manualDays', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        select m.work_date, m.device_id, m.sales_yen, m.hours,
               m.toll_yen, m.bridge_yen, m.other_yen, m.trip_count,
               -- ★距離★ 2026-10-06（距離歩合の 材料＝事務所の 画面と 同じ 額に する）
               m.actual_total_m, m.total_distance_m,
               -- ★会社が 足した 実費★ 2026-10-20（司さん「揃えろ」＝事務所の 給料と 同じく 引く・無いと 本人だけ 高く 出る）
               m.expenses
        from daikome.dk_manual_days m
        where m.company_id = r.company_id and m.work_date between p_from and v_kaisha_to
      ) x
    )
  );
end;
$function$;
