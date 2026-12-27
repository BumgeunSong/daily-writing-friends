# 뉴스레터 발송 운영 메모

발송은 매글프 MCP admin 도구로만 한다. 어드민 웹 화면은 없다.

## 구조

```
MCP 도구 ──(대기열에 넣기, RPC)──> newsletter_campaigns / newsletter_deliveries
                                        ▲
pg_cron(1분) ─ newsletter_tick() ─ pg_net ─> Edge Function newsletter-send ──SMTP──> Resend
Resend ──웹훅(Svix 서명)──> Edge Function newsletter-webhook ──> 구독 상태를 blocked 로
```

| 조각 | 위치 |
|------|------|
| 도구 4개(`newsletter_preview`, `newsletter_test_send`, `newsletter_send`, `newsletter_cancel`) | `apps/mcp/lib/admin/register-newsletter-tools.ts` |
| 공통 메일 틀(아바타 머리, 수신 거부 푸터) | `apps/mcp/lib/newsletter/template.ts` |
| 대상 계산, 대기열, 야간 규칙, 차단 | `supabase/migrations/20261223000100_add_newsletter_sending.sql` |
| 1분 스케줄 | `supabase/migrations/20261223000200_schedule_newsletter_sender.sql` |
| 발송 워커 | `supabase/functions/newsletter-send/` |
| Resend 웹훅 | `supabase/functions/newsletter-webhook/` |
| SMTP, 헤더(`List-Unsubscribe`) | `supabase/functions/_shared/mailer.ts`, `_shared/newsletterMessage.ts` |

수신 이메일 변경 확인 메일은 대기열을 거치지 않고 `newsletter-email-change` 함수가 `_shared/mailer.ts`의 `createMailer`와 `smtpConfigFromEnv`로 바로 보낸다. 거래성 메일이라 수신 거부 링크와 `List-Unsubscribe` 헤더가 없다.

## 수신 이메일 변경(이중 동의)

- 새 주소는 확인 메일의 링크(`/newsletter/email?token=…`)를 눌러야 `users.email`에 적용된다. 그 전에는 이전 주소를 계속 쓴다.
- 확인하면 구독 상태와 상관없이 새 주소로 구독이 켜진다. 차단은 이전 주소의 상태라서 풀린다.
- 대기 중인 변경은 사용자당 하나다. 다른 주소로 다시 요청하면 이전 링크는 죽는다. 같은 주소로 다시 보내면 이전 링크도 산다.
- 확인 메일은 사용자당 60초 간격, 하루 10통이 상한이다. 수신 주소 단위로도 1시간 3통, 하루 5통을 넘기지 못한다(계정을 여러 개 만들어 한 사람에게 퍼붓는 남용을 막는다).
- 주소는 이름 형식(`a<b@c>`)이나 쉼표로 수신자가 쪼개지는 문자를 거부한다.
- 링크는 3일 뒤 만료된다. 대기 행은 만료돼도 남아서 설정 화면에서 다시 보내거나 취소할 수 있다.

## 규칙

- 발신 도메인은 Resend에서 검증을 마친 도메인이어야 한다. 목록은 `supabase/functions/_shared/sender-domains.json` 한 곳이고, 코드의 기본 from이 이 목록 안에 있는지 `_shared/senderDomains_test.ts`가 지킨다. 도메인을 추가하려면 Resend에서 검증을 마친 뒤 이 파일에 넣는다. 로컬 Mailpit은 도메인 검증을 보지 못한다.

