# set-orchestration

[English](README.md) | 한국어

Claude Code 스킬입니다. 지금 쓰고 있는 세션을 **오케스트레이션 세션**으로 바꿉니다. 그 뒤로는 모든 작업을 하위 세션에 맡기고, 이 세션은 일을 나눠 주고, 상태를 확인하고, 결과물을 검증하고, 보고하는 일만 합니다.

- 할 일은 하위 세션을 새로 띄워서 맡깁니다.
- 이어지는 일이나 후속 작업은 맥락을 이미 가진 하위 세션에 다시 맡깁니다.
- 결과물을 확인했고 더 맡길 일이 없는 세션은 보관(archive)해서 메모리를 비웁니다.
- 설계·디버깅·검증은 메인 세션이 더 저렴한 모델이어도 최상위 모델에 맡깁니다(이때는 서브에이전트로 돌려서 앱 승인 창이 뜨지 않습니다). 범위가 좁고 검증하기 쉬운 일은 더 저렴한 모델에 맡기고, 상태 표에 어떤 모델을 썼는지 표시합니다.
- git 저장소에서는 파일을 고치는 하위 세션마다 브랜치와 워크트리를 따로 주고, 검사를 통과하면 로컬에서 병합합니다. push는 여전히 승인을 받습니다.
- 하위 세션이 "완료"라고 보고해도 실제 파일을 읽어 본 뒤에 사용자에게 보고합니다.
- 보드에 연결된 메인 세션이 16만 토큰 이상인 채로 쉬면, 1시간 캐시가 끝나기 약 5분 전에 스스로 압축합니다(`hooks/idle-compact.ts`, Claude Code 2.1.286 이상). 다른 세션은 건드리지 않습니다.

## 터미널의 Claude Code에서 쓰기

내 컴퓨터의 터미널에서 실행한 `claude`에서도 쓸 수 있습니다. Antigravity나 VS Code 안의 터미널도 됩니다. 이때는 하위 세션 대신 서브에이전트에 일을 맡기고, Claude 아티팩트 보드 대신 아래 Codex·Gemini와 같은 로컬 보드를 씁니다.

Claude Code는 `~/.claude/skills`에 있는 스킬만 읽습니다. 목록에 `/set-orchestration`이 없으면 스킬이 `~/.agents/skills`(Codex·Antigravity용 폴더)에만 있을 가능성이 큽니다. 아래 "설치"대로 받은 뒤 `claude`를 다시 시작하세요.

## Codex와 Gemini에서 쓰기

같은 스킬로 Codex나 Gemini(Antigravity 앱이나 CLI `agy`) 세션도 총괄로 쓸 수 있습니다. 그 도구의 서브에이전트에 일을 맡기고, `http://127.0.0.1:17843/`에 뜨는 로컬 보드를 씁니다(Node.js 18 이상, 추가 패키지 없음).

```bash
git clone https://github.com/gupilleveldesigner/set-orchestration.git ~/.agents/skills/set-orchestration
```

Codex에서는 `$set`을 입력해 목록에서 고르고(전체 이름 `$set-orchestration:set-orchestration`), Antigravity에서는 `/set-orchestration`으로 켭니다. 규칙은 `references/other-agents.md`에 있습니다. 로컬 보드는 내 컴퓨터에서만 열리고, Claude 보드와 카드를 따로 가지며, Claude 세션을 여는 버튼은 없습니다. 실수를 막는 Claude 훅도 동작하지 않습니다. 두 도구에서 실제 작업을 처음부터 끝까지 돌려 보는 것과, 보드 요청으로 Codex를 깨우는 것은 아직 시험하지 않았습니다.

## 다른 CLI·다른 LLM에서 쓰기

내 컴퓨터에서 셸 명령을 실행할 수 있는 에이전트 프로그램이면 무엇이든 총괄 세션이 될 수 있습니다. 모델은 로컬 모델을 포함해 무엇이든 됩니다. 그 프로그램에 서브에이전트 도구가 없거나, 그 프로그램에서 못 쓰는 모델을 쓰고 싶으면 다른 명령줄 에이전트를 백그라운드 작업자로 띄웁니다(`server/worker.mjs`). 총괄과 작업자마다 프로그램이 달라도 됩니다. 예를 들어 설계는 한 프로그램에, 코딩은 다른 프로그램에 맡길 수 있습니다.

