import { isDefect } from './Defect';
import { isDomainFailure } from './DomainFailure';
import { isEnvironmentFailure } from './EnvironmentFailure';

export type FailureKind = 'domain' | 'environment' | 'defect';

/** 분류가 없는 에러는 결함으로 본다. 보고가 빠지는 쪽보다 과한 쪽이 안전하다. */
export function classifyFailure(error: unknown): FailureKind {
  if (isDomainFailure(error)) return 'domain';
  if (isEnvironmentFailure(error)) return 'environment';
  if (isDefect(error)) return 'defect';
  return 'defect';
}

/** 도메인 실패는 제품 규칙의 정상 거절이라 Sentry 이슈로 만들지 않는다. */
export function shouldReportFailure(error: unknown): boolean {
  return classifyFailure(error) !== 'domain';
}
