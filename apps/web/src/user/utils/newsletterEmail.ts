import type { NewsletterStatus } from '@/user/utils/newsletter';

/** DB 함수(newsletter_email_change_request)와 같은 기준이다. 서버가 최종으로 다시 확인한다. */
const EMAIL_PATTERN = /^[^@\s<>,;:"'()[\]\\]+@[^@\s<>,;:"'()[\]\\]+\.[^@\s<>,;:"'()[\]\\]+$/;
const MAX_EMAIL_LENGTH = 254;

export function isPlausibleEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email);
}

export function isSameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export const REJECTED_OUTCOMES = ['throttled', 'unchanged', 'invalid_email', 'no_pending'] as const;
export type EmailChangeRejection = (typeof REJECTED_OUTCOMES)[number];

export interface AddressRowInput {
  currentEmail: string;
  status: NewsletterStatus;
}

/**
 * 지금 받는 주소 행이 보일 모습.
 * - receiving: 이 주소로 뉴스레터를 받고 있다(초록 점)
 * - idle: 주소는 있지만 구독이 꺼져 있다
 * - needs-attention: 주소가 없거나 막혀서 바꿔야 한다(주황 경고)
 */
export type AddressRowKind = 'receiving' | 'idle' | 'needs-attention';

export function resolveAddressRow({ currentEmail, status }: AddressRowInput): AddressRowKind {
  if (currentEmail.trim() === '' || status === 'blocked') return 'needs-attention';
  return status === 'subscribed' ? 'receiving' : 'idle';
}

/** 확인 링크 페이지의 버튼 문구. 구독이 꺼져 있으면 주소 확인이 곧 구독 동의라고 버튼에서 밝힌다. */
export function confirmButtonLabel(status: NewsletterStatus): string {
  return status === 'subscribed' ? '이 주소로 받기' : '확인하고 구독하기';
}

export function requestFailureMessage(outcome: EmailChangeRejection): string {
  switch (outcome) {
    case 'throttled':
      return '잠시 뒤에 다시 시도해 주세요';
    case 'unchanged':
      return '지금 받는 주소와 같아요';
    case 'invalid_email':
      return '이메일 주소를 확인해 주세요';
    case 'no_pending':
      return '확인을 기다리는 주소가 없어요';
  }
}
