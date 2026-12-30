/**
 * 쓰기 도구를 MCP 진입점(route.ts의 POST)부터 거치는 테스트.
 * 토큰 검증(Supabase Auth)과 DB(PostgREST)만 가짜로 바꾸고, 라우팅, admin 판별, 도구 등록, 입력 검증,
 * 대상 확인, 정리, 미리보기/반영은 실제 코드가 돈다.
 */
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAEGEUL_POODLE_USER_ID } from '../notice/rules';

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const clientsCreated = vi.fn();

class FakeQuery implements PromiseLike<unknown> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private filters: [string, unknown][] = [];
  private payload: Row = {};
  private head = false;
  private single = false;
  private returning = false;
  constructor(private table: string) {}
  select(_cols?: string, opts?: { head?: boolean }) {
    if (this.op === 'select') this.head = Boolean(opts?.head);
    else this.returning = true;
    return this;
  }
  eq(key: string, value: unknown) {
    this.filters.push([key, value]);
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }
  insert(row: Row) {
    this.op = 'insert';
    this.payload = row;
    return this;
  }
  update(patch: Row) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  private run() {
    const rows = (db[this.table] ??= []);
    const matched = rows.filter((r) => this.filters.every(([k, v]) => r[k] === v));
    switch (this.op) {
      case 'insert':
        rows.push(this.payload);
        return { data: null, error: null };
      case 'update':
        matched.forEach((r) => Object.assign(r, this.payload));
        return { data: this.returning ? matched.map((r) => ({ id: r.id })) : null, error: null };
      case 'delete':
        db[this.table] = rows.filter((r) => !matched.includes(r));
        return { data: this.returning ? matched.map((r) => ({ id: r.id })) : null, error: null };
      default:
        if (this.head) return { data: null, count: matched.length, error: null };
        return { data: this.single ? (matched[0] ?? null) : matched, error: null };
    }
  }
  then<T1 = unknown, T2 = never>(
    onfulfilled?: ((value: unknown) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null
  ) {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

// 뉴스레터 도구가 부르는 RPC 와 워커 호출을 흉내 낸다.
const rpcState = { quiet: false, audience: 7, calls: [] as { name: string; args: Record<string, unknown> }[], invoked: [] as unknown[] };

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => {
    clientsCreated();
    return {
      from: (table: string) => new FakeQuery(table),
      rpc: async (name: string, args: Record<string, unknown> = {}) => {
        rpcState.calls.push({ name, args });
        if (name === 'newsletter_is_quiet_hours') return { data: rpcState.quiet, error: null };
        if (name === 'newsletter_audience') return { data: null, count: rpcState.audience, error: null };
        if (name === 'newsletter_enqueue') {
          if (rpcState.quiet) return { data: null, error: { message: 'newsletter_quiet_hours', code: 'P0001' } };
          return { data: { campaign_id: 'camp-1', created: true, queued: 3, total_in_campaign: 3 }, error: null };
        }
        if (name === 'newsletter_cancel') {
          return { data: { campaign_key: 'k', subject: 's', pending: 5, sending: 1, sent: 2, applied: args.p_apply }, error: null };
        }
        if (name === 'newsletter_enqueue_test') return { data: 'camp-test', error: null };
        return { data: null, error: { message: `unexpected rpc ${name}` } };
      },
      functions: {
        invoke: async (_name: string, opts: unknown) => {
          rpcState.invoked.push(opts);
          return { data: { claimed: 1, sent: 1, retry: 0, failed: 0 }, error: null };
        },
      },
    };
  },
}));

// 토큰 문자열이 곧 이메일이다. 진짜 검증은 Supabase Auth가 하므로 여기서는 검증된 결과만 흉내 낸다.
vi.mock('@/lib/app/auth', () => ({
  verifyMcpToken: async (_req: Request, token?: string): Promise<AuthInfo | undefined> =>
    token ? { token, clientId: 'c', scopes: [], extra: { userId: `u-${token}`, email: token } } : undefined,
  wasAuthBackendUnavailable: () => false,
}));

const { POST } = await import('@/app/api/[transport]/route');

const ADMIN = 'admin@example.com';
const MEMBER = 'member@example.com';
const BOARD = 'board-1';
const NOTICE = 'notice-1';
const GENERAL = 'general-1';
const BODY_MARKER = 'SECRET-BODY-MARKER';

