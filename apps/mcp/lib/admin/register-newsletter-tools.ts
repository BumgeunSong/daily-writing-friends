import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DEFAULT_SEND_LIMIT, planCancel, planSend, sendTestToAdmin } from './newsletter-plans';
import { runPlan } from './notice-plans';
import { describeTarget } from './target';
import { runAdminTool } from './run-admin-tool';

/** 뉴스레터 발송 도구. admin에게만 등록한다. 호출 때도 서버가 admin인지 다시 확인한다. */
export function registerNewsletterTools(server: McpServer) {
  const kindSchema = z
    .enum(['newsletter', 'consent_request'])
    .describe('newsletter: send to every subscriber who consented. consent_request: ask members who have not answered yet to consent (no promotion in the body)');
  const subjectSchema = z.string().min(1).max(200).regex(/^[^\r\n]+$/, 'single line').optional().describe('Mail subject (single line). "(광고)" is added by the server only when configured. Required for newsletter. For consent_request, omit both subject and bodyHtml to use the confirmed consent-request copy');
  const bodyHtmlSchema = z
    .string()
    .min(1)
    .max(100_000)
    .optional()
    .describe('Mail body as HTML. The server keeps only p, h1, h2, strong, em, u, s, a, blockquote, ul, ol, li, br, hr and wraps it in the common template (avatar header, unsubscribe footer). Links must be http, https or an in-app path starting with "/"');
  const mailArgs = { kind: kindSchema, subject: subjectSchema, bodyHtml: bodyHtmlSchema };

  server.tool(
    'newsletter_preview',
    'ADMIN. Preview a newsletter or consent-request mail: audience count and the fully rendered mail. Changes nothing. Works at any hour.',
    {
      ...mailArgs,
      limit: z.number().int().min(1).max(100_000).default(DEFAULT_SEND_LIMIT).describe(`Cap on the total queue size of this campaign, most recently active first (default ${DEFAULT_SEND_LIMIT})`),
      campaignKey: z.string().min(1).max(100).optional().describe('Idempotency key. Default: derived from kind, subject and body'),
    },
    async (args, extra) =>
      runAdminTool('newsletter_preview', extra, async (supabase, admin) => runPlan(await planSend(supabase, args, admin.email), false))
  );

  server.tool(
    'newsletter_test_send',
    'ADMIN. Send the rendered mail to my own address only (the caller). Works at any hour. Goes through the same queue worker as real sends.',
    mailArgs,
    async (args, extra) =>
      runAdminTool('newsletter_test_send', extra, async (supabase, admin) =>
        [`대상 환경: ${describeTarget()}`, '', await sendTestToAdmin(supabase, admin.email, args)].join('\n')
      )
  );

  server.tool(
    'newsletter_send',
    'ADMIN. Queue the mail for background sending in small batches (preview by default; apply: true queues it). Rejected between 21:00 and 08:00 Korea time. Calling twice with the same content never mails the same person twice. For a second reminder with identical content, pass a new campaignKey.',
    {
      ...mailArgs,
      limit: z.number().int().min(1).max(100_000).default(DEFAULT_SEND_LIMIT).describe(`Cap on the total queue size of this campaign, most recently active first (default ${DEFAULT_SEND_LIMIT}). Repeating the same call adds nobody. Call again with the same campaignKey and a larger limit to widen gradually`),
      campaignKey: z.string().min(1).max(100).optional().describe('Idempotency key. Default: derived from kind, subject and body'),
      apply: z.boolean().default(false).describe('false (default): preview only, nothing is queued. true: actually queue the mails'),
    },
    async ({ apply, ...args }, extra) =>
      runAdminTool('newsletter_send', extra, async (supabase, admin) => runPlan(await planSend(supabase, args, admin.email), apply))
  );

  server.tool(
    'newsletter_cancel',
    'ADMIN. Stop a queued campaign: mails not sent yet (pending) are canceled, mails already sent stay sent. Allowed at any hour. Preview by default; set apply: true to cancel.',
    {
      campaign: z.string().min(1).max(100).describe('campaignKey or campaignId returned by newsletter_send'),
      apply: z.boolean().default(false).describe('false (default): preview only. true: actually cancel the pending mails'),
    },
    async ({ campaign, apply }, extra) =>
      runAdminTool('newsletter_cancel', extra, async (supabase) => runPlan(await planCancel(supabase, campaign), apply))
  );
}
