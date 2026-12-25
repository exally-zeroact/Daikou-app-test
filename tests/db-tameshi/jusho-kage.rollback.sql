-- ★K1a 裏の 比べの 数を 受ける 倉庫★ 2026-12-25（定め k1a_kura_v3 の 試験の 節）
-- テスト線の 倉庫だけ・必ず rollback（後に 残る 行 0）。scripts/apply-jusho-kage.mjs --ateru の 後に
--   node tests/db-tameshi/tameshi-rollback.mjs <worktree> tests/db-tameshi/jusho-kage.rollback.sql
-- 出し：1行目 ALL＝合った 数/全部の 数、続けて 合わない 物だけ（n・v＝出た 値・kitai＝手で 書いた 期待）
-- 公開 a＝普通／f＝端末 1,999台／g＝行 9,999／h＝1端末 39行。どれも 本物に 無い 番号
begin;
create temp table k (i serial, n text, v text, kitai text);
grant all on k to anon, authenticated, service_role;
grant all on sequence k_i_seq to anon, authenticated, service_role;
create function pg_temp.y(s text, d text, m text, w text, a int, b int, c int, e int, r text default repeat('a',64), o text default 'ios', t text default '2099-12-01T00:00:00.000Z')
returns text language sql as $q$ select coalesce(public.dk_jusho_kage_ireru(s,t,r,d,o,m,w,a,b,c,e)::text,'null') $q$;
create function pg_temp.damesi(q text) returns text language plpgsql as $q$
begin execute q; return 'toru'; exception when insufficient_privilege then return 'kotowari'; end $q$;
insert into daikome.dk_jusho_kage_kou (set, at, run) select repeat(x,16), '2099-12-01T00:00:00.000Z', repeat('a',64) from unnest(array['a','f','e','d']) x;
insert into daikome.dk_jusho_kage (set, at, run, dev, msg, os) select repeat('f',16), '2099-12-01T00:00:00.000Z', repeat('a',64), lpad(to_hex(g),16,'0'), 'start', 'ios' from generate_series(1,1999) g;
insert into daikome.dk_jusho_kage (set, at, run, dev, msg, why, os) select repeat('e',16), '2099-12-01T00:00:00.000Z', repeat('a',64), lpad(to_hex(g%1000),16,'0'), 'why', 'w'||g, 'ios' from generate_series(1,9999) g;
insert into daikome.dk_jusho_kage (set, at, run, dev, msg, why, os) select repeat('d',16), '2099-12-01T00:00:00.000Z', repeat('a',64), lpad('1',16,'0'), 'why', 'w'||g, 'ios' from generate_series(1,39) g;

set local role anon;
insert into k(n,v,kitai) values
 ('anon 読む', pg_temp.damesi('select 1 from daikome.dk_jusho_kage'), 'kotowari'),
 ('anon 公開を 読む', pg_temp.damesi('select 1 from daikome.dk_jusho_kage_kou'), 'kotowari'),
 ('anon 書く', pg_temp.damesi('insert into daikome.dk_jusho_kage_kou(set,at,run) values (1,1,1)'), 'kotowari'),
 ('anon 消す', pg_temp.damesi('delete from daikome.dk_jusho_kage'), 'kotowari'),
 ('anon 直す', pg_temp.damesi('update daikome.dk_jusho_kage set throw=0'), 'kotowari');
