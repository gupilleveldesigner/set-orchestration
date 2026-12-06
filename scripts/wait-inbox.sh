#!/usr/bin/env bash
# 총괄 세션이 백그라운드로 돌리는 우편함 대기 스크립트.
# 사용: bash wait-inbox.sh <우편함 폴더>   (register.mjs가 돌려준 inbox 값)
# <폴더>/new 에 요청 파일(*.md)이 생길 때까지 5초마다 확인하고, 생기면 경로를 출력하고 끝난다.
# 끝나면 총괄 세션이 깨어나 요청을 처리하고, 처리한 파일을 done/ 으로 옮긴 뒤 이 스크립트를 다시 건다.
# 셸의 $HOME과 환경변수는 넘어오지 않는 일이 있어 경로는 인자로만 받는다.
D="${1:?우편함 폴더 경로를 첫 인자로 주세요}"
mkdir -p "$D/new" "$D/done"
while :; do
  found=0
  for f in "$D/new"/*.md; do
    [ -f "$f" ] || continue
    echo "$f"
    found=1
  done
  [ "$found" = 1 ] && exit 0
  sleep 5
done
