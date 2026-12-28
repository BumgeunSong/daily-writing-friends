import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAddedLines, parseChangedLines } from './diff.mjs';
import { FINDING, judge } from './judge.mjs';
import { renderReport } from './report.mjs';
import { CALL_ASSERTION_KIND, MUTATION_KIND, SHADOW_FINDING } from './test-evidence.mjs';

const HEAD = 'abcdef1234567890abcdef1234567890abcdef12';
const TEST_FILES = ['apps/web/src/post/Card.test.tsx'];
const LOGIC_AND_TEST_FILES = ['apps/web/src/post/cardUtils.ts', ...TEST_FILES];
const NEW_ASSERTION = { 'apps/web/src/post/Card.test.tsx': ["expect(screen.getByText('x')).toBeInTheDocument();"] };
const NEW_CALL_ASSERTION = { 'apps/web/src/post/Card.test.tsx': ['expect(send).toHaveBeenCalledWith(1);'] };

const MUTATION_ROW = `| ${MUTATION_KIND} | 카드 제목 단언 | 로컬 vitest | 통과 | killed 3, survived 0, uncovered 1 |`;
const CALL_ROW = `| ${CALL_ASSERTION_KIND} | 외부 메일 발송 | 로컬 vitest | 통과 | 메일 API는 사용자가 볼 수 없는 외부 경계다 |`;
const LOGIC_ROW = '| 로직 | 카드 제목 계산 | 로컬 vitest | 통과 | Tests 3 passed |';
const REVIEW = `### 2. 독립 리뷰
| 렌즈 | 발견 | 처리 |
|---|---|---|
| 동작 불변 | 없음 | - |
| 타입 | 없음 | - |
| 에러 핸들링 법과 테스트 영역 법 | 없음 | - |
| 테스트 품질 | 없음 | - |
| 단순성 | 없음 | - |

검토 SHA: abcdef1
`;

const body = (...rows) => `## 왜 했는지
- 카드 제목이 틀렸다.

## 증적
### 1. 검증
| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
${rows.join('\n')}

검증 SHA: abcdef1
컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23

${REVIEW}
### 3. 증명하지 못한 것
- 없음
`;

const shadowMessages = (result) => result.shadowFindings.map((f) => f.message);
const judgeWith = (rows, addedLines, files = LOGIC_AND_TEST_FILES) => judge({ body: body(...rows), headSha: HEAD, files, addedLines });

test('추가된 줄만 읽는 파서는 맥락 줄을 뺀다', () => {
  const diff = ['diff --git a/a.test.ts b/a.test.ts', '--- a/a.test.ts', '+++ b/a.test.ts', '@@ -1,2 +1,3 @@', " expect(old).toBe(1);", '+expect(next).toBe(2);', '-expect(gone).toBe(0);'].join('\n');
  assert.deepEqual(parseAddedLines(diff), { 'a.test.ts': ['expect(next).toBe(2);'] });
  assert.deepEqual(parseChangedLines(diff), { 'a.test.ts': ['expect(old).toBe(1);', 'expect(next).toBe(2);'] });
});

test('단언을 새로 쓰고 mutation test 행이 있으면 섀도 위반이 없다', () => {
  const result = judgeWith([LOGIC_ROW, MUTATION_ROW], NEW_ASSERTION);
  assert.deepEqual(result.shadowFindings, []);
  assert.equal(result.shadowChecked, true);
  assert.equal(result.status, 'pass');
});

test('단언을 새로 썼는데 mutation test 행이 없으면 섀도 위반이고 판정은 그대로 통과다', () => {
  const result = judgeWith([LOGIC_ROW], NEW_ASSERTION);
  assert.deepEqual(shadowMessages(result), [SHADOW_FINDING.NO_MUTATION_ROW]);
  assert.equal(result.status, 'pass');
  assert.deepEqual(result.findings, []);
});

