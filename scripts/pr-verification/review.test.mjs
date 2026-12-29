import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from './judge.mjs';
import { renderReport } from './report.mjs';
import { REQUIRED_LENSES, REVIEW_FINDING } from './review.mjs';

const LENS = { 동작불변: '동작 불변', 타입: '타입', 에러: '에러 핸들링 법과 테스트 영역 법', 테스트: '테스트 품질', 단순성: '단순성' };

const HEAD = 'abcdef1234567890abcdef1234567890abcdef12';
const UI_FILES = ['apps/web/src/post/Card.tsx'];

const LENS_NAMES = Object.values(LENS);
const reviewRow = (lens, finding = '없음', action = '-') => `| ${lens} | ${finding} | ${action} |`;
const allLenses = LENS_NAMES.map((lens) => reviewRow(lens));
const reviewSection = (rows, tail = '검토 SHA: abcdef1') =>
  `### 2. 독립 리뷰\n| 렌즈 | 발견 | 처리 |\n|---|---|---|\n${rows.join('\n')}\n${tail}\n`;

const body = (reviewPart) => `## 왜 했는지
- 카드 간격이 어긋나 있었다.

## 증적
### 1. 검증
| 변경 종류 | 케이스 | 검증 환경 | 결과 | 증적 |
|---|---|---|---|---|
| UI | 글이 있는 카드 | 로컬 | 통과 | ![390](u) |

검증 SHA: abcdef1
컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23
${reviewPart}
### 3. 증명하지 못한 것
- 없음
`;

const judgeBody = (reviewPart, headSha = HEAD) => judge({ body: body(reviewPart), headSha, files: UI_FILES });
const reviewFindings = (r) => r.independentReview.findings;

test('필수 렌즈 목록은 문서에 고정한 다섯이다', () => {
  assert.deepEqual(REQUIRED_LENSES, LENS_NAMES);
});

test('독립 리뷰 표가 모두 갖춰지면 했다', () => {
  const r = judgeBody(reviewSection(allLenses));
  assert.equal(r.status, 'pass');
  assert.equal(r.independentReview.done, true);
});

test('독립 리뷰 표가 없으면 안 했다', () => {
  const r = judgeBody('');
  assert.equal(r.status, 'fail');
  assert.deepEqual(reviewFindings(r), ['독립 리뷰 표 없음']);
});

test('필수 렌즈 행이 빠지면 안 했다', () => {
  const r = judgeBody(reviewSection(allLenses.slice(1)));
  assert.deepEqual(reviewFindings(r), [`${REVIEW_FINDING.MISSING_LENS}: ${LENS.동작불변}`]);
  assert.equal(r.independentReview.done, false);
});

test('검토 SHA가 head와 다르면 안 했다', () => {
  const r = judgeBody(reviewSection(allLenses, '검토 SHA: 1234567'));
  assert.deepEqual(reviewFindings(r), [REVIEW_FINDING.STALE_SHA]);
});

test('검토 SHA는 head의 앞부분이어야 한다', () => {
  const sha = (value) => reviewFindings(judgeBody(reviewSection(allLenses, `검토 SHA: ${value}`)));
  assert.deepEqual(sha('ABCDEF1'), []);
  assert.deepEqual(sha(HEAD), []);
  assert.deepEqual(sha('abcdef'), [REVIEW_FINDING.BAD_SHA]);
  assert.deepEqual(sha('bcdef12'), [REVIEW_FINDING.STALE_SHA]);
});

test('검토 SHA 줄이 없으면 안 했다', () => {
  const r = judgeBody(reviewSection(allLenses, ''));
  assert.deepEqual(reviewFindings(r), [REVIEW_FINDING.BAD_SHA]);
});

test('해당 없음은 사유가 있으면 했다', () => {
  const rows = [reviewRow(LENS.동작불변, '해당 없음', '동작을 바꾸지 않는 문서 변경'), ...allLenses.slice(1)];
  const r = judgeBody(reviewSection(rows));
  assert.equal(r.independentReview.done, true);
});

test('해당 없음에 사유가 없으면 안 했다', () => {
  const rows = [reviewRow(LENS.동작불변, '해당 없음', ''), ...allLenses.slice(1)];
  const r = judgeBody(reviewSection(rows));
  assert.deepEqual(reviewFindings(r), [`${REVIEW_FINDING.NO_NA_REASON}: ${LENS.동작불변}`]);
});

test('발견 칸이 비면 안 했다', () => {
  const rows = [reviewRow(LENS.타입, '', '-'), ...allLenses.filter((_, i) => i !== 1)];
  const r = judgeBody(reviewSection(rows));
  assert.deepEqual(reviewFindings(r), [`${REVIEW_FINDING.NO_FINDING}: ${LENS.타입}`]);
});

test('렌즈 칸의 백틱과 공백은 무시한다', () => {
  const rows = ['| `동작  불변` | 없음 | - |', ...allLenses.slice(1)];
  assert.equal(judgeBody(reviewSection(rows)).independentReview.done, true);
});

test('처리 칸의 이스케이프한 파이프는 칸을 나누지 않는다', () => {
  const rows = [reviewRow(LENS.동작불변, '해당 없음', 'a\\|b 문서만 바뀜'), ...allLenses.slice(1)];
  assert.equal(judgeBody(reviewSection(rows)).independentReview.done, true);
});

test('독립 리뷰 표 뒤 제목 없는 줄은 증적 판정에 남는다', () => {
  const noHeading = body(reviewSection(allLenses)).replace('### 3. 증명하지 못한 것\n- 없음\n', '증명하지 못한 것: 없음\n');
  assert.equal(judge({ body: noHeading, headSha: HEAD, files: UI_FILES }).status, 'pass');
});

test('독립 리뷰 표의 행은 증적 표의 변경 종류로 읽지 않는다', () => {
  const r = judgeBody(reviewSection(allLenses));
  assert.deepEqual(r.rows.map((row) => row.kind), ['UI']);
});

test('번호 없는 소제목도 읽는다', () => {
  const r = judgeBody(reviewSection(allLenses).replace('### 2. 독립 리뷰', '### 독립 리뷰'));
  assert.equal(r.independentReview.done, true);
});

test('옛 형식 본문은 독립 리뷰를 판정하지 않는다', () => {
  const legacy = `## 검증
| 변경 종류 | 검증 환경 | 결과 | 검증 SHA | 증적 |
|---|---|---|---|---|
| UI | 로컬 | 통과 | abcdef1 | x |

### 증명하지 못한 것
- 없음

컨벤션 10개 중 통과 3, 대상 없음 7, 위반 0, 기준선 23→23
`;
  const r = judge({ body: legacy, headSha: HEAD, files: UI_FILES });
  assert.equal(r.independentReview, null);
  assert.equal(r.status, 'pass');
});

test('리포트가 했다와 안 했다를 첫머리에 적는다', () => {
  assert.ok(renderReport(judgeBody(reviewSection(allLenses))).includes('독립 리뷰: 했다'));
  assert.ok(renderReport(judgeBody('')).includes('독립 리뷰: 안 했다'));
});

test('리포트가 안 한 렌즈를 위반으로 적는다', () => {
  const md = renderReport(judgeBody(reviewSection(allLenses.slice(1))));
  assert.ok(md.includes(`[독립 리뷰] ${REVIEW_FINDING.MISSING_LENS}: ${LENS.동작불변}`));
});
