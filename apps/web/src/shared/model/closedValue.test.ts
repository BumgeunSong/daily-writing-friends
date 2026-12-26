import * as Sentry from '@sentry/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { closedCatch } from './closedValue';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

enum Role {
  ADMIN = 'admin',
  GUEST = 'guest',
}

const roleSchema = z.nativeEnum(Role).catch(closedCatch('Role', Role.GUEST));

describe('closedCatch', () => {
  afterEach(() => {
    vi.mocked(Sentry.captureMessage).mockClear();
  });

  it('유효한 입력은 그대로 통과하고 보고하지 않는다', () => {
    expect(roleSchema.parse('admin')).toBe(Role.ADMIN);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it.each([['owner'], [''], [null], [undefined], [0], [{}], [[]], ['ADMIN']])(
    '알 수 없는 입력 %j는 닫는 값이 되고 보고된다',
    (raw) => {
      expect(roleSchema.parse(raw)).toBe(Role.GUEST);
      expect(Sentry.captureMessage).toHaveBeenCalledWith('Unknown Role value', {
        level: 'warning',
        extra: { raw },
      });
    },
  );

  it('객체 스키마 안의 필드도 그 필드만 닫는다', () => {
    const schema = z.object({ role: roleSchema, name: z.string() });
    expect(schema.parse({ role: 'owner', name: 'a' })).toEqual({ role: Role.GUEST, name: 'a' });
  });
});
