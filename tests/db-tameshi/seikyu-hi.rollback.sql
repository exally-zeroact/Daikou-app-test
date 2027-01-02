-- ★請求書＝車×日に 1額（B1〜B5・B7・B8 の「出来上がり」の 表を 1行ずつ 全部）★ 2027-01-02
-- テスト版の 倉庫だけ・必ず rollback。流し方（1行で）：
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/seikyu-hi.rollback.sql supabase/apply-te-jun.sql
--     supabase/apply-seikyu-hi-kuchi.sql supabase/apply-seikyu-hi-mado.sql tests/db-tameshi/seikyu-hi-dougu.sql
-- ★期待は 紙の 数 そのまま★（r1=5,000 r2=3,000 精算済み＝メーター 8,000）。名前の 頭＝紙の 番号-表の 行
begin;
do $d$
declare n int := 0; u timestamptz; u2 timestamptz; b bigint; s text; r jsonb; x record; d date;
begin
-- ── B1 の 表 ──
  n := 1; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.miru('B1-1 7,500', pg_temp.sei(n), '7500');
  perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); perform pg_temp.miru('B1-2 7,500→新しい仕事1,000', pg_temp.sei(n), '8500');
  n := 2; perform pg_temp.moto(n); perform pg_temp.nore(n, 'r3', 'invoice', 1000); perform pg_temp.utsu(n, 7500); perform pg_temp.okuru(n);
  perform pg_temp.miru('B1-3 前に精算した1,000が同じ回で後から届く', pg_temp.sei(n), '7500');
  n := 3; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.untensha(n, 'r1', 6000); perform pg_temp.miru('B1-4 r1を6,000に（運転手）', pg_temp.sei(n), '9000');
  n := 4; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.naosu(n, 'r1', 6000); perform pg_temp.miru('B1-4 r1を6,000に（入力）', pg_temp.sei(n), '9000');
  n := 5; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.apuri(n, 'r1', 6000); perform pg_temp.miru('B1-4 r1を6,000に（請求書アプリ）', pg_temp.sei(n), '9000');
  n := 6; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500);
  insert into daikou.meisai (user_id, company, date, destination, amount, note, extra) select t.o, 'ZZ客', pg_temp.hi(n), 'ZZ', 1000, 'zzsh6te', '{"dk_car":"SHA"}' from t;
  perform pg_temp.miru('B1-5 手で足した明細1,000', pg_temp.sei(n), '9000');
  n := 7; perform pg_temp.moto(n); perform pg_temp.nore(n, 'r3', 'cash', 700); perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500);
  perform pg_temp.untensha(n, 'r3', 900); perform pg_temp.miru('B1-6 現金の r3 を直す', pg_temp.sei(n), '7500');
  perform pg_temp.untensha(n, 'r3', null); perform pg_temp.miru('B1-6 現金の r3 を取消す', pg_temp.sei(n), '7500');
  n := 8; perform pg_temp.moto(n); perform pg_temp.nore(n, 'r3', 'cash', 1000); perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500);
  perform pg_temp.untensha(n, 'r3', 1000, 'invoice'); perform pg_temp.miru('B1-7 現金の r3（1,000）を請求書払いに', pg_temp.sei(n), '9000');
  n := 9; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); delete from daikome.dk_manual_days where work_date = pg_temp.hi(n) and device_id = 'zz-sh-a';
  perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); perform pg_temp.miru('B1-8 手の行を消す→新しい仕事1,000', pg_temp.sei(n), '9000');
  perform pg_temp.miru('B1-8 行を消した事', pg_temp.koto(n), 'gaku,keshi');
  n := 10; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.torikesu(n, 'r2', 'invoice', null, true);
  perform pg_temp.miru('B1-9 打ち直しは通る', pg_temp.utsu(n, 7000), 'ok'); perform pg_temp.okuru(n); perform pg_temp.miru('B1-9 r2の取消→送りが落ちる→7,000→送り直し', pg_temp.sei(n), '7000');

