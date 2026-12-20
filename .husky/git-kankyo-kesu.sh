# ★2026-12-20 GITENV★ worktree から押すと git は pre-push に GIT_DIR・GIT_INDEX_FILE 等を渡す。
#   それを持ったまま試験（npm run test）が一時 repo で git を打つと、本物の repo に core.bare=true を書き・枝と index を壊す
#   （10-11・10-16・12-20 と踏んだ）。試験ごとの gitKankyo() は書き忘れると漏れる＝試験の前にここで全部消す。
#   pre-push から `. ./.husky/git-kankyo-kesu.sh` で読む（kinshi の2段は GIT_* が要るので その後・npm run test の前）。
for _gk in $(env | sed -n 's/^\(GIT_[A-Za-z0-9_]*\)=.*/\1/p'); do
  unset "$_gk"
done
unset _gk
