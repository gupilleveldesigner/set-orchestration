# Shutdown, spinning off work, project removal, update

Read this only when invoked with `/set-orchestration end`, `delete`, or `update`, or when you receive such a request or a request to split work off. Follow only the relevant section.

Path notation: `<skill>` is the folder containing this skill's `SKILL.md`, and `~` is the user's home.

## Shutdown

When the user turns the mode off with `/set-orchestration end`, "end orchestration", "release", "do it yourself", and so on, finish in the order below and then work as usual.

1. **Inbox**: Stop the background inbox wait (`TaskStop`) and delete `<inbox>/.waiting` and `<inbox>/.main`, so the hooks no longer guard this session. Exception: if `projects/<id>.orchestrator.id` is empty or another session, another session may need them; then delete only `.main`, and only if the hook still blocks `pwd` here (the id in `.main` is not a `local_…` id, so do not compare them). If there are unhandled requests in `new/`, write the file names in the report and do not move them. The next main session handles them.
2. **Sub-sessions**: Reread the state with `list_sessions` (`linked: true`).
   - Do not stop sessions that are working. Write their names and what they were doing in the report.
   - For finished sessions, check the deliverables and then collect them as archive candidates.
3. **Board**:
   - If the `id` in `projects/<id>.orchestrator` is this session, delete `projects/<id>.orchestrator` with `{"__delete__": true}` so the board shows "No main session".
   - For `doing` cards whose owner session is not working, move them or return them to `todo` per the "Finished cards" rule in `references/board.md`, and write "stopped because the main session ended" in `note`.
4. **Archive confirmation**: Ask only once (wrap_up question and buttons). Put "Archive" and "Keep" on "Archive N finished sub-sessions?". If the user also said to close this session, add "Close this session too" to the buttons. Archive only after receiving the answer. For each archived session, change `state` in `sessions/<session id>` to `archived`.
5. **Report**: Briefly tell, in the user's language, the sessions archived, the sessions kept, unhandled requests, and the number of cards left in `decide` and `doing`.
6. **Close this session**: If the user wanted it, after finishing the report, last of all, pass `"self"` to `archive_session`. The conversation ends after this call, so leave nothing to do after it.

**Closing from another session**: If the user says in another session "close the ○○ main session", that session does the following in order.
- Check the state with `get_session`. If it is working, do not close it and say so.
- If it is idle, archive it. Finished sub-sessions are archived with it.
- If `projects/<id>.orchestrator.id` in the board is that session, delete it, and change the `sessions` docs of the archived sessions to `archived`.
- The inbox wait stops together with that session. The next main session handles the remaining requests.

## Spinning off work

When the user asks to give a piece of work its own main session ("split ○○ off", "make ○○ independent"), the running main session follows the steps below. The result is two projects with one main session each, not a second level under this session. To only change which session is this project's main session, the user picks it under "Choose main session" on the board instead. A sub-session that gets this request tells the user to ask the main session.

1. **Check the fit**: The board, the inbox, and the hooks tell projects apart by folder. So the work must have its own folder (a subfolder is fine), edit files only there, and have no `after` link to an unfinished card between its cards and the cards that stay (the board ignores links across projects, so a blocked card would look free). If any of these fails, keep the work in sub-sessions and say why in one line. If it is unclear which folder or cards belong to it, ask once on a `decide` card.
2. **Bring it to a stop**: Handle the requests for its cards in `<inbox>/new` and its decisions that did not reach the inbox (`decisionQueuedAt` is `""`). Then wait until its sub-sessions and subagents, including any just started, finish their turn. If one worked in a worktree, have it bring its changes into the work's folder.
3. **Register**: Run `node "<skill>/scripts/register.mjs" "<absolute path of its folder>"`; `<new id>` below is the `id` it returns. Create `projects/<new id>` from "Project doc defaults" in `references/board.md`, but copy `owners`, `opener`, `constraints`, and `routing` from this project and put the groups its cards use in `groups`. If the document already exists, only add the missing groups and owners.
4. **Move the cards**: Right after registering, so that new requests go to the new project's inbox, note which cards are `doing` and `update` every card of the work, `done` ones included: `project: "<new id>"`, `sources` rewritten relative to the new folder, `session` deleted, and `doing` returned to `todo` (except cards the user owns). A `todo` card the user owns, moved or staying, whose `after` cards all end up in the other project becomes `doing`; otherwise it drops out of "My turn now". `decide` cards keep their lane; the answer goes to the new main session.
5. **Handoff file**: Have the sub-session that knows the work best write `~/.claude/board-worklog/<new id>/handoff.yaml` with the "Handoff file" fields in `SKILL.md` plus `cards` (the card ids) and `resume` (those that were `doing`, first one first), and copy the existing handoff files of those cards from `~/.claude/board-worklog/<this project id>/` into the same folder. If no such session is left, an `Agent` subagent does it. Read the file yourself before going on.
6. **Open the new main session**: Call `start_session` with `initiation: "user_asked"`, `context: "fresh"`, `title` (the project's name), `cwd: "<absolute path of its folder>"`, `use_worktree: false`, `model` (this session's own), `background` (why the work was split off, and that it stays in that folder), and `prompt: "Invoke the `set-orchestration` skill with the Skill tool and use this session as the main session of this project. First read <absolute path of handoff.yaml>, then continue its `resume` cards that are still `todo`. If the app refuses `start_session` on this turn, run them with the `Agent` tool as `references/board.md` describes for inbox requests, not as proposals. Write all reports, questions, and board writing in <the user's language>."` Then call `mcp__ccd_session_mgmt__detach_session` with the returned id at once, so that it moves to the top level and its turns do not wake this session. Do not turn the sub-session itself into the main session (its context is long, and detaching it does not change its folder). If the app refuses the start (for example on a turn woken by the inbox), call the launcher's `open_in_claude_app` with `cardId: "orchestrator"`, `project: "<new id>"`, and the same prompt; the user presses Send in the session it opens. If the launcher cannot be reached either, give the user the folder and the prompt. If `projects/<new id>.orchestrator` is already a live session, skip this step and give the user the handoff file path to pass to it.
7. **Let go**: Archive the sub-sessions of that work and change their `sessions` docs to `archived`. Add to this project's `constraints` "Do not edit or commit files under <folder>; project <new id> has its own main session", and to the new project's "Do not edit or commit project files outside this folder".
8. **Report**: Say in the user's language the new project's name, the number of cards moved, and a link to the new session. If the launcher or the prompt was used, add that sending it finishes the split. Otherwise read `projects/<new id>.orchestrator`; if it is still empty, do not say the split is finished: say that the new session is still starting, and that the user should open it if it is waiting for them to allow the folder.