-- ── B1 make になる物・ならない物 ──
  n := 11; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.untensha(n, 'r1', 5000, 'cash'); perform pg_temp.miru('B1m ○払い方が変わった', pg_temp.koto(n), 'gaku,make');
  n := 12; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update nori z set st = st + interval '1 second' where z.n = 12 and na = 'r1'; perform pg_temp.okuru(n);
  perform pg_temp.miru('B1m ○開始が変わった', pg_temp.koto(n), 'gaku,make');
  n := 13; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); delete from nori z where z.n = 13; perform pg_temp.okuru(n); perform pg_temp.miru('B1m ○全部消えて回数0', pg_temp.koto(n), 'gaku,make');
  n := 14; perform pg_temp.moto(n); perform pg_temp.untensha(n, 'r1', 6000); perform pg_temp.miru('B1m ○打つ前・事が無くても1行', pg_temp.koto(n), 'make');
  perform pg_temp.untensha(n, 'r1', 6100); perform pg_temp.miru('B1m ○最後がmakeでもまた1行', pg_temp.koto(n), 'make,make');
  n := 15; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); perform pg_temp.untensha(n, 'r3', 1200);
  perform pg_temp.miru('B1m ×打った後に精算した乗車の直し＝nao', pg_temp.koto(n), 'gaku,nao');
  n := 16; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.nore(n, 'k2', 'invoice', 1000, 'mae', 2); perform pg_temp.okuru(n, 2);
  perform pg_temp.miru('B1m ×初めて届いた乗車（新しい回）', pg_temp.koto(n), 'gaku');
  perform pg_temp.nore(n, 'k3', 'invoice', 1000, 'mae', 2); perform pg_temp.okuru(n, 2); perform pg_temp.miru('B1m ×初めて届いた乗車（同じ回の2度目）', pg_temp.koto(n), 'gaku');
  n := 17; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update daikou.meisai set deleted_at = now() where id = pg_temp.mei(n, 'r2'); perform pg_temp.miru('B1m ○請求書アプリで明細を消す', pg_temp.koto(n), 'gaku,make');
  n := 18; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(n); update daikome.dk_shifts set excluded = false where shift_id = pg_temp.sid(n);
  insert into daikome.dk_shift_edits (shift_id, company_id, toll_yen, uriage_yen, denshi_uchi_yen) select pg_temp.sid(18), c, 500, 9000, 100 from t;
  perform pg_temp.miru('B1m ×回を外す・戻す・経費・売上・回の電子決済', pg_temp.koto(n), 'gaku');
  n := 19; perform pg_temp.moto(n); perform pg_temp.nore(n, 'r3', 'invoice', 2000, 'mae'); update nori z set st = (select st from nori y where y.n = 19 and y.na = 'r2') where z.n = 19 and z.na = 'r3'; perform pg_temp.okuru(n);
  perform pg_temp.utsu(n, 7500); perform pg_temp.okuru(n); perform pg_temp.miru('B1網f 同じ開始2つ・同じ中身の送り直し', pg_temp.koto(n), 'gaku');
  delete from nori z where z.n = 19 and z.na = 'r3'; perform pg_temp.okuru(n); perform pg_temp.miru('B1網f 同じ開始2つの片方が消える', pg_temp.koto(n), 'gaku,make');
  n := 20; perform pg_temp.moto(n); update nori z set st = null, en = null where z.n = 20 and z.na = 'r1'; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500);
  update daikome.dk_trips set fare_yen = 5500 where shift_id = pg_temp.sid(n) and seq = 1; perform pg_temp.miru('B1網b 時刻なし乗車＝前', right(pg_temp.koto(n), 9), 'gaku,make');

-- ── B2 の 表 ──
  n := 21; perform pg_temp.moto(n); u := pg_temp.ima(); u2 := pg_temp.ima(); perform pg_temp.utsu(n, 6000, u2, null);
  perform pg_temp.miru('B2-1 A 7,500 が遅れ B 6,000 が先', pg_temp.utsu(n, 7500, u, null) || ' ' || pg_temp.sei(n), 'ato 6000');
  r := public.dk_seikyu_hi(pg_temp.hi(n), 'zz-sh-a', 7500, u, null)::jsonb;
  perform pg_temp.miru('B2-1 断りに今の額と番号が載る', (r ->> 'yen') || '/' || (r ->> 'koto') || '/' || ((r ->> 'ban')::bigint = pg_temp.ban(n)) || '/' || (r ->> 'okureta'), '6000/gaku/true/true');
  n := 22; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7000); b := pg_temp.ban(n); u := pg_temp.ima(); perform pg_temp.utsu(n, null);
  perform pg_temp.miru('B2-2 B が消した後に A 7,500', pg_temp.utsu(n, 7500, u, b) || ' ' || pg_temp.sei(n), 'ato 8000');
  n := 23; perform pg_temp.moto(n); u := pg_temp.ima(); perform pg_temp.naosu(n, 'r1', 6000); perform pg_temp.miru('B2-3 r1を6,000の後に A 7,500', pg_temp.utsu(n, 7500, u, null) || ' ' || pg_temp.sei(n), 'ato 9000');
  perform pg_temp.miru('B2-3 手の行は残らない（自分が作った行だけ消す）', pg_temp.te(n), '行なし');
  n := 24; perform pg_temp.moto(n); u := pg_temp.ima(); r := public.dk_seikyu_hi(pg_temp.hi(n), 'zz-sh-a', 7500, u, null)::jsonb;
  perform pg_temp.miru('B2-4 同じ画面が 7,500→5,700', pg_temp.utsu(n, 5700, u, (r ->> 'ban')::bigint) || ' ' || pg_temp.sei(n), 'ok 5700');
  n := 25; perform pg_temp.moto(n); b := pg_temp.ban(n); perform pg_temp.utsu(n, 6000); perform pg_temp.miru('B2-6 見ていない 6,000 を消す', pg_temp.utsu(n, null, null, b) || ' ' || pg_temp.sei(n), 'ato 6000');
  n := 26; perform pg_temp.moto(n); insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(26), c, 2000 from t;
  perform pg_temp.miru('B2-7 回の古い額 2,000 の日', pg_temp.sei(n), '2000');
  perform pg_temp.miru('B2-7 番号なしで消す', pg_temp.utsu(n, null, null, null) || ' ' || pg_temp.sei(n) || ' ' || pg_temp.te(n), 'ok 8000 行なし');
  n := 27; perform pg_temp.moto(n); u := pg_temp.ima(); perform pg_temp.utsu(n, 7500, u, null);
  perform pg_temp.miru('B2-8 返事が切れて同じ 7,500 を送り直す', pg_temp.utsu(n, 7500, u, null) || ' ' || pg_temp.sei(n) || ' ' || pg_temp.koto(n), 'ok 7500 gaku,gaku');
