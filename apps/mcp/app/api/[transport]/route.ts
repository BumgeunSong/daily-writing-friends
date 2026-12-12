import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { z } from 'zod';
import { verifyMcpToken, wasAuthBackendUnavailable } from '@/lib/app/auth';
import { createUserClient } from '@/lib/app/supabase';
import {
  getBestPosts,
  getBoardPosts,
  getMyPosts,
  getPostContent,
  searchPosts,
} from '@/lib/app/queries';
import { stripHtml } from '@/lib/app/preview';
import { isAdminAuth } from '@/lib/admin/admin';
import { runAdminTool, type ToolExtra } from '@/lib/admin/run-admin-tool';
import {
  planComment,
  planCreate,
  planDelete,
  planReply,
  planSetPin,
  planUpdate,
  runPlan,
  type Plan,
} from '@/lib/admin/notice-plans';

/** 도구 안에서 로그인 사용자의 토큰으로 만든 클라이언트와 사용자 ID를 꺼낸다. */
function sessionOf(authInfo: AuthInfo | undefined) {
  const userId = authInfo?.extra?.userId;
  if (!authInfo || typeof userId !== 'string') {
    throw new Error('Unauthorized');
  }
  return { supabase: createUserClient(authInfo.token), userId };
}

const scopeSchema = z
  .enum(['mine', 'boards'])
  .default('mine')
  .describe('mine: only my posts (default). boards: posts in every board I have joined, including past ones');

function formatPostList(
  posts: {
    id: string;
    title: string;
    preview: string;
    boardTitle: string;
    authorName: string;
    createdAt: string;
    engagementScore: number;
  }[]
): string {
  if (posts.length === 0) return 'No posts found.';

  return posts
    .map(
      (p, i) =>
        `${i + 1}. **${p.title}**\n` +
        `   Author: ${p.authorName} | Board: ${p.boardTitle} | Date: ${p.createdAt.slice(0, 10)} | Engagement: ${p.engagementScore}\n` +
        `   ${p.preview}\n` +
        `   [postId: ${p.id}]`
    )
    .join('\n\n');
}

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });

/** 읽기 도구. 로그인한 사용자의 토큰과 RLS로만 읽는다. service role을 쓰지 않는다. */
function registerReadTools(server: McpServer) {
  server.tool(
    'get_my_posts',
    'List my posts with metadata and preview. Use this to browse writing history before reading full content.',
    {
      board: z.string().optional().describe('Filter by board title (partial match)'),
      limit: z.number().int().min(1).max(50).default(20).describe('Number of posts to return'),
      offset: z.number().int().min(0).default(0).describe('Pagination offset'),
    },
    async ({ board, limit, offset }, extra) => {
      const { supabase, userId } = sessionOf(extra.authInfo);
      return text(formatPostList(await getMyPosts(supabase, userId, { board, limit, offset })));
    }
  );

  server.tool(
    'list_board_posts',
    'List posts written in the boards (cohorts) I have joined, including past ones. Filter by board title or author name. Private posts of other people are never included.',
    {
      board: z.string().optional().describe('Filter by board title (partial match)'),
      author: z.string().optional().describe('Filter by author display name (partial match)'),
      limit: z.number().int().min(1).max(50).default(20).describe('Number of posts to return'),
      offset: z.number().int().min(0).default(0).describe('Pagination offset'),
    },
    async ({ board, author, limit, offset }, extra) => {
      const { supabase, userId } = sessionOf(extra.authInfo);
      return text(
        formatPostList(await getBoardPosts(supabase, userId, { board, author, limit, offset }))
      );
    }
  );

  server.tool(
    'get_post_content',
    'Read the full content of a specific post. Use postId from get_my_posts, list_board_posts or search_posts results. Only posts I am allowed to read are returned.',
    {
      postId: z.string().describe('The post ID to read'),
    },
    async ({ postId }, extra) => {
      const { supabase } = sessionOf(extra.authInfo);
      const post = await getPostContent(supabase, postId);
      if (!post) return text(`Post not found: ${postId}`);
      return text(
        `# ${post.title}\n\n` +
          `**Author:** ${post.authorName}\n` +
          `**Board:** ${post.boardTitle}\n` +
          `**Date:** ${post.createdAt.slice(0, 10)}\n` +
          `**Engagement:** ${post.engagementScore}\n\n` +
          `---\n\n` +
          stripHtml(post.content)
      );
    }
  );

  server.tool(
    'get_best_posts',
    'Get the highest-engagement posts. Great for finding my best writing, or the best writing in my boards.',
    {
      scope: scopeSchema,
      board: z.string().optional().describe('Filter by board title (partial match)'),
      limit: z.number().int().min(1).max(50).default(10).describe('Number of posts to return'),
    },
    async ({ scope, board, limit }, extra) => {
      const { supabase, userId } = sessionOf(extra.authInfo);
      return text(formatPostList(await getBestPosts(supabase, userId, { scope, board, limit })));
    }
  );

  server.tool(
    'search_posts',
    'Search posts by keyword in both title and content.',
    {
      scope: scopeSchema,
      query: z.string().min(1).describe('Search keyword'),
      limit: z.number().int().min(1).max(50).default(10).describe('Number of results to return'),
    },
    async ({ scope, query, limit }, extra) => {
      const { supabase, userId } = sessionOf(extra.authInfo);
      return text(formatPostList(await searchPosts(supabase, userId, query, { scope, limit })));
    }
  );
}

