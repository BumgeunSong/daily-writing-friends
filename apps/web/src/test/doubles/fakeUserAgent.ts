import { defineFake } from './defineFake';

/** 테스트 한 번 동안 브라우저 user agent를 선언한다. 카카오톡 인앱 브라우저 분기처럼 UA로 갈리는 코드에 쓴다. */
export function fakeUserAgent({ userAgent }: { readonly userAgent: string }): void {
  defineFake<void>({
    install: () => {
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        value: userAgent,
      });
    },
    teardown: () => {
      Reflect.deleteProperty(window.navigator, 'userAgent');
    },
  });
}
