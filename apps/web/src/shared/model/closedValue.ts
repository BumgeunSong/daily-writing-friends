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
