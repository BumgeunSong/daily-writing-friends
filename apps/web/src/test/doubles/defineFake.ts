import { afterEach, beforeEach } from 'vitest';

/**
 * 공인 fake의 유일한 정의 통로다. 이름 규칙은 `fake<대체하는 대상>`이다. describe 본문이나 파일 최상단에서 부른다.
 * 정리 함수가 타입상 필수이고 beforeEach/afterEach 등록은 여기서만 일어나므로, 테스트마다 새로 설치되고 반드시 정리된다.
 * 돌려주는 API는 관찰과 구동용이며 호출 기록(calls 등)은 포함하지 않는다.
 */
export interface FakeDefinition<Api> {
  readonly install: () => Api;
  readonly teardown: () => void;
}

const misses: string[] = [];

export function defineFake<Api>(definition: FakeDefinition<Api>): Api {
  let current: Api | undefined;
  beforeEach(() => {
    current = definition.install();
  });
  afterEach(() => {
    current = undefined;
    definition.teardown();
    const missed = misses.splice(0);
    if (missed.length > 0) throw new Error(`테스트 중 미등록 입력이 있었다: ${missed.join('; ')}`);
  });
  return new Proxy({} as object, {
    get: (_target, property) => {
      if (current === undefined) throw new Error('fake는 테스트 안에서만 쓸 수 있다.');
      return Reflect.get(current as object, property);
    },
  }) as Api;
}

/**
 * 등록된 입력에만 답하는 조회 함수다. 등록되지 않은 입력은 조용한 기본값 없이 던진다.
 * 테스트가 모르는 입력으로 조용히 통과하면 코드가 바뀌어도 초록이 유지되기 때문이다.
 * 던진 에러를 호출 코드가 삼켜도 기록이 남아, 그 테스트의 afterEach에서 실패한다.
 */
export function respondOnlyTo<Key extends string, Value>(
  name: string,
  registered: Readonly<Record<Key, Value>>,
  missSink: string[] = misses,
): (input: string) => Value {
  return (input) => {
    if (!Object.keys(registered).includes(input)) {
      const known = Object.keys(registered).join(', ') || '(없음)';
      const message = `${name}에 등록되지 않은 입력: ${input}. 등록된 입력: ${known}`;
      missSink.push(message);
      throw new Error(message);
    }
    return registered[input as Key];
  };
}
