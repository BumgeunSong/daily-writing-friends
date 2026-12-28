import { createHash } from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { plainTextOf, sanitizeNoticeHtml } from '../notice/sanitize';

export type NewsletterKind = 'newsletter' | 'consent_request';

/** 사용자별로 발송 워커가 채우는 링크 자리. 값은 supabase/functions/_shared/newsletterMessage.ts 가 정한다. */
export const UNSUBSCRIBE_URL_PLACEHOLDER = '{{unsubscribe_url}}';
export const CONSENT_URL_PLACEHOLDER = '{{consent_url}}';

export const CONSENT_BUTTON_LABEL = '소식 메일 받기';
export const AD_PREFIX = '(광고)';
const DEFAULT_APP_URL = 'https://dailywritingfriends.com';
const DEFAULT_OPERATOR_INFO = '매일글쓰기친구들 · dailywritingfriends@gmail.com';
const SENDER_NAME = '매글푸들';
const AVATAR_PATH = '/maegeul-poodle-avatar.webp';

export interface TemplateConfig {
  appUrl: string;
  operatorInfo: string;
  /** 제목 앞에 "(광고)"를 붙일지. 법률 확인 전까지 기본은 끈다. */
  adPrefix: boolean;
}

export function templateConfigFromEnv(env: Record<string, string | undefined>): TemplateConfig {
  const read = (name: string) => env[name]?.trim() || undefined;
  return {
    appUrl: (read('NEWSLETTER_APP_URL') ?? DEFAULT_APP_URL).replace(/\/+$/, ''),
    operatorInfo: read('NEWSLETTER_OPERATOR_INFO') ?? DEFAULT_OPERATOR_INFO,
    adPrefix: read('NEWSLETTER_AD_PREFIX')?.toLowerCase() === 'true',
  };
}

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
  /** 본문을 정리하면서 입력과 달라졌는가. */
  bodyChanged: boolean;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const decodeEntities = (value: string) =>
  value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

export function buildSubject(subject: string, config: TemplateConfig): string {
  const clean = subject.trim();
  if (!config.adPrefix || clean.startsWith(AD_PREFIX)) return clean;
  return `${AD_PREFIX} ${clean}`;
}

