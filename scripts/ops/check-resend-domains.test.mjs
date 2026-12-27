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

  it('자격을 바꾸는 플래그와 뒤에 붙은 낯선 인자는 거부한다', () => {
    for (const args of [['domains', 'list', '--api-key', 'k'], ['domains', 'list', '--profile', 'p'], ['--api-key', 'k', 'domains', 'list'], ['domains', 'get', 'a', 'b'], ['logs', 'list', '--limit']]) {
      assert.equal(isReadOnlyCommand(args), false, args.join(' '));
    }
    for (const args of [['domains', 'list', '--limit', '100', '--after', 'x'], ['domains', 'get', 'id1']]) assert.equal(isReadOnlyCommand(args), true, args.join(' '));
  });

  it('거부 오류에 인자 내용을 담지 않는다', () => {
    assert.throws(() => runResendReadOnly(['--api-key', 'SECRET-VALUE'], { exec: () => '{}' }), (e) => !e.message.includes('SECRET-VALUE'));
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

describe('--logs 점검을 실행할 때', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  const okDomain = { name: 'mail.dailywritingfriends.com', status: 'verified', capabilities: { sending: 'enabled' } };
  const rejected = (id, createdAt) => ({ id, endpoint: '/emails', method: 'POST', response_status: 403, created_at: createdAt });

  const logsRun = (domain, rejectedLogs) => (args) => (args[0] === 'domains' ? { data: [domain], has_more: false } : { data: rejectedLogs, has_more: false });

  it('도메인이 정상이고 거부 건만 있으면 경고를 남기고 0으로 끝난다', () => {
    const lines = [];
    const code = main({ argv: ['--logs'], run: logsRun(okDomain, [rejected('l1', '2026-12-27 11:00:00+00')]), now, log: (line) => lines.push(line) });
    assert.equal(code, 0);
    assert.ok(lines.some((line) => line.startsWith('경고: 최근 24시간 발송 거부 1건')), lines.join('\n'));
    assert.ok(!lines.some((line) => line.startsWith('문제:')));
  });

  it('도메인이 미검증이면 거부 건이 없어도 1로 끝난다', () => {
    const lines = [];
    const code = main({ argv: ['--logs'], run: logsRun({ ...okDomain, status: 'pending' }, []), now, log: (line) => lines.push(line) });
    assert.equal(code, 1);
    assert.ok(lines.some((line) => line.startsWith('문제:')));
  });

  it('도메인이 미검증이고 거부 건도 있으면 경고와 문제를 모두 남기고 1로 끝난다', () => {
    const lines = [];
    const code = main({ argv: ['--logs'], run: logsRun({ ...okDomain, status: 'pending' }, [rejected('l1', '2026-12-27 11:00:00+00')]), now, log: (line) => lines.push(line) });
    assert.equal(code, 1);
    assert.ok(lines.some((line) => line.startsWith('경고:')) && lines.some((line) => line.startsWith('문제:')));
  });

  it('--logs 없이는 로그를 읽지 않는다', () => {
    const calls = [];
    const run = (args) => (calls.push(args[0]), { data: [okDomain], has_more: false });
    assert.equal(main({ argv: [], run, now, log: () => {} }), 0);
    assert.deepEqual(calls, ['domains']);
  });

  it('로그가 100건을 넘어도 시간 창을 지날 때까지 이어 읽는다', () => {
    const pages = [
      { data: [rejected('l1', '2026-12-27 11:00:00+00'), rejected('l2', '2026-12-27 10:00:00+00')], has_more: true },
      { data: [rejected('l3', '2026-12-20 10:00:00+00')], has_more: true },
    ];
    let logCalls = 0;
    const run = (args) => (args[0] === 'domains' ? { data: [okDomain], has_more: false } : pages[logCalls++]);
    assert.equal(main({ argv: ['--logs'], run, now, log: () => {} }), 0);
    assert.equal(logCalls, 2);
  });

  it('--since-hours가 숫자가 아니면 거짓 통과하지 않고 던진다', () => {
    const run = () => ({ data: [okDomain], has_more: false });
    assert.throws(() => main({ argv: ['--logs', '--since-hours'], run, now, log: () => {} }), /0보다 큰 숫자/);
    assert.throws(() => main({ argv: ['--logs', '--since-hours', 'abc'], run, now, log: () => {} }), /0보다 큰 숫자/);
  });
});