test('테스트 파일만 바꾼 PR에 증적 섹션이 없어도 mutation test 행이 없다고 섀도로 알린다', () => {
  const result = judge({ body: '', headSha: HEAD, files: TEST_FILES, addedLines: NEW_ASSERTION });
  assert.equal(result.status, 'pass');
  assert.deepEqual(shadowMessages(result), [SHADOW_FINDING.NO_MUTATION_ROW]);
});

test('단언이 없는 추가 줄은 mutation test 행을 요구하지 않는다', () => {
  const result = judgeWith([LOGIC_ROW], { 'apps/web/src/post/Card.test.tsx': ['const x = 1;'] });
  assert.deepEqual(result.shadowFindings, []);
});

test('프로덕션 파일의 expect 줄은 단언으로 세지 않는다', () => {
  const result = judgeWith([LOGIC_ROW], { 'apps/web/src/post/cardUtils.ts': ['expect(x).toBe(1);'] });
  assert.deepEqual(result.shadowFindings, []);
});

test('mutation test 증적에 세 상태의 개수가 모두 없으면 섀도 위반이다', () => {
  const evidences = ['killed 3, survived 0', 'killed, survived, uncovered', 'Tests 3 passed', 'killed 3 survived 0 uncovered'];
  for (const evidence of evidences) {
    const row = `| ${MUTATION_KIND} | 카드 제목 단언 | 로컬 vitest | 통과 | ${evidence} |`;
    assert.deepEqual(shadowMessages(judgeWith([LOGIC_ROW, row], NEW_ASSERTION)), [SHADOW_FINDING.BAD_MUTATION_EVIDENCE], evidence);
  }
});

test('mutation test가 해당 없음이면 사유가 있는 행으로 인정한다', () => {
  const row = `| ${MUTATION_KIND} | 단언 변경 없음 | 로컬 | 해당 없음 | 이름만 바꾸고 단언은 그대로다 |`;
  assert.deepEqual(judgeWith([LOGIC_ROW, row], NEW_ASSERTION).shadowFindings, []);
});

test('mutation test이 실패나 생략이면 행으로 인정하지 않는다', () => {
  const row = `| ${MUTATION_KIND} | 카드 제목 단언 | 로컬 | 생략 | 시간이 없다 |`;
  assert.deepEqual(shadowMessages(judgeWith([LOGIC_ROW, row], NEW_ASSERTION)), [SHADOW_FINDING.NO_MUTATION_ROW]);
});

test('접힌 details 안의 mutation test 행은 없는 행이다', () => {
  const folded = `<details>\n<summary>변이</summary>\n\n${MUTATION_ROW}\n\n</details>`;
  const result = judge({ body: body(LOGIC_ROW).replace('\n검증 SHA', `\n${folded}\n검증 SHA`), headSha: HEAD, files: LOGIC_AND_TEST_FILES, addedLines: NEW_ASSERTION });
  assert.deepEqual(shadowMessages(result), [SHADOW_FINDING.NO_MUTATION_ROW]);
});

test('호출 단언이 있는데 사유 행이 없으면 섀도 위반이다', () => {
  assert.deepEqual(shadowMessages(judgeWith([LOGIC_ROW, MUTATION_ROW], NEW_CALL_ASSERTION)), [SHADOW_FINDING.NO_CALL_REASON_ROW]);
});

test('호출 단언 사유 행이 있으면 섀도 위반이 없다', () => {
  assert.deepEqual(judgeWith([LOGIC_ROW, MUTATION_ROW, CALL_ROW], NEW_CALL_ASSERTION).shadowFindings, []);
});

test('호출 단언의 모든 변형을 호출 단언으로 읽는다', () => {
  const matchers = ['toHaveBeenCalled()', 'toHaveBeenCalledTimes(1)', 'toHaveBeenCalledOnce()', 'toHaveBeenCalledWith(1)', 'toHaveBeenLastCalledWith(1)', 'toHaveBeenNthCalledWith(1, 2)', 'toHaveBeenCalledExactlyOnceWith(1)'];
  for (const matcher of matchers) {
    const result = judgeWith([LOGIC_ROW, MUTATION_ROW], { 'apps/web/src/post/Card.test.tsx': [`expect(send).${matcher};`] });
    assert.deepEqual(shadowMessages(result), [SHADOW_FINDING.NO_CALL_REASON_ROW], matcher);
  }
});

