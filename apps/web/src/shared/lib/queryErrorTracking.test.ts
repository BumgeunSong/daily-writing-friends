import * as Sentry from '@sentry/react';
import type { Mutation, Query } from '@tanstack/react-query';
import { describe, it, expect, vi } from 'vitest';
import { DomainFailure } from '@/shared/model/DomainFailure';
import { EnvironmentFailure } from '@/shared/model/EnvironmentFailure';
import { getErrorMessage, trackMutationError, trackQueryError } from './queryErrorTracking';

vi.mock('@sentry/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@sentry/react')>();
  const scope = {
    setFingerprint: vi.fn(),
    setLevel: vi.fn(),
    setTag: vi.fn(),
    setContext: vi.fn(),
    setExtra: vi.fn(),
    setUser: vi.fn(),
  };
  return {
    ...actual,
    withScope: (callback: (scope: unknown) => void) => callback(scope),
    captureException: vi.fn(),
    captureMessage: vi.fn(),
    addBreadcrumb: vi.fn(),
    __scope: scope,
  };
});

describe('trackQueryError fingerprint', () => {
  it('더보기 쿼리는 독자와 작성자가 달라도 같은 Sentry 이슈로 묶인다', () => {
    const { setFingerprint } = (Sentry as unknown as { __scope: { setFingerprint: ReturnType<typeof vi.fn> } }).__scope;
    const fail = (viewerId: string, authorId: string) =>
      trackQueryError(new Error('boom'), {
        queryKey: ['moreFromAuthor', viewerId, authorId],
        state: { fetchFailureCount: 4 },
        queryHash: 'hash',
      } as unknown as Query<unknown, unknown, unknown, unknown[]>);

    fail('viewer-1', 'author-1');
    fail('viewer-2', 'author-2');

    const fingerprints = setFingerprint.mock.calls.map(([fingerprint]) => JSON.stringify(fingerprint));
    expect(new Set(fingerprints).size).toBe(1);
    expect(fingerprints[0]).not.toMatch(/viewer-|author-/);
  });
});

describe('getErrorMessage', () => {
  it('extracts message from standard Error', () => {
    expect(getErrorMessage(new Error('something broke'))).toBe('something broke');
  });

  it('extracts message from PostgrestError-shaped plain object', () => {
    const postgrestError = {
      message: 'permission denied for table notifications',
      details: 'some details',
      hint: '',
      code: '42501',
    };
    expect(getErrorMessage(postgrestError)).toBe('permission denied for table notifications');
  });

  it('extracts message from object with only message property', () => {
    expect(getErrorMessage({ message: 'custom error' })).toBe('custom error');
  });

  it('handles string errors', () => {
    expect(getErrorMessage('plain string error')).toBe('plain string error');
  });

  it('handles null', () => {
    expect(getErrorMessage(null)).toBe('null');
  });

  it('handles undefined', () => {
    expect(getErrorMessage(undefined)).toBe('undefined');
  });

  it('handles number errors', () => {
    expect(getErrorMessage(404)).toBe('404');
  });

  it('does NOT produce [object Object] for plain objects without message', () => {
    const result = getErrorMessage({ code: '42501', details: 'no message field' });
    expect(result).not.toBe('[object Object]');
  });

  it('uses JSON.stringify for plain objects without message', () => {
    const obj = { code: '42501' };
    expect(getErrorMessage(obj)).toBe(JSON.stringify(obj));
  });

  it('handles object with nested object as message property', () => {
    const obj = { message: { nested: 'value' } };
    expect(getErrorMessage(obj)).toBe(JSON.stringify({ nested: 'value' }));
  });
});

// 보고 정책 자체가 변경 대상이라 순수 판정(무엇을 Sentry로 보내는가)을 직접 검증한다.
describe('trackMutationError 보고 정책', () => {
  const failedMutation = { options: { mutationKey: ['updateUser'] }, state: {} } as unknown as Mutation<unknown, unknown, unknown, unknown>;

  it('제품 규칙이 거절한 도메인 실패는 Sentry 이슈로 보내지 않는다', () => {
    vi.mocked(Sentry.captureException).mockClear();

    trackMutationError(new DomainFailure('파일이 너무 큽니다.'), failedMutation);

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('종류를 알 수 없는 오류는 결함으로 보고 보낸다', () => {
    vi.mocked(Sentry.captureException).mockClear();

    trackMutationError(new Error('boom'), failedMutation);

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('환경 실패는 경고 수준으로 보고한다', () => {
    const { setLevel } = (Sentry as unknown as { __scope: { setLevel: ReturnType<typeof vi.fn> } }).__scope;
    vi.mocked(Sentry.captureException).mockClear();
    setLevel.mockClear();

    trackMutationError(new EnvironmentFailure('Failed to fetch'), failedMutation);

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(setLevel).toHaveBeenCalledWith('warning');
  });

  it('결함은 오류 수준으로 보고한다', () => {
    const { setLevel } = (Sentry as unknown as { __scope: { setLevel: ReturnType<typeof vi.fn> } }).__scope;
    setLevel.mockClear();

    trackMutationError(new Error('boom'), failedMutation);

    expect(setLevel).toHaveBeenCalledWith('error');
  });
});
