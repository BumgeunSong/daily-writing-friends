# PR 검증 법

owner는 PR 본문만 보고 머지를 판단한다. 본문에 증적이 없으면 `미검증`이다. 이 문서는 본문 양식과 판정 규칙을 정한다. 설계 근거는 이슈 #885.

## 원칙

- 품질은 결정적 규칙으로 정한다.
- 증적은 기계 산출물만 인정한다. 스크린샷, 테스트 출력, CI 링크, SQL 결과.
- 검증은 로컬 mac의 독립된 verifier worker가 돌린다.
- Actions는 아무것도 실행하지 않는다. 변경 파일 경로와 PR 본문 텍스트만 읽는다.

## `## 검증` 표

열: 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적

- 결과는 `통과` `실패` `해당 없음` `생략` 넷이다.
- `해당 없음`과 `생략`은 증적 칸에 사유 한 줄이 필수다. 판정기는 사유 유무만 본다. 타당성은 보지 않는다.
- 증적이 과하다고 판단하면 이유와 함께 `생략`할 수 있다. 생략 건수와 사유는 집계해 법 개정 근거로 쓴다.
- `통과`와 `실패`는 검증 SHA가 필수다. PR head SHA의 앞부분(7자 이상)과 같아야 한다. 다르면 `검증 뒤 코드 바뀜`.
- `### 증명하지 못한 것` 섹션은 비어 있어도 둔다.
- 컨벤션 요약 한 줄을 둔다. 예: `컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23`. 규칙별 표는 `<details>`로 접는다.
- 표는 걸린 변경 종류마다 한 행이다.

## 변경 종류와 필수 증적

종류는 변경 파일 경로로 정한다(`scripts/pr-verification/classify.mjs`).

| 종류 | 경로 | 필수 증적 |
|---|---|---|
| UI | `apps/web/src/**/*.tsx`, `*.css` | 모바일 390, 데스크톱 1280 스크린샷 |
| DB | `supabase/migrations/**` | 로컬 `db reset` 적용 로그. RLS 시나리오 SQL 결과(허용 1, 거부 1 이상) |
| Edge | `supabase/functions/**` | `deno test` 출력. 로컬 serve 호출 결과 |
| 메일·알림 | `supabase/functions/newsletter-*`, `create-notification` | Mailpit 수신 캡처. 뉴스레터 링크 페이지를 건드리면 수신한 링크를 열고 버튼을 누른 직후 화면 캡처, 응답 계약과 발신 도메인 `deno test` 출력 |
| 로직 | `apps/web/src/**` 중 UI 외 | vitest 출력 |
| 면제 | `docs/**`, `*.md`, dependabot | 자동 `해당 없음` |

- PR이 여러 종류에 걸리면 걸린 종류의 증적을 모두 요구한다.
- 테스트 파일(`*.test.*`, `*.spec.*`, `__tests__/`)은 어느 종류에도 걸리지 않는다.
- 어느 종류에도 안 걸리는 PR(예: workflow, 스크립트만 변경)은 `## 검증` 섹션이 없어도 통과한다. 섹션이 있으면 형식은 검사한다.
- 모든 파일이 면제이면 본문이 비어도 `면제`다.

## 증적 배치

- 스크린샷은 `gh pr create/edit --attach './파일.png#alt'`로 본문에 inline한다. 코멘트에 올리지 않는다.
- 로그와 SQL 결과는 `<details>`로 접어 같은 본문에 둔다.

## 판정 workflow

`.github/workflows/pr-verification-judge.yml`이 PR 이벤트마다 `scripts/pr-verification/run.mjs`를 돌린다. 결과는 Job summary와 PR 코멘트(마커 `<!-- pr-verification-judge -->`, 갱신)로 남는다.

현재는 섀도 모드다. 위반이 있어도 종료 코드는 0이고 PR을 막지 않는다. 오탐이 줄면 `ENFORCE=1`로 막는 쪽으로 바꾼다.

## 로컬 실행

```sh
pnpm verification:test
```
