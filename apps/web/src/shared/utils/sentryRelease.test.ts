import { describe, expect, it } from 'vitest';
import { resolveSentryRelease } from './sentryRelease';

const CI_SHA = 'fa681af1c0ffee0123456789abcdef0123456789';
const LOCAL_SHA = '1234567';

describe('resolveSentryRelease', () => {
  it('CI 커밋 SHA의 앞 7자로 이름을 만든다', () => {
    expect(resolveSentryRelease({ ciSha: CI_SHA })).toBe('web@fa681af');
  });

  it('CI 값이 있으면 로컬 값보다 우선한다', () => {
    expect(resolveSentryRelease({ ciSha: CI_SHA, localSha: LOCAL_SHA })).toBe('web@fa681af');
  });

  it('CI 값이 비어 있으면 로컬 SHA로 대체한다', () => {
    expect(resolveSentryRelease({ ciSha: '', localSha: `${LOCAL_SHA}\n` })).toBe('web@1234567');
  });

  it('SHA가 없으면 릴리스를 만들지 않는다', () => {
    expect(resolveSentryRelease({})).toBeUndefined();
    expect(resolveSentryRelease({ ciSha: '  ', localSha: '' })).toBeUndefined();
  });

  it('SHA 모양이 아닌 값은 버린다', () => {
    expect(resolveSentryRelease({ ciSha: 'not-a-sha', localSha: 'fatal: not a git repository' })).toBeUndefined();
  });

  it('대문자 SHA도 소문자로 맞춘다', () => {
    expect(resolveSentryRelease({ ciSha: 'FA681AF1' })).toBe('web@fa681af');
  });
});
