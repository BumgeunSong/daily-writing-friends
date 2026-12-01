export interface JustThreeQuestionAnswer {
  question: string;
  answer: string;
  /** 개인화 질문의 행 id. 공통 질문이면 null, 게시 내용에는 쓰이지 않는다. */
  questionId: string | null;
}

/**
 * `<`, `>`를 남기면 마크업으로 해석돼 레이아웃이 깨질 수 있다. 답변은 30자 제한
 * 텍스트라 제거해도 의미 손실이 거의 없다. question은 admin이 저장하는
 * 외부 입력이라 같은 위험이 있어 동일하게 제거한다.
 */
export function removeAngleBrackets(text: string): string {
  return text.replace(/[<>]/g, '');
}

function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;');
}

/**
 * 답변 textarea는 줄바꿈을 받으므로 HTML에서도 보이도록 `<br>`로 바꾼다.
 * 편집기는 연속·앞뒤 공백을 접어 저장하므로 미리 접어 재편집해도 저장 직후와 같게 한다.
 */
function toHtmlLines(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => escapeHtmlText(line.replace(/[ \t]+/g, ' ').trim()))
    .join('<br>');
}

/**
 * 질문은 인용(`blockquote`), 답은 일반 문단(`p`)으로 저장 시점에 HTML을 만든다.
 * 편집기 기본 포맷만 쓰므로 sanitize와 TipTap 재편집을 거쳐도 구조가 같다.
 * `<`, `>`는 removeAngleBrackets로 이미 제거돼 `&`만 이스케이프하면 된다.
 */
export function formatJustThreeQuestionsContent(qaPairs: readonly JustThreeQuestionAnswer[]): string {
  return qaPairs
    .map(
      ({ question, answer }) =>
        `<blockquote><p>${escapeHtmlText(removeAngleBrackets(question))}</p></blockquote>` +
        `<p>${toHtmlLines(removeAngleBrackets(answer))}</p>`,
    )
    .join('');
}
