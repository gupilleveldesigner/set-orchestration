# Routing: model tier and effort per task

These are the rules for deciding which model and effort to hand a sub-session off with. This document stands on its own. When another skill borrows only the routing, it needs to read only this file.

## Means

| When | Tool | Limit |
|---|---|---|
| When starting a session | `model`, `effort` of `start_session` | Take effect only with `context: "fresh"`. `model` accepts only the same family as the main session or a cheaper one; `effort` accepts only the main session's level or lower |
| After starting | `set_session_model`, `set_session_effort` | Apply from the next turn. If the value is more expensive than the main session, the app asks the user, even when the tool is in the permission allow list; so use them only at or below the main session |
| When running a subagent | `model`, `effort` of `Agent` | `model` takes a family name (`"opus"`) and may be above the main session; the app does not ask. `agent()` in `Workflow` takes the same two. These are the only ways to run above the main session ("Starting above the main session") |

`context: "fork"` uses the main session's model and effort as-is. So start work to be lowered as fresh, and write the brief so the work can be done from the brief alone.

## Tiers

Model ids are not written here. The models available differ by plan and app version.

Stored tier values are `top`, `mid`, `low`; older boards may have stored `상`, `중`, `하`, which mean the same.

- **top**: The model the main session had when the mode was turned on, or `opus` if that model is a cheaper family and Opus is available. Lowering the main session later does not lower top. While the main session is at top, do not specify `model`. While it is below top, name the `model` on every `start_session` except a cloud one, `mid` and `low` included: left out, the session silently runs on the main session's model.
- **mid**: A family one step cheaper than top.
- **low**: The cheapest family you can choose.

Once when turning the mode on, map the tiers to models and write it on the declaration line (for example "top = opus, mid = …, low = …").

- For top, read the main session's model by passing `"self"` to `get_session` when turning the mode on.
- For mid and low, there is no way to check when turning the mode on. Use the model list written in the session environment notice, and write "provisional" on the declaration line.
- After starting the first sub-session at that tier, check the actual value with `get_session`'s `model`. If it differs from the specified model (for example the app ignored it and it came up as top), fix the mapping and write the actual value in the status table.
- If there is no model that fits mid or low, start that tier as top.

## Common table

| Action | Tier | effort |
|---|---|---|
| Collecting or listing files, format conversion, extracting fixed items | low | low |
| Touch-ups with fixed values (a fix where the value to change and its location are all written in the brief). Reread the structure of the target to be edited at that time, then edit | low | low |
| Implementation with a settled spec, document drafts. Verification follows | mid | medium |
| Research that requires picking out what matters, design, debugging, final wording | top | inherit |
| Independent verification | top | inherit |
| Work whose result is not verified separately | top | inherit |

"Inherit" means do not specify `effort`. If no row in the table fits, use top. Erring toward lowering is more expensive because you have to redo the work.

## Precedence

Higher wins.

1. **Card pin**: If the card's `route` in the board has `by: "user"`, use its `tier` and `effort`. In an inbox request it also arrives as a `- Routing pinned: tier …` line.
2. **Project rules**: The board's `projects/<id>.routing` list. Each entry is `{when, tier, effort}`, and `when` is natural language ("cover letter draft writing"). The main session judges whether the work to hand off matches `when`. If several lines match, use the more specific one.
3. **Rules passed by the calling skill**: If another skill called this skill and passed rules in the same format, use them.
4. **Common table**.

- Even if a project rule conflicts with the common table's "independent verification is top", follow the project rule. Write "lowered by project rule" on that session's row in the status table.
- At any step, if the result needs a model or effort above the main session, start it as in "Starting above the main session".

## Starting above the main session

`start_session` ignores a `model` or `effort` above the main session. That limit is on sessions, not on the work. When the tier needs a higher one, do not ask the user, say that it cannot be done, or advise raising the main session's model. Hand the work to an `Agent` subagent: `subagent_type: "general-purpose"`, `model` = the tier's family name, `effort` if the tier sets one, `isolation: "worktree"` if it changes files in a git repository ("Delegating new work" in `SKILL.md`), and the brief as `prompt`. It runs on that model from its first turn, and the app shows no window. On the card write `route.via: "agent"`. Send follow-ups to the same subagent with `SendMessage`.