/** 매글푸들 공지·댓글 쓰기 도구. admin에게만 등록한다. 호출 때도 서버가 admin인지 다시 확인한다. */
function registerNoticeTools(server: McpServer) {
  const run = (plan: (supabase: SupabaseClient) => Promise<Plan>, apply: boolean, extra: ToolExtra) =>
    runAdminTool(extra, async (supabase) => runPlan(await plan(supabase), apply));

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
    async ({ apply, ...args }, extra) => run((supabase) => planCreate(supabase, args), apply, extra)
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
    async ({ postId, apply, ...args }, extra) => run((supabase) => planUpdate(supabase, postId, args), apply, extra)
  );

  server.tool(
    'notice_delete',
    'ADMIN. Delete a notice written by 매글푸들, with its comments. Cannot be undone. Posts by regular users are rejected. Preview by default.',
    { postId: z.string().min(1).describe('Notice post ID'), apply: applySchema },
    async ({ postId, apply }, extra) => run((supabase) => planDelete(supabase, postId), apply, extra)
  );

  server.tool(
    'notice_set_pin',
    'ADMIN. Pin or unpin a notice written by 매글푸들. Posts by regular users are rejected. Preview by default.',
    {
      postId: z.string().min(1).describe('Notice post ID'),
      pinned: z.boolean().describe('true: pin, false: unpin'),
      apply: applySchema,
    },
    async ({ postId, pinned, apply }, extra) => run((supabase) => planSetPin(supabase, postId, pinned), apply, extra)
  );

  server.tool(
    'poodle_comment',
    'ADMIN. Comment as 매글푸들 on any public post. Plain text; blank lines split paragraphs. Preview by default.',
    {
      postId: z.string().min(1).describe('Post ID'),
      text: z.string().min(1).max(10_000).describe('Comment text (plain text, not HTML)'),
      apply: applySchema,
    },
    async ({ postId, text, apply }, extra) => run((supabase) => planComment(supabase, postId, text), apply, extra)
  );

  server.tool(
    'poodle_reply',
    'ADMIN. Reply as 매글푸들 to any comment on a public post. Plain text; blank lines split paragraphs. Preview by default.',
    {
      commentId: z.string().min(1).describe('Comment ID to reply to'),
      text: z.string().min(1).max(10_000).describe('Reply text (plain text, not HTML)'),
      apply: applySchema,
    },
    async ({ commentId, text, apply }, extra) => run((supabase) => planReply(supabase, commentId, text), apply, extra)
  );
}

const handlerConfig = {
  serverInfo: {
    name: 'daily-writing-friends',
    version: '2.0.0',
  },
  capabilities: {
    tools: {},
  },
};
const handlerOptions = { basePath: '/api', maxDuration: 30 };

const readHandler = createMcpHandler(registerReadTools, handlerConfig, handlerOptions);

// ADMIN_EMAILS가 비어 있으면 isAdminAuth가 항상 false라서 이 서버로는 아무도 가지 못한다.
const adminHandler = createMcpHandler(
  (server) => {
    registerReadTools(server);
    registerNoticeTools(server);
  },
  handlerConfig,
  handlerOptions
);

/** admin 토큰이면 쓰기 도구가 있는 서버로, 아니면 읽기 도구만 있는 서버로 보낸다. 도구 목록에서 숨기는 층이다. */
function handler(req: Request): Promise<Response> {
  const authInfo = (req as Request & { auth?: AuthInfo }).auth;
  return (isAdminAuth(authInfo) ? adminHandler : readHandler)(req);
}

// 인증 없는 경로는 두지 않는다. required: true라 토큰이 없거나 틀리면 401이다.
const authedHandler = withMcpAuth(handler, verifyMcpToken, { required: true });

// Auth 백엔드 장애는 401이 아니라 503이다. 401이면 정상 토큰을 가진 클라이언트가 불필요하게 재인증한다.
async function authHandler(req: Request): Promise<Response> {
  const response = await authedHandler(req);
  if (!wasAuthBackendUnavailable(req)) return response;
  return Response.json(
    { error: 'temporarily_unavailable', error_description: 'Authentication backend is unavailable. Retry shortly.' },
    { status: 503, headers: { 'Retry-After': '5' } }
  );
}

export { authHandler as GET, authHandler as POST };
