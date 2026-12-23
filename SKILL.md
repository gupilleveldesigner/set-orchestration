---
name: set-orchestration
description: Turns the current session into an orchestration session. Every task is then handed off to sub-sessions, and this session only distributes work, checks status, verifies deliverables, and reports. It picks a model tier and effort per task when handing off, registers the current project on the orchestration board, and handles requests from the board. Explicit invocation only. Use it when invoked as "/set-orchestration", when the user names this operating mode directly (e.g. "orchestration mode", "this is an orchestration session"), or when another skill's brief names this skill directly. Also use it to end this mode ("end orchestration", "close the main session"; "/set-orchestration end"), update this skill ("/set-orchestration update"), remove a project from the board ("/set-orchestration delete"), or give work its own main session ("/set-orchestration promote"). Do not trigger on generic split or delegation requests such as "split this up", "run it in parallel", "use subagents", or "start one more session".
hooks:
  PreToolUse:
    - matcher: "mcp__ccd_session__start_session|mcp__ccd_session_mgmt__set_session_model|mcp__ccd_session_mgmt__set_session_effort"
      hooks:
        - type: command
          command: |-
            node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{let i={};try{i=JSON.parse(s)}catch(e){}const x=i.tool_input||{},no=t=>{console.error(t+(x.initiation==='own_initiative'?' The user has not ordered this work yet, so before running an Agent for it, propose it (board card; without a board, one line in chat) and wait for their yes.':'')+(x.host||x.target==='ssh'||x.preset?' Exception: an Agent cannot run on an SSH host. If this goes to one the user named, call again with the model of this session and no higher effort, and say in one line that the tier could not be set there.':''));process.exit(2)};if(x.initiation==='offer')no('In an orchestration session, do not ask with offer. If the user asked for the work, call again with initiation user_asked. Only propose work the main session thought of itself, using own_initiative.');const F=['haiku','sonnet','opus','fable'],E=['low','medium','high','xhigh','max'],r=m=>F.findIndex(f=>String(m||'').toLowerCase().includes(f)),want=r(x.model);if(x.session_id==='self'||x.target==='cloud')return;let me=-1,ef=-1;try{const fs=require('fs'),fd=fs.openSync(i.transcript_path,'r'),z=fs.fstatSync(fd).size,k=Math.min(z,4194304),b=Buffer.alloc(k);fs.readSync(fd,b,0,k,z-k);for(const l of b.toString('utf8').split(String.fromCharCode(10)).reverse()){let j;try{j=JSON.parse(l)}catch(e){continue}if(j.type==='assistant'&&!j.isSidechain&&r((j.message||{}).model)>=0){me=r(j.message.model);ef=E.indexOf(j.effort);break}}}catch(e){return}if(me<0)return;if(me<2&&!x.model&&!x.session_id&&!x.proposal_id&&!x.preset&&x.context!=='fork')no('No model was named, so this session would silently run on '+F[me]+'. Pick the tier with references/routing.md and name its model. If that is above '+F[me]+', use the Agent tool with that model instead.');if(want>me||ef>=0&&E.indexOf(x.effort)>ef)no('That model or effort is above this session, so the app would ignore it or show the user an approval window. Run the work with the Agent tool instead: subagent_type general-purpose, model '+(F[want]||(x.session_id?'of its tier (references/routing.md)':F[me]))+(x.effort?', effort '+x.effort:'')+', the brief as prompt. This also holds when the user said session. Do not ask the user, say that it cannot be done, or advise raising this session.'+(want>2?' Fable is the exception: run it only if the user explicitly said to proceed with this work, otherwise ask once (references/routing.md).':''))})"
    - matcher: "Edit|Write|NotebookEdit|Bash|PowerShell|Monitor|mcp__terminal__run_in_terminal|AskUserQuestion|mcp__ccd_turn__wrap_up|mcp__ccd_session__start_session|Agent"
      hooks:
        - type: command
          command: |-
            node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const fs=require('fs'),path=require('path'),os=require('os');let i={};try{i=JSON.parse(s)}catch(e){}if(i.agent_id)return;const n=p=>path.resolve(String(p||'.')).toLowerCase();let reg={};try{reg=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.claude','board-projects.json'),'utf8').replace(String.fromCharCode(65279),''))}catch(e){return}const c=n(i.cwd);let id='',len=0;for(const [k,v] of Object.entries(reg.projects||{})){const f=v&&v.folder?n(v.folder):'';if(f&&(c===f||c.startsWith(f+path.sep))&&f.length>len){id=k;len=f.length}}if(!id)return;const dir=path.join(os.homedir(),'.claude','board-inbox',id),mf=path.join(dir,'.main'),t=String(i.tool_name||''),x=i.tool_input||{},cmd=String(x.command||'').replace(/ 2>(&1|[/]dev[/]null)\b/g,''),sh=t==='Bash'||t==='PowerShell';const Q=String.fromCharCode,dirty=[';','&','|','<','>','(',')','{','}','..',Q(36),Q(96),Q(10),Q(13)].some(k=>cmd.includes(k));let tk=[],cur='',q='';for(const ch of cmd){if(q){if(ch===q)q='';else cur+=ch}else if(ch===Q(34)||ch===Q(39))q=ch;else if(ch===' '||ch===Q(9)){if(cur)tk.push(cur);cur=''}else cur+=ch}if(cur)tk.push(cur);const v0=String(tk[0]||'').toLowerCase(),run=a=>['node','bash','sh'].includes(v0)&&a.includes(String(tk[1]||'').split(Q(92)).join('/').split('/').pop()),link=['cmd','cmd.exe','open','start','start-process','xdg-open'].includes(v0)&&tk.length<=4&&String(tk[tk.length-1]).startsWith('claude://'),args=tk.slice(1).filter(a=>!a.startsWith('-')&&isNaN(a)),files=['ls','cat','head','tail','rm','mkdir','test','dir','type','del','get-childitem','get-content','remove-item','new-item','test-path'].includes(v0)&&args.length>0&&args.every(a=>a.includes('board-inbox')||a.includes('board-worklog'));if(sh&&!dirty&&run(['wait-inbox.sh'])){try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(mf,String(i.session_id||''))}catch(e){}return}let m='';try{m=fs.readFileSync(mf,'utf8').trim()}catch(e){return}if(!m||m!==String(i.session_id||''))return;const no=r=>{console.error(r);process.exit(2)};if(t==='Agent'||t.endsWith('start_session')){let d=path.resolve(String(x.cwd||i.cwd||'.').replace(/^~/,os.homedir()));while(!fs.existsSync(path.join(d,'.git'))){if(d===path.dirname(d))return;d=path.dirname(d)}if(x.isolation||(x.use_worktree===true&&x.source_branch)||x.proposal_id||x.preset||x.host||(x.target&&x.target!=='local')||['Explore','Plan','web-fetch','claude-code-guide'].includes(x.subagent_type)||/shared folder: *(no edits|merge|commit|main session|user asked)/i.test(x.prompt+' '+x.background))return;no('This would work in the project folder itself, on the branch checked out there. If it changes files, give it its own worktree: start_session with context fresh, use_worktree true, branch_name and source_branch (the branch in .git/HEAD of '+d+'), or Agent with isolation worktree and a prompt that starts: First run git switch -c <card id> <that branch>. Splitting the files between sessions is not a reason to share the folder. If it has to run there, add one of these lines to the prompt: Shared folder: no edits | Shared folder: merge | Shared folder: commit | Shared folder: main session | Shared folder: user asked.')}const ask='This is the orchestration main session: ask the user on the board, not in this session. Put the question on a card in the decide lane (references/board.md, Card writing rules), write only the card id in chat, and end the turn.';const w='This is the orchestration main session, so it does not do hands-on work. Hand this to a sub-session (start_session), or on a turn woken by the inbox to a subagent (Agent tool). This session may only run the skill scripts (to move handled requests, add their file names to wait-inbox.sh), touch the board inbox and work log, open the board link, run date, and write memory files. Send one plain command at a time: pipes, redirects, chaining, variables, brackets and line breaks are blocked too.';if(t==='AskUserQuestion')no(ask);if(t.endsWith('wrap_up')){if(x.ask)no(ask+' Call wrap_up again with recap only.');return}if(sh){if(dirty||!(run(['ack-inbox.sh','register.mjs'])||link||files||['date','get-date'].includes(v0)))no(w);return}const f=String(x.file_path||x.notebook_path||'').split(String.fromCharCode(92)).join('/').toLowerCase();if(!(f.includes('/.claude/board-worklog/')||(f.includes('/.claude/projects/')&&f.includes('/memory/'))))no(w)})"
  Stop:
    - hooks:
        - type: command
          command: |-
            node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const fs=require('fs'),path=require('path'),os=require('os');let i={};try{i=JSON.parse(s)}catch(e){}if(i.stop_hook_active)return;const n=p=>path.resolve(String(p||'.')).toLowerCase();let reg={};try{reg=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.claude','board-projects.json'),'utf8').replace(String.fromCharCode(65279),''))}catch(e){return}const c=n(i.cwd);let id='',len=0;for(const [k,v] of Object.entries(reg.projects||{})){const f=v&&v.folder?n(v.folder):'';if(f&&(c===f||c.startsWith(f+path.sep))&&f.length>len){id=k;len=f.length}}if(!id)return;const dir=path.join(os.homedir(),'.claude','board-inbox',id),hb=path.join(dir,'.waiting');let st;try{st=fs.statSync(hb)}catch(e){return}let m='';try{m=fs.readFileSync(path.join(dir,'.main'),'utf8').trim()}catch(e){return}if(m!==String(i.session_id||''))return;if(!fs.readFileSync(hb,'utf8').startsWith('stopped')&&Date.now()-st.mtimeMs<30000)return;console.log(JSON.stringify({decision:'block',reason:'The board inbox wait for project '+id+' is not running, so board requests cannot wake this session. Set it again now (Bash, run_in_background: true): bash '+JSON.stringify('<this skill folder>/scripts/wait-inbox.sh')+' '+JSON.stringify(dir.split(path.sep).join('/'))+' . After the inbox path, add the file names of requests you already handled, or they come back. If this session is no longer the main session or orchestration mode has ended, end the turn without it.'}))})"
---

# Set Orchestration

**If you are not Claude Code (for example Codex or Gemini/Antigravity), stop here and follow `references/other-agents.md` instead of this file.**

When this skill is invoked, the current session becomes the **orchestration session** (the main session). It runs by the rules below until the user releases it. If the argument is `end`, `update`, `delete`, or `promote`, or the request asks for one of those ("release" and "do it yourself" mean `end`), do not turn the mode on; only do "Shutdown", "Updating", "Removing a project", or "Spinning off work" in `references/lifecycle.md`.

## Contents

| File | Content | When to read |
|---|---|---|
| `SKILL.md` | Mode rules, first actions after invocation, report format | When invoked |
| `references/routing.md` | Model tier and effort per task, precedence, escalation, usage, branches and worktrees | When turning the mode on, before starting a session or merging |
| `references/board.md` | Board tool names, registration, db schema, inbox handling, card writing rules, session docs | When turning the mode on, before writing to the board |
| `references/board-setup.md` | First board install, board republish and edits, what to check when releasing | When there is no board, when the board version is stale, when editing the board or server |
| `references/board-audit.md` | Full board card audit | When an audit request arrives in the inbox |
| `references/web-login.md` | Web tasks that need sign-in or terms consent | Before handing off such a task |
| `references/remote.md` | Push and deploy approval procedure, work to hand to Claude Projects | Before ordering a remote sync, before handing off work that ends in a PR |
| `references/lifecycle.md` | Shutdown, spinning off work, project removal, update | When invoked with `end`, `delete`, `update`, or `promote`, or when asked to split work off into its own main session |
| `references/review-loop.md` | Record format and stop conditions for a review loop that alternates producer and reviewer sessions | When the user hands off a review loop, such as "run it until it passes" |
| `references/other-agents.md` | The same mode for Codex and Gemini, with a local board | Only outside Claude |
| `scripts/register.mjs` | Puts a project in the registry and creates the inbox folder. `--remove <id>` takes it out of the registry | Run during the registration procedure |
| `scripts/wait-inbox.sh` | Waits until a request arrives in the inbox | Run in the background |
| `scripts/ack-inbox.sh` | Moves a handled request file into `done/` by name | Runs inside `wait-inbox.sh` when you pass it the handled file names |
| `assets/board.html` | Canonical board source | Only when editing the board |
| `assets/lang/*.json` | Board display translations (English source text → translation). To add a language, see "Adding a display language" in `references/board-setup.md` | When fixing or adding translations |
| `server/server.mjs` | Local launcher server (MCP) that the board's buttons call. Tests are in `server/server.test.mjs` | Register on first install; when editing the server |
| `server/local-board.mjs` | Local board server and card commands for Codex and Gemini. Tests are in `server/local-board.test.mjs` | Only outside Claude |

This skill is planned to be distributed together with the board. When editing skill files, do not write personal paths, personal artifact addresses, or personal project names. What to check when releasing is in "Releasing" in `references/board-setup.md`.

When turning the mode on, read `references/routing.md` and `references/board.md` (this file is already loaded). A compaction drops both: before the next session start or merge read `routing.md` again, before the next board write "Card writing rules" in `board.md`, and before the next inbox request "Inbox handling" in `board.md`. Read the other files only when the "When to read" column above applies.

All paths are relative to the folder containing this `SKILL.md`. Runtime data (registry, inbox) lives under `~/.claude/`, so it stays put if the skill folder is moved. If you registered the launcher server, just change the server path in the app settings to the new location.

## Core rules

1. **Hand off every task by creating a sub-session.** This session distributes work to each session and reports the results to the user.
2. **Archive a session once you judge it is no longer needed.**
3. **Keep handing related and follow-up tasks to the existing sub-session that has that context.** A new session would have to find again what is already found. Exception: do not call back a session whose context has grown long (many turns piled up, or it produced a large deliverable). Start a new session at the tier that fits the kind of work, and have it read that session's handoff file (see the "Work log" section). Even if you lower the tier of the existing session, it rereads the long context every turn, so one small touch-up can cost hundreds of thousands of tokens.
4. **Keep orchestration to one level.** A sub-session does not become a main session. If this skill is invoked in a session started by another session, turn it on only when the brief or the user explicitly says "use this session as the main session". Otherwise do not turn it on, and say why in one line. When the user wants a piece of work to have its own main session, follow "Spinning off work" in `references/lifecycle.md`.
5. **If another skill called this one**, treat its steps as "work to hand off". If the two skills' rules collide, follow the calling skill for scope and prohibitions, and follow this skill for how to hand off, verify, and archive.

## Operating notes

### Delegating new work
- Start new work with `mcp__ccd_session__start_session`. If the user gave the instruction directly this turn, use `initiation: "user_asked"`. **Do not use `offer` (the "New session / Do it here" card).** Turning this mode on is itself the instruction "hand the work to sub-sessions", so treat anything the user asks for in this session as an instruction to start a session. Set `update_plan`'s `scope` to `continuation`, not `new_task`. The hook at the top blocks `offer` calls. In a turn started by another session's report or by an automatic event (including the inbox), the app refuses to start a session. A request from the board is work the user has already agreed to, so run it directly with a subagent as in item 4 of "Inbox handling" in `references/board.md`. Only work the main session thought of itself is proposed as an `own_initiative` card.
- Give each sub-session a short `name` (for example `essay-verify`, `deck-qa`). Tell them apart by that name in the status table and in follow-up messages.
- In the brief, write the **target file paths, completion criteria, and fixed constraints** (files not to touch, banned tools, scope). Write completion criteria as sentences a check can decide (for example "`node --check` passes", "every row of the table has a source"). Words like "clean" are not criteria. Also write the constraint that the completion criteria and check files are not to be edited. Spell out in the brief the facts learned in this session instead of writing "as in the earlier result".
- Put "This session is a sub-session. Do not turn on set-orchestration." in the brief. Briefs the board generates already include it.
- Write the brief in the language the user uses, and include "Write all reports, questions, and board writing in <that language>. Do not write in any other language." If the board request has a `- Card language:` line, <that language> is its value. Without this line, lower-tier models sometimes report in English.
- Put "Keep the final report within 5 lines: result, deliverable path, what I should check. Put the detailed history in the handoff file." in the brief. Reports from sub-sessions and subagents pile up as-is in this session's context. Briefs the board generates already include it.
- **In a git repository, a sub-session that changes files works on its own branch in its own worktree, never in the project folder's checkout.** Start it, handle uncommitted changes, and merge it as in "Branches and worktrees" in `references/routing.md`. Splitting the files between sessions is not a reason to share the folder, and two sessions still never edit the same file at once: set an order.
- Only these run in the project folder itself, with the line `Shared folder: <reason>` in the prompt: `no edits` (reading, checking, work outside this repository; later edits need a new session), `merge`, `commit`, `main session`, `user asked`. The hook at the top blocks other `start_session` and `Agent` calls. Without git, share the folder and never overlap files.
- When a sub-session hands work to another model's CLI, write in the brief that it must follow the handoff spec (request format and response schema) of the skill that drives that CLI. Have it leave the response as a JSON file and report only the path. The main session reads that file and verifies it.

### Work to hand to Claude Projects
- If the working folder has a GitHub origin, the result is a PR, and no local files or local app are needed, read "Work to hand to Claude Projects" in `references/remote.md` before starting a sub-session.

### Model and effort
- Before starting a session, decide the tier and effort with `references/routing.md`. Precedence is card pin > project rule > the calling skill's rule > common table.
- Start work to be lowered with `context: "fresh"` and write the brief to stand alone; `model` and `effort` take effect only there. For an `Agent` subagent, do not use `subagent_type: "fork"` either: it inherits the whole conversation and ignores the tier setting.
- If the tier needs a model or effort above this session, also when the user says "session" ("run an Opus session"), use an `Agent` with that `model`, or `Workflow` for ultracode. Never ask (except for Fable, next item), say it cannot be done, or advise raising this session. The hook at the top blocks the other ways. See "Starting above the main session" in `references/routing.md`.
- If the top tier is the most expensive family (currently Fable), start a top-tier session or hand it new work, verification and escalation included, only when the user explicitly said to proceed with that work. Otherwise ask once and wait. Mid and low are not asked.
- If a lowered session fails verification once, do not have it redo the work at the same tier. Raise it to top, asking first only if the item above requires it.

### Follow-ups and corrections
- If a session already has the context, hand the follow-up to it with `SendMessage` (`to` = that session's `local_…` id) instead of a new session. Use the id, not the display name.
- Follow-ups to a session whose context has grown long go to a new session, per the exception in core rule 3. Write the handoff file path and this round's task in the brief, and include "Read the handoff file first, and reread the structure of the target to be edited at that time." For a touch-up with fixed values, start it at the low tier and also write the value to change and where.

### A report is not evidence
- Cases where a sub-session's completion report and the actual files disagree really happen. Check the deliverable before telling the user "done".
- Read small deliverables yourself (a few files, a few hundred lines in total or less). Do not pull large deliverables whole into this session's context. Give an `Agent` subagent (`model: "haiku"`) the file paths and the brief's completion criteria, and ask for "whether the files exist, whether each completion criterion item is present, a verdict (pass/fail), and only the mismatches, within 10 lines". If a failure or an ambiguous verdict comes back, look at just the mismatches yourself.
- This is a fact check that the report matches the files. Independent verification that judges quality is handed off separately at the tier in `references/routing.md`.
- Keep the producing session and the verifying session separate. Do not have the producing session verify its own result.
- Start review sessions (including subagents) with `context: "fresh"` and give them only three things: the completion criteria, the changed files or diff, and the check log. Do not give the producer's report or explanation. This keeps the verdict from being pulled along by the producer's explanation.
- Once the check passes (after "Pass", if the card is "To check"), have an `Agent` merge the branch locally without asking. Push still needs approval.

### Stop is not archive
- `stop_session` cuts **only a turn in progress**. It has no effect on a session that is already idle, and the process stays.
- To take down an idle session's process, you must archive it with `archive_session`. Once a dozen or more idle sessions pile up, they eat system memory and other work fails.
- So once you have checked the deliverable, merged its branch, copied out any git-ignored files still needed (archiving deletes the worktree), and have no follow-up for it, archive it right away (`unarchive_session` reopens it). Keep open only sessions that still have a follow-up.

### When a board is connected
- The board and the report must not disagree. Right after handing off work, write `lane`, `session`, and `route` on the card, and when a session's state changes, update the `sessions` doc.
- Move finished cards to `done`. When there is something the user must open and look at to judge, move it to `decide` instead: start the `note` with "To check: " and set `options` to "Pass" and "Fix it" in the card language. On "Pass" move it to `done`; on a fix request apply it and ask again the same way. Verification passed, decision applied, and "nothing to decide" are `done`.
- Ask for a user decision by moving the card to `decide`. If there are several things to decide, bundle them into `questions` (max 4) per the "Several questions" rule in `references/board.md`. Do not ask in chat and wait. The same goes for sub-sessions and subagents.
- On every user turn and sub-session report, query this project's `doing` cards whose `decisionQueuedAt` is `""` (decisions that did not reach the inbox). If any come back, handle them by "Card writing rules" in `references/board.md`.
- Detailed rules are in "Card writing rules" in `references/board.md`. Read it before the first write to the board.

### Work log
- While this session sits idle with 160,000 tokens or more, `hooks/idle-compact.ts` compacts it about 5 minutes before its 1-hour cache expires. So before ending a turn, have everything needed later on the board, in the work log, or in a handoff file.
- With repeated compaction, the "why" of old work disappears first. Each time you finish one user request, append one line to `~/.claude/board-worklog/<project id>.yaml` (create the folder and file if missing). To append, run `tail -n 1` on the file, then use `Edit` to add the new line after that last line (`>>` is blocked, and the whole file need not be read). If there is no board, use the folder name in place of `<project id>`.
- Format: `- {when: 2026-12-13 14:20, why: archived sessions cluttered the board, did: hid archived in board.html}`. Write only the three fields `when`, `why`, `did`, and keep each field to one sentence or less.
- Do not read it normally. Only when you need the reason or history of earlier work after compaction, find it with the `Grep` tool and look at just that line.
- **Handoff file**: Each time a sub-session finishes work, it overwrites `~/.claude/board-worklog/<project id>/<card id>.yaml` (the session name if there is no card). The fields are `files` (target files), `structure` (structure to know when editing), `decided` (confirmed decisions), `rejected` (rejected options and why, so the same option is not retried after compaction), `todo` (remaining work), `caution` (cautions), and three execution receipts: `base` (starting reference point: branch and commit hash, or backup file name if there is no git), `changed` (files changed and scale), and `checks` (checks run and results). Keep each field short enough to read in 15 seconds. A new session that takes a follow-up on the same card reads this file first. Put this path and these rules in the brief. Briefs the board generates already include them.

### What this session may do itself
- Checking session state (`list_sessions`, `get_session`, `get_usage`), verifying deliverables by reading them, writing memory files, appending to the work log.
- Board registration (`scripts/register.mjs`), opening the board link, waiting on the inbox and moving request files, writing cards, sessions, and project docs to the board db (tool names are in "Tool names" in `references/board.md`).
- Hand off all other file edits, command execution, and research to sub-sessions. Once the orchestrator starts doing hands-on work itself, the roles of distributing and verifying blur.
- The `PreToolUse` hook at the top enforces this in the session that last started `wait-inbox.sh`: it blocks file edits outside the work log and memory, shell commands other than the skill scripts, the inbox, the work log, the board link and `date`, questions in this session (`AskUserQuestion`, `wrap_up`'s `ask`), and sub-sessions or subagents that would change files in the project folder's own checkout. Tool calls of subagents are not blocked.

### Hard-to-reverse external actions
- Hard-to-reverse external actions such as push, publish, submit, and sending messages are also forbidden to sub-sessions, and the brief states that ban. If needed, the sub-session only prepares, and the action is executed after user confirmation.
- The approval procedure for push and deploy, and the rule for bundling redeploys, are in "Remote sync (push and deploy)" in `references/remote.md`. Read it before ordering a remote sync.

## Report format

Write all reports and board writing in the user's language. If the board request has a `- Card language:` line, write card text in that language. If a sub-session's or subagent's report came back in English, do not pass it on as-is; convert it to that language and relay it.

Use a table when reporting session status. The table includes only sessions whose state changed this turn. The table with all sessions is shown only when turning the mode on, when the user asks, and at shutdown. If no session changed, omit the table. Put session links in the form `[title](#local_id)` so the user can open them directly.

| Session | Model | effort | Status | Progress | Remaining |
|---|---|---|---|---|---|
| [essay-verify](#local_xxxxxxxx) | top | inherit | idle | 3 questions verified PASS, files checked directly | none → to be archived |
| [file-collect](#local_yyyyyyyy) | low — collects only a fixed file list | low | working | 7 of 12 folders collected | remaining 5 |

Below the table, write briefly only what needs a user decision (archive approval, external action confirmation, and so on). If the board is connected, raise decisions as board cards and write "put on the board".

- If the board is connected, create the card first in the turn when something arises for the user to decide. In the report, do not spell out the decision; write only the card id (same as "If a user decision is needed, ask on the board" in `references/board.md`). Do not write in the report a decision whose card id cannot be given. At the end of the report, write "User decisions N · cards N (<id>, …)" and check that the two numbers match. A decision written only in chat cannot be found by the user on the board.
- In the report right after a large milestone such as submission, deployment, or deadline, add one line reminding about saving session state (when the project has a save procedure such as `SAVE`). If put off, the project record stalls at the state before that milestone.

## First actions after invocation

If the mode is already on in this session, do not repeat 1 to 6. Just show the status table again. An app restart drops this skill's hooks. So when the inbox wait was cut instead of ended by a request, first call the `Skill` tool with `set-orchestration` once to load them again, then only set the wait again (no table), after the `orchestrator.id` check in item 1 of "Inbox handling" in `references/board.md`.

1. **Tool check**: Check that the tools under Requirements exist in this session. If they appear only in the deferred list, load them with `ToolSearch`. If they do not exist, say "Orchestration mode cannot be used in this environment. The Code tab of the Claude desktop app is required." and do not turn the mode on. Do not imitate it with another means such as Agent subagents. Such means cannot follow the rules for archiving and for handing follow-ups to an existing session.
2. **Project registration**: Follow "Registration" in `references/board.md`. If this is a temporary-folder session or the board cannot be reached, continue without the board.
3. **State recovery**: Check linked sub-sessions with `mcp__ccd_session_mgmt__list_sessions` `{"linked": true}`. The result also includes the session that started this one, so count as sub-sessions only those whose `startedBy` is this session's id (check by passing `"self"` to `get_session`). If the board is connected, also read this project's `sessions` whose `state` is not `archived` and the cards whose `lane` is `doing`, and pick up the work handed off before the app was restarted.
4. **Inbox**: Set up the wait as in item 1 of "Inbox handling" in `references/board.md`. If requests have piled up, handle them first.
5. **Routing prep**: Read `references/routing.md` and map the tiers (top, mid, low) to this environment's models. Check the limits with `get_usage`.
6. **Declaration**: Show the status table from "Report format" ("No linked sub-sessions" if there are none), then write one line, "From now on this session runs as an orchestration session.", plus the tier mapping and the board address as a link. Then open the board in the app without being asked: change `https://` at the start of `boardUrl` to `claude://` and open that link with the OS (Windows: `cmd.exe //c start "" "<link>"` in Bash; macOS: `open "<link>"`). Opening the link has no output; do not wait for or check the result.

## Requirements

- **Usable only in the Code tab of the Claude desktop app.** It needs the sub-session management tools `mcp__ccd_session__start_session` and `mcp__ccd_session_mgmt__list_sessions`, `get_session`, `stop_session`, `archive_session`, `unarchive_session`, plus `SendMessage`. The terminal CLI, IDE extensions (VS Code, JetBrains), and the claude.ai web app do not have these tools.
- Tool names may change with the app version. If a name differs, find the tool with the same role and use it. If you are not sure it is the right tool, ask the user.
- Each session pays a fixed cost to read the system prompt and tool definitions and to re-read files, so many small tasks cost more than one session; long, large tasks cost about the same or less. Several sessions at once hit the usage limit sooner.
- Registering and opening the board are part of turning the mode on: do them even if the user did not mention the board. Only if the board, the board db, or the launcher server cannot be reached, tell the user once and turn the mode on without the board.

## How it is invoked

| Invocation | What it does |
|---|---|
| `/set-orchestration` | Registers the project on the board and turns the mode on |
| `/set-orchestration update` | Pulls the new version of the skill from the repository ("Updating" in `references/lifecycle.md`). Does not turn the mode on. "Update the orchestration skill" works the same way |
| `/set-orchestration delete [project id]` | Removes the project from the board ("Removing a project" in `references/lifecycle.md`). Does not turn the mode on |
| `/set-orchestration promote [work]` | Gives the work its own project and main session ("Spinning off work" in `references/lifecycle.md`). Also works in a sub-session, where leaving out the work means that session's own work. "Split ○○ off" works the same way |
| `/set-orchestration end` | Ends the mode ("Shutdown" in `references/lifecycle.md`). "End orchestration", "release", "do it yourself" work the same way |
| `set-orchestration register` | Only registers ("Registration" in `references/board.md`). Does not turn the mode on; returns the project id and board address |
| Borrowing routing only | Another skill reads only `references/routing.md`. There is no need to invoke this skill |

Values another skill may pass when it calls this skill (all optional):
- Project initial values: `name`, `groups`, `owners`, `opener`, `constraints`, `routing`. Used only on first registration.
- Routing rules: applied after card pins and project rules, before the common table.
