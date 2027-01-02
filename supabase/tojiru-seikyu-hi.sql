-- ★請求書の 書く 口を 閉じる（⑤ の 後に 困った 時）★ 2027-01-02 B10 の 5：額は 変わらない・読むのは 続く。画面は「保存できませんでした」・字は 残る
--   開け直す＝grant execute on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) to authenticated;
revoke all on function public.dk_seikyu_hi(date, text, numeric, timestamptz, bigint) from public, anon, authenticated;
