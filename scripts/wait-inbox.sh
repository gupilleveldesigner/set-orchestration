#!/usr/bin/env bash
# Inbox wait script that the main session runs in the background.
# Usage: bash wait-inbox.sh <inbox folder>   (the inbox value returned by register.mjs)
# Checks every 5 seconds until a request file (*.md) appears in <folder>/new, then prints its path and exits.
# On exit the main session wakes up, handles the request, moves the handled file to done/, and starts this script again.
# The shell's $HOME and environment variables may not be passed in, so the path is taken only as an argument.
D="${1:?Give the inbox folder path as the first argument}"
mkdir -p "$D/new" "$D/done"
# Heartbeat for the Stop hook in SKILL.md: fresh while waiting, "stopped" once a request ends the wait.
echo $$ > "$D/.waiting"
while :; do
  found=0
  for f in "$D/new"/*.md; do
    [ -f "$f" ] || continue
    echo "$f"
    found=1
  done
  [ "$found" = 1 ] && { echo stopped > "$D/.waiting"; echo "--- After handling: move the files with ack-inbox.sh, then start this wait again"; exit 0; }
  touch "$D/.waiting"
  sleep 5
done
