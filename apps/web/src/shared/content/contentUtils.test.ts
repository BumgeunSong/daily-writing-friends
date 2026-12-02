import { describe, it, expect } from 'vitest';
import {
  renderPostPreviewHtml,
  renderPostBodyHtml,
  renderCommentBodyHtml,
  renderMentionBodyHtml,
  renderCommentContentHtml,
  extractPlainText,
} from './contentUtils';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';

/** HTML as emitted by MentionableInput's TipTap editor. */
const mentionSpan = (uid: string, label: string) =>
  `<span class="rounded bg-primary/10 px-1 text-primary" data-mention="" data-user-id="${uid}">@${label}</span>`;

describe('contentUtils', () => {
  describe('renderPostPreviewHtml', () => {
    it('should sanitize and process HTML content', () => {
      const content = '<p>Hello World</p>';
      const result = renderPostPreviewHtml(content);

      expect(result).toContain('Hello World');
    });

    it('should remove image tags', () => {
      const content = '<p>Text <img src="image.jpg" alt="test" /> more text</p>';
      const result = renderPostPreviewHtml(content);

      expect(result).not.toContain('<img');
      expect(result).not.toContain('image.jpg');
    });

    it('should convert heading tags to paragraphs', () => {
      const content = '<h1>Heading</h1><p>Paragraph</p>';
      const result = renderPostPreviewHtml(content);

      expect(result).not.toContain('<h1>');
      expect(result).toContain('Heading');
    });

    it('should convert list items to paragraphs with dash prefix', () => {
      const content = '<ul><li>Item 1</li><li>Item 2</li></ul>';
      const result = renderPostPreviewHtml(content);

      expect(result).toContain('- Item 1');
      expect(result).toContain('- Item 2');
    });

    it('should remove empty tags', () => {
      const content = '<p>Text</p><p></p><p>More</p>';
      const result = renderPostPreviewHtml(content);

      // Empty paragraphs should be removed
      expect(result).toContain('Text');
      expect(result).toContain('More');
    });

    it('should handle nested HTML elements', () => {
      const content = '<div><p><strong>Bold</strong> and <em>italic</em></p></div>';
      const result = renderPostPreviewHtml(content);

      expect(result).toContain('Bold');
      expect(result).toContain('italic');
    });

    it('밑줄 u는 피드 카드 미리보기에서도 유지한다', () => {
      const result = renderPostPreviewHtml('<p>가<u>밑줄</u>나</p>');

      expect(result).toContain('<u>밑줄</u>');
    });

    it('구분선 hr은 피드 카드 미리보기에서 제거한다', () => {
      const result = renderPostPreviewHtml('<p>위</p><hr><p>아래</p>');

      expect(result).not.toContain('<hr');
      expect(result).toContain('위');
      expect(result).toContain('아래');
    });
  });

  describe('renderPostBodyHtml', () => {
    it('밑줄 u를 글 상세 본문에 그대로 렌더링한다', () => {
      const result = renderPostBodyHtml('<p>가<u>밑줄</u>나</p>');

      expect(result).toBe('<p>가<u>밑줄</u>나</p>');
    });

    it('구분선 hr을 글 상세 본문에 그대로 렌더링한다', () => {
      const result = renderPostBodyHtml('<p>위</p><hr><p>아래</p>');

      expect(result).toBe('<p>위</p><hr><p>아래</p>');
    });

    it('should sanitize basic HTML content', () => {
      const content = '<p>Hello <strong>World</strong></p>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('Hello');
      expect(result).toContain('World');
    });

    it('should convert Quill bullet lists from ol to ul', () => {
      const content = '<ol><li data-list="bullet">Item 1</li><li data-list="bullet">Item 2</li></ol>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<ul');
      expect(result).not.toMatch(/<ol[^>]*><li data-list="bullet"/);
    });

    it('should preserve ordered lists without bullet data attribute', () => {
      const content = '<ol><li>Item 1</li><li>Item 2</li></ol>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<ol');
    });

    it('should handle mixed list types in separate ol elements', () => {
      const content =
        '<ol><li data-list="bullet">Bullet</li></ol><ol><li>Numbered</li></ol>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<ul');
      expect(result).toContain('<ol');
    });

    it('should split mixed bullet and ordered items within a single ol', () => {
      const content =
        '<ol><li data-list="bullet">Bullet 1</li><li>Ordered 1</li><li data-list="bullet">Bullet 2</li></ol>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<ul');
      expect(result).toContain('<ol');
      expect(result).toContain('Bullet 1');
      expect(result).toContain('Ordered 1');
      expect(result).toContain('Bullet 2');
    });

    it('should remove malicious script tags', () => {
      const content = '<p>Safe</p><script>alert("XSS")</script>';
      const result = renderPostBodyHtml(content);

      expect(result).not.toContain('<script');
      expect(result).not.toContain('alert');
      expect(result).toContain('Safe');
    });

    it('should convert newlines to <br> tags for plain text content', () => {
      const content = '첫 번째 줄\n두 번째 줄';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<br>');
      expect(result).toContain('첫 번째 줄');
      expect(result).toContain('두 번째 줄');
    });

    it('should convert multiple newlines to multiple <br> tags for plain text', () => {
      const content = 'Line 1\nLine 2\nLine 3';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('Line 1<br>Line 2<br>Line 3');
    });

    it('should NOT convert newlines for HTML content (already has HTML tags)', () => {
      const content = '<p>Line 1</p>\n<p>Line 2</p>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<p>Line 1</p>');
      expect(result).toContain('<p>Line 2</p>');
      expect(result).not.toContain('<br>');
    });

    it('should handle plain text with consecutive newlines', () => {
      const content = 'Line 1\n\nLine 2';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<br>');
      expect(result).toContain('Line 1');
      expect(result).toContain('Line 2');
    });

    it('should preserve empty paragraphs as visible line breaks', () => {
      const content = '<p>하이아이</p><p></p><p>호이오이</p>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<p><br></p>');
      expect(result).toContain('하이아이');
      expect(result).toContain('호이오이');
    });

    it('should preserve multiple consecutive empty paragraphs each as a separate line break', () => {
      const content = '<p>Before</p><p></p><p></p><p>After</p>';
      const result = renderPostBodyHtml(content);

      const matches = result.match(/<p><br><\/p>/g);
      expect(matches).not.toBeNull();
      expect(matches!.length).toBe(2);
      expect(result).toContain('Before');
      expect(result).toContain('After');
    });

    it('should preserve an empty paragraph at the start of content', () => {
      const content = '<p></p><p>텍스트</p>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<p><br></p>');
      expect(result).toContain('텍스트');
    });

    it('should preserve an empty paragraph at the end of content', () => {
      const content = '<p>텍스트</p><p></p>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<p><br></p>');
      expect(result).toContain('텍스트');
    });

    it('should split a mixed list where ordered items come before a bullet item', () => {
      const content =
        '<ol><li>Ordered 1</li><li>Ordered 2</li><li data-list="bullet">Bullet</li></ol>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('<ol');
      expect(result).toContain('<ul');
      expect(result).toContain('Ordered 1');
      expect(result).toContain('Ordered 2');
      expect(result).toContain('Bullet');
    });

    it('should preserve data-list attribute on li elements after splitting a mixed list', () => {
      const content =
        '<ol><li data-list="bullet">Bullet</li><li>Ordered</li></ol>';
      const result = renderPostBodyHtml(content);

      expect(result).toContain('data-list="bullet"');
    });

    it('should preserve ordered list numbering continuity when splitting mixed lists', () => {
      const content =
        '<ol><li>First</li><li>Second</li><li data-list="bullet">Bullet</li><li>Third</li></ol>';
      const result = renderPostBodyHtml(content);

      // 두 번째 ol은 start="3"이어야 번호가 연속됨
      expect(result).toMatch(/<ol[^>]*start="3"[^>]*>/);
      expect(result).toContain('First');
      expect(result).toContain('Third');
    });
  });

  describe('renderCommentBodyHtml', () => {
    it('should convert URLs to clickable links', () => {
      const content = 'Check out https://example.com';
      const result = renderCommentBodyHtml(content);

      expect(result).toContain('<a href="https://example.com"');
      expect(result).toContain('rel="noopener noreferrer"');
    });

    it('should convert > lines to blockquotes', () => {
      const content = '> This is a quote\nThis is not';
      const result = renderCommentBodyHtml(content);

      expect(result).toContain('<blockquote>');
      expect(result).toContain('This is a quote');
    });

    it('should handle multiple consecutive quote lines', () => {
      const content = '> Line 1\n> Line 2\n> Line 3';
      const result = renderCommentBodyHtml(content);

      expect(result).toContain('<blockquote>');
      expect(result).toContain('Line 1');
      expect(result).toContain('Line 2');
      expect(result).toContain('Line 3');
    });

    it('should handle quote followed by text', () => {
      const content = '> Quote\nReply text';
      const result = renderCommentBodyHtml(content);

      expect(result).toContain('<blockquote>');
      expect(result).toContain('Quote');
      expect(result).toContain('Reply text');
    });

    it('should sanitize dangerous HTML in comments', () => {
      const content = '<script>alert("XSS")</script>Normal text';
      const result = renderCommentBodyHtml(content);

      expect(result).not.toContain('<script');
      expect(result).toContain('Normal text');
    });

    it('should convert Quill bullet lists in comments', () => {
      const content = '<ol><li data-list="bullet">Comment bullet</li></ol>';
      const result = renderCommentBodyHtml(content);

      expect(result).toContain('<ul');
    });
  });

  describe('renderMentionBodyHtml', () => {
    it('converts a mention span into a profile link carrying the user id', () => {
      const content = `<p>Hi ${mentionSpan('user-1', 'alice')}</p>`;
      const result = renderMentionBodyHtml(content);

      expect(result).toContain('<a');
      expect(result).toContain('href="/user/user-1"');
      expect(result).toContain('data-user-id="user-1"');
      expect(result).toContain('@alice');
    });

    it('preserves the mention markup instead of mangling it through URL/quote regexes', () => {
      // A raw URL next to a mention would be rewritten by the legacy plaintext
      // path; the mention path must leave both the URL text and the chip intact.
      const content = `<p>see https://example.com ${mentionSpan('u2', 'bob')}</p>`;
      const result = renderMentionBodyHtml(content);

      expect(result).not.toContain('<a href="https://example.com"');
      expect(result).toContain('href="/user/u2"');
      expect(result).toContain('@bob');
    });

    it('does not convert > lines into blockquotes', () => {
      const content = '<p>&gt; not a quote</p>';
      const result = renderMentionBodyHtml(content);

      expect(result).not.toContain('<blockquote>');
    });

    it('preserves blockquotes emitted by the rich-text comment editor', () => {
      const content = `<blockquote><p>quoted ${mentionSpan('u4', 'dora')}</p></blockquote>`;
      const result = renderMentionBodyHtml(content);

      expect(result).toContain('<blockquote>');
      expect(result).toContain('href="/user/u4"');
      expect(result).toContain('@dora');
    });

    it('strips script tags and inline event handlers', () => {
      const content = `<p onclick="alert(1)">safe ${mentionSpan('u3', 'carol')}</p><script>alert("XSS")</script>`;
      const result = renderMentionBodyHtml(content);

      expect(result).not.toContain('<script');
      expect(result).not.toContain('onclick');
      expect(result).not.toContain('alert');
      expect(result).toContain('safe');
      expect(result).toContain('href="/user/u3"');
    });

    it('escapes a hostile user id so it cannot break out of the href', () => {
      const content = `<p>${mentionSpan('"><img src=x onerror=alert(1)>', 'evil')}</p>`;
      const result = renderMentionBodyHtml(content);

      expect(result).not.toContain('<img');
      expect(result).not.toContain('onerror');
    });
  });

  describe('renderCommentContentHtml', () => {
    const emptyDoc: ProseMirrorDoc = { type: 'doc', content: [] };

    it('uses the legacy plaintext path when contentJson is absent', () => {
      const result = renderCommentContentHtml('> quoted\ntext', undefined);

      expect(result).toContain('<blockquote>');
      expect(result).toContain('quoted');
    });

    it('uses the mention path when contentJson is present', () => {
      const content = `<p>hey ${mentionSpan('u9', 'dave')}</p>`;
      const result = renderCommentContentHtml(content, emptyDoc);

      expect(result).toContain('href="/user/u9"');
      expect(result).toContain('@dave');
    });

    it('does not linkify raw URLs on the mention path', () => {
      const content = `<p>visit https://example.com ${mentionSpan('u10', 'erin')}</p>`;
      const result = renderCommentContentHtml(content, emptyDoc);

      expect(result).not.toContain('<a href="https://example.com"');
      expect(result).toContain('href="/user/u10"');
    });

    it('falls back to the legacy path when content is plaintext despite a stale contentJson', () => {
      // Editing only rewrites content, leaving content_json behind; a plaintext
      // body must not lose URL/quote handling just because contentJson lingers.
      const result = renderCommentContentHtml('see https://example.com', emptyDoc);

      expect(result).toContain('<a href="https://example.com"');
    });
  });

  describe('extractPlainText', () => {
    describe.each(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])('기존 글의 %s 제목 경계는', (tag) => {
      it('제목 뒤 단락이 붙어서 나오던 예전 출력을 그대로 유지한다', () => {
        expect(extractPlainText(`<${tag}>제목</${tag}><p>본문</p>`)).toBe('제목본문');
      });

      it('단락 뒤 제목이 붙어서 나오던 예전 출력을 그대로 유지한다', () => {
        expect(extractPlainText(`<p>본문</p><${tag}>제목</${tag}>`)).toBe('본문제목');
      });
    });

    it('class 없는 p 뒤 h2도 예전처럼 붙어서 나온다', () => {
      expect(extractPlainText('<p>소개</p><h2>답</h2><p>본문</p>')).toBe('소개답본문');
    });

    it('이미 저장된 옛 3줄쓰기 글(class 라벨 + h2 답)도 질문과 답을 줄바꿈으로 나눈다', () => {
      const legacy = '<p class="jtq-question">질문1</p><h2>답1</h2><p class="jtq-question">질문2</p><h2>답2</h2>';

      expect(extractPlainText(legacy)).toBe('질문1\n답1\n질문2\n답2');
    });

    it.each([
      ['인용 뒤 문단', '<p>소개</p><blockquote><p>인용</p></blockquote><p>이어</p>', '소개인용이어'],
      ['인용 둘 연속', '<blockquote><p>a</p></blockquote><blockquote><p>b</p></blockquote>', 'ab'],
      ['인용 뒤 문단 하나', '<blockquote><p>질문</p></blockquote><p>글</p><p>더</p>', '질문글\n더'],
    ])('3줄쓰기 형태가 아닌 일반 인용 글(%s)은 예전 출력을 그대로 유지한다', (_n, html, expected) => {
      expect(extractPlainText(html)).toBe(expected);
    });

    it('인용 블록 뒤 문단은 줄바꿈으로 나뉘어 복사된다', () => {
      expect(extractPlainText('<blockquote><p>질문</p></blockquote><p>답</p>')).toBe('질문\n답');
    });

    it('구분선을 사이에 둔 두 문단은 줄바꿈으로 나뉘어 복사된다', () => {
      const result = extractPlainText('<p>위</p><hr><p>아래</p>');

      expect(result).toBe('위\n아래');
    });

    it('에디터에서 복사한 속성 있는 hr도 줄바꿈으로 나뉜다', () => {
      const result = extractPlainText('<p>위</p><hr contenteditable="false"><p>아래</p>');

      expect(result).toBe('위\n아래');
    });

    it('should remove all HTML tags', () => {
      const html = '<p>Hello <strong>World</strong></p>';
      const result = extractPlainText(html);

      expect(result).toBe('Hello World');
    });

    it('should convert <br> tags to newlines', () => {
      const html = 'Line 1<br>Line 2<br/>Line 3';
      const result = extractPlainText(html);

      expect(result).toBe('Line 1\nLine 2\nLine 3');
    });

    it('should convert paragraph breaks to newlines', () => {
      const html = '<p>Paragraph 1</p><p>Paragraph 2</p>';
      const result = extractPlainText(html);

      expect(result).toContain('Paragraph 1');
      expect(result).toContain('\n');
      expect(result).toContain('Paragraph 2');
    });

    it('should decode HTML entities', () => {
      const html = '&lt;div&gt; &amp; &quot;quotes&quot; &#39;apostrophe&#39;';
      const result = extractPlainText(html);

      expect(result).toBe('<div> & "quotes" \'apostrophe\'');
    });

    it('should convert &nbsp; to space', () => {
      const html = 'Hello&nbsp;World';
      const result = extractPlainText(html);

      expect(result).toBe('Hello World');
    });

    it('should collapse multiple spaces to single space', () => {
      const html = 'Hello     World';
      const result = extractPlainText(html);

      expect(result).toBe('Hello World');
    });

    it('should limit consecutive newlines to two', () => {
      const html = '<p>One</p><p></p><p></p><p></p><p>Two</p>';
      const result = extractPlainText(html);

      // Should not have more than 2 consecutive newlines
      expect(result).not.toMatch(/\n\s*\n\s*\n/);
    });

    it('should trim leading and trailing whitespace', () => {
      const html = '   <p>Content</p>   ';
      const result = extractPlainText(html);

      expect(result).toBe('Content');
    });

    it('should return empty string for null input', () => {
      const result = extractPlainText(null as unknown as string);
      expect(result).toBe('');
    });

    it('should return empty string for undefined input', () => {
      const result = extractPlainText(undefined as unknown as string);
      expect(result).toBe('');
    });

    it('should return empty string for empty input', () => {
      const result = extractPlainText('');
      expect(result).toBe('');
    });

    it('should handle nested tags correctly', () => {
      const html = '<div><span><strong>Nested</strong></span></div>';
      const result = extractPlainText(html);

      expect(result).toBe('Nested');
    });

    it('should handle complex HTML structure', () => {
      const html = `
        <div>
          <h1>Title</h1>
          <p>Paragraph with <strong>bold</strong> and <em>italic</em></p>
          <ul>
            <li>Item 1</li>
            <li>Item 2</li>
          </ul>
        </div>
      `;
      const result = extractPlainText(html);

      expect(result).toContain('Title');
      expect(result).toContain('Paragraph');
      expect(result).toContain('bold');
      expect(result).toContain('italic');
      expect(result).toContain('Item 1');
      expect(result).toContain('Item 2');
    });
  });
});
