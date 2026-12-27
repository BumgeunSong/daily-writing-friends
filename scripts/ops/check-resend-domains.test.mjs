import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateDomains, main, recentRejectedSends } from './check-resend-domains.mjs';
import { isReadOnlyCommand, runResendReadOnly } from './resend-readonly.mjs';

const verified = { name: 'mail.example.com', status: 'verified', capabilities: { sending: 'enabled', receiving: 'disabled' } };

describe('허용 목록을 Resend 도메인과 대조할 때', () => {
  it('verified이고 발송이 켜져 있으면 문제가 없다', () => {
    assert.deepEqual(evaluateDomains(['mail.example.com'], [verified]), []);
  });

  it('Resend에 없는 도메인은 문제다(루트 도메인만 등록된 경우)', () => {
    const problems = evaluateDomains(['news.example.com'], [verified]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /Resend에 없다/);
  });

  it('verified가 아닌 상태는 모두 문제다', () => {
    for (const status of ['not_started', 'pending', 'partially_verified', 'failed', 'temporary_failure']) {
      assert.equal(evaluateDomains(['mail.example.com'], [{ ...verified, status }]).length, 1, status);
    }
  });

  it('verified여도 발송이 꺼져 있으면 문제다', () => {
    const disabled = { ...verified, capabilities: { sending: 'disabled', receiving: 'enabled' } };
    assert.match(evaluateDomains(['mail.example.com'], [disabled])[0], /발송이 disabled/);
  });
});

describe('최근 발송 거부를 셀 때', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  const log = (over) => ({ id: 'l', endpoint: '/emails', method: 'POST', response_status: 403, created_at: '2026-12-27 11:00:00.1+00', ...over });

  it('시간 창 안의 POST /emails 실패만 센다', () => {
    const logs = [log({}), log({ response_status: 200 }), log({ endpoint: '/domains' }), log({ method: 'GET' }), log({ created_at: '2026-12-25 11:00:00+00' })];
    assert.equal(recentRejectedSends(logs, now, 24).length, 1);
  });
});

describe('Resend CLI 래퍼는', () => {
  it('읽기 명령만 허용한다', () => {
    for (const args of [['domains', 'list'], ['logs', 'get', 'x'], ['emails', 'list']]) assert.equal(isReadOnlyCommand(args), true, args.join(' '));
  });

  it('쓰기 명령은 CLI를 실행하기 전에 거부한다', () => {
    const calls = [];
    const exec = (...args) => calls.push(args);
    for (const args of [['emails', 'send'], ['domains', 'delete', 'x'], ['api-keys', 'create'], ['domains', 'verify'], ['login'], []]) {
      assert.throws(() => runResendReadOnly(args, { exec }), /허용하지 않는/, args.join(' '));
    }
    assert.equal(calls.length, 0);
  });

  it('--json을 붙이고 키를 인자로 넘기지 않는다', () => {
    let seen;
    runResendReadOnly(['domains', 'list'], { exec: (bin, args, opts) => ((seen = { args, opts }), '{}'), env: { RESEND_API_KEY: 'x' } });
    assert.deepEqual(seen.args, ['domains', 'list', '--json']);
    assert.ok(!seen.args.some((a) => a.includes('--api-key')));
  });
});

describe('점검을 실행할 때', () => {
  const run = (pages) => (args) => (args[0] === 'domains' ? pages(args) : { data: [], has_more: false });

  it('검증된 도메인이면 0으로 끝난다', () => {
    const code = main({ argv: [], run: run(() => ({ data: [{ name: 'mail.dailywritingfriends.com', status: 'verified', capabilities: { sending: 'enabled' } }], has_more: false })), log: () => {} });
    assert.equal(code, 0);
  });

  it('허용 목록의 도메인이 verified가 아니면 1로 끝난다', () => {
    const code = main({ argv: [], run: run(() => ({ data: [{ name: 'mail.dailywritingfriends.com', status: 'pending', capabilities: { sending: 'enabled' } }], has_more: false })), log: () => {} });
    assert.equal(code, 1);
  });

  it('여러 쪽에 걸친 목록을 이어서 읽는다', () => {
    const seenAfter = [];
    const code = main({
      argv: [],
      log: () => {},
      run: (args) => {
        const after = args[args.indexOf('--after') + 1];
        seenAfter.push(args.includes('--after') ? after : null);
        return args.includes('--after')
          ? { data: [{ id: 'b', name: 'mail.dailywritingfriends.com', status: 'verified', capabilities: { sending: 'enabled' } }], has_more: false }
          : { data: [{ id: 'a', name: 'other.example.com', status: 'verified', capabilities: { sending: 'enabled' } }], has_more: true };
      },
    });
    assert.equal(code, 0);
    assert.deepEqual(seenAfter, [null, 'a']);
  });
});
