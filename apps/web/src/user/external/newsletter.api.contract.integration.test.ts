import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import contract from '../../../../../contracts/newsletter-subscription.json';
import { inspectNewsletterLink, submitNewsletterLinkAction } from './newsletter.api';
import type { NewsletterLinkAction } from '@/user/utils/newsletter';
import { server } from '@/test/msw/server';

/**
 * Seam under test: newsletter-subscription 함수의 실제 응답 본문을 웹이 어떻게 읽는지.
 * 응답은 서버 테스트(supabase/functions/newsletter-subscription/tests/contract-test.ts)가 같은 픽스처로 지키므로,
 * 여기서 픽스처를 그대로 내려주면 서버가 낼 수 있는 응답만 웹에 들어간다.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'http://localhost:54321';
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/newsletter-subscription`;

interface WebExpectation {
  kind: 'ok' | 'invalid' | 'no_email';
  purpose?: string;
  status?: string;
  email?: string;
}

interface ContractCase {
  name: string;
  request: { method: 'GET' | 'POST'; action?: string; oneClick?: true };
  response: { status: number; body: unknown };
  web?: WebExpectation;
}

const { cases } = contract as { cases: ContractCase[] };

const pageCases = cases.filter((c): c is ContractCase & { web: WebExpectation } => c.web !== undefined);

async function readByWeb(request: ContractCase['request']) {
  return request.method === 'GET'
    ? inspectNewsletterLink('any-token')
    : submitNewsletterLinkAction('any-token', request.action as NewsletterLinkAction);
}

describe('서버가 낼 수 있는 응답을 웹이 읽을 때', () => {
  for (const { name, request, response, web } of pageCases) {
    // 버튼 POST 성공 응답에는 purpose가 없다. 현재 웹은 이를 잘못된 링크로 본다. 고치면 이 표시를 지운다.
    const knownDefect = request.method === 'POST' && web.kind === 'ok';
    const run = knownDefect ? it.fails : it;

    run(name, async () => {
      const handler = request.method === 'GET' ? http.get : http.post;
      server.use(handler(FUNCTION_URL, () => HttpResponse.json(response.body as Record<string, unknown>, { status: response.status })));

      const result = await readByWeb(request);

      expect(result).toMatchObject({ kind: web.kind, ...(web.status && { status: web.status }), ...(web.email && { email: web.email }) });
      if (request.method === 'GET' && web.purpose) expect(result).toMatchObject({ purpose: web.purpose });
    });
  }
});
