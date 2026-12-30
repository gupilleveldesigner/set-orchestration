# Full board card audit

Read this only when the first line of an inbox request is `Audit all board cards.`. The card rules ("Finished cards" and so on) are in "Card writing rules" in `board.md`.

## Procedure

This comes when the user presses "Audit all cards" on the board. The job is to make what the board says match the actual state. One mid-tier `Agent` subagent (`Shared folder: no edits`), given the names of this session's running subagents (it cannot see them), does the looking in steps 0 to 3 without writing anything, and returns the number of cards checked and only what is off, one line each: id, `version`, problem, fix, and any undelivered decision verbatim. The main session makes the changes. Do not start a new session or hand off new work. Move cards that need work to `decide` and ask.

0. Look for cards whose `project` is missing or not a registered project id. The filter in step 1 cannot return them. On the local board, run `BOARD check <project id>`; on the Claude board, get all of `cards` with `as_file: true` and `Grep` or parse the saved file. If a card's `group`, `session` and content fit this project, write `project`; otherwise report it and leave it alone.
1. `query` `cards` in one go with the filters `project` = this project and `lane` != `done`, and look at `list_sessions {"linked": true}` once.
2. For each card, look at the following, and `update` only the ones that are off. Put one line at the start of `note`: "Audit <date>: <what was fixed>".

   | What you see | How to fix |
   |---|---|
   | `doing`, but there is no `session` and no request for that card in inbox `new/` | Return it to `todo` |
   | `doing`, but the session in `session` has ended, been archived, or does not exist (if `route.via` is `agent`, that subagent has ended or does not exist) | If there is an output, check it, move the card by the "Finished cards" rule in `board.md`, and write the path. If there is none, move it to `decide` and ask whether to hand it off again |
   | `verify` (an older lane) | If `note` starts with "To check:", move it to `decide` and set `options` to "Pass" and "Fix it" in the card language. Otherwise (verification passed, decision applied, "nothing to decide") move it to `done` |
   | A "To check" card, but the output file in `note` or `sources` does not exist | Write that in `note` and report it |
   | `doing`, `decidedAt` is set, `decisionQueuedAt` is empty, and no request for that card is in inbox `new/` | Pass the verbatim decision to the owning session and write `decisionQueuedAt`. Passing on the user's decision is not new work |
   | `decide`, but the card itself lacks what the user needs to decide (only a question, link or path) | Add it as in "Material on the card" in `board.md`, from the output files or the owning session |
   | `route.wait` but not in `decide` | Rewrite `route` without `wait`, and if there is still something to ask, move it to `decide` |
   | `after` points to a card that does not exist | Remove that id from `after` |
   | `group` or `owner` is not in `groups` / `owners` of the project document | Fix it to the right value in the list. If you do not know the right value, put "unclassified" at the start of `note` and move it to `decide` to ask |

   Every move to `decide` needs the material in the same write ("Material on the card" in `board.md`). For such cards the subagent also returns the existing `review`, `detail` and `reviewImages` verbatim, or the content missing from the card, and the main session sends it with `lane`.

3. Match the `sessions` documents whose `state` is not `archived` to the `list_sessions` result too (`state`; archived ones are `archived`).
4. `update` the result into `projects/<id>` as `audit: {at: "<ISO time>", text: "N cards · fixed n · decision needed m"}`. The board shows it as "Last audit". In chat, report only the cards you fixed, in a table.
