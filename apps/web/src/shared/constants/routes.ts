/**
 * 라우트 경로 상수
 */
export const ROUTES = {
  /** 보드 목록 페이지 */
  BOARDS: '/boards',
  /** 인트로(가입 안내) 페이지 */
  JOIN: '/join',
  /** 가입 폼 페이지 */
  JOIN_FORM: '/join/form',
  /** 기존 사용자 신청 폼 */
  JOIN_FORM_ACTIVE_USER: '/join/form/active-user',
  /** 이미 다음 기수를 신청한 사람에게 보여 주는 안내 페이지 */
  JOIN_ALREADY_APPLIED: '/join/already-applied',
  /** 통합 온보딩 페이지 (프로필 + 기수 신청) */
  ONBOARDING: '/join/onboarding',
  /** 신청 완료 페이지 */
  JOIN_COMPLETE: '/join/complete',
  /** 통합 로그인 페이지 (Google + 이메일) */
  LOGIN: '/login',
  /** 이메일 회원가입 페이지 */
  SIGNUP: '/signup',
  /** 이메일 인증 대기 페이지 */
  VERIFY_EMAIL: '/verify-email',
  /** 비밀번호 재설정 요청 페이지 */
  FORGOT_PASSWORD: '/forgot-password',
  /** 비밀번호 재설정 확정 페이지 (recovery 세션) */
  SET_PASSWORD: '/set-password',
  /** 사용자 설정 메인 페이지 */
  USER_SETTINGS: '/user/settings',
  /** 설정 - 로그인 수단 추가 페이지 (이메일/비밀번호 추가) */
  ADD_LOGIN_METHOD: '/settings/add-login-method',
  /** 설정 - 비밀번호 변경 페이지 */
  CHANGE_PASSWORD: '/settings/change-password',
  /** 설정 - 카카오톡 오픈채팅 참여 안내 페이지 */
  OPENCHAT: '/settings/openchat',
  /** 설정 - 뉴스레터 수신 이메일 등록·변경 화면 */
  NEWSLETTER_EMAIL: '/settings/newsletter',
  /** 메일의 동의 링크가 여는 공개 페이지 (로그인 없음) */
  NEWSLETTER_CONSENT: '/newsletter/consent',
  /** 확인 메일의 링크가 여는 공개 페이지 (로그인 없음) */
  NEWSLETTER_EMAIL_CONFIRM: '/newsletter/email',
  /** 메일의 수신 거부 링크가 여는 공개 페이지 (로그인 없음) */
  NEWSLETTER_UNSUBSCRIBE: '/newsletter/unsubscribe',
  /** 개인정보 처리방침 공개 페이지 (로그인 없음) */
  PRIVACY: '/privacy',
} as const;

/** 특정 사용자의 프로필 페이지 경로. userId를 인코딩해 URL에 안전하게 삽입한다. */
export const userProfilePath = (userId: string) => `/user/${encodeURIComponent(userId)}`;
