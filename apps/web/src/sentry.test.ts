import * as Sentry from '@sentry/react';
import { describe, expect, it, vi } from 'vitest';
import { initSentry, isDevelopmentFirebaseError } from './sentry';

const firebaseEvent = (environment: string, type = 'FirebaseError'): Sentry.Event => ({
  environment,
  exception: { values: [{ type, value: 'Installations: API key not valid (installations/request-failed)' }] },
});

describe('isDevelopmentFirebaseError', () => {
  it('development 환경의 FirebaseError면 true를 반환한다', () => {
    expect(isDevelopmentFirebaseError(firebaseEvent('development'))).toBe(true);
  });

  it('production 환경의 FirebaseError면 false를 반환한다', () => {
    expect(isDevelopmentFirebaseError(firebaseEvent('production'))).toBe(false);
  });

  it('development 환경이어도 FirebaseError가 아니면 false를 반환한다', () => {
    expect(isDevelopmentFirebaseError(firebaseEvent('development', 'TypeError'))).toBe(false);
  });

  it('예외 정보가 없으면 false를 반환한다', () => {
    expect(isDevelopmentFirebaseError({ environment: 'development' })).toBe(false);
  });
});

// 보고 정책 자체가 변경 대상이라, SDK에 넘기는 무시 목록이 환경 실패 문구를 거르는지만 확인한다.
describe('initSentry ignoreErrors', () => {
  const configuredIgnoreErrors = (): string[] => {
    vi.mocked(Sentry.init).mockClear();
    initSentry();
    return (vi.mocked(Sentry.init).mock.calls[0][0]?.ignoreErrors ?? []) as string[];
  };
  const isIgnored = (message: string) =>
    configuredIgnoreErrors().some((pattern) => message.includes(pattern));

  it.each([
    'Transition was aborted because of invalid state. Document hidden',
    'View transition was skipped because document visibility state is hidden',
  ])('탭이 숨겨져 브라우저가 중단한 화면 전환은 보고하지 않는다: %s', (message) => {
    expect(isIgnored(message)).toBe(true);
  });

  it('그 밖의 오류는 무시하지 않는다', () => {
    expect(isIgnored('Cannot read properties of undefined')).toBe(false);
  });
});
