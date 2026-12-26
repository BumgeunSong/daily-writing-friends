/**
 * 의도한 삼킴 전용 헬퍼. 에러를 버리는 이유를 인자로 반드시 받는다.
 * 이유는 호출처의 코드 리뷰에서 읽히도록 남기고, 런타임 동작에는 쓰지 않는다.
 * `local/no-swallowed-error`가 이유가 없거나 빈 문자열인 호출을 막는다.
 */
export function swallowError<T>(promise: Promise<T>, _reason: string): Promise<T | undefined> {
  // 이 파일이 삼킴이 허용되는 유일한 자리다. 이유 인자가 호출처에 의도를 남긴다.
  // eslint-disable-next-line local/no-swallowed-error
  return promise.catch(() => undefined);
}

/** 동기 코드용 swallowError. 던지면 `fallback`을 돌려준다. */
export function swallowSync<T, F = undefined>(
  fn: () => T,
  _reason: string,
  fallback?: F,
): T | F | undefined {
  try {
    return fn();
    // eslint-disable-next-line local/no-swallowed-error
  } catch {
    return fallback;
  }
}
