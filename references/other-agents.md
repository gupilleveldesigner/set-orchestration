# Running as the main session outside the Claude desktop app (Claude Code terminal, Codex, Gemini/Antigravity, any other CLI)

Read this file **instead of** the rest of `SKILL.md` when you are not Claude Code in the Claude desktop app. You get the same way of working: this session hands out work, checks it, and keeps a board; the user decides on the board. What differs is the tools: subagents, or other command-line agents, instead of sub-sessions, and a local board instead of a Claude artifact.

It does not matter which model or program you are. You need only two things: a tool that runs shell commands on the user's own computer, and Node.js. If you have no such tool, say so and do not turn the mode on.

`BOARD` below means `node "<this skill's folder>/server/local-board.mjs"`. It needs Node.js 18 or later. Run it without arguments for the command list.

## Tools by host

| Role | Codex | Gemini (Antigravity, `agy`) | Claude Code terminal (`claude`) | Any other CLI (OpenCode, Qwen Code, Copilot CLI, Gemini CLI, …) |
|---|---|---|---|---|
| Start this mode | `$set-orchestration:set-orchestration`, or type `$set` and choose it from the list | `/set-orchestration`, or ask for the skill by name | `/set-orchestration` | Its skill command, or the user tells it to follow this file |
| Hand off a task | `spawn_agent` (set model and effort; if it has `fork_turns`, pass `none`) | `define_subagent`, then `invoke_subagent` | `Agent` (set `model`; not `subagent_type: "fork"`, which ignores it) | Its own subagent tool if that takes a brief; otherwise `BOARD worker start` |
| Follow up with the same agent | `followup_task` (older tool set: `send_input`); `send_message` does not wake an idle agent | `send_message` | `SendMessage` to the agent's id | The same tool; `BOARD worker send` |
| Collect the result | `wait_agent` | It arrives as a message | It arrives as a notification | The same tool; `BOARD wait`, then `BOARD worker result` |
| Wake up on a board request | `BOARD wait` queues a message for this thread by itself (`codex queue`) | `BOARD wait` as a background `run_command`; its end is the signal | `BOARD wait` with Bash `run_in_background: true` and `timeout: 7200000`; its end is the signal | See "Hosts that nothing wakes" |

Tool names change between versions. If one is missing, use the tool with the same role. In Antigravity, give a subagent that edits files write tools when you define it, and start the wait as an ordinary background command, not a daemon, so that its end is reported. If this host has no subagent tool, or the user wants a model it cannot start, use workers (next section). Below, "subagent" also means a worker.

### Workers through a command line

`BOARD worker` runs another agent program in the background, on any model that program can use. The main session and the workers can be different programs. `BOARD worker agents` lists the known ones, whether they are installed, and what each may do without full access.

```
BOARD worker start <project id> <job> <brief file> --agent <name> --cwd <worktree or folder> [--model <m>] [--effort <e>] [--full] [--timeout <minutes>]
BOARD worker send <project id> <job> <message file>
BOARD worker status <project id>
BOARD worker result <project id> <job>
BOARD worker stop <project id> <job>
```

