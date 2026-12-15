import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildComment,
  buildCreate,
  buildUpdate,
  toNoticeColumnPatch,
  type CreateArgs,
  type UpdateArgs,
} from '../notice/command';
import {
  MAEGEUL_POODLE_AVATAR_URL,
  MAEGEUL_POODLE_NAME,
  MAEGEUL_POODLE_USER_ID,
} from '../notice/rules';
import { describeTarget } from './target';

/** 도구가 호출자(admin)에게 그대로 보여 주는 오류: 입력 오류, 대상 거부, DB가 알려 준 거부 사유. 그 밖의 오류는 내용을 숨긴다. */
export class UserError extends Error {
  /** DB(PostgREST)가 돌려준 오류 코드. 로그에 남길 수 있는 값은 이것뿐이다. */
  readonly dbCode?: string;
  constructor(message: string, dbCode?: string) {
    super(message);
    this.dbCode = dbCode;
  }
}

function dbError(what: string, error: { message: string; code?: string }): UserError {
  return new UserError(`${what}: ${error.message}`, error.code);
}

/** 반영 전에 보여 줄 내용(summary)과, apply일 때만 부르는 실행 함수. */
export interface Plan {
  summary: string[];
  execute: () => Promise<string>;
}

const BODY_PREVIEW_MAX = 2000;

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new UserError(result.error);
  return result.value;
}

function describeCta(label: string | null, url: string | null) {
  return label && url ? `${label} → ${url}` : '(없음)';
}

function describeBody(html: string, changed: boolean): string[] {
  const clipped = html.length > BODY_PREVIEW_MAX ? `${html.slice(0, BODY_PREVIEW_MAX)}…` : html;
  return [
    `  본문(정리된 HTML ${html.length}자):`,
    `    ${clipped}`,
    ...(changed ? ['  (입력과 달라졌습니다. 허용되지 않은 태그, 속성, 링크를 서버가 지웠습니다. 위 내용이 저장됩니다.)'] : []),
  ];
}

// --- Lookups ---

async function requireBoard(supabase: SupabaseClient, boardId: string) {
  const { data, error } = await supabase.from('boards').select('id, title').eq('id', boardId).maybeSingle();
  if (error) throw dbError('boards 조회 실패', error);
  if (!data) throw new UserError(`존재하지 않는 게시판입니다: ${boardId}`);
  return data as { id: string; title: string };
}

/** 매글푸들이 쓴 공지 글만 찾는다. 일반 글 id를 넘기면 거부한다. */
async function requireNotice(supabase: SupabaseClient, postId: string) {
  const { data, error } = await supabase
    .from('posts')
    .select('id, board_id, author_id, title, notice_pinned_at, notice_badge, notice_cta_label, notice_cta_url')
    .eq('id', postId)
    .maybeSingle();
  if (error) throw dbError('posts 조회 실패', error);
  if (!data) throw new UserError(`존재하지 않는 글입니다: ${postId}`);
  if (data.author_id !== MAEGEUL_POODLE_USER_ID) {
    throw new UserError(`매글푸들 공지 글이 아닙니다. 일반 사용자의 글은 이 도구로 바꿀 수 없습니다: ${postId}`);
  }
  return data as {
    id: string;
    board_id: string;
    title: string;
    notice_pinned_at: string | null;
    notice_badge: string | null;
    notice_cta_label: string | null;
    notice_cta_url: string | null;
  };
}

/** 댓글을 달 글. 어느 글이든 되지만 공개 범위가 'board'나 'members'가 아닌 글('나만', 모르는 값)은 거부한다. 제목이 미리보기에 나오기 때문이다. */
async function requireCommentablePost(supabase: SupabaseClient, postId: string) {
  const { data, error } = await supabase.from('posts').select('id, title, visibility').eq('id', postId).maybeSingle();
  if (error) throw dbError('posts 조회 실패', error);
  if (!data) throw new UserError(`존재하지 않는 글입니다: ${postId}`);
  // 허용 목록이다. 'private'뿐 아니라 NULL처럼 모르는 값도 거부해서, 읽을 수 있는지 불확실한 글의 제목이 새지 않게 한다.
  if (data.visibility !== 'board' && data.visibility !== 'members') throw new UserError(`비공개 글에는 댓글을 달 수 없습니다: ${postId}`);
  return data as { id: string; title: string };
}