## Removing a project

When invoked as `/set-orchestration delete [project id]` or "remove the ○○ project from the board", remove that project from the board and the registry. Do not turn the mode on. If there is no id, use the registry id of the working folder. Do not delete the files in the project folder or the inbox folder.

1. **Find**: Read `projects/<id>` from the db, and query `cards` and `sessions` with `{project: <id>}`. Also collect the asset ids of the cards' `reviewImages`.
2. **Stop conditions**: If there is an `orchestrator` and that session is working or idle (`get_session`), do not delete. Tell the user to do "Shutdown" in that session first. If it is archived or cannot be found, continue.
3. **Confirmation**: It cannot be undone, so ask once (wrap_up question and buttons; in a running main session, where the hook blocks those, one plain chat question). Put "Delete" and "Keep" on "Delete N cards, M session docs, and K review images of <name>? This cannot be undone." If the user named this project and told you to delete it, proceed without asking. If work remains (`decide` and `doing` cards), put the count in the question.
4. **Delete**:
   - Delete the review image assets (`delete_asset`). If another project's card uses the same asset, keep it.
   - Delete the cards and session docs with `delete` of `db_write`, and delete `projects/<id>` last. Pass the `version` received from the query as `ifVersion`. Up to 50 at a time, and if there are several batches, pause 2 seconds between them. If it is rejected because the version changed, reread and send again.
   - Remove it from the registry with `node "<skill>/scripts/register.mjs" --remove <id>`. After this, the board buttons cannot open this project's sessions.
5. **Report**: Tell the number of documents and assets deleted. If there are unhandled requests in `~/.claude/board-inbox/<id>/new`, write the file names. Also write in one line what was left (the project folder, the inbox folder).

## Updating

When invoked as `/set-orchestration update` or "update the orchestration skill", pull this skill folder (the folder containing this `SKILL.md`, `<skill>` below) as the new version from the repository. Do not turn the mode on. Even if called from a main session that is already on, leave the mode as it is. The hook in `SKILL.md` blocks `git` and `node` there, so have an `Agent` subagent follow steps 1 to 4, stop conditions included, and return the changed files and commit titles; this session only reloads the changed rules and reports.

1. **Check whether it can be pulled**: If `git -C "<skill>" rev-parse --show-prefix` fails or prints a path (not just an empty line), the folder is not the root of its own clone: do not pull. If the folder was installed with `npx skills`, tell the user to run `npx skills update set-orchestration` and then fully quit and restart the Claude app (then `/set-orchestration register` republishes the board if it changed); otherwise tell them to download it again following the README's install method, and finish. Do not delete or overwrite the folder (it may belong to someone who edits the skill directly).
2. **Stop if there are edits**: If any files appear in `git -C "<skill>" status --porcelain`, do not pull. Tell the user the file list and let the user decide what to do with the edits. Do not discard them with `stash`, `reset`, or `checkout`.
3. **Pull**: Write down the current commit (`git -C "<skill>" rev-parse HEAD`) and run `git -C "<skill>" pull --ff-only`. If it fails, tell the error as-is and finish. If the commit is unchanged, say "Already up to date" and finish.
4. **Act according to the changed files**: Look with `git -C "<skill>" diff --name-only <previous commit> HEAD`.
   - `assets/board.html`: If there is a `boardUrl`, republish the board as the new version per item 2, "board version check", of "Registration" in `references/board.md`. If there is no board, skip.
   - `server/`: Run `node "<skill>/server/server.test.mjs"`. Tell the user that the Claude app must be fully quit and restarted for the new launcher server to start.
   - `SKILL.md`, `references/`: If this session is a main session, call the `Skill` tool with `set-orchestration`, reread the changed `references/` files it had read, and operate by those rules. Other main sessions that are already on are using the old rules, so tell the user to press the board's "Apply new rules to all main sessions" once, from any project.
   - `.claude-plugin/`, `hooks/`: Sessions already running keep the old version. Tell the user it applies to new sessions, and to running ones after the Claude app is restarted.
5. **Report**: Briefly tell, in the user's language, the commit titles from `git -C "<skill>" log --oneline <previous commit>..HEAD` and what was done in step 4 (board republish, whether an app restart is needed).