const NEWSLETTER_TOOLS = ['newsletter_preview', 'newsletter_test_send', 'newsletter_send', 'newsletter_cancel'];
const WRITE_TOOLS = ['notice_create', 'notice_update', 'notice_delete', 'notice_set_pin', 'poodle_comment', 'poodle_reply', ...NEWSLETTER_TOOLS];

function seed() {
  for (const key of Object.keys(db)) delete db[key];
  db.boards = [{ id: BOARD, title: '게시판' }];
  db.posts = [
    { id: NOTICE, board_id: BOARD, author_id: MAEGEUL_POODLE_USER_ID, title: '공지', visibility: 'board', notice_pinned_at: null },
    { id: GENERAL, board_id: BOARD, author_id: 'someone', title: '일반 글', visibility: 'board', notice_pinned_at: null },
    { id: 'private-1', board_id: BOARD, author_id: 'someone', title: '비공개', visibility: 'private' },
    { id: 'null-1', board_id: BOARD, author_id: 'someone', title: '범위 없음', visibility: null },
    { id: 'members-1', board_id: BOARD, author_id: 'someone', title: '모든 회원', visibility: 'members' },
  ];
  db.comments = [{ id: 'comment-1', post_id: GENERAL, user_id: 'someone' }];
  db.replies = [];
  db.newsletter_campaigns = [];
  db.newsletter_deliveries = [];
  rpcState.quiet = false;
  rpcState.audience = 7;
  rpcState.calls = [];
  rpcState.invoked = [];
}

async function rpc(token: string, method: string, params?: unknown) {
  const res = await POST(
    new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
  );
  const text = await res.text();
  const data = text.match(/data: (.*)/)?.[1] ?? text;
  return { status: res.status, json: JSON.parse(data) as { result?: { tools?: { name: string }[]; isError?: boolean; content?: { text: string }[] }; error?: { message: string } } };
}

async function call(token: string, name: string, args: Record<string, unknown>) {
  const { json } = await rpc(token, 'tools/call', { name, arguments: args });
  return {
    isError: Boolean(json.result?.isError) || Boolean(json.error),
    text: json.result?.content?.map((c) => c.text).join('\n') ?? json.error?.message ?? '',
  };
}

const toolNames = async (token: string) => (await rpc(token, 'tools/list')).json.result?.tools?.map((t) => t.name) ?? [];
const snapshot = () => JSON.stringify(db);

let errorLog: MockInstance<typeof console.error>;
beforeEach(() => {
  seed();
  clientsCreated.mockClear();
  process.env.ADMIN_EMAILS = ADMIN;
  process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
  process.env.SUPABASE_ANON_KEY = 'anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  delete process.env.ADMIN_EMAILS;
  vi.restoreAllMocks();
});

describe('도구 목록', () => {
  it('admin에게만 쓰기 도구 10개가 보인다', async () => {
    expect(await toolNames(ADMIN)).toEqual(expect.arrayContaining(WRITE_TOOLS));
    const member = await toolNames(MEMBER);
    expect(member.length).toBeGreaterThan(0);
    for (const tool of WRITE_TOOLS) expect(member).not.toContain(tool);
  });

  it('ADMIN_EMAILS가 비면 admin 계정에도 쓰기 도구가 없다', async () => {
    for (const value of ['', ' , ']) {
      process.env.ADMIN_EMAILS = value;
      for (const tool of WRITE_TOOLS) expect(await toolNames(ADMIN)).not.toContain(tool);
    }
    delete process.env.ADMIN_EMAILS;
    for (const tool of WRITE_TOOLS) expect(await toolNames(ADMIN)).not.toContain(tool);
  });
});

describe('admin이 아니면 거부', () => {
  const args: Record<string, Record<string, unknown>> = {
    notice_create: { boardId: BOARD, title: 't', bodyHtml: '<p>x</p>', apply: true },
    notice_update: { postId: NOTICE, title: 'hack', apply: true },
    notice_delete: { postId: NOTICE, apply: true },
    notice_set_pin: { postId: NOTICE, pinned: true, apply: true },
    poodle_comment: { postId: GENERAL, text: 'x', apply: true },
    poodle_reply: { commentId: 'comment-1', text: 'x', apply: true },
    newsletter_preview: { kind: 'newsletter', subject: 's', bodyHtml: '<p>x</p>' },
    newsletter_test_send: { kind: 'newsletter', subject: 's', bodyHtml: '<p>x</p>' },
    newsletter_send: { kind: 'newsletter', subject: 's', bodyHtml: '<p>x</p>', apply: true },
    newsletter_cancel: { campaign: 'k', apply: true },
  };

  it.each(WRITE_TOOLS)('%s: apply:true로 직접 호출해도 DB가 그대로이고 service role 클라이언트도 만들지 않는다', async (tool) => {
    const before = snapshot();
    const result = await call(MEMBER, tool, args[tool]);
    expect(result.isError).toBe(true);
    expect(snapshot()).toBe(before);
    expect(clientsCreated).not.toHaveBeenCalled();
  });
});

