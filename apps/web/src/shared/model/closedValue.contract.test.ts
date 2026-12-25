import * as Sentry from '@sentry/react';
import { describe, expect, it, vi } from 'vitest';

import type { ClosedValueEntry } from './closedValue';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

// 레지스트리는 `*.closedValues.ts` 파일 이름 규칙으로 모은다. 새 파일도 자동으로 계약에 들어온다.
const modules = import.meta.glob<{ closedValues: ClosedValueEntry[] }>('/src/**/*.closedValues.ts', {
  eager: true,
});
const entries = Object.values(modules).flatMap((m) => m.closedValues);

const UNKNOWN_INPUTS: unknown[] = [
  'leaked-by-bug',
  'public',
  '',
  ' ',
  'MEMBERS',
  null,
  undefined,
  0,
  1,
  true,
  {},
  [],
  { toString: () => 'members' },
];

describe('결정 값 레지스트리 계약', () => {
  it('등록 항목이 하나 이상 있고 이름이 겹치지 않는다', () => {
    expect(entries.length).toBeGreaterThan(0);
    expect(new Set(entries.map((e) => e.name)).size).toBe(entries.length);
  });

  describe.each(entries.map((e) => [e.name, e] as const))('%s', (_name, entry) => {
    it.each(UNKNOWN_INPUTS.map((input) => [input]))('알 수 없는 입력 %j는 닫힌 값이 된다', (input) => {
      if (entry.validInputs.some(([valid]) => valid === input)) return;
      expect(entry.parse(input)).toBe(entry.closedValue);
    });

    it('알 수 없는 입력은 보고된다', () => {
      vi.mocked(Sentry.captureMessage).mockClear();
      entry.parse('__unknown__');
      expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    });

    it('유효한 입력은 그대로 통과하고 보고하지 않는다', () => {
      vi.mocked(Sentry.captureMessage).mockClear();
      for (const [input, expected] of entry.validInputs) {
        expect(entry.parse(input)).toBe(expected);
      }
      expect(Sentry.captureMessage).not.toHaveBeenCalled();
    });

    it('닫힌 값은 유효한 값 중 하나다', () => {
      expect(entry.validInputs.map(([, v]) => v)).toContain(entry.closedValue);
    });
  });
});
