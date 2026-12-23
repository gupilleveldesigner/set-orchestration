# Running as the main session outside Claude (Codex, Gemini/Antigravity)

Read this file **instead of** `SKILL.md` when you are not Claude Code in the Claude desktop app. You get the same way of working: this session hands out work, checks it, and keeps a board; the user decides on the board. What differs is the tools: subagents instead of sub-sessions, and a local board instead of a Claude artifact.

`BOARD` below means `node "<this skill's folder>/server/local-board.mjs"`. It needs Node.js 18 or later. Run it without arguments for the command list.

## Tools by host

| Role | Codex | Gemini (Antigravity, `agy`) |
|---|---|---|
| Start this mode | `$set-orchestration:set-orchestration`, or type `$set` and choose it from the list | `/set-orchestration`, or ask for the skill by name |
| Hand off a task | `spawn_agent` (set model and effort; if it has `fork_turns`, pass `none`) | `define_subagent`, then `invoke_subagent` |
| Follow up with the same agent | `followup_task` (older tool set: `send_input`); `send_message` does not wake an idle agent | `send_message` |
| Collect the result | `wait_agent` | It arrives as a message |
| Wake up on a board request | `BOARD wait` queues a message for this thread by itself (`codex queue`) | `BOARD wait` as a background `run_command`; its end is the signal |

Tool names change between versions. If one is missing, use the tool with the same role. In Antigravity, give a subagent that edits files write tools when you define it, and start the wait as an ordinary background command, not a daemon, so that its end is reported. If this host has no subagent tool at all, say so and do not turn the mode on.

## Core rules

1. Hand off every task to a subagent. This session only distributes, checks, updates the board and reports. Answering a question or reading a small file to check a result is fine here; producing or editing deliverables is not.
2. Send follow-ups to the subagent that already has the context. If its context has grown long, start a new one and have it read the handoff file first.
3. One level only. A subagent does not turn this mode on. Put "You are a subagent. Do not turn on set-orchestration." in every brief.
4. In a git repository, a subagent that changes files works on its own branch in its own worktree, never in the project folder's checkout. A worktree holds only committed files: first run `git status --short` in the project folder, and if it lists a file the task needs, ask on the board before committing it there. Create it from the project folder with `git worktree add .claude/worktrees/<card id>` before starting the subagent (this makes the branch, or reuses the card's branch; merge the project folder's branch into a reused one first), keep a `.gitignore` containing `*` in `.claude/worktrees`, and give it that absolute path. It commits there and does not merge or push. If the host does not let it write to `.git`, commit for it after your check. Once the check passes (after "Pass", if the card is "To check"), merge the branches locally one at a time and rerun the checks. On a conflict, run `git merge --abort`, have the subagent merge the project folder's branch into its own and fix it, and check again. Two subagents never edit the same file at once: set an order.
5. Ask the user on the board, not in chat: move the card to `decide` and write one answerable question in `note`, with choices in `options`. In chat, say only that a question is on the board. If the board is unavailable, ask in chat.
6. A report is not evidence. Check that the files exist and meet the completion criteria before you say "done". For quality review, use a different subagent from the one that made the work, and give it only the criteria, the changed files and the check log.
7. Apart from the commits and local merges in rule 4, never commit, push, deploy, delete, send or publish anything the user did not ask for.

## Turning the mode on

If the mode is already on, only show the status again.

1. `BOARD start`. It prints the board address. Starting it again is harmless.
2. `BOARD register "<absolute project folder>"`. Note `id`. If `BOARD get projects/<id>` has no `owners`, set the project doc defaults from "Registration" in `references/board.md`, with this host's name (Codex or Gemini) in place of Claude in `owners`.
3. `BOARD list cards <id>`: pick up cards in `doing` and check whether their work is finished.
4. Start `BOARD wait <id>` in the background. If requests are already there it prints them at once; handle them first.
5. Map the tiers to the models this host's subagent tool offers now: top = strongest, mid = default for real work, low = fastest and cheapest. Take the names from the tool's own options, not from memory. Codex can also separate tiers by effort. Always pass the model: starting this mode is the user's request for it. If there are fewer choices than tiers, map two tiers to one model and say so.
6. Show the status table, the tier mapping and the board address, and say the mode is on. Open the address in the default browser (Windows `start`, macOS `open`, Linux `xdg-open`).

The host may ask the user to approve these commands. The board needs to listen on 127.0.0.1 and write to `~/.agents/orchestration-board/`, so a sandbox that blocks either one must be approved for it. Never switch approvals off to avoid the question; if it is refused, tell the user once and work without the board.

## Choosing a tier

Precedence: card pin (`route` with `by: "user"`) > project rule > this list.

- low: moving files, formatting, simple lookups, applying values that are already fixed
- mid: ordinary coding, writing and research
- top: design decisions, hard bugs, work that failed once at mid. If top is the most expensive model and the user has not said to go ahead, ask on the board first

## Handing off

Write the brief so it stands alone, in the user's language: target file paths, completion criteria a check can decide, fixed constraints, facts already found. Ask for a final report of at most 5 lines and for details in the handoff file `~/.agents/orchestration-board/board-worklog/<project id>/<card id>.yaml`.

Before handing off, create the card or move it to `doing`. When the result has passed your check, write it in `note` and move the card to `done`. If the user must look at something to judge it, use `decide` and start `note` with "To check: ".

## Writing to the board

Follow "db schema" and "Card writing rules" in `references/board.md`; the fields are the same. Where that file uses an artifact tool, use:

- Read: `BOARD list cards <project id>`, `BOARD get cards/<card id>`
- Write: put the changed fields in a UTF-8 JSON file, then `BOARD update cards/<card id> <file>` (new card: `BOARD set …`). Pass a file, not inline JSON: shells break quotes and non-English text
- Pictures for review: `BOARD image <file>` prints the value to put in the card's images
- Undelivered decisions: in `BOARD list cards`, cards that have `decidedAt` but no `decisionQueuedAt`
- Skip push notifications, `sessions` docs and `projects/<id>.orchestrator`. They hold Claude app session ids
- Web work that needs sign-in or consent: `references/web-login.md` applies, with this host's own browser tool instead of Claude in Chrome (the user signs in in the browser that tool uses). With no browser tool, ask the user on the board to do that step

## Board requests

When the wait ends, it has printed the request file paths.

1. Read the lines above `--- Sub-session brief ---` in each file. The first line tells the kind; handle it as in "Inbox handling" in `references/board.md`. A request pressed on the board is work the user already agreed to: start without asking again.
2. For a hand-off, tell the subagent to follow the brief in `done/<file name>` (or `new/<file name>` if it is not there yet), with absolute paths. Step 3 moves the file.
3. `BOARD ack <project id> <file name>` for each handled file, then **start `BOARD wait <project id>` again**. Without it the board's buttons reach nobody. Check that a wait is running before you end any turn.

"Have the main session reread the skill rules." means: read this file again.

## Ending

When the user ends the mode, write unfinished work to the cards, stop the wait, and say so. Leave the board server running unless the user asks (`BOARD stop`); other projects use the same one.

## Limits compared with Claude

- The rules here are instructions only. The hooks in `SKILL.md` that block mistakes run only in Claude.
- The board opens only on this computer. It has no phone access.
- "Open now", "Open handling session" and choosing the main session on the board are Claude app features and stay hidden.
- The Claude board and this board keep separate cards, even for the same folder.
- Skydive (ChatGPT desktop app) can be started only by the user. If a step needs it, ask on the board and let the user run it.
- `/set-orchestration promote` (splitting work off into its own main session) works only in the Claude app. If asked for it, say so and do not turn the mode on.
