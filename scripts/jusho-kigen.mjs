// ★裏の 比べの 行を 倉庫が 自分で 消す 定時の 期待の 字と「合う」の 判じ（ここ 1か所）★ 2026-12-25 K1d
//   定め＝C:/Users/zeroa/reports/daikome_shadow_k1d_jidou_kesu_v2_2026-12-25.md
//   使う 所＝scripts/apply-jusho-kage.mjs（当てた 後の 読み戻し）と scripts/jusho-ban.mjs（書く 前の 門・kazu）
//   定時の 本物＝supabase/apply-jusho-kage.sql の 後ろ。時刻は UTC＝毎日 3:23（日本）
export const KIGEN_NA = 'dk-jusho-kage-kigen';
export const KIGEN_JIKOKU = '23 18 * * *';
export const KIGEN_MEIREI = 'select daikome.dk_jusho_kage_kigen()';
// t＝{ hon 本数, active, meirei, jikoku }。1本だけ・動いて いる・命令と 時刻が 1字も 違わない
export const kigenAu = (t) =>
  !!t && t.hon === 1 && t.active === true && t.meirei === KIGEN_MEIREI && t.jikoku === KIGEN_JIKOKU;
