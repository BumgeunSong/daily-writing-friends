import * as Sentry from '@sentry/react';
import type { Query } from '@tanstack/react-query';
import { describe, it, expect, vi } from 'vitest';
import { getErrorMessage, trackQueryError } from './queryErrorTracking';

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
