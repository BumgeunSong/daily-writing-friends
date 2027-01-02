import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = 'supabase/migrations';
const EXCEPTION_LINE = /^마이그레이션 불변 예외:[ \t]*(\S.*)$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})([^\r]*)$/;

export function migrationViolations(nameStatusOutput) {
  return nameStatusOutput
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => line.split('\t'))
    .filter(([status]) => status[0] !== 'A')
    .map(([status, ...paths]) => `${status} ${paths.join(' -> ')}`);
}

function findExceptionReason(prBody) {
  let fence = null;
  let inComment = false;
  for (const line of (prBody ?? '').split(/\r?\n/)) {
    if (fence) {
      const close = FENCE.exec(line);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length && !close[2].trim()) fence = null;
      continue;
    }
    let rest = line;
    if (inComment) {
      const close = rest.indexOf('-->');
      if (close === -1) continue;
      inComment = false;
      rest = rest.slice(close + 3);
    } else {
      const open = FENCE.exec(rest);
      if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
        fence = open[1];
        continue;
      }
    }
    let visible = '';
    while (rest.length > 0) {
      const start = rest.indexOf('<!--');
      if (start === -1) {
        visible += rest;
        break;
      }
      visible += rest.slice(0, start);
      const after = rest.slice(start + 4);
      const end = after.indexOf('-->');
      if (end === -1) {
        inComment = true;
        break;
      }
      rest = after.slice(end + 3);
    }
    const match = EXCEPTION_LINE.exec(visible);
    if (match) return match[1].trim();
  }
  return null;
}

export function checkMigrationDiff(nameStatusOutput, prBody) {
  const violations = migrationViolations(nameStatusOutput);
  if (violations.length === 0) return { ok: true, violations, reason: null };
  const reason = findExceptionReason(prBody);
  return { ok: Boolean(reason), violations, reason };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const base = process.env.BASE_SHA || 'origin/main';
  const head = process.env.HEAD_SHA || 'HEAD';

  let diff;
  try {
    diff = execFileSync('git', ['diff', '--name-status', `${base}...${head}`, '--', MIGRATIONS_DIR], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
  } catch (error) {
    console.error(`git diff에 실패했다 (${base}...${head}): ${error.message}`);
    process.exit(1);
  }

  const { ok, violations, reason } = checkMigrationDiff(diff, process.env.PR_BODY);
  if (violations.length === 0) {
    console.log(`base에 있던 ${MIGRATIONS_DIR} 파일을 바꾸지 않았다.`);
    process.exit(0);
  }

  console.error('base에 있던 마이그레이션 파일이 바뀌었다. 새 파일 추가만 허용한다.');
  for (const violation of violations) console.error(`  ${violation}`);

  if (ok) {
    console.log(`PR 본문에 기록한 예외 사유로 통과한다: ${reason}`);
    process.exit(0);
  }

  console.error('기존 마이그레이션 파일 변경이 정당하면 PR 본문에 `마이그레이션 불변 예외: <사유>` 줄을 남긴다.');
  process.exit(1);
}
