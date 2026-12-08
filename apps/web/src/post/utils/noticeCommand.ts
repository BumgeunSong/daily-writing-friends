/**
 * 공지 운영 스크립트(`scripts/admin/maegeul-poodle-notice.ts`)의 순수 부분.
 * 인자 검증과 DB 컬럼 변환만 하고 IO는 하지 않는다. 스크립트가 상대 경로로 import하므로
 * 앱 전용 모듈을 import하지 않는다.
 */
import {
  type NoticeCta,
  type Validation,
  validateNoticeBadge,
  validateNoticeCta,
} from './noticeRules';

export interface NoticeCommandOptions {
  board?: string;
  title?: string;
  bodyHtml?: string;
  pin?: boolean;
  badge?: string;
  clearBadge?: boolean;
  ctaLabel?: string;
  ctaUrl?: string;
  clearCta?: boolean;
  text?: string;
}

export interface NoticePatch {
  title?: string;
  bodyHtml?: string;
  badge?: string | null;
  cta?: NoticeCta | null;
}

export type NoticeCommand =
  | {
      kind: 'create';
      boardId: string;
      title: string;
      bodyHtml: string;
      pin: boolean;
      badge: string | null;
      cta: NoticeCta | null;
    }
  | { kind: 'pin' | 'unpin' | 'delete'; postId: string }
  | { kind: 'update'; postId: string; patch: NoticePatch }
  | { kind: 'comment'; postId: string; html: string }
  | { kind: 'reply'; commentId: string; html: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 일반 텍스트를 에디터와 같은 `<p>` 문단 HTML로 바꾼다. 빈 줄이 문단 경계, 줄바꿈은 `<br>`이다. */
export function textToHtmlParagraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function requireText(value: string | undefined, flag: string): Validation<string> {
  if (value === undefined || value.trim().length === 0) {
    return fail(`${flag} 값이 필요합니다.`);
  }
  return { ok: true, value };
}

function buildCreate(options: NoticeCommandOptions): Validation<NoticeCommand> {
  const board = requireText(options.board, '--board');
  if (!board.ok) return board;
  const title = requireText(options.title, '--title');
  if (!title.ok) return title;
  const body = requireText(options.bodyHtml, '--body 또는 --body-file');
  if (!body.ok) return body;

  const badge = options.badge === undefined ? null : validateNoticeBadge(options.badge);
  if (badge && !badge.ok) return badge;
  const cta = validateNoticeCta({ label: options.ctaLabel, url: options.ctaUrl });
  if (!cta.ok) return cta;

  return {
    ok: true,
    value: {
      kind: 'create',
      boardId: board.value.trim(),
      title: title.value.trim(),
      bodyHtml: body.value,
      pin: options.pin ?? false,
      badge: badge ? badge.value : null,
      cta: cta.value,
    },
  };
}

function buildPatchBadge(options: NoticeCommandOptions, patch: NoticePatch): string | null {
  if (options.clearBadge && options.badge !== undefined) {
    return '--clear-badge와 --badge는 함께 쓸 수 없습니다.';
  }
  if (options.clearBadge) {
    patch.badge = null;
  } else if (options.badge !== undefined) {
    const badge = validateNoticeBadge(options.badge);
    if (!badge.ok) return badge.error;
    patch.badge = badge.value;
  }
  return null;
}

function buildPatchCta(options: NoticeCommandOptions, patch: NoticePatch): string | null {
  const hasCtaInput = options.ctaLabel !== undefined || options.ctaUrl !== undefined;
  if (options.clearCta && hasCtaInput) {
    return '--clear-cta와 --cta-label/--cta-url은 함께 쓸 수 없습니다.';
  }
  if (options.clearCta) {
    patch.cta = null;
  } else if (hasCtaInput) {
    const cta = validateNoticeCta({ label: options.ctaLabel, url: options.ctaUrl });
    if (!cta.ok) return cta.error;
    patch.cta = cta.value;
  }
  return null;
}

function buildUpdate(postId: string, options: NoticeCommandOptions): Validation<NoticeCommand> {
  const patch: NoticePatch = {};
  if (options.title !== undefined) {
    const title = requireText(options.title, '--title');
    if (!title.ok) return title;
    patch.title = title.value.trim();
  }
  if (options.bodyHtml !== undefined) patch.bodyHtml = options.bodyHtml;

  const error = buildPatchBadge(options, patch) ?? buildPatchCta(options, patch);
  if (error) return fail(error);
  if (Object.keys(patch).length === 0) {
    return fail('바꿀 값이 없습니다. --title, --body, --badge, --clear-badge, --cta-label/--cta-url, --clear-cta 중 하나를 지정하세요.');
  }
  return { ok: true, value: { kind: 'update', postId, patch } };
}

function buildReplyLike(
  kind: 'comment' | 'reply',
  id: string,
  options: NoticeCommandOptions,
): Validation<NoticeCommand> {
  const text = requireText(options.text, '--text');
  if (!text.ok) return text;
  const html = textToHtmlParagraphs(text.value);
  return {
    ok: true,
    value: kind === 'comment' ? { kind, postId: id, html } : { kind, commentId: id, html },
  };
}

const ID_ARGUMENT_LABEL: Record<string, string> = {
  pin: '글 id',
  unpin: '글 id',
  delete: '글 id',
  update: '글 id',
  comment: '글 id',
  reply: '댓글 id',
};

/** 명령 이름, 위치 인자, 옵션을 검증해 실행할 명령으로 바꾼다. */
export function buildNoticeCommand(
  name: string,
  positionals: string[],
  options: NoticeCommandOptions,
): Validation<NoticeCommand> {
  if (name === 'create') return buildCreate(options);

  const label = ID_ARGUMENT_LABEL[name];
  if (!label) return fail(`알 수 없는 명령입니다: ${name}`);
  const id = positionals[0];
  if (!id) return fail(`${name} 명령에는 ${label}가 필요합니다.`);

  switch (name) {
    case 'pin':
    case 'unpin':
    case 'delete':
      return { ok: true, value: { kind: name, postId: id } };
    case 'update':
      return buildUpdate(id, options);
    default:
      return buildReplyLike(name as 'comment' | 'reply', id, options);
  }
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
