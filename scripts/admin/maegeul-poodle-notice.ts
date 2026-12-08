/**
 * Admin Script: 매글푸들 공지 글 운영
 *
 * 로그인할 수 없는 캐릭터 "매글푸들"의 이름으로 공지 글과 댓글을 올린다.
 * 기본은 dry-run이다. 실제로 반영하려면 --apply를 붙인다.
 * 이 스크립트는 매글푸들이 쓴 글/댓글/답글만 건드린다. 일반 사용자의 글은 거부한다.
 *
 * Usage:
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts create --board <boardId> --title <제목> \
 *     (--body <HTML> | --body-file <경로>) [--pin] [--badge <최대 20자>] \
 *     [--cta-label <최대 20자> --cta-url </내부경로 | https://...>] [--apply]
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts pin <postId> [--apply]
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts unpin <postId> [--apply]
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts update <postId> [--title ..] [--body ../--body-file ..]
 *     [--badge ../--clear-badge] [--cta-label .. --cta-url ../--clear-cta] [--apply]
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts delete <postId> [--apply]
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts comment <postId> --text <내용> [--apply]
 *   npx tsx scripts/admin/maegeul-poodle-notice.ts reply <commentId> --text <내용> [--apply]
 *
 * 대상 환경은 SUPABASE_URL(.env 또는 환경변수)이 정한다. 출력 첫 줄에 대상을 보여준다.
 */

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildNoticeCommand,
  toNoticeColumnPatch,
  type NoticeCommand,
  type NoticeCommandOptions,
} from '../../apps/web/src/post/utils/noticeCommand';
import {
  MAEGEUL_POODLE_AVATAR_URL,
  MAEGEUL_POODLE_NAME,
  MAEGEUL_POODLE_USER_ID,
} from '../../apps/web/src/post/utils/noticeRules';

class UserError extends Error {}

// --- Args ---

function parseCli(): { command: NoticeCommand; apply: boolean } {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      board: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string' },
      'body-file': { type: 'string' },
      pin: { type: 'boolean' },
      badge: { type: 'string' },
      'clear-badge': { type: 'boolean' },
      'cta-label': { type: 'string' },
      'cta-url': { type: 'string' },
      'clear-cta': { type: 'boolean' },
      text: { type: 'string' },
      apply: { type: 'boolean' },
    },
  });

  const [name, ...rest] = positionals;
  if (!name) throw new UserError('명령이 필요합니다: create | pin | unpin | update | delete | comment | reply');

  if (values.body !== undefined && values['body-file'] !== undefined) {
    throw new UserError('--body와 --body-file은 함께 쓸 수 없습니다.');
  }
  let bodyHtml = values.body;
  if (values['body-file'] !== undefined) {
    try {
      bodyHtml = readFileSync(values['body-file'], 'utf8');
    } catch {
      throw new UserError(`--body-file을 읽을 수 없습니다: ${values['body-file']}`);
    }
  }

  const options: NoticeCommandOptions = {
    board: values.board,
    title: values.title,
    bodyHtml,
    pin: values.pin,
    badge: values.badge,
    clearBadge: values['clear-badge'],
    ctaLabel: values['cta-label'],
    ctaUrl: values['cta-url'],
    clearCta: values['clear-cta'],
    text: values.text,
  };
  const result = buildNoticeCommand(name, rest, options);
  if (!result.ok) throw new UserError(result.error);
  return { command: result.value, apply: values.apply ?? false };
}

// --- Lookups ---

