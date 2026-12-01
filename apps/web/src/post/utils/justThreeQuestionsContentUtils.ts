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

/** 답변 textarea는 줄바꿈을 받으므로 HTML에서도 보이도록 `<br>`로 바꾼다. */
function toHtmlLines(text: string): string {
  return escapeHtmlText(text).replace(/\r?\n/g, '<br>');
}

/**
 * 질문은 회색 소라벨(`jtq-question` 클래스), 답은 큰 글씨(`h2`)로 저장 시점에 HTML을 만든다.
 * 편집기 sanitize는 class를 지우지만 `p` + `h2` 구조가 남아 재편집해도 질문/답 위계가 유지된다.
 * `<`, `>`는 removeAngleBrackets로 이미 제거돼 `&`만 이스케이프하면 된다.
 */
export function formatJustThreeQuestionsContent(qaPairs: readonly JustThreeQuestionAnswer[]): string {
  return qaPairs
    .map(
      ({ question, answer }) =>
        `<p class="jtq-question">${escapeHtmlText(removeAngleBrackets(question))}</p>` +
        `<h2>${toHtmlLines(removeAngleBrackets(answer))}</h2>`,
    )
    .join('');
}
