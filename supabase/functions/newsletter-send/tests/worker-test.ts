import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { classifySendError, describeSendError, smtpConfigFromEnv } from '../../_shared/mailer.ts';
import { buildMail, DEFAULT_NEWSLETTER_FROM, messageConfigFromEnv } from '../../_shared/newsletterMessage.ts';
import { verifyToken } from '../../newsletter-subscription/_token.ts';
import { BATCH_SIZE, type ClaimedDelivery, runTick, type WorkerDeps } from '../_worker.ts';

const USER = 'f0000000-0000-0000-0000-00000000000a';
const NOW = 1_800_000_000;
const env = (values: Record<string, string>) => (name: string) => values[name];
const BASE_ENV = { NEWSLETTER_TOKEN_SECRET: 'secret', SUPABASE_URL: 'https://x.supabase.co' };

const delivery = (overrides: Partial<ClaimedDelivery> = {}): ClaimedDelivery => ({
  campaignId: 'c1',
  userId: USER,
  email: 'a@example.com',
  kind: 'newsletter',
  subject: '제목',
  html: '<a href="{{unsubscribe_url}}">수신 거부</a><a href="{{consent_url}}">동의</a>',
  textBody: '수신 거부: {{unsubscribe_url}}',
  attempts: 1,
  ...overrides,
});

Deno.test('config: 발신 주소 기본값, 환경변수 우선, Reply-To 는 있을 때만', () => {
  assertEquals(messageConfigFromEnv(env(BASE_ENV)).from, DEFAULT_NEWSLETTER_FROM);
  assertEquals(messageConfigFromEnv(env(BASE_ENV)).replyTo, undefined);
  const cfg = messageConfigFromEnv(env({ ...BASE_ENV, NEWSLETTER_FROM: 'A <a@b.c>', NEWSLETTER_REPLY_TO: 'r@b.c' }));
  assertEquals([cfg.from, cfg.replyTo], ['A <a@b.c>', 'r@b.c']);
  assertEquals(cfg.functionsBaseUrl, 'https://x.supabase.co/functions/v1');
});

Deno.test('config: 토큰 비밀이 없으면 던진다', () => {
  let thrown = false;
  try {
    messageConfigFromEnv(env({ SUPABASE_URL: 'https://x.supabase.co' }));
  } catch {
    thrown = true;
  }
  assertEquals(thrown, true);
});

Deno.test('smtp: 운영 기본값은 Resend 465 + 키 인증, 로컬은 인증 없음', () => {
  assertEquals(smtpConfigFromEnv(env({ RESEND_API_KEY: 'k' })), {
    host: 'smtp.resend.com',
    port: 465,
    secure: true,
    auth: { user: 'resend', pass: 'k' },
  });
  assertEquals(smtpConfigFromEnv(env({ NEWSLETTER_SMTP_HOST: 'mailpit', NEWSLETTER_SMTP_PORT: '1025' })), {
    host: 'mailpit',
    port: 1025,
    secure: false,
  });
});