-- B2 決め1・4・6
  n := 28; perform pg_temp.moto(n); d := pg_temp.hi(n); u := pg_temp.ima();
  for x in select * from (values ('負の額', d, 'zz-sh-a', -1::numeric, u), ('上限超え', d, 'zz-sh-a', 100000000, u), ('小数', d, 'zz-sh-a', 1.5, u), ('数でない', d, 'zz-sh-a', 'NaN', u), ('日が空', null, 'zz-sh-a', 1, u), ('居ない車', d, 'zz-nai', 1, u), ('車が空', d, null, 1, u),
      ('打った時刻が空', d, 'zz-sh-a', 1, null), ('無限', d, 'zz-sh-a', 1, 'infinity'), ('1日より前', d, 'zz-sh-a', 1, u - interval '25 hours'), ('5分より後', d, 'zz-sh-a', 1, u + interval '6 minutes')) v(na, d, v, y, u)
  loop perform pg_temp.miru('B2決1 dame ' || x.na, public.dk_seikyu_hi(x.d, x.v, x.y, x.u, null)::jsonb ->> 'reason', 'dame'); end loop;
  perform pg_temp.miru('B2決1 dame は何も書かない', pg_temp.te(n) || pg_temp.koto(n), '行なし');
  perform pg_temp.miru('B2決1 23時間前・0円・上限ちょうど', pg_temp.utsu(n, 0, u - interval '23 hours') || pg_temp.sei(n) || ' ' || pg_temp.utsu(n, 99999999) || pg_temp.sei(n), 'ok0 ok99999999');
  select c.owner_id into s from daikome.dk_companies c, t where c.owner_id is not null and c.company_id <> t.c limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true); perform pg_temp.miru('B2決1 dame 他社の人', public.dk_seikyu_hi(d, 'zz-sh-a', 1, u, null)::jsonb ->> 'reason', 'dame');
  perform set_config('request.jwt.claims', '', true); perform pg_temp.miru('B2決1 dame ログインなし', public.dk_seikyu_hi(d, 'zz-sh-a', 1, u, null)::jsonb ->> 'reason', 'dame'); perform pg_temp.dare('own');
  n := 29; perform pg_temp.moto(n); perform pg_temp.nore(n, 'k2', 'invoice', 0, 'mae', 2); perform pg_temp.okuru(n, 2); update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(n, 2);
  insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(29, y), c, 100 from t, generate_series(1, 2) y; perform pg_temp.utsu(n, 7500);
  perform pg_temp.miru('B2決4 回の古い額は外した回も空', (select count(*) filter (where seikyu_yen is null)::text from daikome.dk_shift_edits where shift_id in (pg_temp.sid(n), pg_temp.sid(n, 2))) || ' ' || pg_temp.sei(n), '2 7500');
  perform pg_temp.miru('B2決6 直の書きは DK001', pg_temp.yaru('update daikome.dk_manual_days set seikyu_yen = 1 where work_date = ''' || pg_temp.hi(n) || ''' and device_id = ''zz-sh-a'''), 'DK001');
  perform pg_temp.miru('B2決6 直の書きは電子決済も DK001', pg_temp.yaru('update daikome.dk_manual_days set denshi_yen = 1 where work_date = ''' || pg_temp.hi(n) || ''' and device_id = ''zz-sh-a'''), 'DK001');
  perform pg_temp.miru('B2決5 印は関数の後に残らない', coalesce(current_setting('dk.seikyu_hi', true), ''), '');
  n := 30; perform pg_temp.miru('B2決4 勤務も行も無い日を消す', pg_temp.utsu(n, null) || ' ' || pg_temp.te(n) || ' ' || pg_temp.koto(n), 'ok 行なし keshi');

