/**
 * 매글푸들 공지의 순수 규칙. 앱 렌더링과 `scripts/admin` 운영 스크립트가 함께 쓰므로
 * 어떤 모듈도 import하지 않는다. DB CHECK 제약(20261208000100_add_maegeul_poodle_notice.sql)과
 * 같은 규칙이어야 한다.
 */

/** 로그인할 수 없는 매글푸들 user의 고정 id. 환경과 무관하게 같다. */
export const MAEGEUL_POODLE_USER_ID = '00000000-0000-4000-8000-00000000d001';
export const MAEGEUL_POODLE_NAME = '매글푸들';
export const MAEGEUL_POODLE_AVATAR_URL = '/maegeul-poodle-avatar.webp';

/** 뱃지 문구와 CTA 라벨의 최대 글자 수. */
export const NOTICE_TEXT_MAX_LENGTH = 20;
const NOTICE_URL_MAX_LENGTH = 2048;

export function isMaegeulPoodle(userId: string | null | undefined): boolean {
  return userId === MAEGEUL_POODLE_USER_ID;
}

export interface NoticeCtaTarget {
  kind: 'internal' | 'external';
  href: string;
}

// 공백, 제어문자, 역슬래시는 어떤 위치에서도 허용하지 않는다.
const FORBIDDEN_URL_CHARS = /[\s\\]/;
const hasControlChar = (text: string) => [...text].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f);
// "/"로 시작하되 "//"(프로토콜 상대)는 제외한다.
const INTERNAL_PATH = /^\/(?!\/)/;
const EXTERNAL_HTTPS = /^https:\/\/[^/]/;

/**
 * CTA 링크를 해석한다. 앱 내부 경로 또는 https만 허용하고 나머지(javascript:, data:,
 * http:, 프로토콜 상대 URL 등)는 null이다. 렌더링 직전에도 이 함수를 거치므로 DB에 잘못된 값이
 * 들어가 있어도 위험한 링크는 만들어지지 않는다.
 */
export function parseNoticeCtaUrl(url: string | null | undefined): NoticeCtaTarget | null {
  if (!url || url.length > NOTICE_URL_MAX_LENGTH || FORBIDDEN_URL_CHARS.test(url) || hasControlChar(url)) return null;
  if (INTERNAL_PATH.test(url)) return { kind: 'internal', href: url };
  if (EXTERNAL_HTTPS.test(url)) return { kind: 'external', href: url };
  return null;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

function validateNoticeText(raw: string, fieldName: string): Validation<string> {
  const value = raw.trim();
  if (value.length === 0) return { ok: false, error: `${fieldName}은(는) 비워 둘 수 없습니다.` };
  const length = [...value].length;
  if (length > NOTICE_TEXT_MAX_LENGTH) {
    return {
      ok: false,
      error: `${fieldName}은(는) 최대 ${NOTICE_TEXT_MAX_LENGTH}자입니다. 현재 ${length}자입니다.`,
    };
  }
  return { ok: true, value };
}

export const validateNoticeBadge = (raw: string) => validateNoticeText(raw, '뱃지 문구');
export const validateNoticeCtaLabel = (raw: string) => validateNoticeText(raw, 'CTA 라벨');

export interface NoticeCta {
  label: string;
  url: string;
}

/** 라벨과 링크는 함께 있거나 함께 없어야 한다. */
export function validateNoticeCta(input: {
  label?: string;
  url?: string;
}): Validation<NoticeCta | null> {
  const hasLabel = input.label !== undefined;
  const hasUrl = input.url !== undefined;
  if (!hasLabel && !hasUrl) return { ok: true, value: null };
  if (!hasLabel || !hasUrl) {
    return { ok: false, error: 'CTA는 --cta-label과 --cta-url을 함께 지정해야 합니다.' };
  }

  const label = validateNoticeCtaLabel(input.label!);
  if (!label.ok) return label;
  if (!parseNoticeCtaUrl(input.url)) {
    return {
      ok: false,
      error: `CTA 링크는 "/"로 시작하는 앱 내부 경로 또는 https:// 주소만 허용합니다. 받은 값: ${input.url}`,
    };
  }
  return { ok: true, value: { label: label.value, url: input.url! } };
}

/** 매글푸들 이름 사칭을 막는 DB 트리거(reject_maegeul_poodle_name)와 같은 정규화로 비교한다. */
export function isMaegeulPoodleName(name: string | null | undefined): boolean {
  if (!name) return false;
  return name.toLowerCase().replace(/[\s\u200b-\u200d\u2060\ufeff]/g, '') === MAEGEUL_POODLE_NAME;
}

export const RESERVED_NAME_MESSAGE = `"${MAEGEUL_POODLE_NAME}"은 공지 캐릭터의 이름이라 사용할 수 없어요. 다른 이름을 입력해 주세요.`;

/** DB 트리거가 던진 사칭 방지 오류(check_violation)인지 본다. */
export function isReservedNameError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === '23514' && typeof message === 'string' && message.includes(MAEGEUL_POODLE_NAME);
}
