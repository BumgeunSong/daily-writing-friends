# Resend 발신 도메인 점검

코드의 발신 도메인 허용 목록(`supabase/functions/_shared/sender-domains.json`)이 Resend에서 실제로 발송 가능한지 대조한다. 로컬 Mailpit과 PR 검증의 `deno test`는 Resend 쪽 상태를 못 본다. 이 점검이 그 빈틈을 맡는다.

## 실행

```sh
RESEND_PROFILE=qa-check pnpm ops:check-resend          # 도메인 대조
RESEND_PROFILE=qa-check pnpm ops:check-resend --logs   # 최근 24시간 발송 거부를 경고로 보인다(--since-hours N)
```

- 도메인 대조: 허용 목록의 각 도메인이 Resend에 있고 `status`가 `verified`, `capabilities.sending`이 `enabled`인지 본다. 아니면 종료 코드 1이다.
- `--logs`: `GET /logs`에서 `POST /emails`가 4xx, 5xx로 끝난 건을 센다. SMTP로 보낸 메일도 이 로그에 남는다(`user_agent`가 `resend-smtp`). 사유는 `resend logs get <id>`로 본다. 경고만 하고(`경고:` 줄) 종료 코드는 바꾸지 않는다. 거부된 뒤 24시간은 같은 경고가 계속 나온다.
- 종료 코드는 도메인 대조만 정한다. 이상이 있으면 1, 없으면 0이다.
- 언제: 배포 직후, 발신 도메인이나 `NEWSLETTER_FROM`을 바꾼 뒤, 하루 한 번 정도.

## 자격과 권한

- Resend 키는 `full_access`와 `sending_access` 둘뿐이고 읽기 전용은 없다. 도메인과 로그 조회는 `full_access`가 필요하다.
- 자격은 macOS 키체인 프로필에 둔다. owner가 한 번 `resend login --web --profile qa-check`로 로그인한다. 키를 파일, 인자, 로그에 두지 않는다.
- 같은 CLI에 쓰기 명령(`emails send`, `domains delete`, `api-keys create` 등)이 있으므로 `scripts/ops/resend-readonly.mjs`가 읽기 6개(`domains list|get`, `logs list|get`, `emails list|get`)만 허용한다. 점검 스크립트는 이 래퍼로만 CLI를 부른다.
- CLI는 루트 `package.json`의 devDependency로 정확한 버전(`resend-cli`)을 고정한다. 올릴 때는 `--help`의 JSON 모양(`object`, `has_more`, `data[]`)이 그대로인지 먼저 본다.

## 한계

- 운영 `NEWSLETTER_FROM` 시크릿 값은 읽을 수 없다. 운영에서는 설정하지 않는 것을 기본으로 한다.
- 이 점검은 자동으로 돌지 않는다. 주기 실행은 owner가 정한다.
