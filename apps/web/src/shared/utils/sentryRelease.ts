const RELEASE_PREFIX = 'web@';
const SHA_LENGTH = 7;
const FULL_OR_SHORT_SHA = /^[0-9a-f]{7,40}$/i;

interface SentryReleaseSources {
  /** 배포 중인 커밋. CI가 넘긴다. */
  ciSha?: string;
  /** 로컬 git HEAD. CI 값이 없을 때만 쓴다. */
  localSha?: string;
}

/**
 * Sentry 릴리스 이름(`web@<7자 SHA>`)을 만든다.
 * 플러그인(소스맵 업로드)과 SDK(이벤트 태깅)가 같은 값을 쓰도록 이 함수 하나로만 계산한다.
 * 쓸 수 있는 SHA가 없으면 undefined를 돌려주고, 호출하는 쪽은 릴리스를 설정하지 않는다.
 */
export function resolveSentryRelease({ ciSha, localSha }: SentryReleaseSources): string | undefined {
  for (const candidate of [ciSha, localSha]) {
    const sha = candidate?.trim();
    if (sha && FULL_OR_SHORT_SHA.test(sha)) {
      return `${RELEASE_PREFIX}${sha.slice(0, SHA_LENGTH).toLowerCase()}`;
    }
  }
  return undefined;
}
