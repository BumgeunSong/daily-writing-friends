// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderCommentContentHtml } from './contentUtils';
import { linkifyElement, toSafeHref } from './linkifyElement';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';

const doc: ProseMirrorDoc = { type: 'doc', content: [] };

function linkify(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  linkifyElement(root);
  return root;
}

function parse(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}

function hrefs(root: HTMLElement): (string | null)[] {
  return Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'));
}

describe('linkifyElement', () => {
  const postUrl =
    'https://dailywritingfriends.com/board/ab94b449-7a98-4d70-a89e-12dec0135ec6/post/b422e733-2551-47f0-87f4-fea1e59211a0';

  it('http/https URL을 새 탭 + noopener noreferrer 앵커로 바꾼다', () => {
    const root = linkify(`<p>글 ${postUrl} 읽어봐</p>`);
    const anchor = root.querySelector('a');

    expect(anchor?.getAttribute('href')).toBe(postUrl);
    expect(anchor?.getAttribute('target')).toBe('_blank');
    expect(anchor?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(anchor?.textContent).toBe(postUrl);
  });

  it.each([
    ['마침표', 'https://example.com/a.', 'https://example.com/a'],
    ['쉼표', 'https://example.com/a,', 'https://example.com/a'],
    ['느낌표', 'https://example.com/a!', 'https://example.com/a'],
    ['짝 없는 닫는 괄호', '(https://example.com/a)', 'https://example.com/a'],
  ])('문장 끝 %s는 링크에서 뺀다', (_name, text, expected) => {
    const root = linkify(`<p>${text}</p>`);

    expect(hrefs(root)).toEqual([expected]);
  });

  it('URL 안의 괄호 쌍은 유지한다', () => {
    const root = linkify('<p>https://ko.wikipedia.org/wiki/A_(B)</p>');

    expect(hrefs(root)).toEqual(['https://ko.wikipedia.org/wiki/A_(B)']);
  });

  it('한글 조사가 붙어도 URL은 ASCII까지만 잡는다', () => {
    const root = linkify('<p>https://example.com/a를 보세요</p>');

    expect(hrefs(root)).toEqual(['https://example.com/a']);
    expect(root.textContent).toBe('https://example.com/a를 보세요');
  });

  it('<br>로 나뉜 여러 줄의 URL을 각각 링크한다', () => {
    const root = linkify('<p>https://a.example.com<br>https://b.example.com</p>');

    expect(hrefs(root)).toEqual(['https://a.example.com/', 'https://b.example.com/']);
  });

  it('javascript:, ftp:, file: 스킴은 링크로 만들지 않는다', () => {
    const root = linkify('<p>javascript:alert(1) ftp://example.com file:///etc/passwd</p>');

    expect(root.querySelectorAll('a')).toHaveLength(0);
  });

  it('이미 앵커이거나 코드 안인 URL은 다시 감싸지 않는다', () => {
    const root = linkify(
      '<p><a href="https://a.example.com">https://a.example.com</a> <code>https://b.example.com</code></p>',
    );

    expect(root.querySelectorAll('a')).toHaveLength(1);
    expect(root.querySelectorAll('a a')).toHaveLength(0);
  });
});

describe('댓글 렌더 진입점의 URL 링크', () => {
  const url = 'https://dailywritingfriends.com/board/b1/post/p1';

  it('content_json이 있는 TipTap 댓글에서도 링크된다', () => {
    const html = renderCommentContentHtml(`<p>${url}</p>`, doc);

    const anchor = parse(html).querySelector('a');

    expect(anchor?.getAttribute('href')).toBe(url);
    expect(anchor?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(anchor?.textContent).toBe(url);
  });

  it('레거시 평문 댓글도 줄바꿈과 함께 링크된다', () => {
    const html = renderCommentContentHtml(`첫 줄\n${url}\n끝`, undefined);

    expect(html).toContain(`href="${url}"`);
  });

  it('텍스트 속 <a href="javascript:">는 정제 단계에서 제거된다', () => {
    const html = renderCommentContentHtml('<p><a href="javascript:alert(1)">x</a></p>', doc);

    expect(html).not.toContain('javascript:');
  });
});

describe('linkifyElement 추가 케이스', () => {
  it('닫는 괄호가 5만 개 이어져도 빠르게 끝난다', () => {
    const root = document.createElement('div');
    root.textContent = `https://example.com/a${')'.repeat(50_000)}`;

    const startedAt = performance.now();
    linkifyElement(root);

    expect(performance.now() - startedAt).toBeLessThan(1000);
    expect(root.querySelector('a')?.getAttribute('href')).toBe('https://example.com/a');
  });

  it('www.로 시작하는 맨 도메인은 https로 링크하되 표시 텍스트는 그대로 둔다', () => {
    const root = linkify('<p>www.example.com/path 참고</p>');
    const anchor = root.querySelector('a');

    expect(anchor?.getAttribute('href')).toBe('https://www.example.com/path');
    expect(anchor?.textContent).toBe('www.example.com/path');
  });

  it('www. 없는 맨 도메인과 다른 도메인 안의 www.는 링크하지 않는다', () => {
    const root = linkify('<p>example.com foo.www.example.com</p>');

    expect(root.querySelectorAll('a')).toHaveLength(0);
  });
});

describe('toSafeHref', () => {
  it.each([
    ['https://example.com', 'https://example.com/'],
    ['http://example.com', 'http://example.com/'],
    ['www.example.com', 'https://www.example.com/'],
  ])('%s는 허용한다', (input, expected) => {
    expect(toSafeHref(input)).toBe(expected);
  });

  it.each(['javascript:alert(1)', 'ftp://example.com', 'file:///etc/passwd', 'data:text/html,x', 'not a url'])(
    '%s는 거부한다',
    (input) => {
      expect(toSafeHref(input)).toBeNull();
    },
  );
});