async function requireCommentOnPublicPost(supabase: SupabaseClient, commentId: string) {
  const { data, error } = await supabase.from('comments').select('id, post_id').eq('id', commentId).maybeSingle();
  if (error) throw dbError('comments 조회 실패', error);
  if (!data) throw new UserError(`존재하지 않는 댓글입니다: ${commentId}`);
  const post = await requireCommentablePost(supabase, data.post_id);
  return { id: data.id as string, postId: post.id, postTitle: post.title };
}

// --- Plans ---

export async function planCreate(supabase: SupabaseClient, args: CreateArgs): Promise<Plan> {
  const { notice: c, bodyChanged } = unwrap(buildCreate(args));
  const board = await requireBoard(supabase, c.boardId);
  const id = randomUUID();
  const now = new Date();
  const row = {
    id,
    board_id: board.id,
    author_id: MAEGEUL_POODLE_USER_ID,
    author_name: MAEGEUL_POODLE_NAME,
    title: c.title,
    content: c.bodyHtml,
    visibility: 'board',
    created_at: now.toISOString(),
    ...toNoticeColumnPatch({ pinnedAt: c.pin ? now : null, badge: c.badge, cta: c.cta }),
  };
  return {
    summary: [
      '공지 글 올리기',
      `  게시판: ${board.title} (${board.id})`,
      `  제목: ${c.title}`,
      ...describeBody(c.bodyHtml, bodyChanged),
      `  pin: ${c.pin ? '예' : '아니오'}`,
      `  뱃지: ${c.badge ?? '(없음)'}`,
      `  CTA: ${c.cta ? describeCta(c.cta.label, c.cta.url) : '(없음)'}`,
    ],
    execute: async () => {
      const { error } = await supabase.from('posts').insert(row);
      if (error) throw dbError('공지 글 생성 실패', error);
      return `공지 글을 올렸습니다. postId=${id}`;
    },
  };
}

export async function planUpdate(supabase: SupabaseClient, postId: string, args: UpdateArgs): Promise<Plan> {
  const { patch, bodyChanged } = unwrap(buildUpdate(args));
  const notice = await requireNotice(supabase, postId);
  const columns: Record<string, string | null> = {
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.bodyHtml !== undefined ? { content: patch.bodyHtml } : {}),
    ...toNoticeColumnPatch({ badge: patch.badge, cta: patch.cta }),
  };
  const lines = [`  글: ${notice.title} (${postId})`];
  if (patch.title !== undefined) lines.push(`  제목: ${notice.title} → ${patch.title}`);
  if (patch.bodyHtml !== undefined) lines.push('  본문: 아래 내용으로 교체', ...describeBody(patch.bodyHtml, bodyChanged));
  if (patch.badge !== undefined) lines.push(`  뱃지: ${notice.notice_badge ?? '(없음)'} → ${patch.badge ?? '(없음)'}`);
  if (patch.cta !== undefined) {
    lines.push(
      `  CTA: ${describeCta(notice.notice_cta_label, notice.notice_cta_url)} → ${
        patch.cta ? describeCta(patch.cta.label, patch.cta.url) : '(없음)'
      }`
    );
  }
  return {
    summary: ['공지 글 수정', ...lines],
    execute: async () => {
      // author_id 조건을 한 번 더 건다. 위 확인과 이 쓰기 사이에 무슨 일이 생겨도 일반 글은 건드리지 않는다.
      const { data, error } = await supabase
        .from('posts')
        .update({ ...columns, updated_at: new Date().toISOString() })
        .eq('id', postId)
        .eq('author_id', MAEGEUL_POODLE_USER_ID)
        .select('id');
      if (error) throw dbError('공지 글 수정 실패', error);
      if (!data || data.length === 0) throw new UserError(`수정된 글이 없습니다: ${postId}`);
      return '공지 글을 수정했습니다.';
    },
  };
}

