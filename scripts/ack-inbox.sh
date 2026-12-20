#!/usr/bin/env bash
# Moves handled inbox request files from new/ to done/, one by name.
# Usage: bash ack-inbox.sh <inbox folder> <file name> [file name ...]
# Moves only the named files. Wildcards and paths are rejected (an unread request was once moved along with others and missed).
# At the end, prints the files left in new/. If there is a file you have not seen, read it first.
D="${1:?Give the inbox folder path as the first argument}"
shift
[ "$#" -gt 0 ] || { echo "Give at least one file name to move" >&2; exit 2; }
mkdir -p "$D/done"
rc=0
for n in "$@"; do
  case "$n" in
    */*|*\\*|*\**|*\?*|*\[*|.*) echo "Rejected: $n (file names only)" >&2; rc=1; continue ;;
    *.md) ;;
    *) echo "Rejected: $n (.md files only)" >&2; rc=1; continue ;;
  esac
  if [ -f "$D/new/$n" ]; then mv -- "$D/new/$n" "$D/done/$n" && echo "Moved: $n"
  else echo "Not found: $n" >&2; rc=1; fi
done
echo "--- Files left in new/"
for f in "$D/new"/*.md; do [ -f "$f" ] && echo "${f##*/}"; done
# The wait was once not set again after a request, and later board requests went unanswered for hours.
echo "--- Next: set the wait again now (Bash, run_in_background: true): bash \"$(dirname "$0")/wait-inbox.sh\" \"$D\""
exit $rc
