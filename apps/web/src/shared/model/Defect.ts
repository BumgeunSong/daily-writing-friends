/**
 * 코드가 깨뜨린 불변식이나 있을 수 없는 상태. 실행 환경이 완벽해도 재현된다.
 * 종류를 모르는 에러도 결함으로 보고한다.
 */
export class Defect extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Defect';
  }
}

export function isDefect(error: unknown): error is Defect {
  return error instanceof Defect;
}
