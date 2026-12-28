import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertionsChanged, checkCommit, parseTrailerValue, readTrailer, PROBLEM, SKIP_VALUE } from './trailer.mjs';

const TEST_PATH = 'apps/web/src/post/utils/visibility.test.ts';
const withTrailer = (value) => `test: 공개 범위 단언 추가\n\n본문\n\nMutation-Verified: ${value}\n`;

test('테스트 파일에 expect가 추가되면 단언 변경이다', () => {
  assert.equal(assertionsChanged({ [TEST_PATH]: ["  expect(isVisible(post)).toBe(true);"] }), true);
});

test('테스트 파일에 it이 추가되면 단언 변경이다', () => {
  assert.equal(assertionsChanged({ [TEST_PATH]: ["it('비공개 글은 작성자만 본다', () => {"] }), true);
});

test('it.each 케이스 추가도 단언 변경이다', () => {
  assert.equal(assertionsChanged({ [TEST_PATH]: ['it.each(['] }), true);
  assert.equal(assertionsChanged({ [TEST_PATH]: ["it.each([[1, 2]])('기수 %i', () => {"] }), true);
});

test('it.todo만 추가한 것은 단언 변경이 아니다', () => {
  assert.equal(assertionsChanged({ [TEST_PATH]: ["it.todo('댓글을 삭제하면 알림도 사라진다');"] }), false);
});

test('테스트가 아닌 파일의 expect 문자열은 단언 변경이 아니다', () => {
  assert.equal(assertionsChanged({ 'apps/web/src/post/utils/visibility.ts': ['expect(x)'] }), false);
});

test('import나 이름만 바뀐 테스트 파일은 단언 변경이 아니다', () => {
  assert.equal(assertionsChanged({ [TEST_PATH]: ["import { isVisible } from './visibility';", 'const board = buildBoard();'] }), false);
});

test('메시지 끝 단락의 trailer 값을 읽는다', () => {
  assert.equal(readTrailer(withTrailer('killed 3 / survived 0')), 'killed 3 / survived 0');
});

test('본문 중간에 적은 trailer 모양 줄은 trailer가 아니다', () => {
  assert.equal(readTrailer('test: x\n\nMutation-Verified: killed 3 / survived 0\n\n본문이 이어진다\n'), null);
});

test('git이 붙인 주석 줄은 무시한다', () => {
  assert.equal(readTrailer(`${withTrailer('killed 1 / survived 0')}# Please enter the commit message\n`), 'killed 1 / survived 0');
});

test('다른 trailer와 같은 단락에 있어도 읽는다', () => {
  assert.equal(readTrailer('test: x\n\nMutation-Verified: killed 2 / survived 0\nCo-Authored-By: a <a@b.c>\n'), 'killed 2 / survived 0');
});

test('survived 0이면 분류 없이 통과한다', () => {
  assert.deepEqual(parseTrailerValue('killed 3 / survived 0'), { kind: 'counts', killed: 3, survived: 0, uncovered: 0 });
});

test('단일 분류는 개수를 생략하고 survived 전체로 본다', () => {
  assert.deepEqual(parseTrailerValue('killed 3 / survived 1(아무도 안 지킴)'), { kind: 'counts', killed: 3, survived: 1, uncovered: 0 });
});

test('도달 안 함의 개수가 uncovered가 된다', () => {
  assert.deepEqual(
    parseTrailerValue('killed 2 / survived 3(도달 안 함 2, 다른 테스트가 지킴 1)'),
    { kind: 'counts', killed: 2, survived: 3, uncovered: 2 },
  );
});

test('분류별 개수의 합이 survived와 다르면 일관성 오류다', () => {
  assert.equal(parseTrailerValue('killed 2 / survived 3(도달 안 함 1, 다른 테스트가 지킴 1)').problem, PROBLEM.COUNT_MISMATCH);
});

test('여러 분류인데 개수를 생략하면 일관성 오류다', () => {
  assert.equal(parseTrailerValue('killed 2 / survived 2(도달 안 함, 다른 테스트가 지킴)').problem, PROBLEM.COUNT_MISMATCH);
});

test('survived가 있는데 분류가 없으면 형식 오류다', () => {
  assert.equal(parseTrailerValue('killed 2 / survived 1').problem, PROBLEM.NO_CLASSIFICATION);
});

