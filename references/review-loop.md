# Review loop

Use this when the user hands off work to alternate production and review, as in "run it until everything passes". Before starting the loop, create a log file with the items below, and add one line per round.

Keep the log file at `~/.claude/board-worklog/<project id>/loop-YYYY-MM-DD-<name>.md` (the hook in `SKILL.md` blocks the main session from writing in the project folder). If it is in a session temp folder (scratchpad), it disappears on reboot or cleanup, and other sessions cannot find it.

## What to write at the start

- The user's instruction, verbatim
- The production session and the review session: name, `local_...` id, model. They must be different sessions.
- End condition: what must be all PASS to finish. It is FAIL 0 and WARN 0 with every item checked. WARN and "could not check" are not a pass.
- Meaning of the verdicts: FAIL is what must be fixed before delivery, WARN is what would clearly improve if fixed, PASS is where there is nothing to fix or only note-level items. Anything only the user can decide goes into none of the three; move it out to a card. If the skill used for review defines its own grades (Blocking/Major/Minor, etc.), follow those grades and their pass criteria; use these definitions for reviews that have no grades.
- Maximum rounds, and a time budget (end time) only if the user gave one
- Stall criterion: if the FAIL count (once it is 0, the WARN count) does not drop for 2 rounds in a row, stop. Do not keep running the same way; ask with a `decide` card which of the plan, the checks, or the model to change. The production session's "all fixed" is not an end condition.
- What the loop does not do: push, deploy, submit. These need user approval ("Remote sync" in `remote.md`).

## How to run it

1. Pass the review's FAIL and WARN to the production session as they are, with the error message and location (file, line, page). Do not summarize or reword. A FAIL raises a lowered production session to top ("Escalation" in `routing.md`); at top, the stall criterion decides when to stop. Before fixing, the production session commits the previous version on its branch (without git, a backup file), and does not edit the completion criteria or the check files.
2. After the fix, hand the re-review to the review session. It re-checks what failed, what could not be checked (have the cause fixed first, or ask on a `decide` card), and every passed item whose files, or anything they use, changed. If unsure, it re-checks. The other items keep their verdict. The automated checks (build, tests) run in full every round. Give the review session only the completion criteria, the changed files or diff, and the check logs (SKILL.md "A report is not evidence"). If a new session takes the re-review, also give it the last review report. Receive the review report as a new file each round (`...-R1.md`, `...-R2.md`).
3. Take items only the user can decide (taste, wording choice, fact checks) out of the loop and raise them as `decide` cards. Do not stop the loop because of those items.
4. Keep the same two sessions while the rounds follow each other closely: their cache is warm. When core rule 3's exception in `SKILL.md` applies to one of them, replace it with a new session. A new production session gets the log file's `Now` block, its handoff file, and the last review report; a new review session gets what step 2 lists, not the `Now` block.
5. Set the order so that the production session does not edit a file while the review session is reading it.
6. Stop and report when the end condition is met or the maximum rounds, time budget, or stall criterion is reached. If stopped by reaching one, list the remaining FAIL, WARN, and unchecked items as they are.

## Round log format

At the top of the log, keep a `Now` block of at most 10 lines and **replace** it each round, so that a session can go on without reading the rounds: the round number, the commit or files under review, what is still FAIL, WARN or unchecked, the exact causes found, the fixes already ruled out, and the check that proves each fix. Below it, add one line per round:

```text
- R<n> <time> <who was told what> → <result: FAIL n · WARN n · unchecked n, what was fixed> → <next action>
```

When the loop ends, write on the last line the end reason (all PASS / max rounds / time budget / stall) and the ids of the remaining user decision cards.