1. 위와 같이 `~/.agents/skills/set-orchestration`에 받습니다. Codex, Gemini CLI, OpenCode, Qwen Code, Copilot CLI, Crush, Goose, Mistral Vibe가 이 폴더를 읽습니다.
2. 그 프로그램의 스킬 명령으로 켭니다. 스킬 기능이 없는 프로그램에서는 이렇게 입력합니다.

   ```
   ~/.agents/skills/set-orchestration/references/other-agents.md 를 읽고, 이 폴더에서 거기 적힌 메인 세션으로 일해줘.
   ```

- 바로 쓸 수 있는 작업자: Claude Code, Codex, Gemini CLI, Qwen Code, Copilot CLI, OpenCode, Crush, Goose, Mistral Vibe, aider. 다른 프로그램은 `~/.agents/orchestration-board/agents.json`에 짧은 항목을 추가하면 됩니다(형식은 `references/other-agents.md`).
- 각 프로그램의 설치와 로그인은 직접 해 두어야 합니다.
- 작업자는 기본으로 그 프로그램의 제한된 권한만 씁니다. 승인을 끄는 `--full`은 사용자가 허락해야 씁니다. 제한 범위는 프로그램마다 다릅니다. OpenCode는 기본 상태에서도 묻지 않고 셸 명령을 실행하고, Qwen Code는 폴더 밖 파일도 고칠 수 있으며, Crush와 Goose는 승인을 끈 상태로만 실행됩니다.
- 백그라운드 명령이 끝나도 깨어나지 않는 프로그램은 작업자가 도는 동안이나 다음에 말을 걸 때 보드 버튼을 처리합니다.
- 리눅스에서 실제 프로그램을 모의 모델 서버에 붙여 확인했습니다. 실제 모델, Windows, macOS에서는 아직 시험하지 않았습니다.

## 요구 환경

- **Claude 데스크탑 앱(Windows/macOS)의 Code 탭**이 기본 환경입니다. 하위 세션을 만들고, 이어서 지시하고, 보관하는 데 이 앱의 도구를 씁니다.
- **터미널 CLI(`claude`)** 에서는 서브에이전트와 로컬 보드로 동작합니다. VS Code·JetBrains 확장도 같은 방식을 따르지만 시험하지 않았습니다.
- **다른 에이전트 CLI**(Codex, Gemini, OpenCode 등)에서는 서브에이전트나 작업자, 그리고 로컬 보드로 동작합니다.
- 클라우드 세션(claude.ai/code)은 지원하지 않습니다.
- **Node.js 18 이상**: 스킬의 훅, 등록 스크립트, 보드 런처 서버가 씁니다.
- 사용량은 작업 규모에 따라 다릅니다.
  - 작은 일이 많을 때는 세션 하나로 할 때보다 더 듭니다. 새 세션마다 시스템 프롬프트와 도구 정의를 다시 읽고, 검증하느라 같은 파일을 여러 번 읽기 때문입니다.
  - 길고 큰 작업은 세션마다 맥락이 작게 유지되므로 비슷하거나 덜 들 수 있습니다.
  - 여러 세션이 동시에 돌면 시간당 쓰는 양이 늘어 사용 한도에 더 빨리 닿습니다.

## 설치

가장 간단한 방법:

```bash
npx skills add gupilleveldesigner/set-orchestration
```

이렇게 설치하면 업데이트는 `npx skills update set-orchestration`으로 합니다. git으로 받으려면 아래 방법을 씁니다.

개인 스킬 폴더(`~/.claude/skills/`)에 이 저장소를 그대로 받으면 설치가 끝납니다.

**macOS / Linux / Git Bash**

```bash
git clone https://github.com/gupilleveldesigner/set-orchestration.git ~/.claude/skills/set-orchestration
```

**Windows PowerShell**

```powershell
git clone https://github.com/gupilleveldesigner/set-orchestration.git "$HOME\.claude\skills\set-orchestration"
```