-- ── B3 の 表 ──
  n := 31; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); s := pg_temp.naosu(n, 'r1', 6000); perform pg_temp.miru('B3-1 r1を6,000', pg_temp.sei(n) || ' ' || s, '9000 1/0');
  s := pg_temp.naosu(n, 'r1', 6500); perform pg_temp.miru('B3-2 続けて6,500', pg_temp.sei(n) || ' ' || s, '9500 0/0');
  perform pg_temp.utsu(n, 7500); s := pg_temp.naosu(n, 'r1', 7000); perform pg_temp.miru('B3-3 7,500を打ち直して r1を7,000', pg_temp.sei(n) || ' ' || s, '10000 1/0');
  n := 32; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); s := pg_temp.apuri(n, 'r1', 6000); perform pg_temp.miru('B3-1 r1を6,000（請求書アプリ→dk-fix-fare）', pg_temp.sei(n) || ' ' || s, '9000 1/0');
  s := pg_temp.apuri(n, 'r1', 6500); perform pg_temp.miru('B3-2 続けて6,500（同）', pg_temp.sei(n) || ' ' || s, '9500 0/0');
  n := 33; perform pg_temp.moto(n); perform pg_temp.furui(n, 2000); perform pg_temp.utsu(n, 7500); update daikou.meisai set amount = 2100 where id = pg_temp.mei(n, 'furui');
  perform pg_temp.miru('B3-4 乗車の無い明細の額を直す＝メーター', pg_temp.sei(n) || ' ' || pg_temp.shirase(n, 'furui'), '10100 1/0');
  perform pg_temp.miru('B3-4 2度目の知らせは0', pg_temp.shirase(n, 'furui'), '0/0');
  n := 34; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update daikome.dk_device_labels set label = 'SHZ' where device_id = 'zz-sh-a';
  update daikou.meisai set deleted_at = now() where id = pg_temp.mei(n, 'r2'); perform pg_temp.miru('B3-5 車の名前を変えた後に r2 を消す', pg_temp.sei(n) || ' ' || pg_temp.shirase(n, 'r2'), '5000 1/0');
  update daikome.dk_device_labels set label = 'SHA' where device_id = 'zz-sh-a';
  n := 35; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); delete from daikome.dk_device_labels where device_id = 'zz-sh-a';
  update daikou.meisai set deleted_at = now() where id = pg_temp.mei(n, 'r2'); perform pg_temp.miru('B3-5 名前なしの車で r2 を消す', pg_temp.sei(n) || ' ' || pg_temp.shirase(n, 'r2'), '5000 1/0');
  insert into daikome.dk_device_labels (company_id, device_id, label) select c, 'zz-sh-a', 'SHA' from t;
  n := 36; perform pg_temp.moto(n); perform pg_temp.utsu(n, 0); perform pg_temp.miru('B3-6 前＝0円', pg_temp.sei(n), '0'); s := pg_temp.naosu(n, 'r1', 6000); perform pg_temp.miru('B3-6 請求書0の日に r1を6,000', pg_temp.sei(n) || ' ' || s, '9000 1/1');
  n := 37; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); s := pg_temp.naosu(n, 'r3', 1200);
  perform pg_temp.miru('B3-7 後の仕事1,000を1,200に', pg_temp.sei(n) || ' ' || s, '8700 0/0');
  n := 38; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update daikou.meisai set company = 'ZZ客2' where id = pg_temp.mei(n, 'r1'); perform pg_temp.miru('B3-8 名前だけ直す', pg_temp.sei(n) || ' ' || pg_temp.shirase(n, 'r1'), '7500 0/0');
-- B3 決め
  n := 39; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500);
  insert into daikou.meisai (user_id, company, date, destination, amount, note, extra) select t.o, 'ZZ客', pg_temp.hi(n), 'ZZ', 1000, 'zzsh39te', '{"dk_car":"SHA"}' from t;
  r := public.dk_te_gyou_hazusu(array[pg_temp.mei(n, 'te')], '[]')::jsonb; perform pg_temp.miru('B3決4 手の行の口も知らせる', pg_temp.sei(n) || ' ' || (r ->> 'n') || '/' || (r ->> 'n0'), '9000 1/0');
  n := 40; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.untensha(n, 'r1', 6000);
  insert into daikome.dk_shift_edits (shift_id, company_id, seikyu_yen) select pg_temp.sid(40), c, 400 from t; s := pg_temp.naosu(n, 'r1', 6100);
  perform pg_temp.miru('B3決4 回の古い額と知らせる行を合わせて車日で1', pg_temp.sei(n) || ' ' || s, '9100 1/0');
  n := 41; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.untensha(n, 'r1', 6000); s := pg_temp.naosu(n, 'r2', 3100);
  perform pg_temp.miru('B3決5 運転手の直しで負けた額は次の保存で1度出る', pg_temp.sei(n) || ' ' || s || ' ' || pg_temp.naosu(n, 'r2', 3200), '9100 1/0 0/0');
  n := 42; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update daikou.meisai set date = pg_temp.hi(43) where id = pg_temp.mei(n, 'r2'); perform pg_temp.miru('B3決2 日を移した行でも引く', pg_temp.sei(n) || ' ' || pg_temp.shirase(n, 'r2'), '5000 1/0');
  n := 44; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); update daikou.meisai set amount = 6000 where id = pg_temp.mei(n, 'r1'); update daikome.dk_companies set status = 'off' where company_id = (select c from t);
  perform pg_temp.miru('B3決2 止めた会社', public.dk_seikyu_shirase(array[pg_temp.mei(n, 'r1')])::text, '{"ok" : true, "n" : 0, "n0" : 0}'); update daikome.dk_companies set status = 'on' where company_id = (select c from t);
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true); perform pg_temp.miru('B3決2 会社の行なし', public.dk_seikyu_shirase('{}')::text, '{"ok" : true, "n" : 0, "n0" : 0}');
  perform set_config('request.jwt.claims', '', true); perform pg_temp.miru('B3決2 ログインなし', public.dk_seikyu_shirase('{}')::jsonb ->> 'reason', 'no_user'); perform pg_temp.dare('own');

