import * as Sentry from '@sentry/react';

export function closedCatch<T>(name: string, closedValue: T) {
  return (context: { input: unknown }): T => {
    Sentry.captureMessage(`Unknown ${name} value`, {
      level: 'warning',
      extra: { raw: context.input },
    });
    return closedValue;
  };
}
