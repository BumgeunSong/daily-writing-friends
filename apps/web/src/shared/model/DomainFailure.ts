/**
 * 제품 규칙이 사용자 입력을 거절한 실패(파일 크기 초과, 예약된 이름 등).
 * 코드의 결함이 아니므로 Sentry 이슈로 보내지 않고, 사용자에게 사유를 화면으로 알린다.
 */
export class DomainFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainFailure';
  }
}

export function isDomainFailure(error: unknown): error is DomainFailure {
  return error instanceof DomainFailure;
}
