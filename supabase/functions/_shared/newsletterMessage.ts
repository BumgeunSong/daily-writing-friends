// 대기열의 한 건을 실제 메일로 만든다. 순수 함수라서 시계와 비밀은 밖에서 받는다.
// 캠페인 HTML 은 MCP 가 공통 틀까지 입혀서 저장한다. 여기서는 사용자별 링크만 채우고 헤더를 붙인다.
import { signConsentToken, signUnsubscribeToken } from '../newsletter-subscription/_token.ts';
import type { OutgoingMail } from './mailer.ts';

/** Resend 에서 도메인 검증을 마친 mail 서브도메인이다. 검증되지 않은 도메인으로 보내면 수신 서버가 메시지 단계에서 거부한다. */
export const DEFAULT_NEWSLETTER_FROM = '매글프 <news@mail.dailywritingfriends.com>';
export const DEFAULT_NEWSLETTER_APP_URL = 'https://dailywritingfriends.com';

export interface MessageConfig {
  from: string;
  replyTo?: string;
  /** 동의, 수신 거부 페이지가 있는 웹 앱 주소. */
  appUrl: string;
  /** newsletter-subscription 함수가 공개된 주소. 메일 앱의 원클릭 수신 거부가 여기로 POST 한다. */
  functionsBaseUrl: string;
  tokenSecret: string;
}

export interface QueuedMail {
  campaignId: string;
  userId: string;
  email: string;
  subject: string;
  html: string;
  textBody: string;
}

type EnvReader = (name: string) => string | undefined;

const trimmed = (env: EnvReader, name: string) => env(name)?.trim() || undefined;
const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, '');

export function messageConfigFromEnv(env: EnvReader): MessageConfig {
  const tokenSecret = trimmed(env, 'NEWSLETTER_TOKEN_SECRET');
  if (!tokenSecret) throw new Error('NEWSLETTER_TOKEN_SECRET is not configured');
  const supabaseUrl = trimmed(env, 'SUPABASE_URL');
  const functionsBaseUrl = trimmed(env, 'NEWSLETTER_FUNCTIONS_BASE_URL') ?? (supabaseUrl ? `${supabaseUrl}/functions/v1` : undefined);
  if (!functionsBaseUrl) throw new Error('NEWSLETTER_FUNCTIONS_BASE_URL or SUPABASE_URL is required');
  return {
    from: trimmed(env, 'NEWSLETTER_FROM') ?? DEFAULT_NEWSLETTER_FROM,
    replyTo: trimmed(env, 'NEWSLETTER_REPLY_TO'),
    appUrl: withoutTrailingSlash(trimmed(env, 'NEWSLETTER_APP_URL') ?? DEFAULT_NEWSLETTER_APP_URL),
    functionsBaseUrl: withoutTrailingSlash(functionsBaseUrl),
    tokenSecret,
  };
}

/** 발신 주소의 도메인. `이름 <a@b.c>`와 `a@b.c` 형태를 모두 읽는다. */
export function senderDomain(from: string): string {
  const match = from.match(/@([^>\s]+)>?\s*$/);
  return match ? match[1] : 'localhost';
}

export async function buildMail(mail: QueuedMail, config: MessageConfig, nowSeconds: number): Promise<OutgoingMail> {
  const unsubscribeToken = await signUnsubscribeToken(mail.userId, config.tokenSecret);
  const consentToken = await signConsentToken(mail.userId, config.tokenSecret, nowSeconds);
  const links: Record<string, string> = {
    '{{unsubscribe_url}}': `${config.appUrl}/newsletter/unsubscribe?token=${unsubscribeToken}`,
    '{{consent_url}}': `${config.appUrl}/newsletter/consent?token=${consentToken}`,
  };
  const fill = (template: string) =>
    Object.entries(links).reduce((text, [placeholder, url]) => text.replaceAll(placeholder, url), template);

  return {
    from: config.from,
    ...(config.replyTo ? { replyTo: config.replyTo } : {}),
    to: mail.email,
    // 건별로 고정한 Message-ID. 같은 건이 재가져가기로 한 번 더 나가도(at-least-once) 받는 쪽이 같은 메일로 알아보고 합칠 수 있다.
    messageId: `<${mail.campaignId}.${mail.userId}@${senderDomain(config.from)}>`,
    subject: mail.subject,
    html: fill(mail.html),
    text: fill(mail.textBody),
    headers: {
      // RFC 8058: https URL 하나와 One-Click 헤더. 메일 앱의 "구독 취소"가 이 주소로 POST 한다.
      'List-Unsubscribe': `<${config.functionsBaseUrl}/newsletter-subscription?token=${unsubscribeToken}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