This also holds when the user says "session" ("run an Opus session for this"): what they asked for is the model. Say in one line which model runs the work, and that it runs as a subagent so that no approval window appears. Never start a waiting session and raise it with `set_session_model` or `set_session_effort`: those calls show the window, and the hook in `SKILL.md` blocks them.

**Ultracode or multi-agent work** ("open sub-sessions and work with ultracode"): call `Workflow` from the main session, with the tier's `model` on every `agent()`. An agent that changes files also gets `isolation: "worktree"` and the branch line from "Branches and worktrees", with a different branch name for each agent (`<card id>-a`, `<card id>-b`); merge all of those branches. The `Read first:` line (for verifiers, only the criteria and spec documents) and the checking rules in "Delegating new work" in `SKILL.md` go into the agents' prompts too. Subagents have no `Workflow`. No tool switches ultracode on in another session, and the word in a brief does not either; the user does it there by hand. If they want such sessions, start them with this line in each brief: "In every `Workflow`, set `model` to <the tier's family name> on each `agent()`." Then say in one line which model the sessions run on and which model their agents run on.

The permission for the most expensive family ("Top tier needs permission") applies here too. Work the user has not ordered, such as a follow-up you thought of, is still only proposed: a board card (without a board, one line in chat), and the `Agent` after their yes. Verifying or escalating ordered work is not a proposal.

**A place the user named where an `Agent` cannot run**: for the cloud, call `start_session` with `target: "cloud"` and no `model` or `effort`, which do not apply there. For an SSH host, use the main session's own model. Say in one line that the tier's model could not be set there.

## Branches and worktrees
In a git repository, every sub-session that changes files gets its own branch and worktree ("Delegating new work" in `SKILL.md`).

- **`start_session`**: `use_worktree: true`, `branch_name`, and `source_branch` = the branch the project folder is on (`Read` `.git/HEAD` there or in the closest folder above that has `.git`; if `.git` is a file, the `HEAD` in the folder it names). Left out, the app shares the folder or starts from another branch.
- **`Agent`**: `isolation: "worktree"`, and begin the prompt with "First run `git switch -c <card id> <that branch>`", because its worktree starts from the remote's default branch.
- **Brief**: write file paths relative to the repository root, where to get the ignored files the work needs (dependencies, `.env`), and "Work and commit only on this branch. Do not touch the project folder's checkout, merge, or push. Before editing, run at the root of your worktree, for each file this task needs, `git cat-file --filters <branch the project folder is on>:./<path> | diff -q --strip-trailing-cr - <repository root>/<path>`. If it prints 'differ', the project folder has uncommitted changes to that file: stop and report it." (You cannot run git to see that yourself, and an isolated `Agent` cannot run git in the project folder.)
- **Uncommitted changes**: a worktree holds only what is committed. If the task builds on uncommitted changes in the project folder, first have the sub-session that made them commit them there by `SendMessage`, or a new one with `Shared folder: commit`, naming each file. Changes that no sub-session made are the user's: ask on a card first.
- **Check**: until the merge, the result exists only in the worktree. Read and verify it there, and give verifiers, and the user on a "To check" card, paths in that worktree. After the merge, paths point to the project folder.
- **Merge**: once the check passes, tell the session that wrote the branch, by `SendMessage` (also when its context has grown long: core rule 3 is about new work, and this is one short message), to merge it in the project folder (`git -C <project folder>`) into the branch it was cut from and to rerun the checks there; say that this lifts the brief's ban on merging for this one merge. If an `Agent` wrote the branch or its session cannot be reopened (`unarchive_session`), a new sub-session with `Shared folder: merge` does it. One branch at a time. If git refuses because of uncommitted changes, or the folder is no longer on that branch, it stops and reports; on a conflict it runs `git merge --abort` first. It never stashes, resets, switches branches, or forces. A branch reported by a session opened from the board is merged by a new sub-session with `Shared folder: merge`, because its brief lets only the user order a merge there. Turning the mode on covers this local merge unless the project's constraints say otherwise; push still needs approval. Exception: work that ends in a PR is never merged locally (`references/remote.md`); its merged PR counts as the merge.
- **Conflict**: the session that wrote the branch merges the base branch into its own, fixes it, and is checked again.
- **Follow-ups** continue on the same branch; if it was already merged, or the base branch has since got commits this work needs (such as changes just committed there), first run `git merge <base branch>` in the worktree. A new session or `Agent` on a card that already had a branch uses a new name (`<card id>-2`) and, if the old branch is unmerged, starts from it (`source_branch`, or the last argument of `git switch -c`); then merge only the newest branch, into the original base. Archive only after the merge, because archiving deletes the worktree with its ignored files (results, logs). Copy out what is still needed first. An isolated `Agent` that stopped without changing anything has lost its worktree, but its branch name is taken: do not message it; start a new one on `<card id>-2`.

