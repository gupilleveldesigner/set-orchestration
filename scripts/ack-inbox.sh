#!/usr/bin/env bash
# 처리한 우편함 요청 파일을 이름으로 하나씩 new/ 에서 done/ 으로 옮긴다.
# 사용: bash ack-inbox.sh <우편함 폴더> <파일 이름> [파일 이름 ...]
# 이름을 적은 파일만 옮긴다. 와일드카드와 경로는 받지 않는다(읽지 않은 요청이 함께 옮겨져 놓친 일이 있었다).
# 끝에 new/ 에 남은 파일을 출력한다. 처음 보는 파일이 있으면 그것부터 읽는다.
D="${1:?우편함 폴더 경로를 첫 인자로 주세요}"
shift
[ "$#" -gt 0 ] || { echo "옮길 파일 이름을 하나 이상 주세요" >&2; exit 2; }
mkdir -p "$D/done"
rc=0
for n in "$@"; do
  case "$n" in
    */*|*\\*|*\**|*\?*|*\[*|.*) echo "거절: $n (파일 이름만 받는다)" >&2; rc=1; continue ;;
    *.md) ;;
    *) echo "거절: $n (.md 파일만 받는다)" >&2; rc=1; continue ;;
  esac
  if [ -f "$D/new/$n" ]; then mv -- "$D/new/$n" "$D/done/$n" && echo "옮김: $n"
  else echo "없음: $n" >&2; rc=1; fi
done
echo "--- new/ 에 남은 파일"
for f in "$D/new"/*.md; do [ -f "$f" ] && echo "${f##*/}"; done
exit $rc
