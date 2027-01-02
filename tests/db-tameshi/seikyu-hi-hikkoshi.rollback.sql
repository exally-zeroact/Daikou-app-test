-- ★請求書＝車×日に 1額：出す 順 ①→④→⑤ を 1つの 取引の 中で 通す（B10・B11・B12 の「出来上がり」の 表を 1行ずつ）★ 2027-01-02
-- テスト版の 倉庫だけ・必ず rollback。紙は 途中で 当てる（@@…@@）＝前に 並べるのは 道具だけ：
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/seikyu-hi-hikkoshi.rollback.sql tests/db-tameshi/seikyu-hi-dougu.sql
-- ★期待は 紙の 数 そのまま★（1台・メーター 8,000）。「前」＝本番の 前の 画面が 出す 額（pg_temp.mae）・「新」＝新しい 判じ
begin;
do $d$
declare n int; s text; v_kuchi text; v_mae jsonb; v_yubi text; i int;
  c_musubu text := @@supabase/apply-te-gyou-musubu.sql@@; c_musubu_m text := @@supabase/modosu-te-gyou-musubu.sql@@;
  c_1 text[] := array[@@supabase/apply-te-jun.sql@@, @@supabase/apply-seikyu-hi-kuchi.sql@@];
  c_4 text := @@supabase/apply-seikyu-hi-mado.sql@@; c_4m text := @@supabase/modosu-seikyu-hi-mado.sql@@;
  c_5 text := @@supabase/apply-seikyu-hi-hikkoshi.sql@@; c_tojiru text := @@supabase/tojiru-seikyu-hi.sql@@;
  c_1m text := @@supabase/modosu-te-jun.sql@@; c_mon text := @@supabase/apply-tebiki-mon.sql@@;
begin
-- ── ① の 前の 材料 ──
-- 1＝11-07 の 形：手の 額 3,500・手の 行 1,700＋1,800・メーター発の 1,800 は 後で 消した
  perform set_config('request.jwt.claims', '', true); perform pg_temp.ateru(c_musubu_m); perform pg_temp.dare('own');
  n := 1; insert into daikome.dk_manual_days (company_id, work_date, device_id, seikyu_yen, updated_at) select c, pg_temp.hi(1), 'zz-sh-a', 3500, now() - interval '50 days' from t;
  perform pg_temp.nore(n, 'r1', 'invoice', 1800); perform pg_temp.okuru(n); update daikou.meisai set deleted_at = now() where id = pg_temp.mei(1, 'r1');
  insert into daikou.meisai (user_id, company, date, destination, amount, note, extra) select t.o, 'ZZ客', pg_temp.hi(1), 'ZZ', y, 'zzsh1te' || y, '{"dk_car":"SHA"}' from t, unnest(array[1700, 1800]) y;
  perform pg_temp.miru('B10-3 11-07 今（前の画面）', pg_temp.mae(1), '3500');
  perform pg_temp.miru('B10-4 11-07 で musubu を先に当てた時（やってはいけない）', pg_temp.kari(array[c_musubu], 'select pg_temp.mae(1)'), '7000');
-- 2〜8・10＝勤務あり メーター 8,000／9＝勤務なし 3,500／12＝外した 勤務だけ
  foreach n in array array[2, 4, 5, 6, 7, 8, 10] loop perform pg_temp.moto(n); end loop;
  perform pg_temp.nore(3, 'r1', 'invoice', 5000); perform pg_temp.okuru(3); perform pg_temp.nore(3, 'r2', 'invoice', 3000, 'mae', 2); perform pg_temp.okuru(3, 2);
  insert into daikome.dk_manual_days (company_id, work_date, device_id, seikyu_yen) select c, pg_temp.hi(x), 'zz-sh-a', y from t, (values (9, 3500), (12, 1234)) v(x, y);
  perform pg_temp.okuru(12); update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(12);
-- 前の 画面が 回に 打った 古い 額
  insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(x), c, y from t, (values (2, 7500), (3, 6000), (4, 0), (5, 7500), (6, 7500), (7, 7500)) v(x, y);

