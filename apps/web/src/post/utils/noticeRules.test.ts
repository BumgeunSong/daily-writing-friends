import { describe, expect, it } from 'vitest';
import {
  NOTICE_TEXT_MAX_LENGTH,
  isMaegeulPoodle,
  parseNoticeCtaUrl,
  validateNoticeBadge,
  validateNoticeCta,
  validateNoticeCtaLabel,
} from './noticeRules';

describe('parseNoticeCtaUrl', () => {
  it.each(['/support', '/board/abc?tab=best', '/a#section', '/'])('내부 경로 %s는 같은 탭으로 연다', (url) => {
    expect(parseNoticeCtaUrl(url)).toEqual({ kind: 'internal', href: url });
  });

  it.each(['https://example.com', 'https://example.com/a?b=1#c'])('https %s는 외부 링크다', (url) => {
    expect(parseNoticeCtaUrl(url)).toEqual({ kind: 'external', href: url });
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'vbscript:x',
    'http://example.com',
    '//evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'https://',
    'https:///x',
    '/a b',
    '/a\nb',
    'HTTPS://example.com',
    'support',
    '',
    '   ',
  ])('%j는 거부한다', (url) => {
    expect(parseNoticeCtaUrl(url)).toBeNull();
  });

  it('길이 제한을 넘으면 거부한다', () => {
    expect(parseNoticeCtaUrl(`/${'a'.repeat(2048)}`)).toBeNull();
  });
});

describe('validateNoticeBadge / validateNoticeCtaLabel', () => {
  it('최대 길이까지 허용한다', () => {
    const text = '가'.repeat(NOTICE_TEXT_MAX_LENGTH);
    expect(validateNoticeBadge(text)).toEqual({ ok: true, value: text });
    expect(validateNoticeCtaLabel(text)).toEqual({ ok: true, value: text });
  });

  it('최대 길이를 넘으면 글자 수와 함께 오류를 낸다', () => {
    const result = validateNoticeBadge('가'.repeat(NOTICE_TEXT_MAX_LENGTH + 1));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('20자');
  });

  it('이모지를 한 글자로 센다', () => {
    expect(validateNoticeBadge('😀'.repeat(NOTICE_TEXT_MAX_LENGTH)).ok).toBe(true);
  });

  it('앞뒤 공백을 지우고, 비면 거부한다', () => {
    expect(validateNoticeBadge('  공지  ')).toEqual({ ok: true, value: '공지' });
    expect(validateNoticeBadge('   ').ok).toBe(false);
    expect(validateNoticeBadge('').ok).toBe(false);
  });
});

describe('validateNoticeCta', () => {
  it('라벨과 링크가 모두 없으면 CTA 없음이다', () => {
    expect(validateNoticeCta({})).toEqual({ ok: true, value: null });
  });

  it('라벨과 링크가 짝이면 통과한다', () => {
    expect(validateNoticeCta({ label: '지원하기', url: '/support' })).toEqual({
      ok: true,
      value: { label: '지원하기', url: '/support' },
    });
  });

  it('하나만 있으면 거부한다', () => {
    expect(validateNoticeCta({ label: '지원하기' }).ok).toBe(false);
    expect(validateNoticeCta({ url: '/support' }).ok).toBe(false);
  });

  it('위험한 링크는 오류 문구와 함께 거부한다', () => {
    const result = validateNoticeCta({ label: 'x', url: 'javascript:alert(1)' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('https');
  });
});

describe('isMaegeulPoodle', () => {
  it('고정 id만 매글푸들이다', () => {
    expect(isMaegeulPoodle('00000000-0000-4000-8000-00000000d001')).toBe(true);
    expect(isMaegeulPoodle('00000000-0000-4000-8000-00000000d002')).toBe(false);
    expect(isMaegeulPoodle(undefined)).toBe(false);
  });
});
