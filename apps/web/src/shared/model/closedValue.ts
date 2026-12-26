import * as Sentry from '@sentry/react';
import type { ZodType } from 'zod';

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

export interface ClosedValueEntry<T = unknown> {
  name: string;
  parse: (raw: unknown) => T;
  closedValue: T;
  acceptedInputs: ReadonlyArray<readonly [input: unknown, parsed: T]>;
}

export function defineClosedValue<T>(params: {
  name: string;
  schema: ZodType<T>;
  closedValue: T;
  acceptedInputs: ReadonlyArray<readonly [unknown, T]>;
}): ClosedValueEntry<T> {
  return {
    name: params.name,
    parse: parseClosed(params.name, params.schema, params.closedValue),
    closedValue: params.closedValue,
    acceptedInputs: params.acceptedInputs,
  };
}