async function requireBoard(supabase: SupabaseClient, boardId: string) {
  const { data, error } = await supabase.from('boards').select('id, title').eq('id', boardId).maybeSingle();
  if (error) throw new Error(`boards 조회 실패: ${error.message}`);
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
  if (error) throw new Error(`posts 조회 실패: ${error.message}`);
  if (!data) throw new UserError(`존재하지 않는 글입니다: ${postId}`);
  if (data.author_id !== MAEGEUL_POODLE_USER_ID) {
    throw new UserError(`매글푸들 공지 글이 아닙니다. 일반 사용자의 글은 이 스크립트로 바꿀 수 없습니다: ${postId}`);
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

async function requireCommentOnNotice(supabase: SupabaseClient, commentId: string) {
  const { data, error } = await supabase.from('comments').select('id, post_id').eq('id', commentId).maybeSingle();
  if (error) throw new Error(`comments 조회 실패: ${error.message}`);
  if (!data) throw new UserError(`존재하지 않는 댓글입니다: ${commentId}`);
  await requireNotice(supabase, data.post_id);
  return data as { id: string; post_id: string };
}

// --- Plan + execute ---

interface Plan {
  summary: string[];
  execute: () => Promise<string>;
}

function describeCta(label: string | null, url: string | null) {
  return label && url ? `${label} → ${url}` : '(없음)';
}

async function planCreate(supabase: SupabaseClient, c: Extract<NoticeCommand, { kind: 'create' }>): Promise<Plan> {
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
    visibility: 'public',
    created_at: now.toISOString(),
    ...toNoticeColumnPatch({ pinnedAt: c.pin ? now : null, badge: c.badge, cta: c.cta }),
  };
  return {
    summary: [
      '공지 글 올리기',
      `  게시판: ${board.title} (${board.id})`,
      `  제목: ${c.title}`,
      `  본문(HTML ${c.bodyHtml.length}자): ${c.bodyHtml.slice(0, 120)}${c.bodyHtml.length > 120 ? '…' : ''}`,
      `  pin: ${c.pin ? '예' : '아니오'}`,
      `  뱃지: ${c.badge ?? '(없음)'}`,
      `  CTA: ${c.cta ? describeCta(c.cta.label, c.cta.url) : '(없음)'}`,
    ],
    execute: async () => {
      const { error } = await supabase.from('posts').insert(row);
      if (error) throw new Error(`공지 글 생성 실패: ${error.message}`);
      return `공지 글을 올렸습니다. postId=${id}`;
    },
  };
}

async function planPin(supabase: SupabaseClient, postId: string, pin: boolean): Promise<Plan> {
  const notice = await requireNotice(supabase, postId);
  const current = notice.notice_pinned_at;
  return {
    summary: [
      pin ? 'pin 걸기' : 'pin 풀기',
      `  글: ${notice.title} (${postId})`,
      `  현재 pin: ${current ?? '(없음)'}`,
      pin && current ? '  이미 pin되어 있어 pin 시각만 지금으로 갱신됩니다(목록 맨 위로 올라갑니다).' : '',
    ].filter(Boolean),
    execute: async () => {
      const patch = toNoticeColumnPatch({ pinnedAt: pin ? new Date() : null });
      const { error } = await supabase.from('posts').update(patch).eq('id', postId);
      if (error) throw new Error(`pin 변경 실패: ${error.message}`);
      return pin ? 'pin을 걸었습니다.' : 'pin을 풀었습니다.';
    },
  };
}

async function planUpdate(supabase: SupabaseClient, c: Extract<NoticeCommand, { kind: 'update' }>): Promise<Plan> {
  const notice = await requireNotice(supabase, c.postId);
  const { patch } = c;
  const columns: Record<string, string | null> = {
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.bodyHtml !== undefined ? { content: patch.bodyHtml } : {}),
    ...toNoticeColumnPatch({ badge: patch.badge, cta: patch.cta }),
  };
  const lines = [`글: ${notice.title} (${c.postId})`];
  if (patch.title !== undefined) lines.push(`  제목: ${notice.title} → ${patch.title}`);
  if (patch.bodyHtml !== undefined) lines.push(`  본문: (HTML ${patch.bodyHtml.length}자로 교체)`);
  if (patch.badge !== undefined) lines.push(`  뱃지: ${notice.notice_badge ?? '(없음)'} → ${patch.badge ?? '(없음)'}`);
  if (patch.cta !== undefined) {
    lines.push(
      `  CTA: ${describeCta(notice.notice_cta_label, notice.notice_cta_url)} → ${
        patch.cta ? describeCta(patch.cta.label, patch.cta.url) : '(없음)'
      }`,
    );
  }
  return {
    summary: ['공지 글 수정', ...lines.map((line, i) => (i === 0 ? `  ${line}` : line))],
    execute: async () => {
      const { error } = await supabase
        .from('posts')
        .update({ ...columns, updated_at: new Date().toISOString() })
        .eq('id', c.postId);
      if (error) throw new Error(`공지 글 수정 실패: ${error.message}`);
      return '공지 글을 수정했습니다.';
    },
  };
}

