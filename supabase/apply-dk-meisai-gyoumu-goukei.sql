-- ★請求書アプリの 明細の 業務ごとの 合計（入力の 請求書の 欄の メーターの 額）★ 2026-10-30
--   司さん 10-29「入力の自動反映されてる項目でメーターの方で請求書押してるんやから請求書も自動で反映されるようにしろ」
--         「代行請求書アプリの方を修正しても事務所の方に反映されるようにしろ」
--   ・元＝メーターで 請求書を 押した 乗車が dk-sync-jobs で 入った 明細（extra.dk_ref＝端末:業務開始ms:何本目）
--     ＝請求書アプリで 直した 額・消した 行が そのまま 入る（dk_trips を 元に すると 直し 7件・消し 34件が 入らない・本番 10-30 実測）
--   ・生きている 行（deleted_at is null）の amount を 業務（daikome.dk_shifts）と 明細の 日 ごとに 足す
--   ・業務との 結び＝端末・業務開始の ms（切り捨て）・★明細の 持ち主＝会社の 持ち主★（別の 会社の 業務に 混ざらない）
--   ・dk_ref の 形が 崩れた 行・桁が 多すぎる 行は 数えない（bigint の 溢れで 窓ごと 落とさない）
--   ・security_invoker＝見る 人の 権限で 動く＝daikou.meisai（own）と daikome の 表の RLS が 効く
--     （anon は 0行＝今の 窓 dk_meisai_hi_goukei と 同じ。revoke は 門番 sql-guard が 許さない）
--   ・請求書アプリの 表（daikou.meisai）と ダイコメの 表は 触らない＝読むだけ
--   ★2026-12-13 TEGYOU v5.1★ 手の行（請求書アプリで 手で 足した 車つきの 行）も 業務に 結んで 足す。
--     結びは 関数 daikome.dk_te_gyou_shift（窓 dk_meisai_gyou と 同じ 決まり 1本・apply-te-gyou.sql を 先に 当てる）。
--     事務所が 打った 請求書の 額（seikyu_yen）は この 額を ★置き換える★（足さない＝入力・集計の 決まりの まま）
--   ★2026-12-14 6番 駐車場代★ 司さん「建て替えて客に後から請求するから売上から引く必要はないやろ」
--     駐車場代の 行（daikome.dk_chusha・apply-te-gyou.sql を 先に 当てる）は 立替＝手の行の 枝から 外す（業務の 請求書の 額に 入れない）。ダイコメ発の 枝は 触らない。
--   ★2027-01-02 M2a★ 末尾に saigo＝メーターが 額を 変えた 一番 新しい 時刻（extra.dk_meter_at のミリ秒 と deleted_at）。
--     外した 行の 時刻も 要るので ダイコメ発の 枝は 消した 行も 読む。額と 行の 数は 今まで 通り 生きている 行だけ
--     （消した 行しか 無い 業務は 0円・0行）。数字 13桁で ない 印は 無い物として 読む（窓を 落とさない）。
create or replace view public.dk_meisai_gyoumu_goukei as
SELECT x.shift_id,
    x.date,
    COALESCE(sum(x.amount) FILTER (WHERE x.ikiteru), 0)::bigint AS goukei,
    (count(*) FILTER (WHERE x.ikiteru))::integer AS kensuu,
    max(x.toki) AS saigo
   FROM (
     SELECT s.shift_id,
         m.date,
         m.amount,
         (m.deleted_at IS NULL) AS ikiteru,
         GREATEST(m.deleted_at,
           to_timestamp((CASE WHEN (m.extra ->> 'dk_meter_at') ~ '^[0-9]{13}$'
                              THEN (m.extra ->> 'dk_meter_at')::bigint END) / 1000.0)) AS toki
        FROM daikou.meisai m
          JOIN daikome.dk_shifts s
            ON s.device_id::text = split_part(m.extra ->> 'dk_ref', ':', 1)
           AND floor(extract(epoch from s.started_at) * 1000)::bigint =
               (CASE WHEN (m.extra ->> 'dk_ref') ~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$'
                     THEN split_part(m.extra ->> 'dk_ref', ':', 2)::bigint END)
          JOIN daikome.dk_companies c
            ON c.company_id = s.company_id
           AND c.owner_id = m.user_id
       WHERE (m.extra ->> 'dk_source') = 'daikome'
         AND (m.extra ->> 'dk_ref') ~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$'
     UNION ALL
     SELECT t.shift_id,
         m.date,
         m.amount,
         true AS ikiteru,
         NULL::timestamptz AS toki
        FROM daikou.meisai m
          CROSS JOIN LATERAL daikome.dk_te_gyou_shift(m.user_id, m.extra ->> 'dk_car', m.date) t(shift_id)
       WHERE m.deleted_at IS NULL
         AND COALESCE(m.extra ->> 'dk_source', '') = ''
         AND COALESCE(m.extra ->> 'dk_ref', '') = ''
         AND btrim(COALESCE(m.extra ->> 'dk_car', '')) <> ''
         AND NOT daikome.dk_chusha(m.destination, m.extra)
         AND t.shift_id IS NOT NULL
   ) x
  GROUP BY x.shift_id, x.date;
alter view public.dk_meisai_gyoumu_goukei set (security_invoker = true);
grant select on dk_meisai_gyoumu_goukei to authenticated;