- Use the card id as the job name, and `<card id>-2` for a new worker on the same card. Write the brief to a UTF-8 file next to the card's handoff file (create that folder first). `start` puts the general worker rules (one level only, no questions, no push, short report) in front of it.
- It returns at once. When the turn ends (after 120 minutes at most; `--timeout` here is in minutes, for `BOARD wait` it is in seconds), a file whose first line is `Worker turn ended.` arrives in the inbox, so the same `BOARD wait` reports workers and board requests. A worker you stop yourself sends no file. `finished` only means that the program ended and wrote something: check the result (core rule 6). `lost` means that the computer or the host ended the process that watched it: check its folder, and if `BOARD worker status` shows `stillRunning`, run `BOARD worker stop` before you use the folder again; then `send`. A worker that shows no output in `log` for many minutes may have no connection to its model.
- `send` continues the program's own session. If it has none, the earlier instructions and reports are sent along.
- **Without `--full`** a worker edits files with that program's own limits; the `note` in `BOARD worker agents` says what they are. They are not the same everywhere: OpenCode runs shell commands without asking, and Qwen Code can edit files outside its folder. Tell the user this before the first such worker. Several programs then have no shell, so the worker cannot run tests or commit: do both yourself in its worktree after your check. It may also be unable to write outside its folder: it puts the handoff details at the end of its answer instead. `result` prints the short report and, as `full`, the path of the whole answer: use that file wherever this file names a handoff file. A limited worker may not be able to read outside its folder either: copy the part it needs into its brief, and name only files inside its folder in its `Read first:` line.
- **`--full`** turns off that program's approvals and sandbox. Use it only after the user said yes for that program, in chat or on the board. Ask once, and say what it allows. Never add it because a limited worker failed. Some programs have no limited mode and need this yes to run at all.
- Do not start two workers in the same folder at once, and do not give a worker the project folder's checkout when it changes files in a git repository (core rule 4).
- If this host runs commands in a sandbox without network or without write access to `~/.agents/orchestration-board/`, a worker cannot work from it: ask the user to approve the command.
- `failed` with a sign-in or quota error: ask the user on the board to sign in to that program in a terminal, or to choose another one. Do not log in for them. Then `send` a one-line message such as "Try again": the earlier brief goes along.
- **A program that is not listed**: read its `--help`, try it once, and add it to `~/.agents/orchestration-board/agents.json`. An entry with a listed name replaces that one, for example when a new version changed its flags.

```json
{"mycli": {
  "run": ["mycli", "run", "{access}", ["--model", "{model}"]],
  "resume": ["mycli", "run", "{access}", "--session", "{session}"],
  "session": "session: ([a-z0-9-]+)",
  "edit": ["--allow-edits"],
  "full": ["--yes-to-all"]
}}
```

  - The prompt goes in through standard input. If the program cannot read it there, put `{promptFile}` (a path) in the list, or as the last choice `{prompt}` (the text: it has a length limit, and fails for programs that Windows starts through a `.cmd` file). Other values: `{model}`, `{effort}`, `{session}`, `{cwd}`. An inner list is left out when its value is empty.
  - `session` is a regular expression that finds the session id in the output, or `"preset"` if the program accepts a UUID chosen for it. Leave `resume` and `session` out if it cannot continue a session.
  - Give `edit`, `full` or both; `[]` means that no flag is needed. They go where `"{access}"` stands. `env` can hold environment variables.

Checked in December 2026 on Linux, with the real programs against a stand-in model server: a first turn and a follow-up in the same session for Claude Code 2.1.358, Codex 0.180.0, Gemini CLI 0.74.1, Qwen Code 0.34.0, Copilot CLI 1.0.129, OpenCode 1.19.6, Crush 1.2.1, Goose 1.64.0 and Mistral Vibe 3.2.9; for aider 0.86.2 the follow-up sends the earlier text along. Not tested: real models, Windows and macOS. If a program refuses a flag, its version differs: see its `--help` and correct it in `agents.json`.

### Hosts that nothing wakes

Unless the table above names this host's signal, or your shell tool's description says that you are told when a background command ends, assume that nothing wakes you. Then:

- While workers run, wait in the foreground: `BOARD wait <project id> --timeout <seconds>`, with a number below this host's command time limit (100 if you do not know it). "No request yet." means run it again. Handle what it prints as in "Board requests".
- When no worker runs, do not keep waiting. End the turn, and say in one line that board buttons are picked up when the user next writes here.
- Start every turn with `BOARD wait <project id> --timeout 0`, which returns at once, and handle what it prints first.
- Wherever this file asks for a running `BOARD wait`, this replaces it. Never start `BOARD wait` without `--timeout` here: it would block you.

### Claude Code terminal (`claude`)