describe('admin: 미리보기와 반영', () => {
  it('apply를 안 주면 미리보기다. 대상 환경을 보여 주고 DB를 바꾸지 않는다', async () => {
    const before = snapshot();
    const result = await call(ADMIN, 'notice_create', { boardId: BOARD, title: '제목', bodyHtml: '<p>본문</p>' });
    expect(result.isError).toBe(false);
    expect(result.text).toContain('대상 환경: LOCAL http://127.0.0.1:54321');
    expect(result.text).toContain('PREVIEW');
    expect(snapshot()).toBe(before);
  });

  it('apply:false도 미리보기이고 문자열 "false"는 입력 오류로 거부된다', async () => {
    const before = snapshot();
    expect((await call(ADMIN, 'notice_delete', { postId: NOTICE, apply: false })).text).toContain('PREVIEW');
    expect((await call(ADMIN, 'notice_delete', { postId: NOTICE, apply: 'false' })).isError).toBe(true);
    expect(snapshot()).toBe(before);
  });

  it('apply:true면 반영한다. 본문은 정리되고 작성자는 매글푸들이다', async () => {
    const result = await call(ADMIN, 'notice_create', {
      boardId: BOARD,
      title: '제목',
      bodyHtml: '<p onclick="x()">본문 <a href="javascript:alert(1)">링크</a></p><script>alert(1)</script>',
      pin: true,
      apply: true,
    });
    expect(result.isError).toBe(false);
    const created = db.posts.find((p) => p.title === '제목');
    expect(created?.author_id).toBe(MAEGEUL_POODLE_USER_ID);
    expect(created?.content).toBe('<p>본문 링크</p>');
    expect(created?.notice_pinned_at).toBeTruthy();
  });

  it('수정, pin 해제, 댓글, 답글, 삭제가 매글푸들 글과 어느 공개 글에든 된다', async () => {
    expect((await call(ADMIN, 'notice_update', { postId: NOTICE, title: '새 제목', apply: true })).isError).toBe(false);
    expect(db.posts.find((p) => p.id === NOTICE)?.title).toBe('새 제목');

    expect((await call(ADMIN, 'notice_set_pin', { postId: NOTICE, pinned: true, apply: true })).isError).toBe(false);
    expect(db.posts.find((p) => p.id === NOTICE)?.notice_pinned_at).toBeTruthy();
    expect((await call(ADMIN, 'notice_set_pin', { postId: NOTICE, pinned: false, apply: true })).isError).toBe(false);
    expect(db.posts.find((p) => p.id === NOTICE)?.notice_pinned_at).toBeNull();

    expect((await call(ADMIN, 'poodle_comment', { postId: GENERAL, text: '안녕', apply: true })).isError).toBe(false);
    expect(db.comments.some((c) => c.user_id === MAEGEUL_POODLE_USER_ID && c.post_id === GENERAL)).toBe(true);
    expect((await call(ADMIN, 'poodle_reply', { commentId: 'comment-1', text: '답글', apply: true })).isError).toBe(false);
    expect(db.replies).toHaveLength(1);

    expect((await call(ADMIN, 'notice_delete', { postId: NOTICE, apply: true })).isError).toBe(false);
    expect(db.posts.some((p) => p.id === NOTICE)).toBe(false);
  });
});

describe('admin: 일반 글 보호', () => {
  it.each([
    ['notice_update', { postId: GENERAL, title: 'hack' }],
    ['notice_delete', { postId: GENERAL }],
    ['notice_set_pin', { postId: GENERAL, pinned: true }],
  ])('%s는 일반 글 id를 apply:true로도 거부하고 글을 그대로 둔다', async (tool, args) => {
    const before = snapshot();
    const result = await call(ADMIN, tool, { ...args, apply: true });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('매글푸들 공지 글이 아닙니다');
    expect(snapshot()).toBe(before);
  });

  it('비공개 글에는 댓글을 달 수 없다', async () => {
    const before = snapshot();
    expect((await call(ADMIN, 'poodle_comment', { postId: 'private-1', text: 'x', apply: true })).isError).toBe(true);
    expect(snapshot()).toBe(before);
  });

  it('공개 범위가 없거나 모르는 글에도 댓글을 달 수 없다(허용 목록)', async () => {
    const before = snapshot();
    expect((await call(ADMIN, 'poodle_comment', { postId: 'null-1', text: 'x', apply: true })).isError).toBe(true);
    expect(snapshot()).toBe(before);
  });

  it('모든 회원 글에는 댓글을 달 수 있다', async () => {
    expect((await call(ADMIN, 'poodle_comment', { postId: 'members-1', text: 'x', apply: true })).isError).not.toBe(true);
  });
});

