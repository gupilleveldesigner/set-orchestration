#!/usr/bin/env bash
# Inbox wait script that the main session runs in the background.
# Usage: bash wait-inbox.sh <inbox folder> [handled file name ...]   (the inbox value returned by register.mjs)
# Checks every 5 seconds until a request file (*.md) appears in <folder>/new, then prints its path and text and exits.
# A sub-session brief inside a request is left out: the sub-task reads it from the file.
# On exit the main session wakes up, handles the request, and starts this script again with the handled file names.
# The shell's $HOME and environment variables may not be passed in, so the path is taken only as an argument.
D="${1:?Give the inbox folder path as the first argument}"
[ -d "$D/new" ] || { echo "Not an inbox folder: $D (use the inbox value from register.mjs)" >&2; exit 2; }
# Heartbeat for the Stop hook in SKILL.md: fresh while waiting, "stopped" once a request ends the wait.
echo $$ > "$D/.waiting"
# Extra arguments are the request files just handled; ack-inbox.sh moves them and rejects anything but plain names.
[ "$#" -gt 1 ] && bash "$(dirname "$0")/ack-inbox.sh" "$@" > /dev/null
while :; do
  # A leftover wait must not report a request twice or keep the heartbeat fresh for a newer wait that has died.
  [ "$(cat "$D/.waiting" 2>/dev/null)" = "$$" ] || { echo "A newer wait took over this inbox, or the mode ended. Do not set this wait again."; exit 0; }
  found=0
  for f in "$D/new"/*.md; do
    [ -f "$f" ] || continue
    echo "$f"
    sed '/^--- Sub-session brief ---/,$d' "$f"
    echo
    found=1
  done
  [ "$found" = 1 ] && { echo stopped > "$D/.waiting"; echo "--- After handling: start this wait again with the handled file names after the inbox path"; exit 0; }
  touch "$D/.waiting"
  sleep 5
done
