// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { extractPlainText, renderPostBodyHtml } from '@/shared/content/contentUtils';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { sanitize } from './sanitizeHtml';
import { formatJustThreeQuestionsContent } from './justThreeQuestionsContentUtils';

describe('formatJustThreeQuestionsContent', () => {
  describe('when given three question-answer pairs', () => {
    it('formats each pair as a blockquote question followed by a paragraph answer', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '오늘 기분은?', answer: '좋음', questionId: null },
        { question: '내일 계획은?', answer: '산책', questionId: null },
        { question: '지금 생각은?', answer: '평온함', questionId: null },
      ]);

      expect(content).toBe(
        '<blockquote><p>오늘 기분은?</p></blockquote><p>좋음</p>' +
          '<blockquote><p>내일 계획은?</p></blockquote><p>산책</p>' +
          '<blockquote><p>지금 생각은?</p></blockquote><p>평온함</p>',
      );
    });
  });

  describe('when an answer contains "<" or ">"', () => {
    it('strips both characters so the answer cannot inject markup', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '좋아하는 표현은?', answer: '<3 love>', questionId: null },
      ]);

      expect(content).toBe('<blockquote><p>좋아하는 표현은?</p></blockquote><p>3 love</p>');
    });
  });

  describe('when a question contains "<" or ">"', () => {
    it('strips both characters, since the question is admin-controlled and not otherwise sanitized', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '<script>오늘의 질문</script>', answer: '답변', questionId: null },
      ]);

      expect(content).toBe('<blockquote><p>script오늘의 질문/script</p></blockquote><p>답변</p>');
    });
  });

  describe('when text contains "&"', () => {
    it('escapes it so it is not read as an HTML entity', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '술 &amp; 안주?', answer: 'R&D', questionId: null },
      ]);

      expect(content).toBe('<blockquote><p>술 &amp;amp; 안주?</p></blockquote><p>R&amp;D</p>');
    });
  });

  describe('when an answer contains a line break', () => {
    it('keeps it as a <br> so both lines show in the post', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '오늘 한 일은?', answer: '첫째\n둘째', questionId: null },
      ]);

      expect(content).toBe('<blockquote><p>오늘 한 일은?</p></blockquote><p>첫째<br>둘째</p>');
    });
  });

  describe('when the saved content is turned into plain text for copy and previews', () => {
    it('separates each question and answer with a line break', () => {
      const saved = formatJustThreeQuestionsContent([
        { question: '오늘 기분은?', answer: '좋음', questionId: null },
        { question: '내일 계획은?', answer: '산책', questionId: null },
      ]);

      expect(extractPlainText(saved)).toBe('오늘 기분은?\n좋음\n내일 계획은?\n산책');
    });
  });

  describe('when the saved content is displayed or re-edited', () => {
    const saved = formatJustThreeQuestionsContent([
      { question: '오늘 기분은?', answer: '좋음 & 평온', questionId: null },
      { question: '내일 계획은?', answer: '첫째\n둘째', questionId: null },
    ]);

    it('keeps the blockquote question and paragraph answer when rendering the post body', () => {
      const html = renderPostBodyHtml(saved);

      expect(html).toContain('<blockquote><p>오늘 기분은?</p></blockquote>');
      expect(html).toContain('<p>좋음 &amp; 평온</p>');
    });

    it('is unchanged by the editor sanitizer', () => {
      expect(sanitize(saved)).toBe(saved);
    });

    it.each([
      ['spaces inside, around and trailing', '  a   b   \n   c  '],
      ['blank lines', '첫째\n\n셋째'],
      ['a trailing line break', '끝\n'],
      ['a leading line break', '\n처음'],
      ['markup-like text and entities', '<b>x</b> &lt; &amp;'],
    ])('re-saves unchanged after the editor round trip when the answer has %s', (_name, answer) => {
      const html = formatJustThreeQuestionsContent([{ question: '질문?', answer, questionId: null }]);
      const editor = new Editor({
        extensions: [StarterKit.configure({ heading: { levels: [1, 2] } })],
        content: html,
      });

      expect(sanitize(editor.getHTML())).toBe(html);
      editor.destroy();
    });

    it('re-saves with the same structure after opening in the TipTap editor and sanitizing', () => {
      const editor = new Editor({
        extensions: [StarterKit.configure({ heading: { levels: [1, 2] } })],
        content: saved,
      });

      expect(sanitize(editor.getHTML())).toBe(saved);
      editor.destroy();
    });
  });
});
