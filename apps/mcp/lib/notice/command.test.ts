import { describe, expect, it } from 'vitest';
import { buildComment, buildCreate, buildUpdate, textToHtmlParagraphs, toNoticeColumnPatch } from './command';

const base = { boardId: 'b1', title: '제목', bodyHtml: '<p>본문</p>' };

describe('buildCreate', () => {
  it('필수 값이 없으면 거부한다', () => {
    expect(buildCreate({ ...base, boardId: ' ' }).ok).toBe(false);
    expect(buildCreate({ ...base, title: undefined }).ok).toBe(false);
    expect(buildCreate({ ...base, bodyHtml: undefined }).ok).toBe(false);
  });

  it('뱃지 20자는 받고 21자는 거부한다', () => {
    expect(buildCreate({ ...base, badge: 'a'.repeat(20) }).ok).toBe(true);
    const r = buildCreate({ ...base, badge: 'a'.repeat(21) });
    expect(r.ok).toBe(false);
  });

  it('CTA는 라벨과 링크가 함께 있어야 하고 http나 javascript:는 거부한다', () => {
    expect(buildCreate({ ...base, ctaLabel: '가기' }).ok).toBe(false);
    expect(buildCreate({ ...base, ctaLabel: '가기', ctaUrl: 'http://example.com' }).ok).toBe(false);
    expect(buildCreate({ ...base, ctaLabel: '가기', ctaUrl: 'javascript:alert(1)' }).ok).toBe(false);
    expect(buildCreate({ ...base, ctaLabel: '가기', ctaUrl: '//evil.example' }).ok).toBe(false);
    expect(buildCreate({ ...base, ctaLabel: '가기', ctaUrl: '/board/1' }).ok).toBe(true);
    expect(buildCreate({ ...base, ctaLabel: '가'.repeat(21), ctaUrl: '/x' }).ok).toBe(false);
  });

  it('본문을 정리해 저장하고 달라졌는지 알려 준다', () => {
    const r = buildCreate({ ...base, bodyHtml: '<p>a</p><script>x()</script>' });
    expect(r.ok && r.value.notice.bodyHtml).toBe('<p>a</p>');
    expect(r.ok && r.value.bodyChanged).toBe(true);
  });

  it('정리하고 나면 아무 글자도 남지 않는 본문은 거부한다', () => {
    expect(buildCreate({ ...base, bodyHtml: '<script>x()</script>' }).ok).toBe(false);
  });
});

describe('buildUpdate', () => {
  it('바꿀 값이 없으면 거부한다', () => {
    expect(buildUpdate({}).ok).toBe(false);
  });

  it('clearBadge와 badge, clearCta와 CTA 값은 함께 쓸 수 없다', () => {
    expect(buildUpdate({ clearBadge: true, badge: 'x' }).ok).toBe(false);
    expect(buildUpdate({ clearCta: true, ctaLabel: 'x', ctaUrl: '/x' }).ok).toBe(false);
  });

  it('지정한 필드만 patch에 담는다', () => {
    const r = buildUpdate({ title: ' 새 제목 ', clearBadge: true });
    expect(r.ok && r.value.patch).toEqual({ title: '새 제목', badge: null });
  });
});

describe('buildComment', () => {
  it('태그를 글자로 바꿔 문단 HTML로 만든다', () => {
    const r = buildComment('<script>x</script>\n둘째 줄\n\n새 문단');
    expect(r.ok && r.value).toBe('<p>&lt;script&gt;x&lt;/script&gt;<br>둘째 줄</p><p>새 문단</p>');
  });

  it('빈 문장은 거부한다', () => {
    expect(buildComment('  ').ok).toBe(false);
  });
});

describe('toNoticeColumnPatch', () => {
  it('CTA는 라벨과 링크를 함께 바꾼다', () => {
    expect(toNoticeColumnPatch({ cta: null })).toEqual({ notice_cta_label: null, notice_cta_url: null });
    expect(toNoticeColumnPatch({})).toEqual({});
  });
});

describe('textToHtmlParagraphs', () => {
  it('빈 입력은 빈 문자열이다', () => {
    expect(textToHtmlParagraphs('  \n\n ')).toBe('');
  });
});
