import { useEffect } from 'react';

/**
 * 이 화면이 열려 있는 동안 검색 엔진 색인과 Referer 전송을 막는다.
 * 토큰이 URL에 들어 있는 페이지에 쓴다. 떠나면 메타를 지운다.
 */
export function useNoIndexMeta(): void {
  useEffect(() => {
    const added = [
      { name: 'robots', content: 'noindex, nofollow' },
      { name: 'referrer', content: 'no-referrer' },
    ].map(({ name, content }) => {
      const el = document.createElement('meta');
      el.name = name;
      el.content = content;
      document.head.appendChild(el);
      return el;
    });
    return () => added.forEach((el) => el.remove());
  }, []);
}