test('호출 단언이 없으면 사유 행을 요구하지 않는다', () => {
  assert.deepEqual(judgeWith([LOGIC_ROW, MUTATION_ROW], NEW_ASSERTION).shadowFindings, []);
});

test('diff를 받지 못하면 섀도 판정을 하지 않았다고 표시한다', () => {
  const result = judgeWith([LOGIC_ROW], undefined);
  assert.equal(result.shadowChecked, false);
  assert.deepEqual(result.shadowFindings, []);
});

test('새 행도 읽지 못해 버려지지 않는다: 변경 종류 칸이 빈 행은 하드 위반이다', () => {
  const unread = `| | 카드 제목 단언 | 로컬 vitest | 통과 | killed 3, survived 0, uncovered 1 |`;
  const result = judgeWith([LOGIC_ROW, unread], NEW_ASSERTION);
  assert.equal(result.status, 'fail');
  assert.ok(result.findings.some((f) => f.message.startsWith(FINDING.UNREAD_ROW)));
});

test('새 행도 검증 표의 하드 규칙을 받는다: 증적이 비거나 케이스가 비면 위반이다', () => {
  const noEvidence = `| ${MUTATION_KIND} | 카드 제목 단언 | 로컬 | 통과 | |`;
  const noCase = `| ${CALL_ASSERTION_KIND} | | 로컬 | 통과 | 외부 경계다 |`;
  const result = judgeWith([LOGIC_ROW, MUTATION_ROW, noEvidence, noCase], NEW_CALL_ASSERTION);
  assert.equal(result.status, 'fail');
  assert.ok(result.findings.some((f) => f.message === FINDING.NO_EVIDENCE));
  assert.ok(result.findings.some((f) => f.message === FINDING.NO_CASE));
});

test('새 행은 검증 SHA가 head와 달라도 같은 규칙으로 걸린다', () => {
  const result = judge({ body: body(LOGIC_ROW, MUTATION_ROW).replace('검증 SHA: abcdef1', '검증 SHA: 1234567'), headSha: HEAD, files: LOGIC_AND_TEST_FILES, addedLines: NEW_ASSERTION });
  assert.ok(result.findings.some((f) => f.message === FINDING.STALE_SHA));
});

test('옛 형식 본문에는 섀도 판정을 하지 않는다', () => {
  const oldBody = '## 검증\n| 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적 |\n|---|---|---|---|---|\n| 로직 | 로컬 | 통과 | abcdef1 | x |\n\n### 증명하지 못한 것\n- 없음\n\n컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23\n';
  const result = judge({ body: oldBody, headSha: HEAD, files: LOGIC_AND_TEST_FILES, addedLines: NEW_ASSERTION });
  assert.deepEqual(result.shadowFindings, []);
  assert.equal(result.shadowChecked, false);
});

test('리포트에 섀도 판정을 따로 적고 헤더 판정은 그대로다', () => {
  const report = renderReport(judgeWith([LOGIC_ROW], NEW_ASSERTION));
  assert.match(report, /### 검증 판정: 통과/);
  assert.match(report, /섀도 판정\(테스트 영역 법의 증적 행과 commit trailer, 판정에 영향 없음\):/);
  assert.match(report, new RegExp(`\\[${MUTATION_KIND}\\] ${SHADOW_FINDING.NO_MUTATION_ROW.slice(0, 20)}`));
});

test('면제 PR은 섀도 판정을 하지 않는다', () => {
  const result = judge({ body: '', headSha: HEAD, files: ['docs/a.md'], addedLines: NEW_ASSERTION });
  assert.equal(result.status, 'exempt');
  assert.equal(result.shadowChecked, false);
  assert.deepEqual(result.shadowFindings, []);
});
