#!/bin/bash
# ★席が テスト線へ 押す 道具（切り離して 走らせる・終わりに「push exit=N」を 書く）★ 2026-12-20 J3c-b2b S3
#   bash scripts/oshu.sh <sha> <log> <作業木>
#   作業木に husky の 門（.husky/_/pre-push）が 無い＝手元の 門（住所タイル・禁止の 字・試験）が 走らない＝押さない（exit 5）
#     直し：その 作業木で npx husky（または npm ci）→ もう一度
wt="${3:?作業木}"
cd "$wt" || { echo "push exit=9" >> "$2"; exit 9; }
[ -f .husky/_/pre-push ] || { echo "no husky hook (.husky/_/pre-push)=stop" > "$2"; echo "push exit=5" >> "$2"; exit 5; }
[ -z "$(git status --porcelain)" ] || { echo "uncommitted=stop" > "$2"; echo "push exit=8" >> "$2"; exit 8; }
git fetch -q origin main || { echo "push exit=7" >> "$2"; exit 7; }
git merge-base --is-ancestor origin/main "$1" || { echo "not ff=stop" > "$2"; echo "push exit=6" >> "$2"; exit 6; }
git push origin "$1":main > "$2" 2>&1
c=$?
echo "push exit=$c" >> "$2"
exit $c
