-- ============================================================
-- ★入力の 画面に 出す 明細の 行（窓 public.dk_meisai_gyou）★ 2026-11-14 件⑧b
--   司さん（11-14）「お互い修正したら反映されるようにしろ」＝入力の 画面で 車×日の 明細を 1行ずつ（日付・お客・金額）出し、
--   直す 時は 関数 public.dk_meisai_naosu（supabase/apply-meisai-naosu.sql）を 呼ぶ。
--   ・読むだけ・security_invoker＝見る 人の 権限＝daikou.meisai（own）と daikome の 表の RLS が 効く（anon は 0行）
--   ・窓 dk_meisai_gyoumu_goukei と 同じ 結び（端末・業務開始 ms・会社の 持ち主＝明細の 持ち主）。生きている 行・ダイコメ発 だけ
--   ★2026-12-13 TEGYOU v5.1★ 手の行（請求書アプリで 手で 足した 車つきの 行・dk_source／dk_ref 無し・dk_car 在り）も 結ぶ。
--     結びは 関数 daikome.dk_te_gyou_shift（supabase/apply-te-gyou.sql・窓 dk_meisai_gyoumu_goukei と 同じ 決まり 1本）。
--     列 te（末尾）＝手の行は true・seq は 手の行では null。直しは dk_meisai_naosu の 手の行の 枝。
--     ★関数を 先に 当てる★（関数が 無いと この 窓は 作れない）
--   ★2026-12-14 6番 駐車場代★ 司さん「建て替えて客に後から請求するから売上から引く必要はないやろ」
--     駐車場代の 行（daikome.dk_chusha・apply-te-gyou.sql を 先に 当てる）は 立替＝請求書の 額に 入らない。行は 今まで 通り 出し、末尾の 列 chusha で 印を 出す（両方の 枝に 列・ダイコメ発は false）。
create or replace view public.dk_meisai_gyou as
SELECT m.id,
    s.shift_id,
    m.date,
    m.company,
    m.name,
    m.destination,
    m.amount,
    split_part(m.extra ->> 'dk_ref', ':', 3)::integer AS seq,
    false AS te,
    false AS chusha
   FROM daikou.meisai m
     JOIN daikome.dk_shifts s
       ON s.device_id::text = split_part(m.extra ->> 'dk_ref', ':', 1)
      AND floor(extract(epoch from s.started_at) * 1000)::bigint =
          (CASE WHEN (m.extra ->> 'dk_ref') ~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$'
                THEN split_part(m.extra ->> 'dk_ref', ':', 2)::bigint END)
     JOIN daikome.dk_companies c
       ON c.company_id = s.company_id
      AND c.owner_id = m.user_id
  WHERE m.deleted_at IS NULL
    AND (m.extra ->> 'dk_source') = 'daikome'
    AND (m.extra ->> 'dk_ref') ~ '^[^:]+:[0-9]{1,15}:[0-9]{1,9}$'
UNION ALL
SELECT m.id,
    t.shift_id,
    m.date,
    m.company,
    m.name,
    m.destination,
    m.amount,
    NULL::integer AS seq,
    true AS te,
    daikome.dk_chusha(m.destination, m.extra) AS chusha
   FROM daikou.meisai m
     CROSS JOIN LATERAL daikome.dk_te_gyou_shift(m.user_id, m.extra ->> 'dk_car', m.date) t(shift_id)
  WHERE m.deleted_at IS NULL
    AND COALESCE(m.extra ->> 'dk_source', '') = ''
    AND COALESCE(m.extra ->> 'dk_ref', '') = ''
    AND btrim(COALESCE(m.extra ->> 'dk_car', '')) <> ''
    AND t.shift_id IS NOT NULL;
alter view public.dk_meisai_gyou set (security_invoker = true);
grant select on dk_meisai_gyou to authenticated;
