/**
 * 공지 도구 인자의 검증과 DB 컬럼 변환. IO는 하지 않는다.
 * `apps/web/src/post/utils/noticeCommand.ts`(예전 `scripts/admin` 스크립트용)의 규칙을 도구 인자에 맞게 옮긴 것이다.
 * 검증 규칙을 바꿀 때는 두 파일을 같이 고친다. 이쪽은 본문 HTML도 서버에서 정리한다.
 */
import { sanitizeNoticeHtml } from './sanitize';
import { type NoticeCta, type Validation, validateNoticeBadge, validateNoticeCta } from './rules';

export interface NoticePatch {
  title?: string;
  bodyHtml?: string;
  badge?: string | null;
  cta?: NoticeCta | null;
}

export interface CreateNotice {
  boardId: string;
  title: string;
  bodyHtml: string;
  pin: boolean;
  badge: string | null;
  cta: NoticeCta | null;
}

/** 정리한 본문 HTML. 정리한 뒤 글자가 하나도 남지 않은 본문(예: `<script>`만 있는 본문)은 `cleanBody`가 거부한다. */
export interface CleanBody {
  html: string;
  /** 정리 과정에서 입력과 달라졌는지. 미리보기에서 알려 준다. */
  changed: boolean;
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 일반 텍스트를 에디터와 같은 `<p>` 문단 HTML로 바꾼다. 빈 줄이 문단 경계, 줄바꿈은 `<br>`이다. */
export function textToHtmlParagraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function requireText(value: string | undefined, name: string): Validation<string> {
  if (value === undefined || value.trim().length === 0) return fail(`${name} 값이 필요합니다.`);
  return { ok: true, value };
}

export function cleanBody(rawHtml: string | undefined, name = 'bodyHtml'): Validation<CleanBody> {
  const body = requireText(rawHtml, name);
  if (!body.ok) return body;
  const html = sanitizeNoticeHtml(body.value);
  if (html.replace(/<[^>]*>/g, '').trim().length === 0) {
    return fail(`${name}에 허용된 내용이 남지 않았습니다. 허용 태그: p, h1, h2, strong, em, u, s, a, blockquote, ul, ol, li, br, hr.`);
  }
  return { ok: true, value: { html, changed: html !== body.value.trim() } };
}

export interface CreateArgs {
  boardId?: string;
  title?: string;
  bodyHtml?: string;
  pin?: boolean;
  badge?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export function buildCreate(args: CreateArgs): Validation<{ notice: CreateNotice; bodyChanged: boolean }> {
  const board = requireText(args.boardId, 'boardId');
  if (!board.ok) return board;
  const title = requireText(args.title, 'title');
  if (!title.ok) return title;
  const body = cleanBody(args.bodyHtml);
  if (!body.ok) return body;

  const badge = args.badge === undefined ? null : validateNoticeBadge(args.badge);
  if (badge && !badge.ok) return badge;
  const cta = validateNoticeCta({ label: args.ctaLabel, url: args.ctaUrl });
  if (!cta.ok) return cta;

  return {
    ok: true,
    value: {
      bodyChanged: body.value.changed,
      notice: {
        boardId: board.value.trim(),
        title: title.value.trim(),
        bodyHtml: body.value.html,
        pin: args.pin ?? false,
        badge: badge ? badge.value : null,
        cta: cta.value,
      },
    },
  };
}

export interface UpdateArgs {
  title?: string;
  bodyHtml?: string;
  badge?: string;
  clearBadge?: boolean;
  ctaLabel?: string;
  ctaUrl?: string;
  clearCta?: boolean;
}

function buildPatchBadge(args: UpdateArgs, patch: NoticePatch): string | null {
  if (args.clearBadge && args.badge !== undefined) return 'clearBadge와 badge는 함께 쓸 수 없습니다.';
  if (args.clearBadge) {
    patch.badge = null;
  } else if (args.badge !== undefined) {
    const badge = validateNoticeBadge(args.badge);
    if (!badge.ok) return badge.error;
    patch.badge = badge.value;
  }
  return null;
}

function buildPatchCta(args: UpdateArgs, patch: NoticePatch): string | null {
  const hasCtaInput = args.ctaLabel !== undefined || args.ctaUrl !== undefined;
  if (args.clearCta && hasCtaInput) return 'clearCta와 ctaLabel/ctaUrl은 함께 쓸 수 없습니다.';
  if (args.clearCta) {
    patch.cta = null;
  } else if (hasCtaInput) {
    const cta = validateNoticeCta({ label: args.ctaLabel, url: args.ctaUrl });
    if (!cta.ok) return cta.error;
    patch.cta = cta.value;
  }
  return null;
}

export function buildUpdate(args: UpdateArgs): Validation<{ patch: NoticePatch; bodyChanged: boolean }> {
  const patch: NoticePatch = {};
  let bodyChanged = false;
  if (args.title !== undefined) {
    const title = requireText(args.title, 'title');
    if (!title.ok) return title;
    patch.title = title.value.trim();
  }
  if (args.bodyHtml !== undefined) {
    const body = cleanBody(args.bodyHtml);
    if (!body.ok) return body;
    patch.bodyHtml = body.value.html;
    bodyChanged = body.value.changed;
  }

  const error = buildPatchBadge(args, patch) ?? buildPatchCta(args, patch);
  if (error) return fail(error);
  if (Object.keys(patch).length === 0) {
    return fail('바꿀 값이 없습니다. title, bodyHtml, badge, clearBadge, ctaLabel/ctaUrl, clearCta 중 하나를 지정하세요.');
  }
  return { ok: true, value: { patch, bodyChanged } };
}

/** 댓글과 답글은 일반 텍스트로 받아 문단 HTML로 바꾼다. 태그를 넣어도 글자로만 저장된다. */
export function buildComment(text: string | undefined): Validation<string> {
  const value = requireText(text, 'text');
  if (!value.ok) return value;
  return { ok: true, value: textToHtmlParagraphs(value.value) };
}

export interface NoticeColumnInput {
  pinnedAt?: Date | null;
  badge?: string | null;
  cta?: NoticeCta | null;
}

/** 주어진 필드만 `posts` 컬럼으로 바꾼다. CTA는 라벨과 링크를 항상 함께 다룬다. */
export function toNoticeColumnPatch(input: NoticeColumnInput): Record<string, string | null> {
  const columns: Record<string, string | null> = {};
  if (input.pinnedAt !== undefined) columns.notice_pinned_at = input.pinnedAt?.toISOString() ?? null;
  if (input.badge !== undefined) columns.notice_badge = input.badge;
  if (input.cta !== undefined) {
    columns.notice_cta_label = input.cta?.label ?? null;
    columns.notice_cta_url = input.cta?.url ?? null;
  }
  return columns;
}
