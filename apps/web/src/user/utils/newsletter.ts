/** 뉴스레터 구독 상태. 행이 없는 미응답은 'none'이다. */
export type NewsletterStatus = 'none' | 'subscribed' | 'unsubscribed' | 'blocked';

export type NewsletterToggleSource = 'settings' | 'signup_form';

export function parseNewsletterStatus(value: unknown): NewsletterStatus {
  return value === 'subscribed' || value === 'unsubscribed' || value === 'blocked' ? value : 'none';
}

/** 본인 토글의 결과. 이메일이 없으면 상태가 바뀌지 않으므로 'no_email'이다. */
export type NewsletterToggleResult = NewsletterStatus | 'no_email';

export function parseNewsletterToggleResult(value: unknown): NewsletterToggleResult {
  return value === 'no_email' ? 'no_email' : parseNewsletterStatus(value);
}

export type NewsletterRowState =
  | 'loading'
  | 'error'
  | 'register-email'
  | 'check-email'
  | 'switch-on'
  | 'switch-off';

/**
 * 설정 행이 무엇을 보일지. 수신 거부는 설정에서 끈 것과 같은 '꺼짐'이다.
 * 이메일이 없으면 켤 수 없으므로 등록 버튼, 차단된 주소는 변경 버튼이다.
 */
export function resolveNewsletterRow(input: {
  isLoading: boolean;
  isError: boolean;
  hasEmail: boolean;
  status: NewsletterStatus;
}): NewsletterRowState {
  if (input.isLoading) return 'loading';
  if (input.isError) return 'error';
  if (!input.hasEmail) return 'register-email';
  if (input.status === 'blocked') return 'check-email';
  return input.status === 'subscribed' ? 'switch-on' : 'switch-off';
}

/**
 * 가입 폼에 체크박스를 보일지. 이미 구독 중이면 해제된 박스가 해지처럼 읽히므로 숨기고,
 * 이메일이 없거나 차단된 계정은 체크해도 소용이 없으므로 숨긴다.
 */
export function shouldShowNewsletterCheckbox(input: { hasEmail: boolean; status: NewsletterStatus }): boolean {
  if (!input.hasEmail) return false;
  return input.status === 'none' || input.status === 'unsubscribed';
}

export type NewsletterLinkPurpose = 'consent' | 'unsubscribe' | 'email_change';

/** 링크 페이지가 보이는 화면. */
export type NewsletterLinkView =
  | 'loading'
  | 'confirm'
  | 'done'
  | 'already'
  | 'resubscribed'
  | 'blocked'
  | 'no_email'
  | 'retry'
  | 'invalid';

/** 링크를 연 직후(GET) 상태로 첫 화면을 정한다. */
export function resolveInitialLinkView(purpose: NewsletterLinkPurpose, status: NewsletterStatus): NewsletterLinkView {
  // 이메일 확인은 새 주소를 확인하는 일이라 이전 주소의 차단과 무관하게 열린다. 확인하면 차단이 풀린다.
  if (purpose === 'email_change') return 'confirm';
  if (status === 'blocked') return 'blocked';
  if (purpose === 'consent') return status === 'subscribed' ? 'already' : 'confirm';
  return status === 'unsubscribed' ? 'already' : 'confirm';
}

export type NewsletterLinkAction = 'consent' | 'unsubscribe' | 'resubscribe' | 'confirm_email';

/** 버튼을 눌러 서버가 돌려준 상태로 다음 화면을 정한다. */
export function resolveViewAfterAction(action: NewsletterLinkAction, status: NewsletterStatus): NewsletterLinkView {
  if (action === 'confirm_email') return status === 'subscribed' ? 'done' : 'confirm';
  if (status === 'blocked') return 'blocked';
  if (action === 'resubscribe') return status === 'subscribed' ? 'resubscribed' : 'confirm';
  if (action === 'consent') return status === 'subscribed' ? 'done' : 'confirm';
  return status === 'unsubscribed' ? 'done' : 'confirm';
}

/** 서버 장애나 예상 밖 에러처럼 사용자가 고칠 수 없는 실패를 알리는 문구. 뉴스레터 설정의 모든 화면이 같은 문구를 쓴다. */
export const NEWSLETTER_DEFECT_MESSAGE = '잠시 문제가 생겼어요. 다시 시도해주세요. 그래도 문제가 계속되면 주인장에게 알려주세요';