insert into k(n,v,kitai) values
 ('start', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null), 'true'),
 ('sum 悪い 数', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',20,3,2,18), 'true'),
 ('sum 後の 良い 数', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',60,0,1,59), 'true'),
 ('why', pg_temp.y(repeat('a',16),repeat('1',16),'why','killed',null,null,null,null), 'true'),
 ('知らない why も 入る', pg_temp.y(repeat('a',16),repeat('1',16),'why','not-ready2',null,null,null,null), 'true'),
 ('run 違いも 入る', pg_temp.y(repeat('a',16),repeat('2',16),'start','',null,null,null,null,repeat('b',64)), 'true'),
 ('android', pg_temp.y(repeat('a',16),repeat('3',16),'start','',null,null,null,null,repeat('a',64),'android'), 'true'),
 ('other', pg_temp.y(repeat('a',16),repeat('4',16),'start','',null,null,null,null,repeat('a',64),'other'), 'true'),
 ('n 1', pg_temp.y(repeat('a',16),repeat('5',16),'sum','',1,1,1,1), 'true'),
 ('n 1000000', pg_temp.y(repeat('a',16),repeat('6',16),'sum','',1000000,0,0,0), 'true'),
 ('kou に 無い set', pg_temp.y(repeat('b',16),repeat('1',16),'start','',null,null,null,null), 'false'),
 ('kou に 無い at', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null,repeat('a',64),'ios','2099-12-01T00:00:00Z'), 'false'),
 ('set 15桁', pg_temp.y(repeat('a',15),repeat('1',16),'start','',null,null,null,null), 'false'),
 ('dev 15桁', pg_temp.y(repeat('a',16),repeat('1',15),'start','',null,null,null,null), 'false'),
 ('dev 17桁', pg_temp.y(repeat('a',16),repeat('1',17),'start','',null,null,null,null), 'false'),
 ('dev 大文字', pg_temp.y(repeat('a',16),repeat('A',16),'start','',null,null,null,null), 'false'),
 ('dev 終わりの 改行', pg_temp.y(repeat('a',16),repeat('1',16)||chr(10),'start','',null,null,null,null), 'false'),
 ('run 63桁', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null,repeat('a',63)), 'false'),
 ('os 知らない', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null,repeat('a',64),'win'), 'false'),
 ('msg 知らない', pg_temp.y(repeat('a',16),repeat('1',16),'hoka','',null,null,null,null), 'false'),
 ('start に 数', pg_temp.y(repeat('a',16),repeat('1',16),'start','',1,null,null,null), 'false'),
 ('start に why', pg_temp.y(repeat('a',16),repeat('1',16),'start','x',null,null,null,null), 'false'),
 ('why 空', pg_temp.y(repeat('a',16),repeat('1',16),'why','',null,null,null,null), 'false'),
 ('why 25字', pg_temp.y(repeat('a',16),repeat('1',16),'why',repeat('x',25),null,null,null,null), 'false'),
 ('why に 住所の 字', pg_temp.y(repeat('a',16),repeat('1',16),'why','今治市',null,null,null,null), 'false'),
 ('n 0', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',0,0,0,0), 'false'),
 ('n 1000001', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',1000001,0,0,0), 'false'),
 ('throw が n より 多い', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',20,21,0,0), 'false'),
 ('town 負', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',20,0,0,-1), 'false'),
 ('null set', pg_temp.y(null,repeat('1',16),'start','',null,null,null,null), 'false'),
 ('null dev', pg_temp.y(repeat('a',16),null,'start','',null,null,null,null), 'false'),
 ('null msg', pg_temp.y(repeat('a',16),repeat('1',16),null,'',null,null,null,null), 'false'),
 ('null why', pg_temp.y(repeat('a',16),repeat('1',16),'start',null,null,null,null,null), 'false'),
 ('null run', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null,null), 'false'),
 ('null os', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null,repeat('a',64),null), 'false'),
 ('null at', pg_temp.y(repeat('a',16),repeat('1',16),'start','',null,null,null,null,repeat('a',64),'ios',null), 'false'),
 ('null n', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',null,0,0,0), 'false'),
 ('null throw', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',20,null,0,0), 'false'),
 ('null diff', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',20,0,null,0), 'false'),
 ('null town', pg_temp.y(repeat('a',16),repeat('1',16),'sum','',20,0,0,null), 'false');
insert into k(n,v,kitai) values
 ('端末 2000台目', pg_temp.y(repeat('f',16),repeat('9',16),'start','',null,null,null,null), 'true');
insert into k(n,v,kitai) values
 ('端末 2001台目', pg_temp.y(repeat('f',16),repeat('8',16),'start','',null,null,null,null), 'false'),
 ('上限でも 在る 端末の 新しい 行', pg_temp.y(repeat('f',16),repeat('9',16),'sum','',20,0,0,20), 'true'),
 ('行 10000', pg_temp.y(repeat('e',16),repeat('9',16),'start','',null,null,null,null), 'true');
insert into k(n,v,kitai) values
 ('行 10001', pg_temp.y(repeat('e',16),repeat('9',16),'why','killed',null,null,null,null), 'false'),
 ('上限でも 在る 行の 更新', pg_temp.y(repeat('e',16),repeat('9',16),'start','',null,null,null,null), 'true'),
 ('1端末 40行目', pg_temp.y(repeat('d',16),lpad('1',16,'0'),'start','',null,null,null,null), 'true');
insert into k(n,v,kitai) values
 ('1端末 41行目', pg_temp.y(repeat('d',16),lpad('1',16,'0'),'sum','',20,0,0,20), 'false'),
 ('他の 端末は 入る', pg_temp.y(repeat('d',16),repeat('7',16),'sum','',20,0,0,20), 'true');
set local role authenticated;
insert into k(n,v,kitai) values
 ('ログイン中 読む', pg_temp.damesi('select 1 from daikome.dk_jusho_kage'), 'kotowari'),
 ('ログイン中 書く', pg_temp.damesi('update daikome.dk_jusho_kage_kou set afure=0'), 'kotowari'),
 ('ログイン中 送る', pg_temp.y(repeat('a',16),repeat('7',16),'start','',null,null,null,null), 'true');
set local role service_role;
insert into k(n,v,kitai) values
 ('大きい方が 残る', (select concat_ws('/',n,throw,diff,town) from daikome.dk_jusho_kage where set=repeat('a',16) and dev=repeat('1',16) and msg='sum'), '60/3/2/59'),
 ('二重は 1行', (select count(*)::text from daikome.dk_jusho_kage where set=repeat('a',16) and dev=repeat('1',16) and msg='sum'), '1'),
 ('a の 行', (select count(*)::text from daikome.dk_jusho_kage where set=repeat('a',16)), '10'),
 ('あふれ', (select string_agg(left(set,1)||afure, ',' order by set) from daikome.dk_jusho_kage_kou where at like '2099%'), 'a0,d1,e1,f1');
delete from daikome.dk_jusho_kage_kou where at like '2099%';
insert into k(n,v,kitai) values ('公開を 消すと 行も 消える', (select count(*)::text from daikome.dk_jusho_kage where at like '2099%'), '0');
reset role;
select 'ALL' n, count(*) filter (where v = kitai)||'/'||count(*) v, null kitai from k
union all select n, v, kitai from k where v is distinct from kitai;
rollback;
