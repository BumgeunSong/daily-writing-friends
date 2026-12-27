import { vi } from 'vitest';
import { installDouble } from './installDouble';

type EnvValue = string | boolean | undefined;

/** import.meta.env 값을 테스트 하나 동안만 바꾼다. */
export function withEnv(values: Readonly<Record<string, EnvValue>>): void {
  installDouble<void>({
    install: () => {
      for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value as never);
    },
    teardown: () => vi.unstubAllEnvs(),
  });
}
