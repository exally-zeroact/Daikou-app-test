-- ★M2b2a の 引き金を 落とす★ 2027-01-02（額・控えの 行は 触らない）。控えを 書く 画面が 出ている 間は 落とさない
drop trigger if exists dk_seikyu_mita_mae on daikome.dk_shift_edits;
drop trigger if exists dk_seikyu_mita_ato on daikome.dk_shift_edits;
drop function if exists daikome.dk_seikyu_mita_mae();
drop function if exists daikome.dk_seikyu_mita_ato();
