-- ============================================================
-- 本人の画面の関数 dk_kyuryo_get に 'jibunRitsu'（自分の車の率の記録）を1項目足す 2027-01-02
--
--   ★★当てる前に、本番の今の関数（pg_get_functiondef）と比べる★★
--     元＝supabase/apply-k3k5-kuruma-kesu.sql の同じ関数（repo に在る一番新しい物）＋この1項目だけ。
--     違いが 'jibunRitsu' の塊のほかに在ったら当てない（倉庫だけで直した物が巻き戻る）。テスト線の倉庫も同じ。
--   ・先に supabase/apply-jibun-ritsu.sql（表）を当てる＝この関数はその表を読む
--   ・引数は変えない＝権限はそのまま。当てた後に proacl が前と同じかを見る
-- ============================================================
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
    -- 自分の車の率（何日から）2027-01-02＝会社の記録。乗った車ごと の会社で、自分の車に乗った本人の歩合に要る
    'jibunRitsu', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.from_date), '[]'::jsonb) from (
        select j.from_date, j.value
        from daikome.dk_jibun_ritsu_rireki j
        where j.company_id = r.company_id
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