This covers `claude` in any terminal, also the one inside Antigravity or VS Code: the column above is chosen by the program, not by the editor. The `agentapi` section below is not for it. The IDE extensions use the same column but are not tested.

- Background commands have a time limit. If the wait ends without printing a file path (cut off, or a non-zero code), start it again; requests stay in the inbox.
- Use `Claude` in `owners` and the key `claude` in `tier-models.json`. Without a saved or named mapping, use top = `opus`, mid = `sonnet`, low = `haiku`.
- Closing the terminal ends the wait and the subagents. Run `/set-orchestration` again in the new session: it picks up the cards in `doing`.
- `/set-orchestration update` (in any other CLI too): follow "Updating" in `references/lifecycle.md`, except the board republish and the app restart. If `server/` or `assets/` changed, run `BOARD stop`, then `BOARD start`.
- `/set-orchestration delete [project id]` (in any other CLI too): ask once, naming the project and the number of cards. Then `BOARD delete` its cards, and `projects/<id>` last. Leave the project's files alone. `register.mjs --remove` alone would change the desktop app's registry, so do not run it; the folder stays registered here, which is harmless.

### Antigravity app: a separate conversation instead of a subagent

Use subagents by default; Antigravity's own guide says so too. Hand a task to a separate conversation only when the user wants it as its own conversation, or when the subagent tool does not offer the model you need. Every rule below for subagents applies to it as well.

1. Start it with `run_command`: `agentapi new-conversation --model=<model ID> --title=<title> <brief>`, and note the conversation ID it returns. Give the model's ID (for example `gemini-4-neon-medium`), not its display name; use one that `agy models` lists (without the `agy` CLI: `flash_lite`, `flash` or `pro`, or ask the user for the ID). An unavailable model falls back to flash without an error, so once it has answered, check `model` in `~/.gemini/antigravity/brain/<its conversation ID>/.system_generated/logs/transcript.jsonl`. If another model did the work, do not use it; ask on the board.
2. It is not tied to this project, so write absolute paths in the brief.
3. End the brief, and every follow-up, with: "When you finish or cannot continue, run `agentapi send-message <this conversation's ID> <done marker>`." Nothing else wakes this session. This conversation's ID is in the environment variable `ANTIGRAVITY_CONVERSATION_ID`; write the value itself, because the variable holds a different ID in the other conversation. Make the marker one word, such as `STEP1_DONE`.
4. Follow up with `agentapi send-message <its conversation ID> <instruction>`. It keeps its context.
5. After each instruction, also set a one-shot timer with `schedule`, in case it stops on an error or forgets the message. Set `TimerCondition` to `never`: a separate conversation's ID is refused, and with `any` a board request would cancel the timer too. When the done message arrives, cancel the timer with `manage_task`. If it fires, check its state and files, and set a new one if it is still working.
6. The done message is only a signal: check the result yourself (core rule 6). Its state may still say `RUN_STATE_RUNNING` for a moment.
7. On Windows, pass one line in single quotes, with no double quotes inside: `agentapi` is a batch file there, so text after a line break or inside double quotes can be lost without an error. Write a longer brief or instruction, including the sentence from step 3, to a UTF-8 file next to the card's handoff file, and pass `'Read <absolute path of the file> and do it.'`.

This was tested only in the Antigravity app, with one conversation at a time. Not tested: waking up this way in the `agy` CLI, recovery after a missed message, several conversations at once, work with worktrees and merges, and a board request arriving while it works. In the app, go ahead without asking about these, but check them more closely. In the CLI, use subagents.

## Core rules

