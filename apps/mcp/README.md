# 매일글쓰기친구들 MCP 서버

AI 어시스턴트(Claude, ChatGPT)가 매일글쓰기친구들의 글을 읽을 수 있게 해주는 서버입니다.
연결하면 AI가 내 이전 글을 참고해서 다음 글쓰기를 도와줄 수 있습니다.
연결할 때 **매일글쓰기친구들에 Google 계정으로 로그인**합니다. 매글프에 가입한 이메일과 같은 Google 계정이어야 하고, 참여한 기수의 글만 읽을 수 있습니다.

**서버 URL**: `https://daily-writing-friends-mcp.vercel.app/api/mcp`

---

## Claude에서 연결하기

> 필요한 플랜: Pro, Max, Team, Enterprise

### 1단계: 설정 열기

Claude 앱(데스크톱 또는 웹)에서 **좌측 하단 프로필 아이콘** → **Settings(설정)** 을 클릭합니다.

### 2단계: 커넥터 추가

1. 왼쪽 메뉴에서 **Connectors** 를 클릭합니다.
2. 아래쪽의 **Add custom connector** 를 클릭합니다.
3. URL 입력란에 아래 주소를 붙여넣습니다:
   ```
   https://daily-writing-friends-mcp.vercel.app/api/mcp
   ```
4. **Add** 버튼을 클릭합니다.
5. 커넥터 목록에서 방금 추가한 커넥터의 **Connect** 를 클릭합니다.
6. 매일글쓰기친구들 로그인 화면이 열립니다. 매글프에 가입한 이메일과 같은 Google 계정으로 로그인합니다.
7. 승인 화면에서 **허용** 을 누르면 Claude로 돌아옵니다.

### 3단계: 대화에서 활성화

1. 새 대화를 시작합니다.
2. 채팅창 왼쪽 하단의 **+** 버튼을 클릭합니다.
3. **Connectors** 를 선택하고, 방금 추가한 커넥터를 켭니다.

### 4단계: 사용하기

이제 Claude에게 자연스럽게 요청하면 됩니다:

- "내 최근 글 보여줘"
- "인기 많았던 글 찾아줘"
- "공감에 대해 쓴 글 검색해줘"
- "이번 기수에서 반응이 좋은 글 찾아줘"
- "이 글 전체 내용 읽어줘"

---

## ChatGPT에서 연결하기

> 필요한 플랜: Pro, Team, Enterprise, Edu

### 1단계: 앱 만들기

1. ChatGPT에서 **좌측 하단 프로필 아이콘** → **Settings(설정)** 을 클릭합니다.
2. **Apps** 를 클릭합니다.
3. **Create app** 을 클릭하면 "New App" 창이 뜹니다.
4. 아래와 같이 입력합니다:
   - **Name**: `매일글쓰기친구들`
   - **Description**: `매일글쓰기친구들의 내 글을 검색하고 읽을 수 있는 도구`
   - **MCP Server URL**:
     ```
     https://daily-writing-friends-mcp.vercel.app/api/mcp
     ```
   - **Authentication**: 기본값인 **OAuth** 를 그대로 둡니다. 클라이언트 ID나 시크릿은 입력하지 않습니다. 자동으로 등록됩니다.
5. 하단의 **"I understand and want to continue"** 체크박스를 체크합니다.
6. **Create** 를 클릭합니다.
7. 매일글쓰기친구들 로그인 화면이 열립니다. 매글프에 가입한 이메일과 같은 Google 계정으로 로그인하고, 승인 화면에서 **허용** 을 누릅니다.

### 2단계: 대화에서 활성화

1. 새 대화를 시작합니다.
2. 채팅창의 **+** 버튼 → **More** 를 클릭합니다.
3. 목록에서 **매일글쓰기친구들** 을 선택합니다.

### 3단계: 사용하기

ChatGPT에게 자연스럽게 요청하면 됩니다:

