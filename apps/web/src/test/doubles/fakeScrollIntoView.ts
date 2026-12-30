import { defineFake } from './defineFake';

export interface ScrollIntoViewRequest {
  readonly target: Element;
  readonly options: boolean | ScrollIntoViewOptions | undefined;
}

export interface FakeScrollIntoView {
  /** 가장 최근에 화면 안으로 스크롤하라고 요청받은 요소와 옵션. 요청이 없었으면 `undefined`다. */
  requested: () => ScrollIntoViewRequest | undefined;
}

/** jsdom은 `scrollIntoView`를 구현하지 않는다. 화면이 요청한 스크롤 대상을 값으로 관찰한다. */
export function fakeScrollIntoView(): FakeScrollIntoView {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  return defineFake<FakeScrollIntoView>({
    install: () => {
      let request: ScrollIntoViewRequest | undefined;
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value(this: Element, options?: boolean | ScrollIntoViewOptions) {
          request = { target: this, options };
        },
      });
      return { requested: () => request };
    },
    teardown: () => {
      if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    },
  });
}
