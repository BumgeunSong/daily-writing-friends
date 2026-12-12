import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, resolveBaseRef, checkSizeCap, checkTestIntegrity, checkTestQuality, filterLintErrors, parseNumstat, renderTable } from './verify.mjs';

const cap = { maxChangedFiles: 5, maxChangedLines: 150 };

test('numstat 파싱', () => {
  assert.deepEqual(parseNumstat('3\t1\ta.ts\n-\t-\timg.png\n'), [
    { file: 'a.ts', added: 3, removed: 1 },
    { file: 'img.png', added: 0, removed: 0 },
  ]);
});

test('크기 상한: 새 테스트는 제외', () => {
  const entries = [{ file: 'a.ts', added: 100, removed: 40 }, { file: 'a.test.ts', added: 500, removed: 0 }];
  assert.equal(checkSizeCap(entries, ['a.test.ts'], cap).pass, true);
  assert.equal(checkSizeCap(entries, [], cap).pass, false);
});

test('크기 상한: 파일 수 초과', () => {
  const entries = Array.from({ length: 6 }, (_, i) => ({ file: `f${i}.ts`, added: 1, removed: 0 }));
  assert.equal(checkSizeCap(entries, [], cap).pass, false);
});

const patch = (file, lines) => `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n${lines.join('\n')}\n`;

test('무결성: 테스트 추가만 있으면 통과', () => {
  assert.equal(checkTestIntegrity(patch('x.test.ts', ["+it('new', () => {", '+  expect(1).toBe(1);'])).pass, true);
});

test('무결성: it 삭제는 위반', () => {
  const r = checkTestIntegrity(patch('x.test.ts', ["-it('old', () => {", '-  expect(1).toBe(1);']));
  assert.equal(r.pass, false);
  assert.equal(r.violations.length, 2);
});

test('무결성: expect만 줄어도 위반, 이름만 바꾸면 통과', () => {
  assert.equal(checkTestIntegrity(patch('x.test.ts', ['-  expect(a).toBe(1);'])).pass, false);
  assert.equal(checkTestIntegrity(patch('x.test.ts', ["-it('a', () => {", "+it('b', () => {"])).pass, true);
});

test('무결성: skip/only/todo/xit 추가는 위반', () => {
  for (const l of ["+it.skip('a', () => {})", "+test.only('a', () => {})", "+it.todo('a')", "+xit('a', () => {})", "+describe.skip('a', () => {})"]) {
    assert.equal(checkTestIntegrity(patch('x.test.ts', [l])).pass, false, l);
  }
});

test('무결성: 테스트 아닌 파일 diff와 신규 파일은 무시', () => {
  assert.equal(checkTestIntegrity(patch('src/a.ts', ["-it('a', () => {})"])).pass, true);
  assert.equal(checkTestIntegrity('--- /dev/null\n+++ b/new.test.ts\n+it.skip(1)\n').pass, false);
});

test('무결성: 테스트 파일 삭제는 위반', () => {
  assert.equal(checkTestIntegrity('', ['a.test.ts']).pass, false);
  assert.equal(checkTestIntegrity('', ['a.ts']).pass, true);
});

test('lint 필터: 변경 파일의 error만', () => {
  const results = [
    { filePath: '/r/apps/web/src/a.ts', messages: [{ severity: 2, ruleId: 'r1', line: 3, message: 'bad' }, { severity: 1, ruleId: 'w', line: 1, message: 'warn' }] },
    { filePath: '/r/apps/web/src/untouched.ts', messages: [{ severity: 2, ruleId: 'r2', line: 1, message: 'old' }] },
  ];
  const errs = filterLintErrors(results, ['apps/web/src/a.ts'], '/r');
  assert.deepEqual(errs, [{ file: 'apps/web/src/a.ts', line: 3, rule: 'r1', message: 'bad' }]);
  assert.deepEqual(filterLintErrors(results, [], '/r'), []);
});

test('표 렌더링: 파이프 이스케이프', () => {
  assert.match(renderTable([{ name: 'g', pass: false, detail: 'a|b' }]), /\| g \| FAIL \| a\\\|b \|/);
});

test('표 렌더링: 백슬래시도 이스케이프', () => {
  assert.match(renderTable([{ name: 'g', pass: true, detail: 'a\\b' }]), /a\\\\b/);
});

test('테스트 품질 경고: 호출/로깅/Sentry 단언 탐지', () => {
  const src = [
    "expect(fn).toHaveBeenCalledWith(1);",
    "expect(api.mock.calls[0]).toEqual([]);",
    "expect(Sentry.captureException).toHaveBeenCalled();",
    "vi.spyOn(console, 'error');",
    "expect(logger.warn).toBeDefined();",
  ].join('\n');
  const w = checkTestQuality(src);
  assert.ok(w.some((x) => x.startsWith('L1:')));
  assert.ok(w.some((x) => x.startsWith('L2:')));
  assert.ok(w.some((x) => x.startsWith('L3:')));
  assert.ok(w.some((x) => x.startsWith('L4:')));
  assert.ok(w.some((x) => x.startsWith('L5:')));
});

test('테스트 품질 경고: 사용자 시나리오 단언은 깨끗', () => {
  const src = "await user.click(screen.getByRole('button', { name: '저장' }));\nexpect(await screen.findByText('저장됨')).toBeInTheDocument();";
  assert.deepEqual(checkTestQuality(src), []);
});

test('표 렌더링: warn 행은 WARN', () => {
  assert.match(renderTable([{ name: 'q', pass: true, warn: true, detail: 'x' }]), /\| q \| WARN \|/);
});

test('base ref 우선순위: CLI > env > criteria', () => {
  const c = { baseRef: 'origin/main' };
  assert.equal(resolveBaseRef('origin/parent', { SENTRY_AUTOFIX_BASE_REF: 'x' }, c), 'origin/parent');
  assert.equal(resolveBaseRef(null, { SENTRY_AUTOFIX_BASE_REF: 'x' }, c), 'x');
  assert.equal(resolveBaseRef(null, {}, c), 'origin/main');
});

test('인자 파싱: --base와 테스트 경로 분리', () => {
  assert.deepEqual(parseArgs(['--base', 'origin/p', 'a.test.ts', 'b.test.ts']), { base: 'origin/p', tests: ['a.test.ts', 'b.test.ts'] });
  assert.deepEqual(parseArgs(['a.test.ts', '--base=origin/q']), { base: 'origin/q', tests: ['a.test.ts'] });
  assert.deepEqual(parseArgs(['a.test.ts']), { base: null, tests: ['a.test.ts'] });
});
