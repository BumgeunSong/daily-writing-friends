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
| 도구 3개(`newsletter_preview`, `newsletter_test_send`, `newsletter_send`) | `apps/mcp/lib/admin/register-newsletter-tools.ts` |
| 공통 메일 틀(아바타 머리, 수신 거부 푸터) | `apps/mcp/lib/newsletter/template.ts` |
| 대상 계산, 대기열, 야간 규칙, 차단 | `supabase/migrations/20261223000100_add_newsletter_sending.sql` |
| 1분 스케줄 | `supabase/migrations/20261223000200_schedule_newsletter_sender.sql` |
| 발송 워커 | `supabase/functions/newsletter-send/` |
| Resend 웹훅 | `supabase/functions/newsletter-webhook/` |
| SMTP, 헤더(`List-Unsubscribe`) | `supabase/functions/_shared/mailer.ts`, `_shared/newsletterMessage.ts` |

다른 메일(예: 수신 이메일 변경 확인)은 `_shared/mailer.ts`의 `createMailer`와 `smtpConfigFromEnv`를 그대로 쓴다.

## 규칙

- 야간(한국 시간 21시~8시)에는 `newsletter_send`의 `apply: true`를 거부한다. 대기열 워커도 이 시간에는 테스트 메일 외에는 가져가지 않고 8시 이후에 이어서 보낸다. 야간 여부는 DB 함수 `newsletter_is_quiet_hours` 한 곳이 정한다.
- 묶음 크기는 `supabase/functions/newsletter-send/_worker.ts`의 `BATCH_SIZE`(1분에 20통). 반송과 스팸 신고율을 보면서 올린다.
- `limit`은 한 캠페인의 대기열 총 인원 상한이다. 같은 `campaignKey`로 더 큰 `limit`을 주면 모자란 만큼만 더한다. 같은 호출을 반복해도 사람이 늘지 않는다.
- 재동의 요청은 한 사람에게 최대 두 번(첫 요청, 상기 한 번)이다. 두 번째 요청은 내용이 같아도 새 `campaignKey`를 준다.
- 대기 중에 수신 거부, 동의, 차단이 일어난 건은 보내기 직전에 `skipped`로 닫는다.
- 실패는 5분, 10분 간격으로 최대 3번 시도하고, SMTP 5xx 응답은 바로 `failed`로 닫는다.

## 환경변수

Edge Functions(`supabase secrets set`):

| 이름 | 용도 | 기본값 |
|------|------|--------|
| `NEWSLETTER_TOKEN_SECRET` | 동의, 수신 거부 토큰 서명(#872에서 이미 설정) | 없음(필수) |
| `RESEND_API_KEY` | SMTP 비밀번호(발송 전용 키). 이미 설정됨 | 없음 |
| `NEWSLETTER_WEBHOOK_SECRET` | Resend 웹훅 서명 비밀(`whsec_`로 시작) | 없음(필수, 웹훅 함수) |
| `NEWSLETTER_FROM` | 발신 주소 | `매글프 <news@dailywritingfriends.com>` |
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
