import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsQa, isSettled, countFeedback, shouldEscalate, FEEDBACK_MARKER } from './qa-gate.mjs';

test('면제 경로만 바뀐 PR은 QA 대상이 아니다', () => {
  assert.equal(needsQa({ files: ['docs/a.md', 'README.md'], author: 'x' }), false);
});

test('dependabot PR은 QA 대상이 아니다', () => {
  assert.equal(needsQa({ files: ['apps/web/src/a.tsx'], author: 'dependabot[bot]' }), false);
});

test('어느 종류에도 안 걸리면 QA 대상이 아니다', () => {
  assert.equal(needsQa({ files: ['.github/workflows/a.yml', 'apps/web/src/a.test.ts'], author: 'x' }), false);
});

test('UI 파일이 있으면 QA 대상이다', () => {
  assert.equal(needsQa({ files: ['docs/a.md', 'apps/web/src/A.tsx'], author: 'x' }), true);
});

test('기록한 SHA가 현재 head와 같으면 settled다', () => {
  assert.equal(isSettled({ recordedSha: 'abc1234', currentSha: 'abc1234ffff' }), true);
});

test('그 사이 새 push가 있으면 settled가 아니다', () => {
  assert.equal(isSettled({ recordedSha: 'abc1234', currentSha: 'def5678aaaa' }), false);
});

test('force-push로 SHA가 바뀌어도 옛 타이머는 settled가 아니다', () => {
  assert.equal(isSettled({ recordedSha: 'abc1234', currentSha: '9999999aaaa' }), false);
});

test('7자 미만 SHA는 settled로 보지 않는다', () => {
  assert.equal(isSettled({ recordedSha: 'abc', currentSha: 'abc1234' }), false);
});

test('feedback 마커가 붙은 코멘트만 센다', () => {
  const bodies = [`${FEEDBACK_MARKER}\n규칙 4`, '그냥 코멘트', `${FEEDBACK_MARKER}\n규칙 2`];
  assert.equal(countFeedback(bodies), 2);
  assert.equal(shouldEscalate(bodies), false);
});

test('feedback 3회째에 에스컬레이션한다', () => {
  const bodies = Array(3).fill(`${FEEDBACK_MARKER}\nx`);
  assert.equal(shouldEscalate(bodies), true);
});

test('OS API를 새로 쓰는 PR은 QA 대상이다', () => {
  const files = ['apps/web/src/post/hooks/useUpload.ts'];
  assert.equal(needsQa({ files, author: 'x', changedLines: { [files[0]]: ['navigator.share({ url })'] } }), true);
});