/** 허용 태그만 남긴 본문 HTML 을 메일용으로 바꾼다. 앱 안 경로 링크는 메일에서 열리도록 절대 주소로 만든다. */
function toMailBody(bodyHtml: string, config: TemplateConfig) {
  const sanitized = sanitizeNoticeHtml(bodyHtml);
  return { html: sanitized.replace(/href="\/(?!\/)/g, `href="${config.appUrl}/`), changed: sanitized !== bodyHtml.trim() };
}

/** HTML 본문을 텍스트 파트로 바꾼다. 링크는 `글자 (주소)`로 풀어 쓴다. 입력은 sanitize-html 이 만든 정리된 HTML 이다. */
export function htmlToPlainText(html: string): string {
  const withLinks = html.replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_m, href: string, label: string) => {
    const text = plainTextOf(label);
    return text && decodeEntities(text) !== decodeEntities(href) ? `${text} (${href})` : href;
  });
  const withBreaks = withLinks
    .replace(/<\/(p|h1|h2|blockquote|ul|ol)>/g, '\n\n')
    .replace(/<\/li>/g, '\n')
    .replace(/<li>/g, '- ')
    .replace(/<(br|hr) ?\/?>/g, '\n');
  const stripped = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return decodeEntities(stripped).replace(/\n{3,}/g, '\n\n').trim();
}

const FONT = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif";

/**
 * 공통 틀. 위쪽은 매글푸들 아바타와 이름, 아래쪽 푸터에는 수신 거부 링크, 수신 이유, 운영자 정보가 들어간다.
 * 푸터는 이 함수가 붙이므로 admin 이 빠뜨릴 수 없다. 메일 클라이언트 호환을 위해 표 레이아웃과 인라인 스타일을 쓴다.
 */
export function renderMail(
  input: { kind: NewsletterKind; subject: string; bodyHtml: string; /** 동의 버튼 아래에 놓는 본문. 동의 요청에서만 쓴다. */ afterButtonHtml?: string },
  config: TemplateConfig
): RenderedMail {
  const subject = buildSubject(input.subject, config);
  const body = toMailBody(input.bodyHtml, config);
  const afterButton = input.kind === 'consent_request' && input.afterButtonHtml ? toMailBody(input.afterButtonHtml, config) : null;
  const avatarUrl = `${config.appUrl}${AVATAR_PATH}`;

  const consentButton =
    input.kind === 'consent_request'
      ? `<tr><td style="padding:8px 0 28px 0;"><a href="${CONSENT_URL_PLACEHOLDER}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;line-height:24px;padding:12px 24px;border-radius:8px;">${CONSENT_BUTTON_LABEL}</a></td></tr>`
      : '';

  const html = [
    '<!doctype html>',
    '<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:#f4f4f5;font-family:${FONT};color:#18181b;">`,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;"><tr><td align="center" style="padding:24px 12px;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;">',
    `<tr><td style="padding:24px 28px 8px 28px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:12px;"><img src="${escapeHtml(avatarUrl)}" width="40" height="40" alt="" style="display:block;border-radius:20px;"></td><td style="font-size:16px;font-weight:700;color:#18181b;">${SENDER_NAME}</td></tr></table></td></tr>`,
    `<tr><td style="padding:16px 28px 8px 28px;font-size:16px;line-height:1.7;color:#18181b;">${body.html}</td></tr>`,
    consentButton ? `<tr><td style="padding:0 28px;"><table role="presentation" cellpadding="0" cellspacing="0">${consentButton}</table></td></tr>` : '',
    afterButton ? `<tr><td style="padding:0 28px 8px 28px;font-size:16px;line-height:1.7;color:#18181b;">${afterButton.html}</td></tr>` : '',
    '<tr><td style="padding:20px 28px 28px 28px;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.6;color:#71717a;">',
    '매글프 회원이라 보내 드려요.<br>',
    `더 이상 받고 싶지 않다면 <a href="${UNSUBSCRIBE_URL_PLACEHOLDER}" style="color:#71717a;text-decoration:underline;">수신 거부</a>를 눌러 주세요.<br>`,
    escapeHtml(config.operatorInfo),
    '</td></tr>',
    '</table></td></tr></table></body></html>',
  ].join('');

  const text = [
    `${SENDER_NAME}`,
    '',
    htmlToPlainText(body.html),
    ...(input.kind === 'consent_request' ? ['', `${CONSENT_BUTTON_LABEL}: ${CONSENT_URL_PLACEHOLDER}`] : []),
    ...(afterButton ? ['', htmlToPlainText(afterButton.html)] : []),
    '',
    '--',
    '매글프 회원이라 보내 드려요.',
    `수신 거부: ${UNSUBSCRIBE_URL_PLACEHOLDER}`,
    config.operatorInfo,
  ].join('\n');

  return { subject, html, text, bodyChanged: body.changed || Boolean(afterButton?.changed) };
}

export function hasVisibleBody(bodyHtml: string): boolean {
  return plainTextOf(sanitizeNoticeHtml(bodyHtml)).length > 0;
}

/** 캠페인 키를 주지 않았을 때 쓰는 키. 같은 종류, 제목, 본문이면 같은 키라서 두 번 호출해도 한 캠페인이다. */
export function defaultCampaignKey(kind: NewsletterKind, mail: Pick<RenderedMail, 'subject' | 'html'>): string {
  const digest = createHash('sha256').update(`${kind}\0${mail.subject}\0${mail.html}`).digest('hex').slice(0, 32);
  return `auto-${kind}-${digest}`;
}