-- ── B4 の 表（回を 外す）──
  n := 51; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.okuru(n, 2); r := public.dk_shift_hazusu(pg_temp.sid(n, 2), true)::jsonb;
  perform pg_temp.miru('B4-1 空の回 r3 を外す', (r ->> 'ok') || ' ' || pg_temp.sei(n), 'true 7500');
  n := 52; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500); r := public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb; perform pg_temp.miru('B4-2 空の回だけの日に 7,500→外す', (r ->> 'ok') || ' ' || (r ->> 'reason') || ' ' || pg_temp.sei(n), 'false has_edits 7500');
  n := 53; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); delete from nori z where z.n = 53; perform pg_temp.okuru(n); r := public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb;
  perform pg_temp.miru('B4-3 直しで負けた 7,500→外す', (r ->> 'ok') || ' ' || pg_temp.te(n) || ' ' || pg_temp.sei(n) || ' ' || pg_temp.koto(n), 'true 空 0 gaku,make,keshi');
  n := 54; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500); insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto) select c, pg_temp.hi(54), 'zz-sh-a', 'seikyu', 'ochi' from t;
  r := public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb; perform pg_temp.miru('B4-4 最後が ochi・7,500→外す', (r ->> 'ok') || ' ' || pg_temp.te(n) || ' ' || pg_temp.sei(n), 'true 空 0');
  n := 55; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 0); r := public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb; perform pg_temp.miru('B4-5 0→外す', (r ->> 'ok') || ' ' || pg_temp.te(n) || ' ' || pg_temp.sei(n), 'true 0 0');
  perform pg_temp.nore(n, 'k2', 'invoice', 8000, 'mae', 2); perform pg_temp.okuru(n, 2); perform pg_temp.miru('B4-6 その後に 0 より前に精算した 8,000 が届く', pg_temp.sei(n), '0');
  n := 56; perform pg_temp.okuru(n); perform pg_temp.okuru(n, 2); perform pg_temp.utsu(n, 7500);
  s := (public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb ->> 'ok') || ' ' || (public.dk_shift_hazusu(pg_temp.sid(n, 2), true)::jsonb ->> 'ok'); perform pg_temp.miru('B4-7 空の回2つを続けて外す（同時は 2つの接続の台本）', s || ' ' || pg_temp.sei(n), 'true false 7500');
  n := 57; insert into daikome.dk_manual_days (company_id, work_date, device_id, sales_yen) select c, pg_temp.hi(57), 'zz-sh-a', 10000 from t; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500);
  r := public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb; perform pg_temp.miru('B4-8 手の売上 10,000・7,500・空の回→外す', (r ->> 'ok') || ' ' || pg_temp.sei(n), 'true 7500');
  r := public.dk_shift_hazusu(pg_temp.sid(n), false)::jsonb; perform pg_temp.miru('B4-9 外した後に戻す', (r ->> 'ok') || ' ' || pg_temp.te(n) || ' ' || pg_temp.sei(n), 'true 7500 7500');
  n := 58; insert into daikome.dk_manual_days (company_id, work_date, device_id, sales_yen) select c, pg_temp.hi(58), 'zz-sh-a', 'NaN' from t; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500);
  perform pg_temp.miru('B4決2 手の売上が読めない＝断る', public.dk_shift_hazusu(pg_temp.sid(n), true)::jsonb ->> 'reason', 'has_edits'); delete from daikome.dk_manual_days where work_date = pg_temp.hi(58) and device_id = 'zz-sh-a';

-- ── B5 の 表 ──
  n := 61; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.miru('B5-1 7,500', pg_temp.sei(n), '7500'); perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); perform pg_temp.miru('B5-2 →新しい仕事1,000', pg_temp.sei(n), '8500');
  n := 62; perform pg_temp.moto(n); perform pg_temp.nore(n, 'r3', 'invoice', 2000, 'nashi'); perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500); update nori z set en = pg_temp.ima() where z.n = 62 and z.na = 'r3'; perform pg_temp.okuru(n);
  perform pg_temp.miru('B5-3 走行中2,000に 7,500→後で精算', pg_temp.sei(n) || ' ' || pg_temp.koto(n), '9500 gaku');
  n := 63; perform pg_temp.moto(n); perform pg_temp.utsu(n, 0); perform pg_temp.naosu(n, 'r1', 6000); perform pg_temp.miru('B5-4 0→r1を6,000', pg_temp.sei(n), '9000');
  n := 64; perform pg_temp.moto(n); perform pg_temp.utsu(n, 0); perform pg_temp.miru('B5-5 0', pg_temp.sei(n), '0'); perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); perform pg_temp.miru('B5-5 0→新しい仕事1,000', pg_temp.sei(n), '1000');
  n := 65; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.okuru1(n); perform pg_temp.miru('B5-6 送り直しの途中（乗車0行）', pg_temp.sei(n), '止める'); perform pg_temp.okuru2(n); perform pg_temp.miru('B5-6 入れ終わると元の額', pg_temp.sei(n), '7500');
  n := 66; perform pg_temp.moto(n); insert into daikome.dk_manual_days (company_id, work_date, device_id, hours) select c, pg_temp.hi(66), 'zz-sh-a', 1 from t; insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto) select c, pg_temp.hi(66), 'zz-sh-a', 'seikyu', 'ochi' from t;
  perform pg_temp.miru('B5-7 手の額が null・最後が ochi', pg_temp.sei(n), '8000');
  n := 67; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); insert into daikome.dk_te_jun (company_id, work_date, device_id, koumoku, koto) select c, pg_temp.hi(67), 'zz-sh-a', 'seikyu', 'ochi' from t; perform pg_temp.miru('B5-8 手の額 7,500・最後が ochi', pg_temp.sei(n), '止める');
  n := 68; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); delete from daikome.dk_te_jun where work_date = pg_temp.hi(68) and device_id = 'zz-sh-a'; perform pg_temp.miru('B5-9 手の額 7,500・事が1つも無い', pg_temp.sei(n), '止める');
  perform pg_temp.utsu(n, 7500); perform pg_temp.miru('B5-9 打ち直すと直る', pg_temp.sei(n), '7500');
  n := 69; perform pg_temp.moto(n); perform pg_temp.utsu(n, 0); delete from daikome.dk_te_jun where work_date = pg_temp.hi(69) and device_id = 'zz-sh-a'; perform pg_temp.miru('B5-10 手の額 0・事が1つも無い', pg_temp.sei(n), '8000');
  n := 70; perform pg_temp.moto(n); perform pg_temp.furui(n, 2000); perform pg_temp.utsu(n, 7500); perform pg_temp.miru('B5-11 乗車の無い古い明細2,000が残る日に 7,500', pg_temp.sei(n), '7500');
  n := 71; perform pg_temp.utsu(n, 7500); perform pg_temp.miru('B5-12 勤務なしの日に 7,500', pg_temp.sei(n), '7500');
  perform pg_temp.miru('B5決3 手の行が無い車日は番号なし', coalesce(pg_temp.ban(72)::text, 'null'), 'null');