Deno.test('buildMail: List-Unsubscribe 헤더와 사용자별 링크가 들어간다', async () => {
  const config = messageConfigFromEnv(env(BASE_ENV));
  const mail = await buildMail(delivery(), config, NOW);
  assertEquals(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const match = mail.headers['List-Unsubscribe'].match(/^<https:\/\/x\.supabase\.co\/functions\/v1\/newsletter-subscription\?token=([^>]+)>$/);
  assertEquals(match !== null, true);
  assertEquals(await verifyToken(match![1], 'secret', NOW, 'unsubscribe'), { ok: true, userId: USER, purpose: 'unsubscribe' });
  assertStringIncludes(mail.html, 'https://dailywritingfriends.com/newsletter/unsubscribe?token=');
  assertStringIncludes(mail.html, 'https://dailywritingfriends.com/newsletter/consent?token=');
  assertEquals(mail.html.includes('{{'), false);
  assertEquals(mail.text.includes('{{'), false);
  assertEquals('replyTo' in mail, false);
});

Deno.test('classifySendError: 5xx 는 영구, 접속 오류와 4xx 는 재시도', () => {
  assertEquals(classifySendError({ responseCode: 550, message: 'no mailbox' }).permanent, true);
  assertEquals(classifySendError({ responseCode: 451, message: 'try later' }).permanent, false);
  assertEquals(classifySendError({ code: 'ETIMEDOUT', message: 'timeout' }).permanent, false);
});

Deno.test('runTick: 성공은 sent, 일시 실패는 retry, 영구 실패는 failed 로 기록한다', async () => {
  const outcomes: Array<[string, unknown]> = [];
  const sentTo: string[] = [];
  const batch = [delivery({ email: 'ok@x.c' }), delivery({ userId: 'u2', email: 'slow@x.c' }), delivery({ userId: 'u3', email: 'bad@x.c' })];
  let claimedLimit = 0;
  const deps: WorkerDeps = {
    config: messageConfigFromEnv(env(BASE_ENV)),
    nowSeconds: () => NOW,
    sleep: () => Promise.resolve(),
    claim: (limit) => {
      claimedLimit = limit;
      return Promise.resolve(batch);
    },
    send: (mail) => {
      if (mail.to === 'slow@x.c') return Promise.reject({ code: 'ETIMEDOUT', message: 'timeout' });
      if (mail.to === 'bad@x.c') return Promise.reject({ responseCode: 550, message: 'no such user' });
      sentTo.push(mail.to);
      return Promise.resolve();
    },
    complete: (d, result) => {
      outcomes.push([d.email, result.ok ? 'ok' : result.permanent ? 'permanent' : 'retry']);
      return Promise.resolve();
    },
  };
  assertEquals(await runTick(deps), { claimed: 3, sent: 1, retry: 1, failed: 1, unrecorded: 0 });
  assertEquals(claimedLimit, BATCH_SIZE);
  assertEquals(sentTo, ['ok@x.c']);
  assertEquals(outcomes, [['ok@x.c', 'ok'], ['slow@x.c', 'retry'], ['bad@x.c', 'permanent']]);
});

Deno.test('runTick: 메일은 나갔는데 기록이 일시적으로 실패하면 다시 기록하고, 같은 건을 다시 보내지 않는다', async () => {
  const sent: string[] = [];
  const recorded: string[] = [];
  let completeCalls = 0;
  const deps: WorkerDeps = {
    config: messageConfigFromEnv(env(BASE_ENV)),
    nowSeconds: () => NOW,
    sleep: () => Promise.resolve(),
    claim: () => Promise.resolve([delivery()]),
    send: (mail) => {
      sent.push(mail.to);
      return Promise.resolve();
    },
    complete: (_d, result) => {
      completeCalls += 1;
      if (completeCalls === 1) return Promise.reject(new Error('db blip'));
      recorded.push(result.ok ? 'ok' : 'fail');
      return Promise.resolve();
    },
  };
  assertEquals(await runTick(deps), { claimed: 1, sent: 1, retry: 0, failed: 0, unrecorded: 0 });
  assertEquals(sent.length, 1);
  assertEquals(recorded, ['ok']);
});

Deno.test('runTick: 기록이 끝내 실패해도 pending 으로 되돌리지 않고(실패 기록을 보내지 않고) unrecorded 로 센다', async () => {
  const outcomes: string[] = [];
  const deps: WorkerDeps = {
    config: messageConfigFromEnv(env(BASE_ENV)),
    nowSeconds: () => NOW,
    sleep: () => Promise.resolve(),
    claim: () => Promise.resolve([delivery(), delivery({ userId: 'u2', email: 'b@x.c' })]),
    send: () => Promise.resolve(),
    complete: (d, result) => {
      outcomes.push(`${d.userId}:${result.ok ? 'ok' : 'fail'}`);
      return Promise.reject(new Error('db down'));
    },
  };
  const result = await runTick(deps);
  assertEquals(result, { claimed: 2, sent: 0, retry: 0, failed: 0, unrecorded: 2 });
  // 성공 기록만 재시도하고 실패(되돌리기) 기록은 한 번도 보내지 않는다. 한 건이 막혀도 다음 건은 계속 처리한다.
  assertEquals(outcomes.every((o) => o.endsWith(':ok')), true);
  assertEquals(outcomes.length, 6);
});

Deno.test('buildMail: 건별로 고정된 Message-ID 를 붙인다', async () => {
  const config = messageConfigFromEnv(env(BASE_ENV));
  const a = await buildMail(delivery(), config, NOW);
  const b = await buildMail(delivery(), config, NOW + 5);
  assertEquals(a.messageId, `<c1.${USER}@mail.dailywritingfriends.com>`);
  assertEquals(a.messageId, b.messageId);
});

Deno.test('describeSendError: 거부 사유는 남기고 주소는 가린다', () => {
  const described = describeSendError({
    code: 'EMESSAGE',
    command: 'DATA',
    responseCode: 550,
    response: '550 Domain not verified for owner@example.com, try again',
    message: 'raw message with owner@example.com',
  });
  assertEquals(described, 'code=EMESSAGE command=DATA responseCode=550 response="550 Domain not verified for <address>, try again"');
  assertEquals(described.includes('@'), false);
  assertEquals(describeSendError({ code: 'ETIMEDOUT', response: 42 }), 'code=ETIMEDOUT');
  assertEquals(describeSendError({ response: 'x'.repeat(500) }).length, 'response=""'.length + 300);
  assertEquals(describeSendError(new TypeError('x')), 'name=TypeError');
  assertEquals(describeSendError(null), 'name=object');
});

Deno.test('기본 발신 주소는 Resend 에서 검증된 mail 서브도메인이다', () => {
  assertEquals(DEFAULT_NEWSLETTER_FROM, '매글프 <news@mail.dailywritingfriends.com>');
});
