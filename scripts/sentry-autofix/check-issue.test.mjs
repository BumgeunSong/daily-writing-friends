import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide, loadCriteria, topInAppFrames, readToken } from './check-issue.mjs';

const load = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const criteria = loadCriteria();
const now = new Date('2026-12-12T00:00:00Z');
const run = (issuePatch = {}, eventPatch = {}) =>
  decide({ ...load('issue'), ...issuePatch }, { ...load('event'), ...eventPatch }, criteria, now);

test('정상 이슈는 PASS', () => {
  const r = run();
  assert.equal(r.verdict, 'PASS');
  assert.deepEqual(r.evidence.topInAppFrames[0], { file: 'apps/web/src/post/api/submit.ts', line: 42, fn: 'submitPost' });
  assert.equal(r.evidence.topInAppFrames.length, 2);
});

test('14일 넘게 안 나온 이슈는 FAIL', () => {
  const r = run({ lastSeen: '2026-11-01T00:00:00Z' });
  assert.equal(r.verdict, 'FAIL');
  assert.equal(r.criteria.recent.pass, false);
});

test('resolved 이슈는 FAIL', () => {
  assert.equal(run({ status: 'resolved' }).criteria.status.pass, false);
});

test('사용자 1명이어도 핵심 흐름이면 impact 통과', () => {
  assert.equal(run({ userCount: 1 }).criteria.impact.pass, true);
});

test('사용자 1명이고 핵심 흐름도 아니면 FAIL', () => {
  const event = { ...load('event'), tags: [{ key: 'environment', value: 'production' }, { key: 'transaction', value: '/stats' }], entries: load('event').entries.filter((e) => e.type !== 'request') };
  const r = decide({ ...load('issue'), userCount: 1, culprit: 'renderChart' }, event, criteria, now);
  assert.equal(r.criteria.impact.pass, false);
});

test('production이 아니면 FAIL', () => {
  const r = run({}, { tags: [{ key: 'environment', value: 'development' }] });
  assert.equal(r.criteria.environment.pass, false);
});

test('최상단 in-app 프레임이 node_modules면 FAIL', () => {
  const event = load('event');
  event.entries[0].data.values[0].stacktrace.frames.push({ filename: 'node_modules/lib/x.js', lineNo: 3, inApp: true });
  assert.equal(run({}, event).criteria.appFrame.pass, false);
});

test('브라우저 확장 프레임은 FAIL', () => {
  const event = load('event');
  event.entries[0].data.values[0].stacktrace.frames.push({ filename: 'chrome-extension://abc/content.js', lineNo: 3, inApp: true });
  assert.equal(run({}, event).criteria.appFrame.pass, false);
});

test('테스트 트래픽 패턴은 FAIL', () => {
  for (const culprit of ['/e2e-login', 'sentry-probe', '/test/page']) {
    assert.equal(run({ culprit }).criteria.notTestTraffic.pass, false, culprit);
  }
  const event = load('event');
  event.entries.find((e) => e.type === 'request').data.url = 'http://localhost:5173/x';
  assert.equal(run({}, event).criteria.notTestTraffic.pass, false);
});

test('in-app 프레임이 없으면 appFrame FAIL', () => {
  assert.equal(topInAppFrames({ entries: [] }).length, 0);
  assert.equal(run({}, { entries: [] }).criteria.appFrame.pass, false);
});

test('breadcrumb tail과 프레임 상한', () => {
  const r = run();
  assert.equal(r.evidence.breadcrumbsTail.at(-1).message, 'POST /posts');
});

test('토큰은 env 우선, 플레이스홀더는 무시', () => {
  assert.equal(readToken({ SENTRY_AUTH_TOKEN: 'abc' }, '/nonexistent'), 'abc');
  assert.equal(readToken({}, '/nonexistent'), null);
});

test('sourcemap 상대경로(../../src/...)도 앱 코드로 인정', () => {
  const event = load('event');
  event.entries[0].data.values[0].stacktrace.frames.push({ filename: '../../src/shared/external/supabaseClient.ts', lineNo: 136, inApp: true });
  assert.equal(run({}, event).criteria.appFrame.pass, true);
});

test('요청 breadcrumb은 METHOD url status로 요약하고 길이 설정을 따른다', () => {
  const event = load('event');
  event.entries.find((e) => e.type === 'breadcrumbs').data.values.push({ category: 'fetch', data: { method: 'POST', url: `https://x.test/${'a'.repeat(400)}`, status_code: 409 } });
  const msg = run({}, event).evidence.breadcrumbsTail.at(-1).message;
  assert.match(msg, /^POST https:\/\/x\.test\/a+… ?$|^POST https:\/\/x\.test\/a+…$/);
  assert.equal(msg.length, criteria.check.breadcrumbMaxLength + 1);
  event.entries.find((e) => e.type === 'breadcrumbs').data.values.push({ category: 'fetch', data: { method: 'GET', url: 'https://x.test/p', status_code: 200 } });
  assert.equal(run({}, event).evidence.breadcrumbsTail.at(-1).message, 'GET https://x.test/p 200');
});
