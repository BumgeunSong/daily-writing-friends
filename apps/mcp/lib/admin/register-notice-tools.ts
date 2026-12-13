import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { planComment, planCreate, planDelete, planReply, planSetPin, planUpdate, runPlan, type Plan } from './notice-plans';
import { runAdminTool, type ToolExtra } from './run-admin-tool';

/** 매글푸들 공지·댓글 쓰기 도구. admin에게만 등록한다. 호출 때도 서버가 admin인지 다시 확인한다. */
export function registerNoticeTools(server: McpServer) {
  const run = (tool: string, plan: (supabase: SupabaseClient) => Promise<Plan>, apply: boolean, extra: ToolExtra) =>
    runAdminTool(tool, extra, async (supabase) => runPlan(await plan(supabase), apply));

  const applySchema = z
    .boolean()
    .default(false)
    .describe('false (default): preview only, nothing is written. true: actually apply the change');
  const htmlSchema = (what: string) =>
    z.string().min(1).max(100_000).describe(`${what} as HTML. The server keeps only p, h1, h2, strong, em, u, s, a, blockquote, ul, ol, li, br, hr. Links must be http, https or an in-app path starting with "/"`);

  server.tool(
    'notice_create',
    'ADMIN. Post a notice as the 매글푸들 character in a board. Preview by default; set apply: true to publish.',
    {
      boardId: z.string().min(1).describe('Board ID'),
      title: z.string().min(1).max(200).describe('Notice title'),
      bodyHtml: htmlSchema('Notice body'),
      pin: z.boolean().default(false).describe('Pin the notice to the top'),
      badge: z.string().optional().describe('Badge text, up to 20 characters'),
      ctaLabel: z.string().optional().describe('CTA button label, up to 20 characters. Needs ctaUrl'),
      ctaUrl: z.string().optional().describe('CTA link: an in-app path starting with "/" or an https:// URL. Needs ctaLabel'),
      apply: applySchema,
    },
    async ({ apply, ...args }, extra) => run('notice_create', (supabase) => planCreate(supabase, args), apply, extra)
  );

  server.tool(
    'notice_update',
    'ADMIN. Edit a notice written by 매글푸들. Posts by regular users are rejected. Only the given fields change. Preview by default.',
    {
      postId: z.string().min(1).describe('Notice post ID'),
      title: z.string().min(1).max(200).optional().describe('New title'),
      bodyHtml: htmlSchema('New body').optional(),
      badge: z.string().optional().describe('New badge text, up to 20 characters'),
      clearBadge: z.boolean().optional().describe('Remove the badge'),
      ctaLabel: z.string().optional().describe('New CTA label, up to 20 characters. Needs ctaUrl'),
      ctaUrl: z.string().optional().describe('New CTA link. Needs ctaLabel'),
      clearCta: z.boolean().optional().describe('Remove the CTA'),
      apply: applySchema,
    },
    async ({ postId, apply, ...args }, extra) => run('notice_update', (supabase) => planUpdate(supabase, postId, args), apply, extra)
  );

  server.tool(
    'notice_delete',
    'ADMIN. Delete a notice written by 매글푸들, with its comments. Cannot be undone. Posts by regular users are rejected. Preview by default.',
    { postId: z.string().min(1).describe('Notice post ID'), apply: applySchema },
    async ({ postId, apply }, extra) => run('notice_delete', (supabase) => planDelete(supabase, postId), apply, extra)
  );

  server.tool(
    'notice_set_pin',
    'ADMIN. Pin or unpin a notice written by 매글푸들. Posts by regular users are rejected. Preview by default.',
    {
      postId: z.string().min(1).describe('Notice post ID'),
      pinned: z.boolean().describe('true: pin, false: unpin'),
      apply: applySchema,
    },
    async ({ postId, pinned, apply }, extra) => run('notice_set_pin', (supabase) => planSetPin(supabase, postId, pinned), apply, extra)
  );

  server.tool(
    'poodle_comment',
    'ADMIN. Comment as 매글푸들 on any public post. Plain text; blank lines split paragraphs. Preview by default.',
    {
      postId: z.string().min(1).describe('Post ID'),
      text: z.string().min(1).max(10_000).describe('Comment text (plain text, not HTML)'),
      apply: applySchema,
    },
    async ({ postId, text, apply }, extra) => run('poodle_comment', (supabase) => planComment(supabase, postId, text), apply, extra)
  );

  server.tool(
    'poodle_reply',
    'ADMIN. Reply as 매글푸들 to any comment on a public post. Plain text; blank lines split paragraphs. Preview by default.',
    {
      commentId: z.string().min(1).describe('Comment ID to reply to'),
      text: z.string().min(1).max(10_000).describe('Reply text (plain text, not HTML)'),
      apply: applySchema,
    },
    async ({ commentId, text, apply }, extra) => run('poodle_reply', (supabase) => planReply(supabase, commentId, text), apply, extra)
  );
}
