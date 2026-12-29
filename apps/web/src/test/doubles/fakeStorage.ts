import { vi } from 'vitest';
import { defineFake } from './defineFake';

export interface FakeStorageScenario {
  /** getItem을 호출했을 때 저장소가 던지는 실패를 선언한다. */
  readonly get?: 'run' | 'throw';
  /** setItem을 호출했을 때 저장소가 던지는 실패를 선언한다. */
  readonly set?: 'run' | 'throw';
  /** removeItem을 호출했을 때 저장소가 던지는 실패를 선언한다. */
  readonly remove?: 'run' | 'throw';
  /** clear를 호출했을 때 저장소가 던지는 실패를 선언한다. 키와 무관하다. */
  readonly clear?: 'run' | 'throw';
  /** 실패를 낼 키 목록. 생략하면 모든 키에서 실패한다. */
  readonly keys?: readonly string[];
}

type StorageOperation = 'getItem' | 'setItem' | 'removeItem';

const inheritedOperation = (name: StorageOperation) => {
  const descriptor = Object.getOwnPropertyDescriptor(Storage.prototype, name);
  const value: unknown = descriptor?.value;
  if (typeof value !== 'function') throw new Error(`Storage.prototype.${name} is missing`);
  return (self: Storage, ...args: string[]): unknown => Reflect.apply(value, self, args);
};

/** Web Storage 접근이 실패하는 브라우저 환경(사파리 시크릿 모드, 용량 초과)을 대신한다. */
export function fakeStorage(scenario: FakeStorageScenario = {}): void {
  let spies: Array<{ mockRestore: () => void }> = [];
  defineFake<void>({
    install: () => {
      spies = [];
      const original = {
        getItem: inheritedOperation('getItem'),
        setItem: inheritedOperation('setItem'),
        removeItem: inheritedOperation('removeItem'),
      };
      const shouldFail = (key: string): boolean =>
        scenario.keys === undefined || scenario.keys.includes(key);
      if (scenario.get === 'throw') {
        spies.push(
          vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
            this: Storage,
            key: string,
          ) {
            if (shouldFail(key)) throw new Error('storage get failed');
            const value = original.getItem(this, key);
            return typeof value === 'string' ? value : null;
          }),
        );
      }
      if (scenario.set === 'throw') {
        spies.push(
          vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
            this: Storage,
            key: string,
            value: string,
          ) {
            if (shouldFail(key)) throw new Error('storage set failed');
            original.setItem(this, key, value);
          }),
        );
      }
      if (scenario.clear === 'throw') {
        spies.push(
          vi.spyOn(Storage.prototype, 'clear').mockImplementation(() => {
            throw new Error('storage clear failed');
          }),
        );
      }
      if (scenario.remove === 'throw') {
        spies.push(
          vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (
            this: Storage,
            key: string,
          ) {
            if (shouldFail(key)) throw new Error('storage remove failed');
            original.removeItem(this, key);
          }),
        );
      }
    },
    teardown: () => {
      for (const spy of spies) spy.mockRestore();
      spies = [];
    },
  });
}
