import { describe, expect, it } from 'vitest';

import { Defect } from './Defect';
import { DomainFailure } from './DomainFailure';
import { EnvironmentFailure } from './EnvironmentFailure';
import { classifyFailure, shouldReportFailure } from './failureKind';

describe('classifyFailure', () => {
  it('베이스 클래스로 종류를 정한다', () => {
    expect(classifyFailure(new DomainFailure('x'))).toBe('domain');
    expect(classifyFailure(new EnvironmentFailure('x'))).toBe('environment');
    expect(classifyFailure(new Defect('x'))).toBe('defect');
  });

  it('하위 클래스도 베이스의 종류를 따른다', () => {
    class OfflineFailure extends EnvironmentFailure {}
    expect(classifyFailure(new OfflineFailure('x'))).toBe('environment');
  });

  it('분류가 없는 에러는 결함이다', () => {
    expect(classifyFailure(new Error('x'))).toBe('defect');
    expect(classifyFailure('문자열')).toBe('defect');
  });

  it('도메인 실패만 보고하지 않는다', () => {
    expect(shouldReportFailure(new DomainFailure('x'))).toBe(false);
    expect(shouldReportFailure(new EnvironmentFailure('x'))).toBe(true);
    expect(shouldReportFailure(new Defect('x'))).toBe(true);
    expect(shouldReportFailure(new Error('x'))).toBe(true);
  });
});
