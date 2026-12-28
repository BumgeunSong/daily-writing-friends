import type { NewsletterKind } from './template';

/** 재동의 요청 메일의 확정 문구. 버튼은 템플릿이 `bodyHtml`과 `afterButtonHtml` 사이에 넣는다. */
export const CONSENT_REQUEST_COPY = {
  subject: '[매글프] 인기 글을 메일로 받아보실래요?',
  bodyHtml: [
    '<p>안녕하세요, 매글프 운영자입니다. 오랜만이에요! 매글프에서 메일을 드리는 건 처음이네요.</p>',
    '<p>이 메일은 이 주소로 매글프에 가입하셨던 분께 보내 드립니다. 마지막으로 글을 쓰신 뒤로 꽤 시간이 흘렀어요.</p>',
    '<p>매글프는 지금 33기를 진행 중입니다. 곧 매글프 뉴스레터도 시작해요. 2주에 한 번, 새 기수 모집 소식과 매글프에서 가장 반응이 좋았던 글을 보내 드릴 예정입니다.</p>',
    '<p>지금은 글쓰기가 부담스러워도 괜찮습니다. 매글프에 이런 글이 올라오고 있구나, 가볍게 소식만 받아 보세요!</p>',
    '<p>받아 보고 싶으시면 아래 버튼을 눌러 주세요. 누르지 않으시면 메일은 보내지 않습니다.</p>',
  ].join(''),
  afterButtonHtml: [
    '<ul>',
    '<li>다른 메일 주소로 받고 싶다면: <a href="/settings/newsletter?change=email">다른 메일로 받기</a></li>',
    '<li>메일 대신 카카오톡이 편하다면: <a href="/settings/openchat">카카오톡 오픈채팅방</a>. 매글프를 하고 있지 않아도 관심 있는 분은 누구나 입장할 수 있어요.</li>',
    '<li>받고 싶지 않으시면 따로 하실 일은 없습니다.</li>',
    '</ul>',
  ].join(''),
} as const;

export interface MailInput {
  kind: NewsletterKind;
  subject?: string;
  bodyHtml?: string;
}

/** 재동의 요청은 제목과 본문을 주지 않으면 확정 문구를 쓴다. 뉴스레터는 둘 다 직접 줘야 한다. */
export function withConsentRequestDefaults(input: MailInput): { kind: NewsletterKind; subject: string; bodyHtml: string; afterButtonHtml?: string } {
  if (input.kind === 'consent_request' && input.subject === undefined && input.bodyHtml === undefined) {
    return { kind: input.kind, subject: CONSENT_REQUEST_COPY.subject, bodyHtml: CONSENT_REQUEST_COPY.bodyHtml, afterButtonHtml: CONSENT_REQUEST_COPY.afterButtonHtml };
  }
  return { kind: input.kind, subject: input.subject ?? '', bodyHtml: input.bodyHtml ?? '' };
}

/** 재동의 요청에서 제목과 본문 중 하나만 준 경우의 안내. 문제가 없으면 null. */
export function consentRequestInputProblem(input: MailInput): string | null {
  if (input.kind !== 'consent_request') return null;
  if ((input.subject === undefined) === (input.bodyHtml === undefined)) return null;
  return '재동의 요청은 제목과 본문을 둘 다 생략해 확정 문구를 쓰거나, 둘 다 직접 줘야 합니다. 하나만 줄 수 없습니다.';
}
