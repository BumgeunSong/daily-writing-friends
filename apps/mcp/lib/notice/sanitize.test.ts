import { describe, expect, it } from 'vitest';
import { sanitizeNoticeHtml } from './sanitize';

describe('sanitizeNoticeHtml', () => {
  it('허용 태그는 그대로 둔다', () => {
    expect(sanitizeNoticeHtml('<p>안녕 <strong>하세요</strong><br><em>반가워요</em></p>')).toBe(
      '<p>안녕 <strong>하세요</strong><br /><em>반가워요</em></p>',
    );
  });

  it('script는 안의 내용까지 지운다', () => {
    const html = sanitizeNoticeHtml('<p>a</p><script>alert(1)</script>');
    expect(html).toBe('<p>a</p>');
  });

  it('이벤트 속성, style, class를 지운다', () => {
    const html = sanitizeNoticeHtml('<p onclick="x()" style="color:red" class="c">a</p>');
    expect(html).toBe('<p>a</p>');
  });

  it('허용되지 않은 태그는 글자만 남긴다', () => {
    expect(sanitizeNoticeHtml('<div><img src="x" onerror="x()">글</div>')).toBe('글');
    expect(sanitizeNoticeHtml('<iframe src="https://evil.example"></iframe>')).toBe('');
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'mailto:a@b.c',
    '//evil.example/x',
    '\\\\evil.example',
    'relative/path',
    '',
  ])('허용되지 않은 링크 %j는 링크를 풀고 글자만 남긴다', (href) => {
    const html = sanitizeNoticeHtml(`<p><a href="${href}">클릭</a></p>`);
    expect(html).toBe('<p>클릭</p>');
  });

  it('나쁜 링크와 좋은 링크가 섞여도 태그 짝이 맞는다', () => {
    const html = sanitizeNoticeHtml(
      '<p><a href="javascript:x">나쁨</a> <a href="https://ok.example">좋음</a> <a href="data:x"><a href="/p">안쪽</a></a></p>',
    );
    expect(html).toBe(
      '<p>나쁨 <a href="https://ok.example" target="_blank" rel="noopener noreferrer">좋음</a> <a href="/p">안쪽</a></p>',
    );
  });

  it('바깥 링크(http, https)는 새 탭과 noopener로 살린다', () => {
    for (const href of ['https://example.com/a?b=1', 'http://example.com']) {
      const html = sanitizeNoticeHtml(`<a href="${href}" target="_self" onclick="x()">링크</a>`);
      expect(html).toBe(`<a href="${href}" target="_blank" rel="noopener noreferrer">링크</a>`);
    }
  });

  it('앱 내부 경로 링크는 새 탭을 열지 않는다', () => {
    const html = sanitizeNoticeHtml('<a href="/board/abc" target="_blank" rel="opener">링크</a>');
    expect(html).toBe('<a href="/board/abc">링크</a>');
  });
});