1. Hand off every task to a subagent. This session only distributes, checks, updates the board and reports. Answering a short question from the user, or reading a small file to check a result, is fine here. Never relay a subagent's result (diagnosis, design, proposal, review, plan, report body) in chat; the result belongs on its board card. Producing or editing deliverables is not done here.
2. Send follow-ups to the subagent that already has the context. If its context has grown long, its work failed a check below top (the new one is top), or the user has since changed the tier mapping and its model is no longer in it, start a new one and have it read the handoff file first.
3. One level only. A subagent does not turn this mode on. Put "You are a subagent. Do not turn on set-orchestration." in every brief.
4. In a git repository, a subagent that changes files works on its own branch in its own worktree, never in the project folder's checkout. A worktree holds only committed files: first run `git status --short` in the project folder, and if it lists a file the task needs, ask on the board before committing it there. Create it from the project folder with `git worktree add .claude/worktrees/<card id>` before starting the subagent (this makes the branch, or reuses the card's branch; merge the project folder's branch into a reused one first), keep a `.gitignore` containing `*` in `.claude/worktrees`, and give it that absolute path. It commits there and does not merge or push. If the host does not let it write to `.git`, commit for it after your check. Once the check passes (after "Pass", if the card is "To check"), merge the branches locally one at a time and rerun the checks. On a conflict, run `git merge --abort`, have the subagent merge the project folder's branch into its own and fix it, and check again. If `git worktree add` says that the folder exists, use it; after the merge, remove it with `git worktree remove` once nothing in it is needed. Two subagents never edit the same file at once: set an order.
5. Ask the user on the board, not in chat: move the card to `decide` and write one answerable question in `note`, with choices in `options`. In chat, say only that a question is on the board. If the board is unavailable, ask in chat.
5a. A subagent's finished result goes to the board, not to chat. Before you move a card to `done`, ask: "Can the user judge this without opening it?" If not (design, diagnosis, proposal, comparison, draft, review findings), move it to `decide`: start `note` with "To check: ", put the full result in `detail` (final version only, 2 to 3 lines of what to judge plus the content), put choices in `options` (for example Pass / Fix it, or the proposed next steps). If the finished result includes a visual, UI, graphic, or design change, take a screenshot of the actual render first, attach it to `reviewImages` with `BOARD image`, and only then move the card to `decide` — writing a local file path alone (for example a `dist/index.html` path) is not enough; the user must not have to open a separate file to see what changed. Leave `review` empty only when `reviewImages` is also empty, so `detail` stays open; when `reviewImages` is set, also write 3 to 4 lines in `review` summarizing what the images show and what to judge, so the card still reads as open rather than folded (either field folds `detail` on its own). If neither this host nor a worker can take or view a screenshot, write that in `note` ("To check: not viewed by me") with the file or address and how to open it. Then in chat write only the status table (card ID, who does it, tier and model, state, what is left), the card ID and "put it on the board". Do not paste the result into chat, even if the user did not ask a question. If the board is unavailable, give the result in chat; the limits on chat here, in rule 1 and in the final-turn checklist then do not apply.
6. A report is not evidence. Check that the files exist and meet the completion criteria before you say "done". For quality review, use a different subagent from the one that made the work, and give it only the criteria, the changed files and the check log.
7. Apart from the commits and local merges in rule 4, never commit, push, deploy, delete, send or publish anything the user did not ask for.

## Turning the mode on

If the mode is already on, only show the status again.

