# Board install, edit, and release

Read this only when the board is not on this PC (`boardUrl` is empty in the registration procedure), when republishing the board as a new version, when editing the board or the launcher server, or when releasing the skill. Tool names follow "Tool names" in `board.md`.

Path notation: `<skill>` is the folder that contains this skill's `SKILL.md`, and `~` is the user's home.

## First install (once per PC)

If `boardUrl` comes back empty at step 2 of the registration procedure in `board.md`, this PC has no board yet. Ask the user once, in one question: this publishes a private board page and adds one `board-launcher` entry to the Claude app's config file. If they decline, proceed without a board.

1. **Register the launcher server**: add the entry below to `mcpServers` in the Claude desktop app's config file `claude_desktop_config.json` (Windows: `%APPDATA%\Claude\`, macOS: `~/Library/Application Support/Claude/`). That yes covers this entry; ask again before any other edit of the config file. The app must be fully quit and restarted for the server to start.

   ```json
   "board-launcher": { "command": "node", "args": ["<skill absolute path>/server/server.mjs"] }
   ```

   - Node.js is required. If the app cannot find `node`, put the absolute path of the node executable in `command`.
   - If the skill folder is moved, fix this path too.
2. **Publish the board**: publish `<skill>/assets/board.html` as a new artifact with the publish tool (without `slug` or `url`). With the artifact MCP, pass in `files` both `{as: "index.html", path: "<skill>/assets/board.html"}` and, for every file in `<skill>/assets/lang/`, `{as: "lang/<file name>", path: ...}`. If the lang files are missing, the board shows only in English. Grant permissions exactly as in the declaration below. With the artifact MCP, pass it through `declare_capabilities` after publishing; with the old tool, pass it as `capabilities` when publishing. If an `artifact-capabilities` skill exists, read it before granting.

   ```json
   {"assets":{},"db":{},"mcp":{"servers":[{"server":"host:board-launcher","tools":["open_in_claude_app","post_to_inbox","open_session_in_claude_app"]}]},"user":{}}
   ```

3. **Record the URL**: run `node "<skill>/scripts/register.mjs" "<working folder absolute path>" --board-url <published URL>`.
4. Return to step 3 of the registration procedure in `board.md`. Tell the user to fully quit and reopen the Claude app once so the board's buttons work, then send any message in this session (the restart ends the inbox wait). The first time they open the board after that, it asks once whether to use the launcher server.

The server's link opening (`open`, `xdg-open`) has not been tested on macOS and Linux. On first use, check that the board's "Open now" button works. If it does not, tell the user that only the inbox method will be used.

## Editing the board

1. Edit `<skill>/assets/board.html` and set the `<meta name="board-version">` value to today's date (`YYYY-MM-DD`). If you edit twice on the same day, append `b`, then `c`. This value must go up so that other people's boards also see a new version in the board version check.
2. Read the current version of `boardUrl` (`get_artifact`; `read` for the old tool; check whether a version edited elsewhere exists), then republish `board.html` to that artifact. With the artifact MCP: `publish_files` with `slug`, `base_version`, and in `files` both `{as: "index.html", path: "<skill>/assets/board.html"}` and, for every file in `<skill>/assets/lang/`, `{as: "lang/<file name>", path: ...}`. With the old tool: `{url: <boardUrl>, file_path: "<skill>/assets/board.html"}`. Do not grant permissions again. If you do not, the stored permissions (`assets`, `db`, the 3 `host:board-launcher` tools under `mcp`, `user`) stay as they are. Pass the full declaration again only when you add launcher tools that the board calls. The board asks once to use this server when it opens.
3. If you edited the launcher server (`<skill>/server/server.mjs`), run `node "<skill>/server/server.test.mjs"` and tell the user that Claude must be fully quit and restarted for the change to take effect.

If you give the server `BOARD_DEFAULT_FOLDER`, it also accepts old boards that call without `project`. When editing the server, do not change the behavior of calls that have no `project`.

### Adding a display language

The translations of the board's text are in `<skill>/assets/lang/<language code>.json`. Keys are the board's English source text and values are the translations. `_name` is the name of that language and is also used as a card language.

1. Copy `ko.json` to `<language code>.json` (for example `ja.json`; two or three lowercase letters) and translate only the values. Do not edit the keys. A missing key shows as the English source text.
2. Add `"<language code>": "<language name>"` to `lang/index.json`. The board's language selection list reads this file.
3. Raise the version and republish, following steps 1-2 of "Editing the board" above.

The board loads the file for the saved language; if there is none, for the browser language. If that file is missing, it shows the English source text. Briefs and request text (text the model reads) are in English and are not translated.

### Releasing

- Keep the rule sections of `SKILL.md` first and "First actions" and after last: after a compaction Claude Code brings back only about its first 20,000 characters.
- After editing the hooks in `SKILL.md`, run `node "<skill>/server/skill-hooks.test.mjs"` with the Bash tool (in PowerShell, `bash` can be WSL and the test fails).
- Do not include `*.bak-*` files. They are pre-edit versions and still hold personal paths and URLs.
- Do not write personal paths, personal artifact URLs, or personal project names in skill files. Keep such values where each PC has its own, such as the registry and app settings.
- Not tested (2026-11-24): the whole "First install" on a new PC, and link opening on macOS and Linux.
