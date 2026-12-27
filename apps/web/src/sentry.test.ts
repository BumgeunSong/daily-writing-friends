import * as Sentry from '@sentry/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initSentry } from './sentry';

const initOptions = () => {
  vi.mocked(Sentry.init).mockClear();
  initSentry();
  return vi.mocked(Sentry.init).mock.calls[0][0];
};

afterEach(() => {
  vi.unstubAllEnvs();
});

// 보고 정책 자체가 변경 대상이라, SDK에 넘기는 설정이 무엇을 보내는지만 확인한다.
describe('initSentry 전송 정책', () => {
  it('개발 환경에서는 이벤트를 보내지 않는다', () => {
    vi.stubEnv('DEV', true);

    expect(initOptions()?.enabled).toBe(false);
  });

  it('운영 환경에서는 이벤트를 보낸다', () => {
    vi.stubEnv('DEV', false);

    expect(initOptions()?.enabled).toBe(true);
  });

  it('프로덕션 빌드여도 VITE_SENTRY_DISABLED=true로 빌드했으면 이벤트를 보내지 않는다', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_SENTRY_DISABLED', 'true');

    expect(initOptions()?.enabled).toBe(false);
  });
});

describe('initSentry ignoreErrors', () => {
  const configuredIgnoreErrors = (): string[] =>
    (initOptions()?.ignoreErrors ?? []) as string[];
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
