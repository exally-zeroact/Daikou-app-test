-- ============================================================
-- ★★止まった側の数え（RSLOG）の 表★★ 2026-12-17（定め＝reports/daikome_rslog_A_2026-12-17.md v3）
--
--   ★一度きりの測り★（司さん「世に出す時は要らん物」）＝決めが済んだら RSLOG-X で 外す（表は 読んだ後 drop）。
--   ★1行＝住所を書いた時の 止まった側 1件★ 座標・時刻・町名・道筋・会社・生の device_id は 持たない。
--     day    … 受けた 日（日本の 日付）
--     d_hash … HMAC(関数だけの 鍵, device_id|day) の 頭16字＝日で 変わる（日を またいで つながらない）
--   ★守り★ RLS 入・policy 無し＝anon・authenticated は 0行（読めない・書けない）。書くのは dk-stop-side（service_role）だけ。
--   ★足すだけ★ 他の 表は 触らない。
-- ============================================================

create table if not exists daikome.dk_stop_side (
  id     bigint  generated always as identity primary key,
  day    date    not null,
  d_hash text    not null check (d_hash ~ '^[0-9a-f]{16}$'),
  press  text    not null check (press in ('start', 'way', 'end')),
  kind   text    not null check (kind in ('nohead', 'nomatch', 'onroad', 'offroad-L', 'offroad-R')),
  off    text    not null check (off in ('<6', '6-10', '10-20', '20+')),
  diff   boolean not null,
  ver    text    not null check (char_length(ver) between 1 and 40)
);

create index if not exists dk_stop_side_day_hash on daikome.dk_stop_side (day, d_hash);

create index if not exists dk_stop_side_kind on daikome.dk_stop_side (kind);

alter table daikome.dk_stop_side enable row level security;

grant select, insert, delete on daikome.dk_stop_side to service_role;

create or replace view public.dk_stop_side
  with (security_invoker = true) as
  select id, day, d_hash, press, kind, off, diff, ver
    from daikome.dk_stop_side;
