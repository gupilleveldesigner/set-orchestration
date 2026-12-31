# Loops and recurring checks

Read this before handing off work that repeats ("every 30 minutes", "keep an eye on", "whenever a bug comes in") or waits for something outside (CI, a deploy, a long render). A review loop with an end condition is in `review-loop.md` instead.

## Why it matters

Every request sends the whole conversation again. While the prompt cache is warm that is a cheap read. New text, and the whole conversation once the cache has expired, is a cache write, which costs far more per token (40 times on Opus 5.6 with the 1-hour cache). So a loop wastes usage in three ways: old logs stay in the conversation and are read on every later check, a check that comes after the cache expired writes everything again, and a fresh run that has to search for its starting point writes that search every time. Compaction does not fix this: it keeps more than the next run needs and costs a summary each time. Starting fresh helps only if the run is handed exactly what it needs.

The cache lasts about 1 hour in a session on a Claude plan (5 minutes with an API key or on usage credits), and 5 minutes in an `Agent` subagent.

## Which setup

| Work | Setup |
|---|---|
| Waiting for one result (CI, build, deploy) | The session that owns the work runs one background command that ends when the result is there, success or failure, with a time limit. Nothing is spent while it waits. Do not wake a model to look |
| A short loop with an end ("watch this PR until it passes") that needs judgment each time | The same sub-session keeps its conversation. Between checks leave less time than its cache lasts |
| A loop without a near end (triage, monitoring, daily report) | A scheduled task that starts a **fresh session every run**, with the two files below |

- The main session never runs a loop itself, and does not check sub-sessions on a timer: their reports wake it.
- Do not run a loop more often than the work needs just to keep the cache warm. Ask for the interval only if the user gave none and it changes the result.
- If a script can tell that nothing changed, let it do that first, and give the model only what changed.

## Long-running loops: two files

Keep both in `~/.claude/board-worklog/<project id>/loops/<name>/` (outside the Claude desktop app: `~/.agents/orchestration-board/board-worklog/<project id>/loops/<name>/`).

- `instructions.md`: written once, by the sub-session that sets the loop up. The job, how to do it, when to stop, what is not allowed (push, send, publish), and the board rules the run needs (project id, board address, card language, when to write a card).
- `state.md`: **replaced** after every successful run, never appended to, at most 10 lines. How far it has checked (time, id, commit), what is still open with its ids, and what it learned that saves the next run work: the exact cause, fixes already ruled out, the test that proves it is fixed. Give the current list itself, not the place where it can be worked out. A long history goes to `history.md`, which a run opens only when it needs an old detail.

Prompt of the scheduled task:

```text
This session is one run of a loop. Do not turn on set-orchestration.
Read <absolute path>/instructions.md and <absolute path>/state.md. Do the job.
If nothing changed, update the checkpoint in state.md and stop without a report.
After a successful check, replace state.md with the latest checkpoint, the open work, and what the next run needs. At most 10 lines. If the check failed, leave state.md as it is and say what failed.
Open older details only if you need them.
```

## Setting it up

1. Hand it to a sub-session: it writes the two files, does one run by hand, and starts a second one from the files alone to see that nothing is missing. Choose the tier with `routing.md`, and tell the user which model the runs use.
2. Create the task with the app's scheduled task tool (look for it with `ToolSearch`), as a **local** task in the project folder. `/loop` and `CronCreate` do not fit here: they keep the current conversation. If there is no such tool, give the user the prompt for Code tab → Scheduled → New task, and tell them to choose **Local** (or **Only on this computer** under Advanced settings) and the project folder. That form allows at most one run per hour; for a shorter interval, the user asks Claude for the task in a local session of the app. A local task runs only while the app is open and the computer is awake.
3. Create it only if the user asked for repeated work; otherwise propose it. Tell the user to press **Run now** once and choose "always allow" on each permission question, so that later runs do not stall.
4. If runs change files in a git repository, have **Worktree** turned on before the first run (if the tool has no such option, ask the user to tick it in the task's **Edit** form): by default a local task works in the project folder's own checkout. Each run commits only on its own new branch, and does not merge or push.
5. A run that committed a change sends the main session (`projects/<id>.orchestrator.id` on the board) one `SendMessage`: its session id, the branch, the worktree path, and the checks run. It also writes "fixed on <branch>, not merged yet" for that item in `state.md`, so that later runs do not fix it again. The main session has it checked and merged as in "Merge" in `routing.md`. Otherwise a run does not message the main session, and puts only what the user must decide or see on a board card. Write items 4 and 5 in `instructions.md`.
6. Write the task's name, its interval, and its folder on the card. When the user ends the loop, or its stop condition is met, turn the task off.

In the terminal CLI, Codex and Gemini there may be no such task. Use the host's own scheduler if it can start a **new conversation for each run** (Codex: a new chat each run; Antigravity Automations: "New conversation each run"). Otherwise this session starts a new subagent with the same prompt for each run, woken by the host's timer (Claude Code terminal: `CronCreate`). This is the one exception to the rules above: the timer turn only starts the subagent and does none of the work. Tell the user that the loop ends with this session.
