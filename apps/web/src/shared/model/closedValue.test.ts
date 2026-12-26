import * as Sentry from '@sentry/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { parseClosed } from './closedValue';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

const parseRole = parseClosed('Role', z.enum(['admin', 'member', 'guest']), 'guest');

describe('parseClosed', () => {
  afterEach(() => {
    vi.mocked(Sentry.captureMessage).mockClear();
  });

  it('유효한 입력은 그대로 통과하고 보고하지 않는다', () => {
    expect(parseRole('admin')).toBe('admin');
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it.each([['owner'], [''], [null], [undefined], [0], [{}], [[]], ['ADMIN']])(
    '알 수 없는 입력 %j는 닫는 값이 되고 보고된다',
    (raw) => {
      expect(parseRole(raw)).toBe('guest');
      expect(Sentry.captureMessage).toHaveBeenCalledWith('Unknown Role value', {
        level: 'warning',
        extra: { raw },
      });
    },
  );
});
