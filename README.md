# set-orchestration

English | [한국어](README.ko.md)

**A Claude Code skill that turns your current session into an orchestrator: it hands every task to sub-sessions and only assigns, checks, verifies and reports.**

```bash
npx skills add gupilleveldesigner/set-orchestration
```

Then open your project folder in the Claude desktop app (Code tab) and type `/set-orchestration`.

![Orchestration board: sub-session states change as work moves through the lanes](docs/board-demo.gif)

## What it does

- Starts a new sub-session for each task, and sends follow-ups to the sub-session that already has the context.
- Picks a model tier and effort per task. Design, debugging and verification use the top model, even when the main session runs a cheaper one (that work then runs as a subagent, so the app shows no approval window). Narrow, easy-to-check work goes to a cheaper model, and the status table shows which model each session runs.
- In a git repository, gives every sub-session that changes files its own branch and worktree, then merges the branch locally once the work passes its check. Pushing still needs your approval.
- Reads the actual files before reporting, even when a sub-session says "done".
- Compacts the board-connected main session by itself when it sits idle with 160,000+ tokens, about 5 minutes before its 1-hour prompt cache expires (`hooks/idle-compact.ts`, Claude Code 2.1.286 or later). Other sessions are not touched.
- Keeps prompt-cache costs down: a follow-up goes back to a session while its cache is warm, and to a new session with a short handoff file once a long one has gone cold. Long-running loops start fresh on every run from an instructions file and a state file of at most 10 lines (`references/recurring.md`).
- Archives sub-sessions whose output is verified and that have nothing left to do, to free memory.
- Registers the project on an **orchestration board** (a Claude artifact): add cards, make decisions, and the orchestrator picks them up from its inbox.

## Claude Code in a terminal

`claude` also works in a terminal on your own computer, including the terminal inside Antigravity or VS Code. It hands work to subagents and uses the same local board as Codex and Gemini (below), not the Claude artifact board.

Claude Code reads skills only from `~/.claude/skills`. If `/set-orchestration` is not in its list, the skill is probably only in `~/.agents/skills` (the Codex and Antigravity folder): install it as in "Install" below, then start `claude` again.

## Codex and Gemini

The same skill also runs a Codex or Gemini (Antigravity app or its CLI, `agy`) session as the orchestrator. It uses that tool's subagents and a local copy of the board at `http://127.0.0.1:17843/` (Node.js 18 or later, no extra packages).

```bash
git clone https://github.com/gupilleveldesigner/set-orchestration.git ~/.agents/skills/set-orchestration
```

Start it in Codex by typing `$set` and choosing it from the list (full name: `$set-orchestration:set-orchestration`), or with `/set-orchestration` in Antigravity. The rules are in `references/other-agents.md`. The local board opens only on your own computer, keeps its cards apart from the Claude board, and has no buttons for opening Claude sessions. The Claude hooks that block mistakes do not run there. Not tested yet: a full working session in either tool, and waking Codex from a board request.

## Requirements

- **Claude desktop app (Windows/macOS), Code tab**: local sessions on your own machine. This is the main tested setup and the only one with sub-sessions.
- **Claude terminal CLI (`claude`)**: subagents and the local board instead. The VS Code / JetBrains extensions follow the same path but are not tested.
- **Not supported**: cloud sessions (claude.ai/code).
- **Node.js 18 or later**: runs the skill's hooks, the registration script and the board's launcher.
- Usage: many small tasks cost more than one session (each sub-session reloads the system prompt and tools, and verification rereads files). Long, large tasks can cost about the same or less because each context stays small. Parallel sessions reach rate limits sooner.

## Install

```bash
npx skills add gupilleveldesigner/set-orchestration
```

Or clone it into your personal skills folder:

```bash
git clone https://github.com/gupilleveldesigner/set-orchestration.git ~/.claude/skills/set-orchestration
```

```powershell
git clone https://github.com/gupilleveldesigner/set-orchestration.git "$HOME\.claude\skills\set-orchestration"
```

## Usage

```
/set-orchestration
/set-orchestration find and fix the login bug
```

Naming the mode directly ("orchestration mode") also turns it on. Generic requests like "split this up" or "run in parallel" do not.

| Say | What happens |
|---|---|
| "status" | Rereads sub-session states and shows the table |
| "clean up" | Archives verified sub-sessions with nothing left to do |
| "tell <name> to …" | Sends a follow-up to the existing sub-session |
| `/set-orchestration promote [work]`, "split <work> off" | Gives work that has its own folder its own board project and main session, and moves its cards there. Also works in a sub-session: leave out the work to promote what that session is doing |
| `/set-orchestration end` | Turns the mode off, stops the inbox wait, offers to archive finished sub-sessions |
| `/set-orchestration delete [project id]` | Removes a project's cards and records from the board (asks once; project files are untouched) |

The skill's instructions are in English. The board can be shown in English, Korean, Simplified Chinese or Japanese, and sub-sessions write card text in the language picked on the board. To add a language, see "Adding a display language" in `references/board-setup.md`.

## Orchestration board

`assets/board.html` is a card board for handing out work and making decisions. Its buttons call a local launcher server (`server/server.mjs`, MCP). One-time per-PC setup is in `references/board-setup.md` → "First install". Fresh-PC setup and link opening on macOS/Linux are not tested yet.

## Update and uninstall

- `npx skills update set-orchestration` if installed with `npx skills`.
- `/set-orchestration update`, or `git -C ~/.claude/skills/set-orchestration pull`, if cloned with git.
- Uninstall: delete the `set-orchestration` skill folder and, if you set up the board, remove the `board-launcher` entry from `claude_desktop_config.json`. Board records stay in `~/.claude/board-*` (Codex and Gemini: `~/.agents/orchestration-board/`).

## License

MIT
