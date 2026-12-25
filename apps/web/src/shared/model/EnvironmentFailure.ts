/**
 * 실행 환경이 만든 실패(네트워크 끊김, 서버 일시 장애, 브라우저 저장소 종료 등).
 * 코드가 완벽해도 생기므로 결함이 아니다. 경고 수준으로 묶어 보고한다.
 */
export class EnvironmentFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvironmentFailure';
  }
}

export function isEnvironmentFailure(error: unknown): error is EnvironmentFailure {
  return error instanceof EnvironmentFailure;
}
