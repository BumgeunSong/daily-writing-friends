import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkMigrationDiff, migrationViolations } from './check.mjs';

const MODIFIED = 'M\tsupabase/migrations/a.sql\n';

test('base에 있던 파일의 수정, 삭제, 이름 변경을 위반으로 본다', () => {
  const diff = [
    'M\tsupabase/migrations/a.sql',
    'D\tsupabase/migrations/b.sql',
    'R100\tsupabase/migrations/c.sql\tsupabase/migrations/d.sql',
  ].join('\n');
  assert.deepEqual(migrationViolations(diff), [
    'M supabase/migrations/a.sql',
    'D supabase/migrations/b.sql',
    'R100 supabase/migrations/c.sql -> supabase/migrations/d.sql',
  ]);
});

test('새 파일 추가만 있으면 위반이 없다', () => {
  assert.deepEqual(migrationViolations('A\tsupabase/migrations/new.sql\n'), []);
  assert.deepEqual(checkMigrationDiff('A\tsupabase/migrations/new.sql\n', ''), {
    ok: true,
    violations: [],
    reason: null,
  });
});

test('추가와 변경이 섞이면 변경만 위반이고 예외가 없으면 통과하지 않는다', () => {
  const diff = ['A\tsupabase/migrations/new.sql', 'M\tsupabase/migrations/a.sql'].join('\n');
  assert.deepEqual(checkMigrationDiff(diff, ''), {
    ok: false,
    violations: ['M supabase/migrations/a.sql'],
    reason: null,
  });
});

test('빈 diff는 위반이 없다', () => {
  assert.equal(checkMigrationDiff('', '').ok, true);
});

test('PR 본문의 예외 줄에 사유가 있으면 위반이 있어도 통과한다', () => {
  assert.deepEqual(checkMigrationDiff(MODIFIED, '본문\n마이그레이션 불변 예외: 로컬 전용 오타 수정\n'), {
    ok: true,
    violations: ['M supabase/migrations/a.sql'],
    reason: '로컬 전용 오타 수정',
  });
});

test('사유가 비거나 예외 줄이 없으면 통과하지 않는다', () => {
  assert.equal(checkMigrationDiff(MODIFIED, '마이그레이션 불변 예외:   ').ok, false);
  assert.equal(checkMigrationDiff(MODIFIED, '본문만 있다').ok, false);
});

test('HTML 주석 안의 예외 줄은 보지 않는다', () => {
  assert.equal(checkMigrationDiff(MODIFIED, '<!--\n마이그레이션 불변 예외: 급해서\n-->').ok, false);
});

test('코드 펜스 안의 예외 줄은 보지 않는다', () => {
  assert.equal(checkMigrationDiff(MODIFIED, '```\n마이그레이션 불변 예외: 예시\n```').ok, false);
});

test('코드 펜스 안의 HTML 주석 예시가 뒤의 예외 줄을 가리지 않는다', () => {
  const body = '```html\n<!-- 예시\n```\n\n마이그레이션 불변 예외: 정당한 사유';
  assert.equal(checkMigrationDiff(MODIFIED, body).ok, true);
});

test('닫히지 않은 HTML 주석 뒤의 예외 줄은 보지 않는다', () => {
  assert.equal(checkMigrationDiff(MODIFIED, '<!--\n마이그레이션 불변 예외: 숨김').ok, false);
});
