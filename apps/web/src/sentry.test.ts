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
});