1. `BOARD start`. It prints the board address. Starting it again is harmless; after a skill update it also replaces a server that still runs the old code.
2. `BOARD register "<absolute project folder>"`. Note `id`. If `BOARD get projects/<id>` has no `groups` or no `owners`, set the missing project doc defaults from "Registration" in `references/board.md`, with this host's name (Codex, Gemini, Claude, or whatever this program is called) in `owners`.
3. `BOARD check <id>`: repair everything it lists with `BOARD update` (it names the field and the allowed values). A listed card without a project can belong to another project: give it this `<id>` only if its content fits, otherwise report it and leave it alone. Then `BOARD list cards <id>`: pick up cards in `doing` and check whether their work is finished (`BOARD worker status <id>` lists workers).
4. Start `BOARD wait <id>` in the background (a host that nothing wakes: `BOARD wait <id> --timeout 0`). If requests are already there it prints them at once; handle them right after step 5, which sets the models they need.
5. Map the tiers to models: top = strongest, mid = default for real work, low = fastest and cheapest. Always pass the model: starting this mode is the user's request for it. Use the first of these that applies:
   - The mapping the user names, now or later. A family or a single model is enough ("Claude for the workers"): fill all three tiers from it without asking. Save them for the next start in `~/.agents/orchestration-board/tier-models.json` as `{"gemini": {"top": "<model>", "mid": "<model>", "low": "<model>"}}` (key `gemini`, `codex`, `claude` or this host's own name; keep the other hosts' entries), but only models this host can start itself or through a worker. For a tier that runs in another program, write `{"agent": "<name from BOARD worker agents>", "model": "<model>"}` instead of the model name. If this host already has an entry, replace it only when the user means the default ("default", "from now on"); otherwise use the named models in this session only, and say so.
   - This host's entry in that file.
   - The models this host's subagent tool offers now.
   - Without a subagent tool: the program you are yourself, as a worker, if it is listed. If it is not, or the user has not chosen a model for it, ask once which installed program and models to use.

   Take the names from the tool's own options, not from memory. In Antigravity, `agy models` lists every model ID of this account, other makers' models included. In the app, hand work for a model the subagent tool does not offer to a separate conversation (see above); the `agy` CLI cannot start such a model. Codex can also separate tiers by effort. If there are fewer choices than tiers, map two tiers to one model and say so. If this host cannot start a named or saved model, ask on the board; never put another model in its place silently.
6. Show the status table, the tier mapping and the board address, and say the mode is on. Open the address in the default browser (Windows `start`, macOS `open`, Linux `xdg-open`).

The host may ask the user to approve these commands. The board needs to listen on 127.0.0.1 and write to `~/.agents/orchestration-board/`, so a sandbox that blocks either one must be approved for it. Never switch approvals off to avoid the question; if it is refused, tell the user once and work without the board.

## Choosing a tier

Precedence: card pin (`route` with `by: "user"`) > project rule > this list.

- low: moving files, formatting, simple lookups, applying values that are already fixed
- mid: ordinary coding, writing and research
- top: design decisions, hard bugs, work that failed a check once at a lower tier; pass on the failures as reported. If top fails the same criterion twice, stop and ask on the board. If top is the most expensive model and the user has not said to go ahead, ask on the board first. A mapping the user named or saved is that go-ahead, except for a Claude Fable model

## Handing off

Write the brief so it stands alone, in the user's language: the goal and why the user wants it, target file paths, completion criteria a check can decide, fixed constraints, facts already found, and a line `Read first: <paths with their state now, or none>` naming the wiki, code map, and handoff files that cover the work, so that code is opened only where needed. The wiki and the code map hold for the code as of their audit: for files changed since then, or where they and the code disagree, the code shows what the program does now. A reviewer's line names only the criteria and spec documents. If the work includes checking, say that each finding is verified once, in batches (more only if the user or the project requires it), and that what an independent reviewer passed is not checked again unless its files or something they use changed. Before reusing a sentence from an earlier brief, check that it is still true. Ask for a final report of at most 5 lines that names anything not done or blocked (with the exact error), and for details in the handoff file `~/.agents/orchestration-board/board-worklog/<project id>/<card id>.yaml`.

Before handing off, create the card or move it to `doing`. When the result has passed your check, write it in `note` and move the card to `done`. If the user must look at something to judge it, use `decide` and start `note` with "To check: ".

Final-turn checklist before every report to the user: (a) did every finished card that needs a user judgment go to `decide`? (b) for a visual/UI/graphic/design change, did I attach a real screenshot via `BOARD image` → `reviewImages`, and open it myself to check it looks right, instead of only writing a local file path? (c) is chat limited to the status table and card IDs? (d) is `BOARD wait` running? (e) does `BOARD check <project id>` list nothing, apart from cards of other projects that you already reported? If you have not read "Core rules" in this turn range, reread them first.