test('목록에 없는 분류는 형식 오류다', () => {
  assert.equal(parseTrailerValue('killed 2 / survived 1(귀찮음)').problem, PROBLEM.UNKNOWN_CLASSIFICATION);
});

test('commit 전에 고쳐야 하는 분류는 남길 수 없다', () => {
  assert.equal(parseTrailerValue('killed 2 / survived 1(단언을 안 걸었음)').problem, PROBLEM.MUST_FIX);
  assert.equal(parseTrailerValue('killed 2 / survived 1(더블 데이터에 가려짐)').problem, PROBLEM.MUST_FIX);
});

test('변이를 하나도 시도하지 않은 기록은 거부한다', () => {
  assert.equal(parseTrailerValue('killed 0 / survived 0').problem, PROBLEM.NOTHING_TRIED);
});

test('알아볼 수 없는 값은 형식 오류다', () => {
  assert.equal(parseTrailerValue('done').problem, PROBLEM.BAD_FORMAT);
  assert.equal(parseTrailerValue('killed three / survived 0').problem, PROBLEM.BAD_FORMAT);
});

test('단언이 바뀌었는데 trailer가 없으면 막는다', () => {
  assert.deepEqual(checkCommit({ message: 'test: x\n', changed: true }), { ok: false, problem: PROBLEM.MISSING });
});

test('단언이 바뀌었는데 형식이 틀리면 막는다', () => {
  assert.deepEqual(checkCommit({ message: withTrailer('done'), changed: true }), { ok: false, problem: PROBLEM.BAD_FORMAT });
});

test('단언이 바뀌었는데 skip이면 막는다', () => {
  assert.deepEqual(checkCommit({ message: withTrailer(SKIP_VALUE), changed: true }), { ok: false, problem: PROBLEM.SKIP_WITH_CHANGE });
});

test('단언이 바뀌고 올바른 trailer가 있으면 통과한다', () => {
  assert.deepEqual(checkCommit({ message: withTrailer('killed 3 / survived 1(아무도 안 지킴)'), changed: true }), { ok: true });
});

test('단언이 바뀌지 않은 commit은 trailer를 보지 않는다', () => {
  assert.deepEqual(checkCommit({ message: 'refactor: 이름 정리\n', changed: false }), { ok: true });
});

test('attribution이 별도 단락으로 뒤에 붙어도 trailer를 읽는다', () => {
  assert.equal(readTrailer('test: x\n\nMutation-Verified: killed 2 / survived 0\n\nCo-Authored-By: a <a@b.c>\n'), 'killed 2 / survived 0');
});

test('trailer 모양이 아닌 단락을 만나면 거슬러 올라가지 않는다', () => {
  assert.equal(readTrailer('test: x\n\nMutation-Verified: killed 2 / survived 0\n\n그 뒤에 쓴 설명\n'), null);
});

test('빈 분류 괄호는 던지지 않고 형식 오류로 돌려준다', () => {
  assert.equal(parseTrailerValue('killed 1 / survived 1(,)').problem, PROBLEM.UNKNOWN_CLASSIFICATION);
  assert.equal(parseTrailerValue('killed 1 / survived 1( )').problem, PROBLEM.UNKNOWN_CLASSIFICATION);
});

test('값 뒤에 군더더기가 붙으면 형식 오류다', () => {
  assert.equal(parseTrailerValue('killed 3 / survived 0 아무말').problem, PROBLEM.BAD_FORMAT);
});

test('trailer 뒤의 주석 줄은 trailer 판정을 방해하지 않는다', () => {
  assert.equal(readTrailer('test: x\n\nMutation-Verified: killed 1 / survived 0\n\n# Please enter the commit message\n'), 'killed 1 / survived 0');
});

test('test()와 test.each()로 추가한 케이스도 단언 변경이다', () => {
  assert.equal(assertionsChanged({ [TEST_PATH]: ["test('기수 경계', () => {"] }), true);
  assert.equal(assertionsChanged({ [TEST_PATH]: ['test.each(['] }), true);
});

test('node:test의 assert 단언도 단언 변경이다', () => {
  assert.equal(assertionsChanged({ 'scripts/x.test.mjs': ['  assert.equal(a, 1);'] }), true);
});
