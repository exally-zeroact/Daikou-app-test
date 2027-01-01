-- ============================================================
-- ★M1 の 門を 戻す★ 2027-01-02（引き金と 関数を 消す・行と 額は 触らない）
--   ★戻す 順は 逆★ modosu-te-gyou-musubu.sql → 画面 → この ファイル
--   当て方：node scripts/apply-tebiki-mon.mjs --mon-modosu --ateru（3b が 残って いる 間は 道具が 止める）
-- ============================================================

drop trigger if exists dk_tebiki_mon on daikome.dk_manual_days;
drop function if exists daikome.dk_tebiki_mon();