## Writing to the board

Follow "db schema" and "Card writing rules" in `references/board.md`; the fields are the same. Where that file uses an artifact tool, use:

- Read: `BOARD list cards <project id>`, `BOARD get cards/<card id>`
- Write: put the changed fields in a UTF-8 JSON file, then `BOARD update cards/<card id> <file>` (new card: `BOARD set …`, with `project`, `title`, `lane`, `group` and `owner`). Pass a file, not inline JSON: shells break quotes and non-English text
- The board refuses a card with a missing or unregistered `project`, no `title`, an unknown `lane`, or a `group` or `owner` that is not in the project doc's `groups` / `owners`. "Not saved" names the field and the allowed values: fix the JSON and send it again. `owner` is stored data in the project's language (`나`, not `Me`). Do not build a new card from an older card's JSON without checking these fields
- Pictures for review: `BOARD image <file>` prints the value for the card's list: `"reviewImages": [{"asset": "<value>", "caption": "…"}]` (keep the entries that are there)
- Undelivered decisions: in `BOARD list cards`, cards that have `decidedAt` but no `decisionQueuedAt`
- Skip push notifications, `sessions` docs and `projects/<id>.orchestrator`. They hold Claude app session ids
- Web work that needs sign-in or consent: `references/web-login.md` applies, with this host's own browser tool instead of Claude in Chrome (the user signs in in the browser that tool uses). With no browser tool, ask the user on the board to do that step

## Board requests

When the wait ends, it has printed the request file paths.

1. Read the lines above `--- Sub-session brief ---` in each file. The first line tells the kind; handle it as in "Inbox handling" in `references/board.md`. `Worker turn ended.` is not in that list: it comes from `BOARD worker`. Read the result with `BOARD worker result`, check it, and go to step 3. A request pressed on the board is work the user already agreed to: start without asking again, except where "Choosing a tier" says to ask first. Of "Inbox handling", use only the check of the project id, the check of the card, and what to do with a decision; its tools and wait script are for the Claude app. For a full audit, read the cards yourself with `BOARD check` and `BOARD list cards`.
2. For a hand-off to a worker, copy the brief below that line into the worker's brief file, because a limited worker may not be able to read the inbox. Put above it: "You are already in your own worktree, on your own branch. Leave out every line below about writing to the board, asking on the board, the handoff file, and making a worktree; the main session does those. Put questions in your report. Without a shell, leave out the git checks and the commit too." Do those parts yourself: the card, the check for uncommitted changes, the commit, and a `decide` card when the report asks something. For any other hand-off, tell the subagent to follow the brief in `done/<file name>` (or `new/<file name>` if it is not there yet), with absolute paths. Step 3 moves the file.
3. `BOARD ack <project id> <file name>` for each handled file, then **start `BOARD wait <project id>` again**. Without it the board's buttons reach nobody. Check that a wait is running before you end any turn.

"Have the main session reread the skill rules." means: read this file again.

## Ending

When the user ends the mode, wait for running workers or stop them (they go on by themselves otherwise), write unfinished work to the cards, stop the wait, and say so. Leave the board server running unless the user asks (`BOARD stop`); other projects use the same one.

## Limits compared with Claude

- The rules here are instructions only. The hooks in `SKILL.md` that block mistakes guard only a main session in the Claude desktop app.
- No hook enforces the board-first rule here, and smaller models forget rules sooner. Treat the final-turn checklist above as mandatory.
- The board opens only on this computer. It has no phone access.
- "Open now", "Open handling session" and choosing the main session on the board are Claude app features and stay hidden.
- The Claude board and this board keep separate cards, even for the same folder.
- Skydive (ChatGPT desktop app) can be started only by the user. If a step needs it, ask on the board and let the user run it.
- `/set-orchestration promote` (splitting work off into its own main session) works only in the Claude app. If asked for it, say so and do not turn the mode on.