## Top tier needs permission

This section applies when the top tier is the most expensive family (currently Fable). If top is a cheaper model, the top tier also proceeds without asking. However, handing new work to a Fable session that is already running follows this section regardless of the main session's model.

If the most expensive model is used for trivial work or work the main session continues by itself, tokens go out heavily. So a top-tier session is started only when the user explicitly said to proceed with that work. The same applies when handing new work to a top-tier session that is already running.

Only three things count as explicit.

- The user directly ordered that work in chat this turn.
- The card has tier top pinned (`route.by: "user"`, or `- Routing pinned: tier top` in an inbox request).
- The user answered a question by saying to proceed at top (including the board's "Proceed at top" button).

The board's "hand it to the main session" alone is not explicit. That button means the main session picks the tier.

Without explicit permission:

- Do not start a session and do not hand off new work. Independent verification and escalation that the main session adds on its own are included here. Relaying the user's answer or correction as-is is not new work.
- Ask once. The options are "Proceed at top / Lower to mid and proceed / Hold". If the board is connected, ask with a card as in item 4 of "Inbox handling" in `board.md`.
- Permission applies only to the one piece of work asked about. Do not carry it over to the next card or to another top-tier session on the same card.

Mid and low proceed without asking.

## Escalation

If a lowered session fails verification once, do not have it redo the work at the same tier. Raise it to top in the order below, and send it the failures as the check reported them. Ask first only if the section above applies. Outside a review loop, if work at top fails the same criterion twice, stop and ask the user (with a board, on a `decide` card).

1. Raise the same session to top (the top model and the main session's effort) with `set_session_model` and `set_session_effort`. The context remains, but the new model has no cache of it and reads all of it at the full price once. So do this only while its context is short; if it has grown long, or top is above the main session, skip this step.
2. If you skipped step 1, `set_session_model` is missing or refused, or the work ran as a subagent, run it anew at the top tier, with the handoff file in its `Read first:` line and the reason it failed in the brief.

## Usage

- When turning the mode on, and before starting 3 or more sessions at the same time, check the limits with `get_usage`.
- If the 5-hour limit or the weekly limit is 80% or more, do not start them at the same time; run them one after another. Tell the user in one line.
- Do not lower the tier because of usage. The work that can be lowered is already lowered in the table.
- If `get_usage` cannot be read (API key, gateway, and so on), skip this section.

## Logging

- In the status table's "Model" and "effort" columns, write the tier and the actual value, and if lowered, leave a one-line reason.
- If the board is connected, write right after starting the session.
  - Card: `route: {tier, effort, why, by: "auto"}`. If the card has a `by: "user"` pin, do not overwrite it.
  - Session doc `sessions/<id>`: `model`, `effort`.
- When you escalate, append to the card's `route.why` something like "1 verification failure → raised to top". Later, comparing `route` and `verify_result` side by side shows which actions can be lowered.