-- ── ① が 止まる 場・前の 口 4つの 動き（F1 の 手本）──
  perform pg_temp.miru('① は musubu が先に当たっていたら止まる', pg_temp.kari(array[c_musubu, c_1[1] || c_1[2]], 'select 1'), 'NG P0001 先に 手の行を 結ぶ 直しを 戻す（modosu-te-gyou-musubu.sql）');
  perform pg_temp.miru('① は 門だけが先に当たっていても止まる', pg_temp.kari(array[c_mon, c_1[1] || c_1[2]], 'select 1'), 'NG P0001 B10 の ④ の 後に この 紙は 流さない（窓が 前の 形に 戻る）');
  v_kuchi := pg_temp.kuchi4();
  perform pg_temp.miru('①前 手の額 7,500→空の回を外す', pg_temp.kari(array[]::text[], 'select pg_temp.kara_hazusu(13, 7500)'), 'true 7500 7500');
  perform pg_temp.miru('①前 ほかの口3つ', pg_temp.kari(array[]::text[], 'select pg_temp.hoka3()'), '9000,5000,8000 true1 7500');

-- ── ① ──
  perform pg_temp.miru('① 当たる', pg_temp.ateru(c_1[1] || c_1[2]), 'OK');
  perform pg_temp.miru('① 2度流しても同じ', pg_temp.ateru(c_1[1] || c_1[2]), 'OK');
  perform pg_temp.miru('① B1決7 0以外に gaku・事は1つ', pg_temp.koto(9) || ' ' || pg_temp.koto(10), 'gaku ');
  perform pg_temp.miru('① B7決4 初めの make は知らせを出さない', pg_temp.koto(1) || ' ' || (select count(*) from daikome.dk_te_jun where maketa_yen is not null and device_id = 'zz-sh-a'), 'gaku,make 0');
  perform pg_temp.miru('① の後も前の画面は同じ額', (select string_agg(pg_temp.mae(x), ',' order by x) from unnest(array[1, 2, 3, 4, 9, 10]) x), '3500,7500,6000,0,3500,8000');
  perform pg_temp.miru('① 戻せる（窓16列・引き金0）', pg_temp.kari(array[c_1m], 'select (select count(*) from pg_attribute where attrelid = ''public.dk_manual_days''::regclass and attnum > 0 and not attisdropped) || ''/'' || (select count(*) from pg_trigger where tgname like ''dk\_te\_jun%'')'), '16/0');
  perform pg_temp.miru('①は口4つを置き換えている（下の比べが空振りでない）', (pg_temp.kuchi4() <> v_kuchi)::text, 'true');
  perform pg_temp.miru('①戻し 手の額 7,500→空の回を外しても 7,500 のまま', pg_temp.kari(array[c_1m], 'select pg_temp.kara_hazusu(13, 7500)'), 'true 7500 7500');
  perform pg_temp.miru('①戻し ほかの口3つも ①の前と同じ額', pg_temp.kari(array[c_1m], 'select pg_temp.hoka3()'), '9000,5000,8000 true1 7500');
  perform pg_temp.miru('①戻し 口4つの字・definer・search_path・呼べる人が ①の前と同じ', (pg_temp.kari(array[c_1m], 'select pg_temp.kuchi4()') = v_kuchi)::text, 'true');
  perform pg_temp.miru('①戻し 前の画面の額は全部同じ', pg_temp.kari(array[c_1m], 'select string_agg(pg_temp.mae(x), '','' order by x) from generate_series(1, 12) x'), '3500,7500,6000,0,7500,7500,7500,8000,3500,8000,0,1234');
  perform pg_temp.miru('①戻し 手の行の字は1文字も変わらない', pg_temp.kari(array[c_1m], 'select pg_temp.yubi()'), pg_temp.yubi());
  perform pg_temp.miru('①戻し→①を当て直せる', pg_temp.kari(array[c_1m, c_1[1] || c_1[2]], 'select pg_temp.sei(9) || ''/'' || (select count(*) from pg_trigger where tgname like ''dk\_te\_jun%'')'), '3500/6');
  perform pg_temp.miru('⑤ は ④ の前に当たらない', pg_temp.ateru(c_5), '先に ④（apply-seikyu-hi-mado.sql）を 当てる');

