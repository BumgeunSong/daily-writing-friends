const SCOPE_LABELS: Record<string, string> = {
  openid: '내 매글프 계정 확인',
  email: '이메일 주소 확인',
  profile: '이름과 프로필 사진 확인',
};

/** 알려진 scope는 쉬운 말로 바꾸고, 모르는 scope는 이름 그대로 보여 준다. */
export function describeScopes(scopes: string[]): string[] {
  return scopes.map((scope) => SCOPE_LABELS[scope] ?? scope);
}

/** 승인 화면에 보여 줄 "어디로 돌아가는지". 클라이언트 이름은 누구나 지을 수 있어서 도메인이 신뢰 단서다. */
export function redirectHost(redirectUri: string): string {
  try {
    return new URL(redirectUri).host;
  } catch {
    return redirectUri;
  }
}

/** Supabase가 돌려준 redirect_url로 이동하기 전 검사. javascript: 같은 스킴으로 이동하지 않는다. */
export function isSafeRedirectUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/** 승인 결과를 들고 클라이언트 앱으로 돌아간다. 안전하지 않은 주소면 이동하지 않고 에러를 던진다. */
export function leaveTo(url: string): void {
  if (!isSafeRedirectUrl(url)) throw new Error('돌아갈 주소가 올바르지 않아요.');
  window.location.assign(url);
}
