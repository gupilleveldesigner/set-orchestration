# 보드 설치·수정·배포

보드가 이 PC에 없을 때(등록 절차에서 `boardUrl`이 빈 값), 보드를 새 판으로 다시 게시할 때, 보드나 런처 서버를 고칠 때, 스킬을 배포할 때만 읽는다. 도구 이름은 `board.md`의 "도구 이름"을 따른다.

경로 표기: `<skill>`은 이 스킬의 `SKILL.md`가 있는 폴더, `~`는 사용자 홈이다.

## 처음 설치 (PC마다 한 번)

`board.md`의 등록 절차 2번에서 `boardUrl`이 빈 값으로 나오면 이 PC에 보드가 아직 없는 것이다. 사용자에게 보드를 만들지 한 번 묻는다. 만들지 않겠다고 하면 보드 없이 진행한다.

1. **런처 서버 등록**: Claude 데스크탑 앱의 설정 파일 `claude_desktop_config.json`(Windows는 `%APPDATA%\Claude\`, macOS는 `~/Library/Application Support/Claude/`)의 `mcpServers`에 아래 항목을 더한다. 설정 파일은 사용자 확인을 받고 고친다. 앱을 완전히 껐다 켜야 서버가 뜬다.

   ```json
   "board-launcher": { "command": "node", "args": ["<skill 절대경로>/server/server.mjs"] }
   ```

   - Node.js가 필요하다. 앱이 `node`를 찾지 못하면 `command`에 node 실행 파일의 절대경로를 적는다.
   - 스킬 폴더를 옮기면 이 경로도 고쳐야 한다.
2. **보드 게시**: 게시 도구로 `<skill>/assets/board.html`을 새 아티팩트로 게시한다(`slug`·`url` 없이). 권한은 아래 선언 그대로 준다. 아티팩트 MCP면 게시한 뒤 `declare_capabilities`로, 옛 도구면 게시할 때 `capabilities`로 함께 넘긴다. 주기 전에 `artifact-capabilities` 스킬이 있으면 읽는다.

   ```json
   {"assets":{},"db":{},"mcp":{"servers":[{"server":"host:board-launcher","tools":["open_in_claude_app","post_to_inbox","open_session_in_claude_app"]}]},"user":{}}
   ```

3. **주소 기록**: `node "<skill>/scripts/register.mjs" "<작업 폴더 절대경로>" --board-url <게시된 주소>`를 실행한다.
4. `board.md`의 등록 절차 3번으로 돌아간다. 사용자가 데스크탑 앱에서 보드를 처음 열면 보드가 런처 서버 사용을 한 번 묻는다고 알린다.

macOS와 Linux에서는 서버의 링크 열기(`open`, `xdg-open`)를 시험하지 않았다. 처음 쓸 때 보드의 "바로 열기"가 되는지 확인하고, 안 되면 우편함 방식만 쓴다고 사용자에게 알린다.

## 보드를 고칠 때

1. `<skill>/assets/board.html`을 고치고 `<meta name="board-version">` 값을 오늘 날짜(`YYYY-MM-DD`)로 올린다. 같은 날 두 번 고치면 뒤에 `b`, `c`를 붙인다. 이 값이 올라가야 다른 사람의 보드도 "보드 판 확인"에서 새 판이 된다.
2. `boardUrl`의 현재 버전을 읽은 뒤(`get_artifact`, 옛 도구는 `read`. 다른 곳에서 고친 버전이 있는지 확인), `board.html`을 그 아티팩트에 다시 게시한다. 아티팩트 MCP면 `publish_files`에 `slug`, `base_version`, `files: [{as: "index.html", path: "<skill>/assets/board.html"}]`, 옛 도구면 `{url: <boardUrl>, file_path: "<skill>/assets/board.html"}`. 권한은 다시 주지 않는다. 주지 않으면 저장된 권한(`assets`, `db`, `mcp`의 `host:board-launcher` 도구 3개, `user`)이 그대로 유지된다. 보드가 부르는 런처 도구를 늘릴 때만 전체 선언을 다시 넘긴다. 보드는 열릴 때 이 서버 사용을 한 번 묻는다.
3. 런처 서버(`<skill>/server/server.mjs`)를 고쳤으면 `node "<skill>/server/server.test.mjs"`를 돌리고, Claude 앱을 완전히 껐다 켜야 반영된다고 사용자에게 알린다.

서버에 `BOARD_DEFAULT_FOLDER`를 주면 `project` 없이 부르는 옛 보드도 받는다. 서버를 고칠 때 `project`가 없는 호출의 동작을 바꾸지 않는다.

### 배포할 때

- `*.bak-*` 파일은 넣지 않는다. 고치기 전 판이라 개인 경로와 주소가 남아 있다.
- 스킬 파일에 개인 경로, 개인 아티팩트 주소, 개인 프로젝트 이름을 적지 않는다. 그런 값은 등록부와 앱 설정처럼 PC마다 따로 있는 곳에 둔다.
- 시험하지 않은 것(2026-11-24): 새 PC에서 "처음 설치" 전체, macOS·Linux의 링크 열기.
