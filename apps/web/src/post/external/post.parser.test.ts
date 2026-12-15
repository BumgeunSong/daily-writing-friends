import * as Sentry from '@sentry/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PostVisibility } from '@/post/model/Post';

import { parsePostVisibility } from './post.parser';

describe('parsePostVisibility', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes through MEMBERS', () => {
    expect(parsePostVisibility('members')).toBe(PostVisibility.MEMBERS);
  });

  it('passes through BOARD', () => {
    expect(parsePostVisibility('board')).toBe(PostVisibility.BOARD);
  });

  // 마이그레이션 뒤에는 DB에 'public'이 없다. 남아 있다면 모르는 값이므로 닫는다.
  it('fails closed to PRIVATE for the retired public value', () => {
    expect(parsePostVisibility('public')).toBe(PostVisibility.PRIVATE);
  });

  it('passes through PRIVATE', () => {
    expect(parsePostVisibility('private')).toBe(PostVisibility.PRIVATE);
  });

  // Visibility is an access-control field: unknown values must fail closed to
  // PRIVATE so a corrupted value hides a post rather than leaking it (#705).
  it('fails closed to PRIVATE for an unknown string', () => {
    expect(parsePostVisibility('leaked-by-bug')).toBe(PostVisibility.PRIVATE);
  });

  it('fails closed to PRIVATE for null', () => {
    expect(parsePostVisibility(null)).toBe(PostVisibility.PRIVATE);
  });

  it('fails closed to PRIVATE for undefined', () => {
    expect(parsePostVisibility(undefined)).toBe(PostVisibility.PRIVATE);
  });

  it('fails closed to PRIVATE for empty string', () => {
    expect(parsePostVisibility('')).toBe(PostVisibility.PRIVATE);
  });

  it('reports the unknown value to Sentry so the degrade is not silent', () => {
    const captureMessage = vi.spyOn(Sentry, 'captureMessage').mockReturnValue('');

    parsePostVisibility('leaked-by-bug');

    expect(captureMessage).toHaveBeenCalledWith('Unknown post visibility value', {
      level: 'warning',
      extra: { raw: 'leaked-by-bug' },
    });
  });
});