async function planDelete(supabase: SupabaseClient, postId: string): Promise<Plan> {
  const notice = await requireNotice(supabase, postId);
  const { count } = await supabase.from('comments').select('id', { count: 'exact', head: true }).eq('post_id', postId);
  return {
    summary: [
      '공지 글 삭제 (되돌릴 수 없음)',
      `  글: ${notice.title} (${postId})`,
      `  함께 삭제되는 댓글: ${count ?? 0}개 (답글, 좋아요, 반응 포함)`,
    ],
    execute: async () => {
      const { error } = await supabase.from('posts').delete().eq('id', postId);
      if (error) throw new Error(`공지 글 삭제 실패: ${error.message}`);
      return '공지 글을 삭제했습니다.';
    },
  };
}

async function planComment(supabase: SupabaseClient, c: Extract<NoticeCommand, { kind: 'comment' }>): Promise<Plan> {
  const notice = await requireNotice(supabase, c.postId);
  const id = randomUUID();
  return {
    summary: ['매글푸들 댓글 달기', `  글: ${notice.title} (${c.postId})`, `  내용: ${c.html}`],
    execute: async () => {
      const { error } = await supabase.from('comments').insert({
        id,
        post_id: c.postId,
        user_id: MAEGEUL_POODLE_USER_ID,
        user_name: MAEGEUL_POODLE_NAME,
        user_profile_image: MAEGEUL_POODLE_AVATAR_URL,
        content: c.html,
      });
      if (error) throw new Error(`댓글 생성 실패: ${error.message}`);
      return `댓글을 달았습니다. commentId=${id}`;
    },
  };
}

async function planReply(supabase: SupabaseClient, c: Extract<NoticeCommand, { kind: 'reply' }>): Promise<Plan> {
  const comment = await requireCommentOnNotice(supabase, c.commentId);
  const id = randomUUID();
  return {
    summary: ['매글푸들 답글 달기', `  댓글: ${c.commentId} (글 ${comment.post_id})`, `  내용: ${c.html}`],
    execute: async () => {
      const { error } = await supabase.from('replies').insert({
        id,
        comment_id: c.commentId,
        post_id: comment.post_id,
        user_id: MAEGEUL_POODLE_USER_ID,
        user_name: MAEGEUL_POODLE_NAME,
        user_profile_image: MAEGEUL_POODLE_AVATAR_URL,
        content: c.html,
      });
      if (error) throw new Error(`답글 생성 실패: ${error.message}`);
      return `답글을 달았습니다. replyId=${id}`;
    },
  };
}

function buildPlan(supabase: SupabaseClient, c: NoticeCommand): Promise<Plan> {
  switch (c.kind) {
    case 'create':
      return planCreate(supabase, c);
    case 'pin':
    case 'unpin':
      return planPin(supabase, c.postId, c.kind === 'pin');
    case 'update':
      return planUpdate(supabase, c);
    case 'delete':
      return planDelete(supabase, c.postId);
    case 'comment':
      return planComment(supabase, c);
    case 'reply':
      return planReply(supabase, c);
  }
}

function describeTarget(): string {
  const url = process.env.SUPABASE_URL ?? '';
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
  return `${isLocal ? 'LOCAL' : 'REMOTE'} ${url}`;
}

// --- Main ---

async function main() {
  const { command, apply } = parseCli();

  // config는 import 시점에 .env를 읽고 클라이언트를 만든다. 인자 오류를 먼저 내려고 늦게 불러온다.
  const { supabase } = await import('../migration/config');

  console.log(`대상 환경: ${describeTarget()}`);
  console.log(`모드: ${apply ? 'APPLY (실제 반영)' : 'DRY-RUN (반영하지 않음)'}`);

  const plan = await buildPlan(supabase, command);
  console.log('');
  plan.summary.forEach((line) => console.log(line));
  console.log('');

  if (!apply) {
    console.log('DRY-RUN: 아무것도 반영하지 않았습니다. 반영하려면 --apply를 붙이세요.');
    return;
  }
  console.log(await plan.execute());
}

main().catch((err) => {
  console.error('\n실패:', err instanceof Error ? err.message : err);
  process.exit(1);
});