-- ── B7 の 表（9:50 に 7,500 → 10:00 r3 1,000 → 10:05 電波切れで 8,500）──
  for n in 81..86 loop
    perform pg_temp.moto(n); perform pg_temp.nore(n, 'g', 'cash', 700); perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500); perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); b := pg_temp.ban(n); u := pg_temp.ima();
    case n when 81 then perform pg_temp.untensha(n, 'r3', 2000); when 82 then perform pg_temp.torikesu(n, 'r3', 'invoice'); when 83 then perform pg_temp.naosu(n, 'r3', 2000);
      when 84 then perform pg_temp.untensha(n, 'r3', 2000); perform pg_temp.miru('B7-4 直した後の画面が 9,000', pg_temp.utsu(n, 9000) || ' ' || pg_temp.sei(n), 'ok 9000'); continue;
      when 85 then perform pg_temp.untensha(n, 'g', 900); when 86 then perform pg_temp.nore(n, 'r4', 'invoice', 500, 'ima'); perform pg_temp.okuru(n); end case;
    perform pg_temp.miru(case n when 81 then 'B7-1 r3を2,000→8,500が着く' when 82 then 'B7-2 r3の取消→着く' when 83 then 'B7-3 r3の明細を直す→着く' when 85 then 'B7-5 現金の乗車の直し→着く' else 'B7-6 新しい r4（500）が届くだけ→着く' end,
      pg_temp.utsu(n, 8500, u, b) || ' ' || pg_temp.sei(n), case n when 82 then 'ato 7500' when 85 then 'ok 8500' when 86 then 'ok 9000' else 'ato 9500' end);
  end loop;
  perform pg_temp.miru('B7決2 窓の seikyu_jun は nao を飛ばす・番号は含む', (select m.seikyu_jun || '/' || (m.seikyu_ban = (select max(j.ban) from daikome.dk_te_jun j where j.work_date = m.work_date and j.device_id = 'zz-sh-a' and j.koto = 'nao')) from public.dk_manual_days m where m.work_date = pg_temp.hi(81) and m.device_id = 'zz-sh-a'), 'gaku/true');
  n := 87; insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen) select c, pg_temp.hi(87), 'zz-sh-a', 3000 from t; perform pg_temp.nore(n, 'd1', 'denshi', 1000); perform pg_temp.nore(n, 'd2', 'denshi', 500, 'ima'); perform pg_temp.okuru(n);
  perform pg_temp.miru('B7決1 電子決済の後の乗車 前', pg_temp.den(n), '3500'); perform pg_temp.untensha(n, 'd2', 600); perform pg_temp.miru('B7決1 電子決済も nao', pg_temp.den(n) || ' ' || pg_temp.koto(n, 'denshi'), '3600 gaku,nao');
  perform pg_temp.untensha(n, 'd1', 1100); perform pg_temp.miru('B7決1 前の電子決済の直し＝make', pg_temp.den(n) || ' ' || pg_temp.koto(n, 'denshi'), '1700 gaku,nao,make');

