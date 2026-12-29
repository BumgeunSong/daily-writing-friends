import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../..');
const WEB_SRC = resolve(repoRoot, 'apps/web/src');
const FOUR_CONDITIONS = [1, 2, 3, 4];
const ALLOWED = '허용';
const VIOLATION = '위반';
const VIOLATION_CEILING = 13;

const audit = JSON.parse(readFileSync(resolve(here, 'renderhook-audit.json'), 'utf8'));
const auditedFiles = audit.map((entry) => entry.file);

const filesUsingRenderHook = () =>
  readdirSync(WEB_SRC, { recursive: true })
    .map((path) => relative(repoRoot, resolve(WEB_SRC, path)))
    .filter((path) => /\.test\.[jt]sx?$/.test(path) && /\brenderHook\b/.test(readFileSync(resolve(repoRoot, path), 'utf8')))
    .sort();

test('renderHook을 쓰는 테스트 파일은 모두 감사 목록에 있다', () => {
  const unaudited = filesUsingRenderHook().filter((file) => !auditedFiles.includes(file));
  assert.deepEqual(
    unaudited,
    [],
    '새 renderHook 파일이다. 훅이 SUT가 될 네 조건(자체 fetch 없음, 정책 입력이 전부 파라미터, 출력이 반환값이나 바깥 효과, 호출하는 쪽은 배선만)을 모두 지킬 때만 `허용`으로 목록에 더한다. 아니면 호출하는 단위를 SUT로 삼는다.',
  );
});

test('감사 목록의 파일은 모두 남아 있고 renderHook을 쓴다', () => {
  const stale = auditedFiles.filter((file) => !filesUsingRenderHook().includes(file));
  assert.deepEqual(stale, [], '더 이상 renderHook을 쓰지 않는 파일이다. 목록에서 지운다. 위반 목록은 줄기만 한다.');
});

test('허용 항목은 네 조건을 모두 지키고 위반 항목은 어긴 조건을 적는다', () => {
  for (const entry of audit) {
    assert.ok(entry.reason, `${entry.file}: 이유가 비었다`);
    assert.ok([ALLOWED, VIOLATION].includes(entry.verdict), `${entry.file}: 판정은 ${ALLOWED}이나 ${VIOLATION}이다`);
    assert.ok(entry.failed.every((n) => FOUR_CONDITIONS.includes(n)), `${entry.file}: 조건 번호는 1~4다`);
    assert.equal(entry.failed.length === 0, entry.verdict === ALLOWED, `${entry.file}: 어긴 조건이 있으면 위반, 없으면 허용이다`);
  }
});

test('감사 목록의 경로는 실제 파일이다', () => {
  assert.deepEqual(auditedFiles.filter((file) => !existsSync(resolve(repoRoot, file))), []);
});

test('위반 항목은 늘지 못한다', () => {
  assert.ok(audit.filter((entry) => entry.verdict === VIOLATION).length <= VIOLATION_CEILING);
});
