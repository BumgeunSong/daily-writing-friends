import { describe, expect, it } from 'vitest';
import {
  AD_PREFIX,
  CONSENT_BUTTON_LABEL,
  buildSubject,
  defaultCampaignKey,
  htmlToPlainText,
  renderMail,
  templateConfigFromEnv,
  type TemplateConfig,
} from './template';

const config: TemplateConfig = { appUrl: 'https://app.test', operatorInfo: '운영자 <a@b.c>', adPrefix: false };
const body = '<p>안녕</p><p><a href="/stats">기록</a></p>';

describe('renderMail', () => {
  it('아바타 머리, 수신 거부 링크, 수신 이유, 운영자 정보 푸터가 항상 붙는다', () => {
    const { html, text } = renderMail({ kind: 'newsletter', subject: '제목', bodyHtml: body }, config);
    expect(html).toContain('https://app.test/maegeul-poodle-avatar.webp');
    expect(html).toContain('매글푸들');
    expect(html).toContain('href="{{unsubscribe_url}}"');
    expect(html).toContain('매글프 회원이라 보내 드려요');
    expect(html).toContain('운영자 &lt;a@b.c&gt;');
    expect(text).toContain('수신 거부: {{unsubscribe_url}}');
    expect(text).toContain('운영자 <a@b.c>');
  });

  it('본문을 비워도 푸터는 남는다(빠뜨릴 수 없다)', () => {
    const { html } = renderMail({ kind: 'newsletter', subject: 's', bodyHtml: '<p></p>' }, config);
    expect(html).toContain('{{unsubscribe_url}}');
  });

  it('본문의 위험한 태그와 링크를 지우고 앱 안 링크는 절대 주소로 만든다', () => {
    const { html, bodyChanged } = renderMail(
      { kind: 'newsletter', subject: 's', bodyHtml: `${body}<script>alert(1)</script><a href="javascript:alert(1)" onclick="x()">나쁨</a>` },
      config
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('onclick');
    expect(html).toContain('href="https://app.test/stats"');
    expect(bodyChanged).toBe(true);
  });

  it('동의 요청 메일에만 동의 버튼이 하나 있다', () => {
    const consent = renderMail({ kind: 'consent_request', subject: 's', bodyHtml: body }, config);
    expect(consent.html.match(/\{\{consent_url\}\}/g)).toHaveLength(1);
    expect(consent.html).toContain(CONSENT_BUTTON_LABEL);
    expect(consent.text).toContain(`${CONSENT_BUTTON_LABEL}: {{consent_url}}`);
    const newsletter = renderMail({ kind: 'newsletter', subject: 's', bodyHtml: body }, config);
    expect(newsletter.html).not.toContain('{{consent_url}}');
  });

  it('본문 안의 자리표시자 흉내는 그대로 글자로 남을 뿐 링크가 되지 않는다', () => {
    const { html } = renderMail({ kind: 'newsletter', subject: 's', bodyHtml: '<p>{{unsubscribe_url}}</p>' }, config);
    // 본문에 쓴 것도 워커가 사용자 본인의 수신 거부 주소로만 바꾼다. 다른 사람의 토큰이 들어갈 길은 없다.
    expect(html.match(/\{\{unsubscribe_url\}\}/g)).toHaveLength(2);
  });
});

describe('buildSubject', () => {
  it('(광고) 접두어는 설정이 켜졌을 때만, 한 번만 붙는다', () => {
    expect(buildSubject(' 제목 ', config)).toBe('제목');
    expect(buildSubject('제목', { ...config, adPrefix: true })).toBe(`${AD_PREFIX} 제목`);
    expect(buildSubject(`${AD_PREFIX} 제목`, { ...config, adPrefix: true })).toBe(`${AD_PREFIX} 제목`);
  });
});

describe('templateConfigFromEnv', () => {
  it('기본값과 환경변수', () => {
    expect(templateConfigFromEnv({})).toEqual({
      appUrl: 'https://dailywritingfriends.com',
      operatorInfo: '매일글쓰기친구들 · dailywritingfriends@gmail.com',
      adPrefix: false,
    });
    expect(templateConfigFromEnv({ NEWSLETTER_APP_URL: 'http://localhost:5173/', NEWSLETTER_AD_PREFIX: 'TRUE' })).toMatchObject({
      appUrl: 'http://localhost:5173',
      adPrefix: true,
    });
    expect(templateConfigFromEnv({ NEWSLETTER_AD_PREFIX: 'yes' }).adPrefix).toBe(false);
  });
});

describe('defaultCampaignKey', () => {
  it('같은 종류, 제목, 본문이면 같고 하나라도 다르면 다르다', () => {
    const a = defaultCampaignKey('newsletter', { subject: 's', html: 'h' });
    expect(a).toBe(defaultCampaignKey('newsletter', { subject: 's', html: 'h' }));
    expect(a).not.toBe(defaultCampaignKey('consent_request', { subject: 's', html: 'h' }));
    expect(a).not.toBe(defaultCampaignKey('newsletter', { subject: 's2', html: 'h' }));
    expect(a).not.toBe(defaultCampaignKey('newsletter', { subject: 's', html: 'h2' }));
  });
});

describe('htmlToPlainText', () => {
  it('문단, 목록, 링크를 읽을 수 있는 글자로 푼다', () => {
    expect(htmlToPlainText('<p>a &amp; b</p><ul><li>하나</li><li>둘</li></ul><p><a href="https://x.test/?a=1&amp;b=2">링크</a></p>')).toBe(
      'a & b\n\n- 하나\n- 둘\n\n링크 (https://x.test/?a=1&b=2)'
    );
  });
});
