# Remote sync and Claude Projects

Read this before instructing a push or deploy, or before handing off work that ends in a PR from a GitHub repository.

## Remote sync (push and deploy)

Pushes and deploys are hard to reverse. A sub-session only prepares; execution happens after user approval. Before instructing, first check that project's approval structure (approval hooks, permission mode). Once an instruction was given without checking and was reversed within 2 minutes.

1. **Prepare**: once its branch is merged locally ("Branches and worktrees" in `routing.md`), the owner session only reports what would go where from the project folder's branch: branch, hash, and every commit and changed file not yet on the remote. For work that ends in a PR, do not merge locally: the owner session reports its own branch the same way, and after approval pushes that branch and opens the PR.
2. **Bundle**: while user feedback is still open, keep it in the prepared state and do not request approval. If new feedback arrives while waiting for approval, tell the owner session that the pending commit is on hold, and after the fix, request again with a new commit that has passed review again. Write the number of open feedback items in the card `note` as "Open feedback: N", placed below the "Decision request" line from step 3. Once, approval was obtained while feedback was still coming in, and deployment of the same file was prepared three times in one day.
3. **Approval request**: raise the card to `decide`. The first line of `note` reads "Decision request: approve push/deploy of <what> to <where>". In `review` list what goes out (commits, changed files and what changes for users) and the check results, not only a link to the diff. In a project where the user has decided that text in the decision field counts as approval, quote the decision verbatim and pass it to the owner session.
4. **If refused, do not go around**: if any of the owner session, the approval hook, or the permission classifier does not accept the relayed approval, neither the main session nor the owner session looks for another route (attaching the approval marker itself, having another session do it). Write in the card `note` "This approval must be typed directly in the session itself ('Open handling session'), not through the decision field" and the owner session link, then wait.
5. **Check after sync**: the main session does not rely on the owner session's report. It has a low-tier `Agent` subagent (`Shared folder: no edits`) check that the URL opens and that the file hash matches the approved one (the hook in `SKILL.md` blocks those commands here). When both hold, move the card to `done`.

## Work to hand to Claude Projects
- When all of the following hold, before launching a sub-session, recommend `/send-to-project` to the user once. If a board is connected, recommend it with a `decide` card (options: "Hand to Projects", "Proceed with a sub-session").
  - The working folder has a GitHub origin and the deliverable is a PR.
  - No local files or local apps (Unreal Editor, a signed-in Chrome, etc.) are needed.
  - That repository has no approval hooks and no "Remote sync" approval procedure above.
- Reason: a Projects cloud thread keeps running even if this PC sleeps or the app is closed. In exchange, it ignores the repository's `.claude/settings.json` permissions and hooks, and pushes a branch and opens a PR by itself. So do not recommend it for a repository that has an approval procedure (per official docs as of 2026-11-24; it is a public beta and may change).
- The main session only recommends. `/send-to-project` works only in a turn the user typed directly, and Remote Control must be on for this session. If the user declines to hand it over, hand off to a sub-session as usual and do not recommend it again for the same work.
- Work handed over is not counted as a sub-session of this session. If a board is connected, write "Handed to Projects: <project name>" at the start of the card `note`.