-- ── ④ ──
  v_mae := pg_temp.zenbu(); s := (select string_agg(pg_temp.mae(x), ',' order by x) from generate_series(1, 12) x);
  perform pg_temp.miru('B10-3 11-07 ④の途中（窓だけ・手の行は結ぶ前）', pg_temp.kari(array[c_4, c_musubu_m], 'select pg_temp.mae(1)'), '3500');
  perform pg_temp.miru('B10-2 ④〜⑤で違う→戻す（musubu→窓→門）＝元の額・門なし', pg_temp.kari(array[c_4, c_musubu_m, c_4m], 'select (select string_agg(pg_temp.mae(x), '','' order by x) from generate_series(1, 12) x) || '' '' || coalesce(to_regprocedure(''daikome.dk_tebiki_mon()'')::text, ''なし'')'), s || ' なし');
  perform pg_temp.miru('④ 戻す順を間違えると止まる', pg_temp.kari(array[c_4, c_4m], 'select 1'), 'NG P0001 先に modosu-te-gyou-musubu.sql（と 画面）を 戻す');
  perform pg_temp.miru('④ 当たる', pg_temp.ateru(c_4), 'OK');
  perform pg_temp.miru('④ の後に ①戻し は流せない', pg_temp.ateru(c_1m), '先に ④ を 戻す（modosu-te-gyou-musubu.sql → 画面 → modosu-seikyu-hi-mado.sql）');
  perform pg_temp.miru('④ の後に ① は流せない', pg_temp.ateru(c_1[1]), 'B10 の ④ の 後に この 紙は 流さない（窓が 前の 形に 戻る）');
  perform pg_temp.miru('B10-3 11-07 ④の後 前／新', pg_temp.mae(1) || '/' || pg_temp.sei(1), '3500/3500');
  perform pg_temp.miru('④ 新しい判じは 1（結んだ）のほか全車日で同じ', (select string_agg(x.key, ',') from jsonb_each(pg_temp.zenbu()) x where x.value is distinct from v_mae -> x.key and x.key not like '%' || pg_temp.hi(1) || '/zz-sh-a'), null);
  perform pg_temp.miru('B10-1 ④〜⑤ 前の画面で請求書を打つ', pg_temp.yaru_own('insert into public.dk_manual_days (company_id, work_date, device_id, seikyu_yen) select c, ''' || pg_temp.hi(10) || ''', ''zz-sh-a'', 7500 from t on conflict (company_id, work_date, device_id) do update set seikyu_yen = excluded.seikyu_yen'), '0A000');
  perform pg_temp.miru('B10-1 ④〜⑤ 新しい画面で請求書を打つ', pg_temp.yaru_own('select public.dk_seikyu_hi(''' || pg_temp.hi(10) || ''', ''zz-sh-a'', 7500, now(), null)'), '42501');
  perform pg_temp.miru('B10-1 ④〜⑤ 回の額は今まで通り書ける', pg_temp.yaru_own('insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(8), c, 7200 from t') || ' ' || pg_temp.mae(8) || '/' || pg_temp.sei(8), 'TOOTTA 7200/7200');
  perform pg_temp.miru('B12決2 勤務の無い額の在る行は 他の欄の保存も断る', pg_temp.yaru_own('insert into public.dk_manual_days (company_id, work_date, device_id, toll_yen, seikyu_yen) select c, ''' || pg_temp.hi(9) || ''', ''zz-sh-a'', 100, 3500 from t on conflict (company_id, work_date, device_id) do update set toll_yen = excluded.toll_yen, seikyu_yen = excluded.seikyu_yen'), '0A000');

-- ── ⑤ 止まる 場（元のまま・口は 閉じた まま）──
  for i in 1..5 loop
    case i when 1 then update daikome.dk_shifts set ended_at = null where shift_id = pg_temp.sid(2);
      when 2 then perform pg_temp.okuru(2, 2); update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(2, 2); insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(2, 2), c, 100 from t;
      when 3 then update daikome.dk_shift_edits set seikyu_yen = 60000000 where shift_id = pg_temp.sid(3); insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(3, 2), c, 60000000 from t;
      when 4 then update daikome.dk_shift_edits set seikyu_yen = -5 where shift_id = pg_temp.sid(3);
      when 5 then update daikome.dk_trips set ended_at = now() + interval '1 day' where shift_id = pg_temp.sid(3) and seq = 1; end case;
    v_yubi := pg_temp.yubi(); s := pg_temp.ateru(c_5);
    perform pg_temp.miru('B11-5 止まる ' || i, s, (array['dk_seikyu_hikkosu: 古い 額の 在る 車日に 走行中の 回が 在る', 'dk_seikyu_hikkosu: 外した 回に 古い 額が 在る', 'dk_seikyu_hikkosu: 上限を 超えたか 読めない 額（' || pg_temp.hi(3) || '）', 'dk_seikyu_hikkosu: 読めない 額が 在る', 'dk_seikyu_hikkosu: 前後で 請求書・電子決済・現金が 違う 日が 在る（1日・' || pg_temp.hi(3) || '）'])[i]);
    perform pg_temp.miru('B11-5 止まる ' || i || ' 何も変わらない・表なし・DK002なし・口は閉じたまま', (pg_temp.yubi() = v_yubi) || '/' || coalesce(to_regclass('daikome.dk_seikyu_hikkoshi')::text, 'なし') || '/' || coalesce(to_regprocedure('daikome.dk_seikyu_kai_mon()')::text, 'なし') || '/' || has_function_privilege('authenticated', 'public.dk_seikyu_hi(date,text,numeric,timestamptz,bigint)', 'execute'), 'true/なし/なし/false');
    case i when 1 then update daikome.dk_shifts set ended_at = started_at + interval '50 minutes' where shift_id = pg_temp.sid(2);
      when 2 then delete from daikome.dk_shifts where shift_id = pg_temp.sid(2, 2);
      when 3 then delete from daikome.dk_shift_edits where shift_id = pg_temp.sid(3, 2); update daikome.dk_shift_edits set seikyu_yen = 6000 where shift_id = pg_temp.sid(3);
      when 4 then update daikome.dk_shift_edits set seikyu_yen = 6000 where shift_id = pg_temp.sid(3);
      when 5 then update daikome.dk_trips set ended_at = started_at + interval '30 seconds' where shift_id = pg_temp.sid(3) and seq = 1; end case;
  end loop;

-- ── ⑤ ──
-- 知らせる 行が 残る 日（打つ 前の 形を じかに 作る）＝引っ越しで 知らせ済みに
  insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto, maketa_yen) select c, pg_temp.hi(2), 'zz-sh-a', 'seikyu', 'make', 1 from t;
  perform pg_temp.miru('B11-1 ⑤の前 新', pg_temp.sei(2), '7500'); perform pg_temp.miru('B11-3 ⑤の前 新', pg_temp.sei(3), '6000');
  v_mae := pg_temp.zenbu();
  perform pg_temp.miru('⑤ 当たる', pg_temp.ateru(c_5), 'OK');
  perform pg_temp.miru('B11網i 前後の額が全車日で同じ（ほかの会社も）', (v_mae = pg_temp.zenbu())::text, 'true');
  perform pg_temp.miru('B11-1 回の古い額 7,500 前／新', pg_temp.mae(2) || '/' || pg_temp.sei(2), '8000/7500');
  perform pg_temp.miru('B11-3 回2つ・r1 の古い額 6,000 前／新', pg_temp.mae(3) || '/' || pg_temp.sei(3), '8000/6000');
  perform pg_temp.miru('B11-4 古い額 0 前／新', pg_temp.mae(4) || '/' || pg_temp.sei(4), '8000/0');
  perform pg_temp.miru('B11決1 前の値が残る', (select count(*) || ' ' || sum((h.kai -> 0 ->> 'seikyu_yen')::int) || ' ' || sum(h.yen) || ' ' || bool_or(h.te_aru) from daikome.dk_seikyu_hikkoshi h where h.device_id = 'zz-sh-a'), '7 43200 43200 false');
  perform pg_temp.miru('B11決1 知らせる行は知らせ済みに・事は gaku', pg_temp.shirase(2, 'r1') || ' ' || right(pg_temp.koto(2), 4), '0/0 gaku');
  perform pg_temp.miru('B11-2／B2-9 前の画面で回の額を書く', pg_temp.yaru_own('insert into public.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(2), c, 9999 from t on conflict (shift_id) do update set seikyu_yen = excluded.seikyu_yen') || ' ' || pg_temp.sei(2), 'DK002 7500');
  perform pg_temp.miru('B12決2 回の古い額を持つ前の画面は 他の欄の保存も断る', pg_temp.yaru_own('insert into public.dk_shift_edits (shift_id, company_id, toll_yen, seikyu_yen) select pg_temp.sid(2), c, 100, 7500 from t on conflict (shift_id) do update set toll_yen = excluded.toll_yen, seikyu_yen = excluded.seikyu_yen'), 'DK002');
  perform pg_temp.miru('B12決2 読み直せば（請求書が空）通る', pg_temp.yaru_own('insert into public.dk_shift_edits (shift_id, company_id, toll_yen, seikyu_yen) select pg_temp.sid(2), c, 100, null from t on conflict (shift_id) do update set toll_yen = excluded.toll_yen, seikyu_yen = excluded.seikyu_yen') || ' ' || pg_temp.sei(2), 'TOOTTA 7500');
  alter table daikome.dk_shift_edits disable trigger dk_seikyu_kai_mon; insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(10), c, 50 from t; alter table daikome.dk_shift_edits enable trigger dk_seikyu_kai_mon;
  perform pg_temp.miru('B2決7 前からの値を持つ行の他の欄の直しは通る', pg_temp.yaru_own('update public.dk_shift_edits set toll_yen = 100, seikyu_yen = 50 where shift_id = pg_temp.sid(10)'), 'TOOTTA'); delete from daikome.dk_shift_edits where shift_id = pg_temp.sid(10);
  perform pg_temp.miru('B11-5 2度目の ⑤ は何も変えない', pg_temp.kari(array[c_5], 'select pg_temp.sei(2) || ''/'' || (select count(*) from daikome.dk_seikyu_hikkoshi h where h.device_id = ''zz-sh-a'')'), '7500/7');
  perform pg_temp.naosu(5, 'r1', 6000); perform pg_temp.miru('B11-6 引っ越しの後に r1 を 6,000', pg_temp.sei(5), '9000');
  update daikou.meisai set deleted_at = now() where id = pg_temp.mei(6, 'r2'); perform pg_temp.miru('B11-6 引っ越しの後に r2 を消す', pg_temp.sei(6), '5000');
  perform pg_temp.nore(7, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(7); perform pg_temp.miru('B11-7 引っ越しの後に新しい仕事 1,000', pg_temp.sei(7), '8500');

-- ── B12 の 表 ──
  perform pg_temp.miru('B12-1 口が開いた（authenticated）', pg_temp.yaru_own('select public.dk_seikyu_hi(''' || pg_temp.hi(10) || ''', ''zz-sh-a'', 7500, clock_timestamp(), null)'), 'TOOTTA');
  perform pg_temp.miru('B12-1 勤務あり・7,500 を打った 前／新', pg_temp.mae(10) || '/' || pg_temp.sei(10), '8000/7500');
  perform pg_temp.miru('B12-2 勤務なし・3,500 前／新', pg_temp.mae(9) || '/' || pg_temp.sei(9), '3500/3500');
  perform pg_temp.miru('B12網f 外した勤務だけの日は額が出る 前／新', pg_temp.mae(12) || '/' || pg_temp.sei(12), '1234/1234');
  perform pg_temp.miru('B12-3 前の画面で請求書を打つ', pg_temp.yaru_own('insert into public.dk_manual_days (company_id, work_date, device_id, seikyu_yen) select c, ''' || pg_temp.hi(10) || ''', ''zz-sh-a'', 1 from t on conflict (company_id, work_date, device_id) do update set seikyu_yen = excluded.seikyu_yen') || ' ' || pg_temp.sei(10), '0A000 7500');
  perform pg_temp.miru('B12-4 前の画面で経費だけ直す', pg_temp.yaru_own('insert into public.dk_manual_days (company_id, work_date, device_id, toll_yen) select c, ''' || pg_temp.hi(10) || ''', ''zz-sh-a'', 700 from t on conflict (company_id, work_date, device_id) do update set toll_yen = excluded.toll_yen'), 'TOOTTA');
  perform pg_temp.miru('B12-4 経費は入り 請求書はそのまま', (select toll_yen from public.dk_manual_days where work_date = pg_temp.hi(10) and device_id = 'zz-sh-a') || ' ' || pg_temp.sei(10), '700 7500');
  perform pg_temp.miru('B12決1 窓の古い名は null・新しい名は額', (select coalesce(seikyu_yen::text, 'null') || '/' || seikyu_hi_yen from public.dk_manual_days where work_date = pg_temp.hi(10) and device_id = 'zz-sh-a'), 'null/7500');
  perform pg_temp.miru('B10決5 ⑤の後に窓は戻せない', pg_temp.kari(array[c_musubu_m, c_4m], 'select 1'), 'NG P0001 ⑤（引っ越し）の 後は 戻さない');
  perform pg_temp.miru('B10決5 口を閉じる＝額は変わらない', pg_temp.ateru(c_tojiru) || ' ' || pg_temp.yaru_own('select public.dk_seikyu_hi(''' || pg_temp.hi(10) || ''', ''zz-sh-a'', 1, clock_timestamp(), null)') || ' ' || pg_temp.sei(10), 'OK 42501 7500');
  perform pg_temp.miru('閉じた後に ⑤ を流し直すと口がまた開く（tojiru の頭の注意）・額は同じ', pg_temp.kari(array[c_5], 'select has_function_privilege(''authenticated'', ''public.dk_seikyu_hi(date,text,numeric,timestamptz,bigint)'', ''execute'') || '' '' || pg_temp.sei(10)'), 'true 7500');
  perform pg_temp.miru('B12決2 前の画面で行を消すのは通る', pg_temp.yaru_own('delete from public.dk_manual_days where device_id = ''zz-sh-a'' and work_date = ''' || pg_temp.hi(10) || '''') || ' ' || pg_temp.sei(10), 'TOOTTA 8000');
  perform pg_temp.miru('窓 reloptions', (select reloptions::text from pg_class where oid = 'public.dk_manual_days'::regclass), '{security_invoker=true}');
end; $d$;
set local role authenticated;
insert into k (n, v, kitai) select '窓 持ち主は読める', (count(*) > 9)::text, 'true' from public.dk_manual_days where device_id = 'zz-sh-a';
reset role;
select set_config('request.jwt.claims', json_build_object('sub', (select c.owner_id from daikome.dk_companies c, t where c.owner_id is not null and c.company_id <> t.c limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into k (n, v, kitai) select '窓 他社の人＝この会社は0行', (select count(*) from public.dk_manual_days where device_id = 'zz-sh-a')::text, '0';
insert into k (n, v, kitai) select '引っ越しの控えは読めない', pg_temp.yaru('select 1 from daikome.dk_seikyu_hikkoshi'), '42501';
reset role;
select 'ALL' as n, (select count(*) from k where v is not distinct from kitai) || '/' || (select count(*) from k) as v, '' as kitai, not exists (select 1 from k where v is distinct from kitai) as ok
union all select * from (select n, v, kitai, false from k where v is distinct from kitai order by i) z;
rollback;