export async function planSetPin(supabase: SupabaseClient, postId: string, pinned: boolean): Promise<Plan> {
  const notice = await requireNotice(supabase, postId);
  const current = notice.notice_pinned_at;
  return {
    summary: [
      pinned ? 'pin 걸기' : 'pin 풀기',
      `  글: ${notice.title} (${postId})`,
      `  현재 pin: ${current ?? '(없음)'}`,
      pinned && current ? '  이미 pin되어 있어 pin 시각만 지금으로 갱신됩니다(목록 맨 위로 올라갑니다).' : '',
    ].filter(Boolean),
    execute: async () => {
      const patch = toNoticeColumnPatch({ pinnedAt: pinned ? new Date() : null });
      const { data, error } = await supabase
        .from('posts')
        .update(patch)
        .eq('id', postId)
        .eq('author_id', MAEGEUL_POODLE_USER_ID)
        .select('id');
      if (error) throw dbError('pin 변경 실패', error);
      if (!data || data.length === 0) throw new UserError(`변경된 글이 없습니다: ${postId}`);
      return pinned ? 'pin을 걸었습니다.' : 'pin을 풀었습니다.';
    },
  };
}

export async function planDelete(supabase: SupabaseClient, postId: string): Promise<Plan> {
  const notice = await requireNotice(supabase, postId);
  const { count } = await supabase.from('comments').select('id', { count: 'exact', head: true }).eq('post_id', postId);
  return {
    summary: [
      '공지 글 삭제 (되돌릴 수 없음)',
      `  글: ${notice.title} (${postId})`,
      `  함께 삭제되는 댓글: ${count ?? 0}개 (답글, 좋아요, 반응 포함)`,
    ],
    execute: async () => {
      const { data, error } = await supabase
        .from('posts')
        .delete()
        .eq('id', postId)
        .eq('author_id', MAEGEUL_POODLE_USER_ID)
        .select('id');
      if (error) throw dbError('공지 글 삭제 실패', error);
      if (!data || data.length === 0) throw new UserError(`삭제된 글이 없습니다: ${postId}`);
      return '공지 글을 삭제했습니다.';
    },
  };
}

export async function planComment(supabase: SupabaseClient, postId: string, text: string | undefined): Promise<Plan> {
  const html = unwrap(buildComment(text));
  const post = await requireCommentablePost(supabase, postId);
  const id = randomUUID();
  return {
    summary: ['매글푸들 댓글 달기', `  글: ${post.title} (${post.id})`, `  내용: ${html}`],
    execute: async () => {
      const { error } = await supabase.from('comments').insert({
        id,
        post_id: post.id,
        user_id: MAEGEUL_POODLE_USER_ID,
        user_name: MAEGEUL_POODLE_NAME,
        user_profile_image: MAEGEUL_POODLE_AVATAR_URL,
        content: html,
      });
      if (error) throw dbError('댓글 생성 실패', error);
      return `댓글을 달았습니다. commentId=${id}`;
    },
  };
}

export async function planReply(supabase: SupabaseClient, commentId: string, text: string | undefined): Promise<Plan> {
  const html = unwrap(buildComment(text));
  const comment = await requireCommentOnPublicPost(supabase, commentId);
  const id = randomUUID();
  return {
    summary: ['매글푸들 답글 달기', `  댓글: ${comment.id} (글 ${comment.postTitle}, ${comment.postId})`, `  내용: ${html}`],
    execute: async () => {
      const { error } = await supabase.from('replies').insert({
        id,
        comment_id: comment.id,
        post_id: comment.postId,
        user_id: MAEGEUL_POODLE_USER_ID,
        user_name: MAEGEUL_POODLE_NAME,
        user_profile_image: MAEGEUL_POODLE_AVATAR_URL,
        content: html,
      });
      if (error) throw dbError('답글 생성 실패', error);
      return `답글을 달았습니다. replyId=${id}`;
    },
  };
}

/** 미리보기든 반영이든 첫 줄에 대상 환경을 보여 준다. 본문은 로그에 남기지 않고 응답으로만 돌려준다. */
export async function runPlan(plan: Plan, apply: boolean): Promise<string> {
  const header = [`대상 환경: ${describeTarget()}`, `모드: ${apply ? 'APPLY (실제 반영)' : 'PREVIEW (반영하지 않음)'}`, ''];
  const body = plan.summary.join('\n');
  if (!apply) {
    return [...header, body, '', '아무것도 반영하지 않았습니다. 반영하려면 apply: true로 다시 호출하세요.'].join('\n');
  }
  const result = await plan.execute();
  return [...header, body, '', result].join('\n');
}