**git이 없을 때**

1. 이 페이지 위쪽의 **Code → Download ZIP**을 눌러 받습니다.
2. 압축을 풀고 폴더 이름을 `set-orchestration-main`에서 `set-orchestration`으로 바꿉니다.
3. 그 폴더를 `~/.claude/skills/` 안에 넣습니다. Windows라면 `C:\Users\<사용자이름>\.claude\skills\`입니다. 이 폴더가 없으면 새로 만듭니다.

설치가 끝나면 `~/.claude/skills/set-orchestration/SKILL.md` 파일이 있어야 합니다. 새 세션을 열면 스킬이 목록에 나타납니다.

## 사용법

세션에서 이렇게 입력합니다. 맡길 일을 같이 적으면 되묻지 않고 바로 위임합니다.

```
/set-orchestration
/set-orchestration 로그인 버그 원인 찾아서 고쳐줘
```

"오케스트레이션 모드로 해줘"처럼 이 모드를 직접 지목해서 말해도 켜집니다. 그냥 "나눠서 해줘", "병렬로 돌려줘"라고만 하면 켜지지 않습니다.

켜진 뒤에는 짧게 말하면 됩니다.

| 말 | 하는 일 |
|---|---|
| "상태" | 하위 세션의 실제 상태를 다시 읽어 표로 보여줍니다 |
| "정리" | 결과물을 확인했고 더 맡길 일이 없는 세션을 보관합니다 |
| "○○한테 이어서 …" | 맥락을 가진 기존 세션에 후속 작업을 보냅니다 |
| `/set-orchestration promote [일]`, "○○ 독립시켜" | 자기 폴더가 따로 있는 일을 별도 프로젝트로 떼어 총괄 세션을 새로 열고 카드도 옮깁니다. 하위 세션에서도 되며, 일을 적지 않으면 그 세션이 하던 일을 독립시킵니다 |
| `/set-orchestration end`, "오케스트레이션 종료", "직접 해줘" | 모드를 끕니다. 우편함 대기를 멈추고, 보드에서 총괄 세션 표시를 지우고, 끝난 하위 세션을 보관할지 한 번 묻습니다. 원하면 이 세션도 닫습니다 |
| `/set-orchestration delete [프로젝트 id]`, "보드에서 ○○ 프로젝트 지워" | 보드에서 그 프로젝트의 카드·세션 기록·검토 이미지를 지우고 등록부에서 뺍니다. 되돌릴 수 없어 한 번 확인합니다. 프로젝트 폴더의 파일은 지우지 않습니다 |

## 오케스트레이션 보드

카드로 일을 맡기고 결정하는 보드(`assets/board.html`)가 함께 들어 있습니다. 보드의 버튼은 로컬 런처 서버(`server/server.mjs`, MCP)를 부릅니다. PC마다 한 번 해야 하는 설정은 `references/board-setup.md`의 "First install"에 있습니다. 새 PC에서 처음 설치 전체와 macOS·Linux 링크 열기는 아직 시험하지 않았습니다.

## 업데이트·삭제

세션에서 `/set-orchestration update`라고 하면 Claude가 새 판을 받고, 보드가 바뀌었으면 보드도 다시 게시합니다. 스킬 폴더에 직접 고친 파일이 있으면 받지 않고 알려 줍니다. 보드의 '스킬 업데이트' 버튼을 누르면 이 명령이 채워진 새 세션이 열립니다. 직접 받으려면 아래 명령을 씁니다.

```bash
git -C ~/.claude/skills/set-orchestration pull
```

업데이트한 뒤 `/set-orchestration`을 처음 부를 때, 이미 게시해 둔 보드가 옛 판이면 새 판으로 다시 게시합니다. 보드 db의 카드와 설정은 그대로 남습니다.

삭제하려면 `~/.claude/skills/set-orchestration` 폴더를 지우고, 보드를 설정했다면 `claude_desktop_config.json`에서 `board-launcher` 항목도 지웁니다. 보드 기록은 `~/.claude/board-*`(Codex·Gemini는 `~/.agents/orchestration-board/`)에 남습니다.

## 라이선스

MIT