- 야간(한국 시간 21시~8시)에는 `newsletter_send`의 `apply: true`를 거부한다. 대기열 워커도 이 시간에는 테스트 메일 외에는 가져가지 않고 8시 이후에 이어서 보낸다. 야간 여부는 DB 함수 `newsletter_is_quiet_hours` 한 곳이 정한다.
- 묶음 크기는 `supabase/functions/newsletter-send/_worker.ts`의 `BATCH_SIZE`(1분에 20통). 반송과 스팸 신고율을 보면서 올린다.
- `limit`은 한 캠페인의 대기열 총 인원 상한이다. 기본값은 20이고 DB 함수는 `limit` 없이는 거부한다. 같은 `campaignKey`로 더 큰 `limit`을 주면 모자란 만큼만 더한다. 같은 호출을 반복해도 사람이 늘지 않는다.
- 대상은 주소(`lower(btrim(email))`) 단위로 한 번만 센다. 같은 주소의 다른 계정이 수신 거부했거나 차단됐으면 그 주소로는 보내지 않는다. 뉴스레터는 동의한 주소와 지금 `users.email`이 같을 때만 보낸다.
- 재동의 요청은 한 주소에 최대 두 번(첫 요청, 상기 한 번)이다. 대기, 간격, 횟수 모두 주소(`deliveries.email`) 단위이고 영구 실패(`failed`)도 한 번으로 센다. 상기는 마지막 발송(또는 실패) 뒤 7일(`newsletter_consent_reminder_interval()`)이 지나야 하고, 대기 중이거나 보내는 중인 요청이 있으면 제외한다. 두 번째 요청은 내용이 같아도 새 `campaignKey`를 준다.
- `newsletter_cancel`은 대기 중(`pending`) 건만 `canceled`로 닫는다. 보낸 건은 그대로다. 야간에도 된다. 취소한 캠페인에는 더 넣지 못하고, 취소한 캠페인의 멈춘 `sending` 건도 다시 가져가지 않는다.
- 취소 뒤 이어 보내려면 새 `campaignKey`로 같은 제목, 본문을 다시 보낸다. 뉴스레터는 같은 제목, 본문의 다른 캠페인에서 이미 `sent`인 주소를 뺀다. 제목이나 본문을 한 글자라도 바꾸면 이미 받은 사람도 다시 받는다. 재동의 요청은 이 제외 대신 위의 간격과 횟수 규칙이 적용된다.
- 대기 중에 수신 거부, 동의, 차단이 일어난 건은 보내기 직전에 `skipped`로 닫는다. 멈춘 `sending` 건을 다시 가져갈 때도 똑같이 확인한다.
- 실패는 5분, 10분 간격으로 최대 3번 시도하고, SMTP 5xx 응답은 바로 `failed`로 닫는다.
- 보낸 뒤 기록(`newsletter_complete_delivery`)이 실패하면 보내기를 다시 하지 않고 기록만 3번 다시 시도한다. 그래도 안 되면 `sending`으로 두고 오류를 로그에 남긴다. 절대 `pending`으로 되돌리지 않는다.
- 발송은 최소 한 번(at-least-once)이다. 워커가 보낸 직후 죽으면 10분 뒤 멈춘 `sending` 건을 다시 가져가 같은 사람에게 한 번 더 갈 수 있다. 건마다 고정 `Message-ID`(`<캠페인id.사용자id@발신 도메인>`)를 붙여 받는 쪽이 겹침을 알아보게 한다.
- `newsletter_tick()`은 야간이거나 가져갈 건이 없으면 Edge Function을 부르지 않는다.

## 환경변수

Edge Functions(`supabase secrets set`):

