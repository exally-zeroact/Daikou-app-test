-- ★請求書の 書く 口を 閉じる（⑤ の 後に 困った 時）★ 2027-01-02 B10 の 5：額は 変わらない・読むのは 続く。画面は「保存できませんでした」・字は 残る
--   開け直す＝grant execute on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) to authenticated;
--   ★閉じた 後に ⑤（apply-seikyu-hi-hikkoshi.sql）を 流し直さない★＝最後の 行（同じ grant execute … to authenticated）が 口を また 開ける。引っ越しの 済んだ 倉庫でも 止まらずに そこまで 進む
--   閉じた まま 直す 物は その 所だけの 紙で 当てる。道具（scripts/apply-seikyu-hi.mjs --hikkoshi --ateru）は 引っ越しの 後なら 送らない
revoke all on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) from public, anon, authenticated;
