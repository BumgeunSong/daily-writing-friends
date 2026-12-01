import { describe, it, expect } from 'vitest';
import { extractPlainText, renderPostBodyHtml } from '@/shared/content/contentUtils';
import { sanitize } from './sanitizeHtml';
import { formatJustThreeQuestionsContent } from './justThreeQuestionsContentUtils';

describe('formatJustThreeQuestionsContent', () => {
  describe('when given three question-answer pairs', () => {
    it('formats each pair as a gray question label paragraph followed by an h2 answer', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '오늘 기분은?', answer: '좋음', questionId: null },
        { question: '내일 계획은?', answer: '산책', questionId: null },
        { question: '지금 생각은?', answer: '평온함', questionId: null },
      ]);

      expect(content).toBe(
        '<p class="jtq-question">오늘 기분은?</p><h2>좋음</h2>' +
          '<p class="jtq-question">내일 계획은?</p><h2>산책</h2>' +
          '<p class="jtq-question">지금 생각은?</p><h2>평온함</h2>',
      );
    });
  });

  describe('when an answer contains "<" or ">"', () => {
    it('strips both characters so the answer cannot inject markup', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '좋아하는 표현은?', answer: '<3 love>', questionId: null },
      ]);

      expect(content).toBe('<p class="jtq-question">좋아하는 표현은?</p><h2>3 love</h2>');
    });
  });

  describe('when a question contains "<" or ">"', () => {
    it('strips both characters, since the question is admin-controlled and not otherwise sanitized', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '<script>오늘의 질문</script>', answer: '답변', questionId: null },
      ]);

      expect(content).toBe('<p class="jtq-question">script오늘의 질문/script</p><h2>답변</h2>');
    });
  });

  describe('when text contains "&"', () => {
    it('escapes it so it is not read as an HTML entity', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '술 &amp; 안주?', answer: 'R&D', questionId: null },
      ]);

      expect(content).toBe('<p class="jtq-question">술 &amp;amp; 안주?</p><h2>R&amp;D</h2>');
    });
  });

  describe('when an answer contains a line break', () => {
    it('keeps it as a <br> so both lines show in the post', () => {
      const content = formatJustThreeQuestionsContent([
        { question: '오늘 한 일은?', answer: '첫째\n둘째', questionId: null },
      ]);

      expect(content).toBe('<p class="jtq-question">오늘 한 일은?</p><h2>첫째<br>둘째</h2>');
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
    ]);

    it('keeps the question label class and the h2 answer when rendering the post body', () => {
      const html = renderPostBodyHtml(saved);

      expect(html).toContain('<p class="jtq-question">오늘 기분은?</p>');
      expect(html).toContain('<h2>좋음 &amp; 평온</h2>');
    });

    it('keeps the question paragraph followed by the h2 answer after the editor sanitizer drops the class', () => {
      expect(sanitize(saved)).toBe('<p>오늘 기분은?</p><h2>좋음 &amp; 평온</h2>');
    });
  });
});