describe('실패 로그', () => {
  it('도구 이름과 실패 종류만 한 줄로 남기고 본문, 이메일, 토큰은 남기지 않는다', async () => {
    await call(MEMBER, 'notice_create', { boardId: BOARD, title: 't', bodyHtml: `<p>${BODY_MARKER}</p>`, apply: true });
    await call(ADMIN, 'notice_update', { postId: GENERAL, title: BODY_MARKER, apply: true });
    await call(ADMIN, 'poodle_comment', { postId: 'missing', text: BODY_MARKER, apply: true });

    const lines = errorLog.mock.calls.map((c) => c.join(' '));
    expect(lines).toContain('[mcp-admin-tool] notice_update failed: rejected');
    expect(lines).toContain('[mcp-admin-tool] poodle_comment failed: rejected');
    const all = lines.join('\n');
    for (const secret of [BODY_MARKER, ADMIN, MEMBER, 'service']) expect(all).not.toContain(secret);
  });
});

describe('호출 층 재확인', () => {
  // HTTP로는 비admin이 쓰기 서버에 닿지 못한다. 라우팅이 뚫렸다고 가정하고 도구 핸들러를 직접 불러서
  // 모든 쓰기 도구가 스스로 admin을 다시 확인하는지 본다.
  it('모든 쓰기 도구는 라우팅과 상관없이 비admin 호출을 거부하고 클라이언트를 만들지 않는다', async () => {
    const { registerNoticeTools } = await import('./register-notice-tools');
    type Handler = (args: Record<string, unknown>, extra: { authInfo?: AuthInfo }) => Promise<{ isError?: boolean; content: { text: string }[] }>;
    const handlers = new Map<string, Handler>();
    const { registerNewsletterTools } = await import('./register-newsletter-tools');
    const fakeServer = { tool: (name: string, _d: string, _s: unknown, h: Handler) => void handlers.set(name, h) } as never;
    registerNoticeTools(fakeServer);
    registerNewsletterTools(fakeServer);
    expect([...handlers.keys()].sort()).toEqual([...WRITE_TOOLS].sort());

    const nonAdmins: (AuthInfo | undefined)[] = [
      undefined,
      { token: 't', clientId: 'c', scopes: [], extra: { email: MEMBER } },
      { token: 't', clientId: 'c', scopes: [], extra: {} },
      { token: 't', clientId: 'c', scopes: [], extra: { email: ADMIN.toUpperCase().replace('ADMIN', 'ADMINX') } },
    ];
    const before = snapshot();
    for (const [name, handler] of handlers) {
      for (const authInfo of nonAdmins) {
        const result = await handler({ postId: NOTICE, commentId: 'comment-1', boardId: BOARD, title: 't', bodyHtml: '<p>x</p>', text: 'x', pinned: true, kind: 'newsletter', subject: 's', apply: true }, { authInfo });
        expect(result.isError, name).toBe(true);
        expect(result.content[0].text).toContain('Forbidden');
      }
    }
    expect(snapshot()).toBe(before);
    expect(clientsCreated).not.toHaveBeenCalled();
    expect(errorLog.mock.calls.map((c) => c.join(' '))).toContain('[mcp-admin-tool] notice_create failed: forbidden');
  });
});

