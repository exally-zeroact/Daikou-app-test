-- ============================================================
-- ★TORIKESHI 件2 の 関数 daikome.dk_torikeshi_ireru の 試験（★テスト版の 倉庫だけ★で 流す）★ 2026-12-18
--   定め＝reports/daikome_torikeshi_v8_2edge.md §3・§8・網 i
--   前に 当てる：apply-torikeshi.sql（件1）→ apply-torikeshi-ireru.sql（件2）
--   全部 1つの 取引の 中で 偽の 会社を 作り、最後に rollback＝何も 残らない。
--   どれかが 外れると assert で 止まる（ERROR: assertion failed: …）。通れば 最後に NOTICE 'TORIKESHI-IRERU OK'。
--   本番では 流さない（本番は 読むだけで 確かめる）。
-- ============================================================
begin;

do $t$
declare
  c uuid := gen_random_uuid();
  hi timestamptz := '2026-12-17 19:00:00+09';
  sa uuid; sb uuid; sc uuid; sd uuid; se uuid; sf uuid;
  r jsonb;
  ok boolean;
  v record;
begin
  insert into daikome.dk_companies (company_id, url_token, name, status)
    values (c, 'test-torikeshi-' || c::text, 'TEST TORIKESHI', 'on');
  -- A 19:00・B 22:00（同じ 車・同じ 日）・C 次の 日 0:00・D 同じ 日 excluded・E 別の 車・F 前の 日 23:59:59
  insert into daikome.dk_shifts (company_id, device_id, started_at) values (c, 'dA', hi) returning shift_id into sa;
  insert into daikome.dk_shifts (company_id, device_id, started_at)
    values (c, 'dA', '2026-12-17 22:00:00+09') returning shift_id into sb;
  insert into daikome.dk_shifts (company_id, device_id, started_at)
    values (c, 'dA', '2026-12-18 00:00:00+09') returning shift_id into sc;
  insert into daikome.dk_shifts (company_id, device_id, started_at, excluded)
    values (c, 'dA', '2026-12-17 10:00:00+09', true) returning shift_id into sd;
  insert into daikome.dk_shifts (company_id, device_id, started_at)
    values (c, 'dB', '2026-12-17 20:00:00+09') returning shift_id into se;
  insert into daikome.dk_shifts (company_id, device_id, started_at)
    values (c, 'dA', '2026-12-16 23:59:59+09') returning shift_id into sf;
  insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen, uriage_yen, uriage_at, trip_count_naoshi, actual_total_m_naoshi) values
    (sa, c, 5000, 9000, now(), 3, 1000),
    (sb, c, 0, 7000, now(), null, null),
    (sc, c, 4000, null, null, null, null),
    (sd, c, 2000, 6000, now(), null, null),
    (se, c, 1000, null, null, null, null),
    (sf, c, 1500, null, null, null, null);

  -- 1 請求書払いの 取消（A）＝A の 直しは 全部 空・同じ 車×日の B の 請求書（0 も）も 空・他は 残す
  r := daikome.dk_torikeshi_ireru(c, 'dA', hi,
    '[{"trip_start_ms":1765965600000,"distance_m":3000,"fare_yen":2000,"customer_name":"X","payment_type":"invoice","torikeshi_at":"2026-12-17T12:00:00Z"},{"trip_start_ms":"bad"}]'::jsonb);
  assert jsonb_array_length(r) = 1, '1: 返りは 1行（数で ない 鍵は 入れない）';
  assert (r -> 0 ->> 'jimusho_hazushi')::boolean, '1: 外したので 印';
  select * into v from daikome.dk_shift_edits where shift_id = sa;
  assert v.seikyu_yen is null and v.uriage_yen is null and v.uriage_at is null
     and v.trip_count_naoshi is null and v.actual_total_m_naoshi is null, '1: A は 全部 空';
  select * into v from daikome.dk_shift_edits where shift_id = sb;
  assert v.seikyu_yen is null and v.uriage_yen = 7000, '1: B は 請求書だけ 空（売上は 残す）';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sc) = 4000, '1: 次の 日は 残す';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sd) = 2000, '1: excluded は 残す';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = se) = 1000, '1: 別の 車は 残す';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sf) = 1500, '1: 前の 日は 残す';

  -- 2 送り直し＝同じ 行・新しく 打った 額は 外さない
  update daikome.dk_shift_edits set seikyu_yen = 3000, uriage_yen = 8000 where shift_id in (sa, sb);
  r := daikome.dk_torikeshi_ireru(c, 'dA', hi,
    '[{"trip_start_ms":1765965600000,"fare_yen":2000,"payment_type":"invoice"}]'::jsonb);
  assert jsonb_array_length(r) = 1, '2: 同じ 1行';
  assert (select count(*) from daikome.dk_shift_edits where shift_id in (sa, sb)
           and seikyu_yen = 3000 and uriage_yen = 8000) = 2, '2: 2回目は 外さない';

  -- 3 現金の 取消（B）＝B の 売上は 空・請求書は 残す
  r := daikome.dk_torikeshi_ireru(c, 'dA', '2026-12-17 22:00:00+09',
    '[{"trip_start_ms":1765976400000,"fare_yen":1500,"payment_type":"cash"}]'::jsonb);
  select * into v from daikome.dk_shift_edits where shift_id = sb;
  assert v.uriage_yen is null and v.seikyu_yen = 3000, '3: 現金＝売上だけ 空';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sa) = 3000, '3: A の 請求書も 残す';
  assert (r -> 0 ->> 'jimusho_hazushi')::boolean, '3: 外したので 印';

  -- 4 外す 物が 無い（C の 現金）＝印は 付けない
  r := daikome.dk_torikeshi_ireru(c, 'dA', '2026-12-18 00:00:00+09',
    '[{"trip_start_ms":1766000000000,"fare_yen":1000,"payment_type":"cash"}]'::jsonb);
  assert not (r -> 0 ->> 'jimusho_hazushi')::boolean, '4: 外していない＝印 無し';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sc) = 4000, '4: C の 請求書は 残す';

  -- 5 excluded の 回の 請求書払いの 取消＝請求書は どこも 外さない（dk-fix-fare ⑥ と 同じ）・売上は 空
  r := daikome.dk_torikeshi_ireru(c, 'dA', '2026-12-17 10:00:00+09',
    '[{"trip_start_ms":1765933200000,"fare_yen":1000,"payment_type":"invoice"}]'::jsonb);
  select * into v from daikome.dk_shift_edits where shift_id = sd;
  assert v.seikyu_yen = 2000 and v.uriage_yen is null, '5: excluded＝請求書 残す・売上 空';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sa) = 3000, '5: A も 残す';

  -- 6 入れられない（時刻が 読めない）＝何も 外さない（1つの 取引）
  update daikome.dk_shift_edits set uriage_yen = 8000 where shift_id = sb;
  ok := false;
  begin
    r := daikome.dk_torikeshi_ireru(c, 'dA', '2026-12-17 22:00:00+09',
      '[{"trip_start_ms":1765976500000,"fare_yen":1500,"payment_type":"invoice","torikeshi_at":"xx"}]'::jsonb);
  exception when others then
    ok := true;
  end;
  assert ok, '6: 落ちる';
  select * into v from daikome.dk_shift_edits where shift_id = sb;
  assert v.uriage_yen = 8000 and v.seikyu_yen = 3000, '6: 何も 外していない';
  assert (select count(*) from daikome.dk_torikeshi where company_id = c and trip_start_ms = 1765976500000) = 0,
    '6: 行も 無い';

  -- 7 業務が まだ 無い（dk_shifts に 行 無し）でも 入る・同じ 車×日の 請求書は 外す
  update daikome.dk_shift_edits set seikyu_yen = 3000 where shift_id = sb;
  r := daikome.dk_torikeshi_ireru(c, 'dA', '2026-12-17 23:00:00+09',
    '[{"trip_start_ms":1765980000000,"fare_yen":1500,"payment_type":"invoice"}]'::jsonb);
  assert jsonb_array_length(r) = 1, '7: 入る';
  assert (select seikyu_yen from daikome.dk_shift_edits where shift_id = sb) is null, '7: B の 請求書 空';

  -- 8 権限＝service_role だけ
  assert not has_function_privilege('anon', 'daikome.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)', 'execute'), '8 anon';
  assert not has_function_privilege('authenticated', 'daikome.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)', 'execute'), '8 authenticated';
  assert has_function_privilege('service_role', 'daikome.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)', 'execute'), '8 service_role';
  assert not has_function_privilege('anon', 'public.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)', 'execute'), '8 anon public';
  assert not has_function_privilege('authenticated', 'public.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)', 'execute'), '8 authenticated public';
  assert has_function_privilege('service_role', 'public.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)', 'execute'), '8 service_role public';
  assert (select prosecdef from pg_proc where oid = 'daikome.dk_torikeshi_ireru(uuid,text,timestamptz,jsonb)'::regprocedure), '8 definer';
  assert has_table_privilege('service_role', 'public.dk_torikeshi_mado', 'select'), '8 mado service_role';

  raise notice 'TORIKESHI-IRERU OK';
end;
$t$;

rollback;