- "내 최근 글 목록 보여줘"
- "가장 반응이 좋았던 글 찾아줘"
- "'일상'이라는 키워드로 내 글 검색해줘"
- "이번 기수 사람들이 쓴 글 중에 인기 글 알려줘"

ChatGPT가 도구를 사용할 때 확인 메시지가 뜨면 **Allow(허용)** 를 눌러주세요.

---

## 사용 가능한 기능

| 기능 | 설명 |
|------|------|
| 내 글 목록 보기 (`get_my_posts`) | 내가 쓴 글의 제목, 날짜, 미리보기를 볼 수 있습니다 |
| 기수 글 목록 보기 (`list_board_posts`) | 내가 참여한 기수의 글을 기수나 작성자로 걸러 볼 수 있습니다 |
| 글 전체 읽기 (`get_post_content`) | 읽을 권한이 있는 글의 전체 내용을 읽을 수 있습니다 |
| 인기 글 보기 (`get_best_posts`) | 반응이 좋았던 글을 찾을 수 있습니다. 내 글(기본) 또는 참여한 기수 전체에서 찾습니다 |
| 키워드 검색 (`search_posts`) | 제목이나 내용에서 키워드로 검색합니다. 내 글(기본) 또는 참여한 기수 전체에서 찾습니다 |

---

---

## 자주 묻는 질문

**Q: 무료 플랜에서도 쓸 수 있나요?**
아니요. Claude는 Pro 이상, ChatGPT는 Pro 이상 플랜이 필요합니다.

**Q: 다른 사람의 글도 볼 수 있나요?**
내가 참여한 기수(지난 기수 포함)의 공개 글은 볼 수 있습니다. 참여하지 않은 기수의 글과, 다른 사람이 비공개로 쓴 글은 읽히지 않습니다. 앱에서 볼 수 있는 범위와 같습니다.

**Q: 어떤 Google 계정으로 로그인해야 하나요?**
매글프에 가입한 이메일과 같은 Google 계정입니다. 일치하는 계정이 없으면 승인 화면에서 연결이 거부됩니다. 이 로그인으로 새로 가입되지는 않습니다.

**Q: 연결을 끊고 싶어요.**
Claude나 ChatGPT의 커넥터 설정에서 연결을 해제하면 됩니다. 매글프 참여가 끝나거나 탈퇴하면 다음 요청부터 바로 막힙니다.

**Q: 연결이 안 돼요.**
서버 URL이 정확한지 확인해 주세요: `https://daily-writing-friends-mcp.vercel.app/api/mcp`
승인 화면에서 "매글프 참여 기록이 없는 계정"이라고 나오면 다른 Google 계정으로 로그인한 것입니다. **다른 계정으로 로그인** 을 눌러 가입 이메일의 계정으로 다시 시도해 주세요.

---

## 참고 자료

- [Claude 커넥터 공식 가이드](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)
- [ChatGPT 개발자 모드 및 커넥터 가이드](https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta)
- [ChatGPT MCP 연결 가이드 (OpenAI)](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/)

---

## 개발자 안내

인증은 Supabase Auth의 OAuth 2.1 서버가 맡습니다. 이 서버는 토큰 검증과 데이터 읽기만 합니다.

- 연결 흐름: 클라이언트가 `/.well-known/oauth-protected-resource`로 Supabase를 찾고, 동적 등록 후 `apps/web`의 `/oauth/consent`에서 사용자가 허용합니다.
- 요청마다 토큰을 Supabase에 확인하고 기수 참여 여부를 다시 봅니다. 캐시하지 않습니다.
- DB는 로그인한 사용자의 토큰과 anon key로 호출합니다. 읽기 범위는 RLS(`has_board_access`)가 정합니다.
- 필요한 환경변수는 `.env.example`을 보세요. 읽기 경로는 service role key를 쓰지 않습니다.
- 로컬 확인: `supabase start`(`[auth.oauth_server]` 켜짐) → `pnpm --filter web dev:local` → `pnpm --filter mcp dev`.