describe('뉴스레터 발송 도구', () => {
  const mail = { kind: 'newsletter', subject: '12월 소식', bodyHtml: '<p>본문</p><script>x()</script>' };
  const enqueueCalls = () => rpcState.calls.filter((c) => c.name === 'newsletter_enqueue');

  it('apply를 안 주면 미리보기다. 대상 수와 렌더된 메일을 보여 주고 대기열에 넣지 않는다', async () => {
    const result = await call(ADMIN, 'newsletter_send', mail);
    expect(result.isError).toBe(false);
    expect(result.text).toContain('PREVIEW');
    expect(result.text).toContain('지금 대상 수: 7명');
    expect(result.text).toContain('{{unsubscribe_url}}');
    expect(result.text).not.toContain('<script>');
    expect(enqueueCalls()).toHaveLength(0);
  });

  it('newsletter_preview는 apply 인자가 없고 언제나 미리보기다', async () => {
    const result = await call(ADMIN, 'newsletter_preview', { ...mail, apply: true });
    expect(result.text).toContain('PREVIEW');
    expect(enqueueCalls()).toHaveLength(0);
  });

  it('apply:true면 공통 틀을 입힌 메일을 대기열에 넣는다', async () => {
    const result = await call(ADMIN, 'newsletter_send', { ...mail, apply: true, limit: 50 });
    expect(result.isError).toBe(false);
    expect(result.text).toContain('대기열에 넣었습니다');
    const [call0] = enqueueCalls();
    expect(call0.args.p_kind).toBe('newsletter');
    expect(call0.args.p_limit).toBe(50);
    expect(call0.args.p_html).toContain('{{unsubscribe_url}}');
    expect(call0.args.p_html).not.toContain('<script>');
    expect(String(call0.args.p_campaign_key)).toMatch(/^auto-newsletter-[0-9a-f]{32}$/);
  });

  it('같은 내용이면 같은 캠페인 키라서 두 번 호출해도 한 캠페인이다', async () => {
    await call(ADMIN, 'newsletter_send', { ...mail, apply: true });
    await call(ADMIN, 'newsletter_send', { ...mail, apply: true });
    const [first, second] = enqueueCalls();
    expect(first.args.p_campaign_key).toBe(second.args.p_campaign_key);
  });

  it('야간이면 apply:true를 거부하고 대기열에 넣지 않는다. 미리보기는 된다', async () => {
    rpcState.quiet = true;
    const refused = await call(ADMIN, 'newsletter_send', { ...mail, apply: true });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('야간');
    expect(enqueueCalls()).toHaveLength(0);
    const preview = await call(ADMIN, 'newsletter_send', mail);
    expect(preview.isError).toBe(false);
    expect(preview.text).toContain('야간');
  });

  it('테스트 발송은 야간에도 되고 워커를 한 번 부른다', async () => {
    rpcState.quiet = true;
    const result = await call(ADMIN, 'newsletter_test_send', mail);
    expect(result.isError).toBe(false);
    expect(rpcState.calls.find((c) => c.name === 'newsletter_enqueue_test')?.args.p_admin_email).toBe(ADMIN);
    expect(rpcState.invoked).toEqual([{ body: { action: 'tick', campaignId: 'camp-test' } }]);
  });

  it('limit 을 주지 않으면 작은 기본값(20)이 총 상한으로 들어가고, 누가 요청했는지 admin 이메일이 기록된다', async () => {
    await call(ADMIN, 'newsletter_send', { ...mail, apply: true });
    const [call0] = enqueueCalls();
    expect(call0.args.p_limit).toBe(20);
    expect(call0.args.p_created_by).toBe(ADMIN);
    const preview = await call(ADMIN, 'newsletter_send', mail);
    expect(preview.text).toContain('대기열 총 20명까지');
  });

  it('newsletter_cancel: 미리보기는 바꾸지 않고, apply:true면 취소한다. 야간에도 된다', async () => {
    rpcState.quiet = true;
    const preview = await call(ADMIN, 'newsletter_cancel', { campaign: 'k' });
    expect(preview.isError).toBe(false);
    expect(preview.text).toContain('PREVIEW');
    expect(preview.text).toContain('대기 5명');
    expect(rpcState.calls.filter((c) => c.name === 'newsletter_cancel').map((c) => c.args.p_apply)).toEqual([false]);
    rpcState.calls = [];
    const applied = await call(ADMIN, 'newsletter_cancel', { campaign: 'k', apply: true });
    expect(applied.isError).toBe(false);
    expect(applied.text).toContain('5명을 취소했습니다');
    expect(rpcState.calls.filter((c) => c.name === 'newsletter_cancel').map((c) => c.args.p_apply)).toEqual([false, true]);
  });

  it('본문이 비면 거부한다', async () => {
    const result = await call(ADMIN, 'newsletter_send', { ...mail, bodyHtml: '<script>x()</script>', apply: true });
    expect(result.isError).toBe(true);
    expect(enqueueCalls()).toHaveLength(0);
  });
});
