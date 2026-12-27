// Resend CLI를 읽기 명령만 부르게 감싼다. 점검용 자격은 `full_access`라 같은 CLI의 쓰기 명령도 실행할 수 있다.
// 그래서 허용 목록에 없는 명령은 실행하기 전에 거부한다. 키는 인자로 넘기지 않는다.
// 자격은 환경변수 RESEND_API_KEY 또는 `resend login --web --profile <이름>`으로 저장한 프로필(RESEND_PROFILE)에서 CLI가 읽는다.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const READ_ONLY_COMMANDS = ['domains list', 'domains get', 'logs list', 'logs get', 'emails list', 'emails get'];

const CLI_BIN = fileURLToPath(new URL('../../node_modules/.bin/resend', import.meta.url));

/** 읽기 명령에 붙일 수 있는 플래그. 자격을 바꾸는 `--api-key`, `--profile` 등은 막는다(자격은 환경변수로만 준다). */
const ALLOWED_FLAGS = ['--limit', '--after', '--before'];

/**
 * 허용 목록에 있는 명령이고, 그 뒤가 허용 플래그와 그 값뿐인지.
 * 명령 이름 다음 위치 인자(`domains get <id>`의 id)는 하나까지 허용한다.
 */
export function isReadOnlyCommand(args) {
  if (!READ_ONLY_COMMANDS.includes(args.slice(0, 2).join(' '))) return false;
  const rest = args.slice(2);
  let positional = 0;
  for (let i = 0; i < rest.length; i += 1) {
    if (ALLOWED_FLAGS.includes(rest[i])) {
      if (i + 1 >= rest.length || rest[i + 1].startsWith('-')) return false;
      i += 1;
    } else if (rest[i].startsWith('-')) {
      return false;
    } else if ((positional += 1) > 1) {
      return false;
    }
  }
  return true;
}

/** @param {string[]} args 예: ['domains', 'list', '--limit', '100'] */
export function runResendReadOnly(args, { exec = execFileSync, bin = CLI_BIN, env = process.env } = {}) {
  if (!isReadOnlyCommand(args)) {
    // 인자에 키가 섞일 수 있어 인자 내용은 오류에 담지 않는다.
    throw new Error('허용하지 않는 Resend 명령이다(읽기 명령 6개와 --limit, --after, --before만 허용)');
  }
  const stdout = exec(bin, [...args, '--json'], { env, encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(stdout);
}