-- ── B8 の 表（取消）──
  foreach s in array array['cash', 'fumei'] loop
    n := case s when 'cash' then 91 else 92 end; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.torikesu(n, 'r2', s);
    perform pg_temp.miru('B8-1 r2の取消（送られてきた値＝' || s || '）', pg_temp.sei(n) || ' ' || (select jimusho_hazushi || '/' || hanjita from daikome.dk_torikeshi where shift_started_at = pg_temp.hj(n) and device_id = 'zz-sh-a') || ' ' || pg_temp.shirase(n, 'r2'), '5000 true/true 0/0');
  end loop;
  n := 93; insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen) select c, pg_temp.hi(93), 'zz-sh-a', 3000 from t; perform pg_temp.nore(n, 'r1', 'invoice', 5000); perform pg_temp.nore(n, 'r2', 'denshi', 3000); perform pg_temp.okuru(n);
  perform pg_temp.miru('B8-2 前', pg_temp.den(n), '3000'); perform pg_temp.torikesu(n, 'r2', 'cash'); perform pg_temp.miru('B8-2 電子決済の r2 の取消', pg_temp.den(n) || ' ' || (select jimusho_hazushi from daikome.dk_torikeshi where shift_started_at = pg_temp.hj(n) and device_id = 'zz-sh-a'), '0 false');
  n := 94; perform pg_temp.moto(n); perform pg_temp.nore(n, 'g', 'cash', 700); perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500); perform pg_temp.torikesu(n, 'g', 'invoice');
  perform pg_temp.miru('B8-3 現金の乗車の取消（送られてきた値＝invoice）', pg_temp.sei(n) || ' ' || (select jimusho_hazushi || '/' || hanjita from daikome.dk_torikeshi where shift_started_at = pg_temp.hj(n) and device_id = 'zz-sh-a'), '7500 false/true');
  n := 95; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.nore(n, 'r9', 'invoice', 900); perform pg_temp.torikesu(n, 'r9', 'invoice');
  perform pg_temp.miru('B8-3 届く前の取消', pg_temp.sei(n) || ' ' || (select jimusho_hazushi || '/' || hanjita from daikome.dk_torikeshi where shift_started_at = pg_temp.hj(n) and device_id = 'zz-sh-a'), '7500 false/false');
  n := 96; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.torikesu(n, 'r2', 'invoice', null, true); perform pg_temp.utsu(n, 7000); insert into nori values (96, 1, 'r2', 2, 'invoice', 3000, pg_temp.hj(96) + interval '2 minutes', null); perform pg_temp.torikesu(n, 'r2', 'invoice');
  perform pg_temp.miru('B8-4 r2の取消→落ちる→7,000→送り直し', pg_temp.sei(n) || ' ' || pg_temp.shirase(n, 'r2') || ' ' || pg_temp.koto(n), '7000 0/0 gaku,make,gaku');
  n := 97; perform pg_temp.moto(n); perform pg_temp.utsu(n, 7500); perform pg_temp.nore(n, 'r3', 'invoice', 1000, 'ima'); perform pg_temp.okuru(n); perform pg_temp.torikesu(n, 'r3', 'invoice');
  perform pg_temp.miru('B8-5 後に精算した r3 の取消', pg_temp.sei(n) || ' ' || (select jimusho_hazushi from daikome.dk_torikeshi where shift_started_at = pg_temp.hj(n) and device_id = 'zz-sh-a') || ' ' || pg_temp.koto(n), '7500 false gaku,nao');
-- B8 控え×送り の 全部（16）：請求書の 事／電子決済の 事（手の 額は 両方 先に 入れて ある）
  n := 100;
  for x in select h, o from unnest(array['invoice', 'denshi', 'cash', 'nai']) h, unnest(array['invoice', 'denshi', 'cash', 'fumei']) o loop
    n := n + 1; insert into daikome.dk_manual_days (company_id, work_date, device_id, denshi_yen, seikyu_yen) select c, pg_temp.hi(n), 'zz-sh-a', 3000, 7500 from t;
    perform pg_temp.nore(n, 'm', 'cash', 1); if x.h <> 'nai' then perform pg_temp.nore(n, 'z', x.h, 800); end if; perform pg_temp.okuru(n); if x.h = 'nai' then perform pg_temp.nore(n, 'z', 'invoice', 800); end if;
    perform pg_temp.torikesu(n, 'z', x.o, null, true);
    perform pg_temp.miru('B8決1 控え ' || x.h || ' × 送り ' || x.o, pg_temp.koto(n) || ' ' || pg_temp.koto(n, 'denshi'), case x.h when 'invoice' then 'gaku,make gaku' when 'denshi' then 'gaku gaku,make' else 'gaku gaku' end);
  end loop;
  n := 120; perform pg_temp.moto(n); perform pg_temp.nore(n, 'r3', 'cash', 900); update nori z set st = (select st from nori y where y.n = 120 and y.na = 'r2') where z.n = 120 and z.na = 'r3'; perform pg_temp.okuru(n); perform pg_temp.utsu(n, 7500); perform pg_temp.torikesu(n, 'r3', 'cash');
  perform pg_temp.miru('B8網f 同じ開始2つ＝額の合う1つ（現金）', pg_temp.sei(n) || ' ' || pg_temp.koto(n), '7500 gaku');
  n := 121; perform pg_temp.moto(n); perform pg_temp.nore(n, 'k2', 'invoice', 500, 'mae', 2); perform pg_temp.okuru(n, 2); perform pg_temp.utsu(n, 7500); update daikome.dk_shifts set excluded = true where shift_id = pg_temp.sid(n, 2); perform pg_temp.torikesu(n, 'k2', 'invoice', null, true);
  perform pg_temp.miru('B8網f 外した回の取消＝make なし・印はつく', pg_temp.koto(n) || ' ' || (select hanjita from daikome.dk_torikeshi where shift_started_at = pg_temp.hj(n, 2) and device_id = 'zz-sh-a'), 'gaku true');
