# Sentry 정리 보고 (2026-12-12)

조직 `bumgeun-song`, 프로젝트 `daily-writing-friends`.

## 원칙

- 개별 이슈는 결함에만 만든다.
- 도메인 실패는 Sentry로 보내지 않는다.
- 환경 실패는 개별 이슈 없이 집계로만 본다.

## 알림 규칙

- `2071300` "Send a notification for high priority issues" (이메일): 환경을 production으로 좁혔다(2026-12-12, 이전엔 모든 환경). 마지막 발동은 2026-12-13.
- `5518428` "Send a notification when pull requests are ready" (Seer 트리거, 모든 프로젝트): 한 번도 발동하지 않았다. 오너가 Sentry UI의 Alerts에서 직접 지운다. 선택 사항이며 두어도 해가 없다.

## 이슈 정리 (2026-12-12, 오너 승인)

| 이슈 | 처리 |
|---|---|
| WZ, X7, SQ, WM, X0, X5, X1, X6, XA, X8, X9, WK (12건, 개발 환경 전용) | ignored forever |
| XB, XC, XD, XF (4건, 2026-12-27 오너 승인) | ignored (until escalating). 2026-12-13 로컬 E2E가 만든 개발 환경 이벤트(localhost, HeadlessChrome, @test.local)이고 production이 아니다 |
| X4 | resolved |
| WP (likes RLS) | resolved |
| XJ (알 수 없는 post visibility 값) | 2026-12-25 다음 릴리스에서 resolved |

XJ는 공개 범위 마이그레이션 뒤에도 캐시된 옛 클라이언트 번들이 보낸 것이다. 코드 결함이 아니다.

## 노이즈를 줄인 코드 변경 (머지됨)

- #849: 도메인 실패(`DomainFailure`)를 보내지 않는다.
- #850: 청크 재로드를 breadcrumb으로 바꿨다.
- #851: view transition 에러를 무시한다.
- #852: 개발 환경에서 Sentry를 끄고 environment를 production으로 고정했다.
- #867: WG/WF 캡처에 이미지 디코드 진단을 추가했다.
- #919: XB, XC, XD, XF를 살피다 찾은 실제 production 결함을 고쳤다. 이미 대기 명단에 있는 사용자가 다음 기수 폼을 다시 제출하면 에러 토스트가 떴다. upsert가 `onConflict: board_id,user_id` 와 `ignoreDuplicates` 를 쓴다. 개발 환경 전용 이슈도 실제 production 결함을 가리킬 수 있다. 닫기 전에 해당 코드 경로를 먼저 읽는다.
- #868: Sentry 릴리스를 배포에 연결했다. 세부는 [quality-loop.md](./quality-loop.md) 의 릴리스 절을 따른다.

## 확인 결과

- 확인함 (2026-12-25): `web@fc68f83` 부터 `web@8c17960` 까지 릴리스가 있다. 각각 마지막 커밋과 production 배포가 붙어 있다.
- 확인 못 함: Source Maps 목록. 오너가 Settings > Projects > daily-writing-friends > Source Maps 에서 `~/assets/...` 이름이 있는지 본다.
- 확인 못 함: 새 이벤트가 release를 달고 있는지.

## 이후 운영

- Autofix는 오너 Mac에서 수동으로 돌린다. 모든 PR은 오너가 머지한다. 절차는 [quality-loop.md](./quality-loop.md) 와 `.agents/skills/sentry-autofix/SKILL.md` 를 따른다.
- 정기 점검은 quality-loop.md 의 "주간 루틴" 을 따른다.