| 이름 | 용도 | 기본값 |
|------|------|--------|
| `NEWSLETTER_TOKEN_SECRET` | 동의, 수신 거부 토큰 서명(#872에서 이미 설정) | 없음(필수) |
| `RESEND_API_KEY` | SMTP 비밀번호(발송 전용 키). 이미 설정됨 | 없음 |
| `NEWSLETTER_WEBHOOK_SECRET` | Resend 웹훅 서명 비밀(`whsec_`로 시작) | 없음(필수, 웹훅 함수) |
| `NEWSLETTER_FROM` | 발신 주소. 운영에서는 설정하지 않는 것이 기본이다. 설정하면 도메인이 `_shared/sender-domains.json`에 있어야 한다(시크릿 값은 테스트가 읽지 못하므로 사람이 지킨다) | `매글프 <news@mail.dailywritingfriends.com>` |
| `NEWSLETTER_REPLY_TO` | 답장 주소. 있을 때만 `Reply-To`를 붙인다 | 없음 |
| `NEWSLETTER_APP_URL` | 동의, 수신 거부 페이지가 있는 웹 앱 주소 | `https://dailywritingfriends.com` |
| `NEWSLETTER_FUNCTIONS_BASE_URL` | 원클릭 수신 거부가 POST 하는 함수 공개 주소 | `$SUPABASE_URL/functions/v1` |
| `NEWSLETTER_SMTP_HOST`, `NEWSLETTER_SMTP_PORT`, `NEWSLETTER_SMTP_USER`, `NEWSLETTER_SMTP_PASS` | SMTP 접속. 로컬 Mailpit용 | `smtp.resend.com`, `465`, `resend`, `RESEND_API_KEY` |

MCP(Vercel). 모두 선택이다: `NEWSLETTER_APP_URL`, `NEWSLETTER_OPERATOR_INFO`(푸터 운영자 정보), `NEWSLETTER_AD_PREFIX`(`true`면 제목에 "(광고)").

Edge Function은 25, 587 포트가 막혀 있어서 SMTP는 465(암묵적 TLS)를 쓴다.

## Resend 웹훅 설정

- 엔드포인트: `https://<project-ref>.supabase.co/functions/v1/newsletter-webhook` (JWT 검증 끔)
- 구독 이벤트: `email.bounced`, `email.complained`
- Resend가 보여 주는 Signing Secret을 `NEWSLETTER_WEBHOOK_SECRET`으로 넣는다.
- 영구 반송(`bounce.type == "Permanent"`)과 스팸 신고만 차단한다. 일시 반송은 무시한다.

## 로컬에서 시험하기

1. `cp supabase/functions/.env.example supabase/functions/.env` 후 Mailpit 컨테이너 IP를 채운다(예시 파일 주석 참고).
2. `supabase functions serve --no-verify-jwt --env-file supabase/functions/.env`
3. 웹 앱은 `pnpm --filter web dev:local`(포트 5174). 받은 메일은 http://127.0.0.1:54324 에서 본다.
4. 서명된 웹훅은 Svix 방식(`HMAC-SHA256(base64decode(secret), "<id>.<timestamp>.<body>")`)으로 직접 만들어 보낸다.
5. DB 규칙 회귀 시험: `docker exec -i supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 < tests/e2e/sql/newsletter-sending.test.sql`
6. 구독 함수의 응답 계약과 발신 도메인 시험: `cd supabase/functions && deno test --allow-read newsletter-subscription/tests/contract-test.ts _shared/senderDomains_test.ts`. 같은 응답 픽스처(`contracts/newsletter-subscription.json`)를 웹 쪽 `newsletter.api.contract.integration.test.ts`가 읽는다.
7. 두 세션 동시 가져가기 시험(`FOR UPDATE SKIP LOCKED`): `bash tests/e2e/sql/newsletter-claim-concurrency.test.sh`

`.env.example`의 `NEWSLETTER_WEBHOOK_SECRET`, `NEWSLETTER_TOKEN_SECRET`은 로컬 전용 값이다. 웹훅 함수는 이 값을 운영 `SUPABASE_URL`과 함께 쓰면 500으로 거부한다.

## 장애 시 되돌리기

1. 대기 중인 발송을 멈춘다: MCP `newsletter_cancel`에 `apply: true`. 대기(`pending`) 건만 `canceled`로 닫힌다. 야간에도 된다.
2. 워커를 멈춘다: Supabase 대시보드 SQL 편집기에서 `SELECT cron.unschedule('newsletter-send-tick');`. 다시 켜려면 `supabase/migrations/20261223000200_schedule_newsletter_sender.sql`의 `cron.schedule` 문을 실행한다.
3. 이미 나간 메일은 되돌릴 수 없다.
4. 기능 자체를 걷어내야 하면 `supabase/rollbacks/20261223000100_add_newsletter_sending.down.sql`(스케줄은 `..200..down.sql`)을 쓴다. 캠페인, 발송 기록, 웹훅 기록이 모두 지워지므로 먼저 세 테이블을 백업한다.

## 알려진 한계

- 차단된 주소를 쓰던 계정이 새 주소로 바꾸면 구독 행의 주소가 새 주소로 바뀌어, 이전 주소의 차단 기록은 그 계정 행에서 사라진다. 같은 이전 주소를 쓰는 다른 계정에는 이 차단이 더는 적용되지 않는다.

- 같은 주소의 다른 계정이 수신 거부한 상태면, 이 계정이 앱에서 직접 구독해도 그 주소로는 받지 못한다. 설정 화면에는 표시가 없다(안전한 쪽의 동작).
- 서로 다른 `campaignKey`의 `newsletter_enqueue`를 동시에 부르면 대기 중 제외 검사를 함께 통과할 수 있다. 어드민 한 명이 차례로 부르면 생기지 않는다.
- 같은 호출 안의 주소 단위 중복 제거는 `DISTINCT ON`이 먼저 막아서 `newsletter_enqueue` 쪽 중복 제거를 따로 지워도 시험이 잡지 못한다.
- 예전 `000100`을 이미 적용한 로컬 DB는 마이그레이션 이력과 어긋난다. 로컬은 reset하거나 down 뒤 다시 up 한다. 운영은 아직 적용 전이라 해당 없다.
