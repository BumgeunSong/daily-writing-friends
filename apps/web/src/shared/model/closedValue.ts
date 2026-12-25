import * as Sentry from '@sentry/react';
import type { ZodType } from 'zod';

/**
 * 결정 값(권한, 가시성, 동의)을 외부 입력에서 만드는 유일한 입구.
 * 알 수 없는 입력은 항상 `closedValue`(닫는 쪽 값)로 바꾸고 보고한다.
 * 호출처는 `as` 단언이나 `?? 기본값`을 쓰지 않아도 된다.
 */
export function parseClosed<T>(
  name: string,
  schema: ZodType<T>,
  closedValue: T,
): (raw: unknown) => T {
  return (raw) => {
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    Sentry.captureMessage(`Unknown ${name} value`, { level: 'warning', extra: { raw } });
    return closedValue;
  };
}

/** `*.closedValues.ts` 파일이 내보내는 등록 항목. 계약 테스트가 모든 항목에 fail-closed를 돌린다. */
export interface ClosedValueEntry<T = unknown> {
  name: string;
  parse: (raw: unknown) => T;
  closedValue: T;
  /** 유효한 입력과 파싱 결과. */
  validInputs: ReadonlyArray<readonly [input: unknown, expected: T]>;
}

export function defineClosedValue<T>(params: {
  name: string;
  schema: ZodType<T>;
  closedValue: T;
  validInputs: ReadonlyArray<readonly [unknown, T]>;
}): ClosedValueEntry<T> {
  return {
    name: params.name,
    parse: parseClosed(params.name, params.schema, params.closedValue),
    closedValue: params.closedValue,
    validInputs: params.validInputs,
  };
}