-- ── F2：鍵を 取る 間に 他の 画面が 行を 消した（2つの 繋ぎは 巻き戻せない ので 鍵の 関数を「行を 消して 返す」物に 替えて 写す）＝ok を 返さず 止まる ──
  n := 122; perform pg_temp.moto(n); perform pg_temp.utsu(n, 5000);
  perform pg_temp.miru('F2 打つ時に行が無い＝書けていないので止まる', pg_temp.kari(array[$k$create or replace function daikome.dk_te_hi_kagi(p_company uuid, p_date date, p_device text, p_tsukuru boolean) returns boolean language plpgsql security definer set search_path = '' as $f$ begin
      perform set_config('dk.seikyu_hi', '1', true); delete from daikome.dk_manual_days m where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device; perform set_config('dk.seikyu_hi', '', true); return false; end; $f$$k$], format('select pg_temp.yaru(%L)', 'select pg_temp.utsu(122, 7500)')), 'P0001');
  perform pg_temp.miru('F2 消す時に行が無い＝止まる', pg_temp.kari(array[$k$create or replace function daikome.dk_te_hi_kagi(p_company uuid, p_date date, p_device text, p_tsukuru boolean) returns boolean language plpgsql security definer set search_path = '' as $f$ begin
      perform set_config('dk.seikyu_hi', '1', true); delete from daikome.dk_manual_days m where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device; perform set_config('dk.seikyu_hi', '', true); return false; end; $f$$k$], format('select pg_temp.yaru(%L)', 'select pg_temp.utsu(122, null)')), 'P0001');
  perform pg_temp.miru('F2 自分で作った行を消す枝も同じ', pg_temp.kari(array[$k$create or replace function daikome.dk_te_hi_kagi(p_company uuid, p_date date, p_device text, p_tsukuru boolean) returns boolean language plpgsql security definer set search_path = '' as $f$ begin
      perform set_config('dk.seikyu_hi', '1', true); delete from daikome.dk_manual_days m where m.company_id = p_company and m.work_date = p_date and m.device_id = p_device; perform set_config('dk.seikyu_hi', '', true); return true; end; $f$$k$], format('select pg_temp.yaru(%L)', 'select pg_temp.utsu(122, null)')), 'P0001');
  perform pg_temp.miru('F2 止まった後も前の額のまま', pg_temp.sei(n) || ' ' || pg_temp.koto(n), '5000 gaku');
end; $d$;

-- ── 窓と 権限 ──
do $d$ begin
  perform pg_temp.miru('窓 reloptions', (select reloptions::text from pg_class where oid = 'public.dk_manual_days'::regclass), '{security_invoker=true}');
  perform pg_temp.miru('口は閉じている（anon・authenticated・service_role・PUBLIC）', (select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.proname = 'dk_seikyu_hi' and a.grantee <> p.proowner), '0');
  perform pg_temp.miru('中の関数を外から呼べない', (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where n.nspname = 'daikome' and (p.proname ~ '^dk_te_(kagi|gyou_kagi|gaku|gaku_toki|saigo|kinmu|make|nao|ochi|hi_kagi|shirase_toru|hazushi|hantei|jun_|trips_kurabe|kikime|meisai_kurabe)') and a.grantee <> p.proowner), '0');
end; $d$;
set local role authenticated;
insert into k (n, v, kitai) select '窓 持ち主は読める', (count(*) > 50)::text, 'true' from public.dk_manual_days where device_id = 'zz-sh-a';
do $d$ begin insert into k (n, v, kitai) values ('口 authenticated は 42501', pg_temp.yaru('select public.dk_seikyu_hi(''2020-10-02'', ''zz-sh-a'', 1, now(), null)'), '42501'), ('口 dk_seikyu_shirase_hi も authenticated は 42501', pg_temp.yaru('select public.dk_seikyu_shirase_hi(null, null, null)'), '42501'),
  ('dk_ima は呼べる', pg_temp.yaru('select public.dk_ima()'), 'TOOTTA'), ('順の表に直に書けない', pg_temp.yaru('update daikome.dk_te_jun set tsugeta = true'), '42501'); end; $d$;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
insert into k (n, v, kitai) select '窓 関係の無い人＝0行', (select count(*) from public.dk_manual_days)::text || '/' || (select count(*) from daikome.dk_te_jun)::text, '0/0';
select set_config('request.jwt.claims', json_build_object('sub', (select owner_id from daikome.dk_companies, t where owner_id is not null and company_id <> t.c limit 1), 'role', 'authenticated')::text, true);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', (select c.owner_id from daikome.dk_companies c, t where c.owner_id is not null and c.company_id <> t.c limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into k (n, v, kitai) select '窓 他社の人＝この会社は0行', (select count(*) from public.dk_manual_days where device_id = 'zz-sh-a')::text, '0';
reset role;

select 'ALL' as n, (select count(*) from k where v is not distinct from kitai) || '/' || (select count(*) from k) as v, '' as kitai, not exists (select 1 from k where v is distinct from kitai) as ok
union all select * from (select n, v, kitai, false from k where v is distinct from kitai order by i) z;
rollback;
