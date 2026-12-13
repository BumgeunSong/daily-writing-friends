import { afterEach, describe, expect, it } from 'vitest';
import { readTrimmedEnv } from './env';

afterEach(() => {
  delete process.env.TRIM_TEST;
});

describe('readTrimmedEnv', () => {
  it('앞뒤 공백과 개행을 뗀다', () => {
    process.env.TRIM_TEST = ' \n value\r\n ';
    expect(readTrimmedEnv('TRIM_TEST')).toBe('value');
  });

  it('trim 뒤 비면 미설정으로 본다', () => {
    process.env.TRIM_TEST = ' \n';
    expect(readTrimmedEnv('TRIM_TEST')).toBeUndefined();
    delete process.env.TRIM_TEST;
    expect(readTrimmedEnv('TRIM_TEST')).toBeUndefined();
  });
});
