import { describe, expect, it } from 'vitest';
import { CONSENT_REQUEST_COPY, consentRequestInputProblem, withConsentRequestDefaults } from './consent-request-copy';
import { CONSENT_BUTTON_LABEL, renderMail, type TemplateConfig } from './template';

const config: TemplateConfig = { appUrl: 'https://app.test', operatorInfo: '운영자', adPrefix: false };
const render = () => renderMail(withConsentRequestDefaults({ kind: 'consent_request' }), config);

describe('재동의 요청 메일 확정 문구', () => {
  it('제목과 본문을 주지 않으면 확정 제목을 쓴다', () => {
    expect(render().subject).toBe('[매글프] 인기 글을 메일로 받아보실래요?');
  });

  it('받는 이유가 버튼보다 앞에 있고 버튼은 하나다', () => {
    const { html } = render();
    expect(html.indexOf('2주에 한 번')).toBeGreaterThan(-1);
    expect(html.indexOf('2주에 한 번')).toBeLessThan(html.indexOf('{{consent_url}}'));
    expect(html.match(/\{\{consent_url\}\}/g)).toHaveLength(1);
    expect(html).toContain(CONSENT_BUTTON_LABEL);
  });

  it('다른 메일로 받기와 오픈채팅은 버튼 아래 본문 링크이고 메일에서 열리는 절대 주소다', () => {
    const { html } = render();
    const button = html.indexOf('{{consent_url}}');
    for (const href of ['https://app.test/settings/newsletter?change=email', 'https://app.test/settings/openchat']) {
      expect(html).toContain(`href="${href}"`);
      expect(html.indexOf(href)).toBeGreaterThan(button);
    }
  });

  it('푸터의 수신 거부 링크는 그대로 있고 본문에는 거부 링크가 없다', () => {
    const { html, text } = render();
    expect(html.match(/\{\{unsubscribe_url\}\}/g)).toHaveLength(1);
    expect(html.indexOf('{{unsubscribe_url}}')).toBeGreaterThan(html.indexOf('/settings/openchat'));
    expect(text).toContain('수신 거부: {{unsubscribe_url}}');
  });

  it('텍스트 파트에도 이유, 버튼 주소, 선택지 링크가 이 순서로 있다', () => {
    const { text } = render();
    const order = ['2주에 한 번', `${CONSENT_BUTTON_LABEL}: {{consent_url}}`, 'https://app.test/settings/newsletter?change=email', 'https://app.test/settings/openchat'].map((part) => text.indexOf(part));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('확정 문구는 개인별 값을 넣지 않고 서버가 지우는 것이 없다', () => {
    expect(CONSENT_REQUEST_COPY.bodyHtml).not.toMatch(/개월/);
    expect(render().bodyChanged).toBe(false);
  });

  it('직접 제목과 본문을 주면 그대로 쓰고, 뉴스레터는 기본 문구를 쓰지 않는다', () => {
    expect(withConsentRequestDefaults({ kind: 'consent_request', subject: 's', bodyHtml: '<p>b</p>' })).toEqual({ kind: 'consent_request', subject: 's', bodyHtml: '<p>b</p>' });
    expect(withConsentRequestDefaults({ kind: 'newsletter' })).toMatchObject({ subject: '', bodyHtml: '' });
  });

  it('확정 본문 전체가 한 글자도 바뀌지 않았다', () => {
    expect(CONSENT_REQUEST_COPY.bodyHtml).toBe(
      '<p>안녕하세요, 매글프 운영자입니다. 오랜만이에요! 매글프에서 메일을 드리는 건 처음이네요.</p>' +
        '<p>이 메일은 이 주소로 매글프에 가입하셨던 분께 보내 드립니다. 마지막으로 글을 쓰신 뒤로 꽤 시간이 흘렀어요.</p>' +
        '<p>매글프는 지금 33기를 진행 중입니다. 곧 매글프 뉴스레터도 시작해요. 2주에 한 번, 새 기수 모집 소식과 매글프에서 가장 반응이 좋았던 글을 보내 드릴 예정입니다.</p>' +
        '<p>지금은 글쓰기가 부담스러워도 괜찮습니다. 매글프에 이런 글이 올라오고 있구나, 가볍게 소식만 받아 보세요!</p>' +
        '<p>받아 보고 싶으시면 아래 버튼을 눌러 주세요. 누르지 않으시면 메일은 보내지 않습니다.</p>'
    );
    expect(CONSENT_REQUEST_COPY.afterButtonHtml).toBe(
      '<ul>' +
        '<li>다른 메일 주소로 받고 싶다면: <a href="/settings/newsletter?change=email">다른 메일로 받기</a></li>' +
        '<li>메일 대신 카카오톡이 편하다면: <a href="/settings/openchat">카카오톡 오픈채팅방</a>. 매글프를 하고 있지 않아도 관심 있는 분은 누구나 입장할 수 있어요.</li>' +
        '<li>받고 싶지 않으시면 따로 하실 일은 없습니다.</li>' +
        '</ul>'
    );
  });

  it('제목과 본문 중 하나만 주면 둘 다 생략하거나 둘 다 주라고 안내한다', () => {
    const message = '재동의 요청은 제목과 본문을 둘 다 생략해 확정 문구를 쓰거나, 둘 다 직접 줘야 합니다. 하나만 줄 수 없습니다.';
    expect(consentRequestInputProblem({ kind: 'consent_request', subject: 's' })).toBe(message);
    expect(consentRequestInputProblem({ kind: 'consent_request', bodyHtml: '<p>b</p>' })).toBe(message);
    expect(consentRequestInputProblem({ kind: 'consent_request' })).toBeNull();
    expect(consentRequestInputProblem({ kind: 'consent_request', subject: 's', bodyHtml: '<p>b</p>' })).toBeNull();
    expect(consentRequestInputProblem({ kind: 'newsletter', subject: 's' })).toBeNull();
  });
});
