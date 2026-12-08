import { describe, expect, it } from 'vitest';
import { buildNoticeCommand, textToHtmlParagraphs, toNoticeColumnPatch } from './noticeCommand';

const base = { board: 'board-1', title: '제목', bodyHtml: '<p>본문</p>' };

describe('buildNoticeCommand create', () => {
  it('필수 값만으로 만든다', () => {
    expect(buildNoticeCommand('create', [], base)).toEqual({
      ok: true,
      value: { kind: 'create', boardId: 'board-1', title: '제목', bodyHtml: '<p>본문</p>', pin: false, badge: null, cta: null },
    });
  });

  it('pin, 뱃지, CTA를 받는다', () => {
    const result = buildNoticeCommand('create', [], {
      ...base,
      pin: true,
      badge: ' 공지 ',
      ctaLabel: '지원하기',
      ctaUrl: 'https://example.com',
    });
    expect(result).toMatchObject({
      ok: true,
      value: { pin: true, badge: '공지', cta: { label: '지원하기', url: 'https://example.com' } },
    });
  });

  it.each([
    [{ ...base, board: undefined }, '--board'],
    [{ ...base, title: undefined }, '--title'],
    [{ ...base, title: '  ' }, '--title'],
    [{ ...base, bodyHtml: undefined }, '--body'],
    [{ ...base, badge: 'x'.repeat(21) }, '20자'],
    [{ ...base, ctaLabel: '라벨' }, '함께'],
    [{ ...base, ctaLabel: '라벨', ctaUrl: 'javascript:alert(1)' }, 'https'],
  ])('잘못된 입력은 오류 문구와 함께 거부한다 %#', (opts, expected) => {
    const result = buildNoticeCommand('create', [], opts);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(expected);
  });
});

describe('buildNoticeCommand pin/unpin/delete', () => {
  it.each(['pin', 'unpin', 'delete'] as const)('%s는 글 id가 필요하다', (name) => {
    expect(buildNoticeCommand(name, ['post-1'], {})).toEqual({ ok: true, value: { kind: name, postId: 'post-1' } });
    const missing = buildNoticeCommand(name, [], {});
    expect(missing.ok).toBe(false);
  });
});

describe('buildNoticeCommand update', () => {
  it('바꿀 것이 없으면 거부한다', () => {
    const result = buildNoticeCommand('update', ['post-1'], {});
    expect(result.ok).toBe(false);
  });

  it('주어진 필드만 patch에 담는다', () => {
    expect(buildNoticeCommand('update', ['post-1'], { title: '새 제목' })).toEqual({
      ok: true,
      value: { kind: 'update', postId: 'post-1', patch: { title: '새 제목' } },
    });
  });

  it('뱃지와 CTA를 지울 수 있다', () => {
    expect(buildNoticeCommand('update', ['p'], { clearBadge: true, clearCta: true })).toEqual({
      ok: true,
      value: { kind: 'update', postId: 'p', patch: { badge: null, cta: null } },
    });
  });

  it('지우기와 새 값을 함께 줄 수 없다', () => {
    expect(buildNoticeCommand('update', ['p'], { clearBadge: true, badge: '공지' }).ok).toBe(false);
    expect(buildNoticeCommand('update', ['p'], { clearCta: true, ctaLabel: 'a', ctaUrl: '/a' }).ok).toBe(false);
  });
});

describe('buildNoticeCommand comment/reply', () => {
  it('댓글은 글 id와 본문이 필요하다', () => {
    expect(buildNoticeCommand('comment', ['post-1'], { text: '안녕\n\n반가워요' })).toEqual({
      ok: true,
      value: { kind: 'comment', postId: 'post-1', html: '<p>안녕</p><p>반가워요</p>' },
    });
    expect(buildNoticeCommand('comment', ['post-1'], {}).ok).toBe(false);
  });

  it('답글은 댓글 id와 본문이 필요하다', () => {
    expect(buildNoticeCommand('reply', ['c-1'], { text: '답' })).toEqual({
      ok: true,
      value: { kind: 'reply', commentId: 'c-1', html: '<p>답</p>' },
    });
  });

  it('알 수 없는 명령은 거부한다', () => {
    expect(buildNoticeCommand('explode', [], {}).ok).toBe(false);
  });
});

describe('textToHtmlParagraphs', () => {
  it('HTML을 이스케이프하고 빈 줄로 문단을 나눈다', () => {
    expect(textToHtmlParagraphs('<b>a</b> & b\n줄바꿈\n\nc')).toBe('<p>&lt;b&gt;a&lt;/b&gt; &amp; b<br>줄바꿈</p><p>c</p>');
  });
});

describe('toNoticeColumnPatch', () => {
  it('pin은 시각, unpin은 null이다', () => {
    const now = new Date('2026-12-08T00:00:00Z');
    expect(toNoticeColumnPatch({ pinnedAt: now })).toEqual({ notice_pinned_at: '2026-12-08T00:00:00.000Z' });
    expect(toNoticeColumnPatch({ pinnedAt: null })).toEqual({ notice_pinned_at: null });
  });

  it('CTA는 라벨과 링크를 함께 쓰고 지우면 함께 null이다', () => {
    expect(toNoticeColumnPatch({ cta: { label: 'a', url: '/a' } })).toEqual({ notice_cta_label: 'a', notice_cta_url: '/a' });
    expect(toNoticeColumnPatch({ cta: null })).toEqual({ notice_cta_label: null, notice_cta_url: null });
  });

  it('주어지지 않은 필드는 건드리지 않는다', () => {
    expect(toNoticeColumnPatch({})).toEqual({});
  });
});
