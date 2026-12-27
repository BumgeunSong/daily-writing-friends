import { afterEach, beforeEach } from 'vitest';

/**
 * 공인 double의 유일한 설치 통로다. describe 본문이나 파일 최상단에서 부른다.
 * 정리 함수가 타입상 필수이고 beforeEach/afterEach 등록은 여기서만 일어나므로, 테스트마다 새로 설치되고 반드시 정리된다.
 * 돌려주는 API는 관찰과 구동용이며 호출 기록(calls 등)은 포함하지 않는다.
 */
export interface DoubleDefinition<Api> {
  readonly install: () => Api;
  readonly teardown: () => void;
}

export function installDouble<Api>(definition: DoubleDefinition<Api>): Api {
  let current: Api | undefined;
  beforeEach(() => {
    current = definition.install();
  });
  afterEach(() => {
    current = undefined;
    definition.teardown();
  });
  return new Proxy({} as object, {
    get: (_target, property) => {
      if (current === undefined) throw new Error('double은 테스트 안에서만 쓸 수 있다.');
      return Reflect.get(current as object, property);
    },
  }) as Api;
}

/**
 * 등록된 입력에만 답하는 조회 함수다. 등록되지 않은 입력은 조용한 기본값 없이 던진다.
 * 테스트가 모르는 입력으로 조용히 통과하면 코드가 바뀌어도 초록이 유지되기 때문이다.
 */
export function registeredLookup<Key extends string, Value>(
  name: string,
  registered: Readonly<Record<Key, Value>>,
): (input: string) => Value {
  return (input) => {
    if (!Object.keys(registered).includes(input)) {
      const known = Object.keys(registered).join(', ') || '(없음)';
      throw new Error(`${name}에 등록되지 않은 입력: ${input}. 등록된 입력: ${known}`);
    }
    return registered[input as Key];
  };
}
