import { describe, expect, it } from 'vitest';
import { CONSENT_REQUEST_COPY, withConsentRequestDefaults } from './consent-request-copy';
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
});
