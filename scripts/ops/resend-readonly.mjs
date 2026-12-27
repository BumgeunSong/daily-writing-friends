// Resend CLI를 읽기 명령만 부르게 감싼다. 점검용 자격은 `full_access`라 같은 CLI의 쓰기 명령도 실행할 수 있다.
// 그래서 허용 목록에 없는 명령은 실행하기 전에 거부한다. 키는 인자로 넘기지 않는다.
// 자격은 환경변수 RESEND_API_KEY 또는 `resend login --web --profile <이름>`으로 저장한 프로필(RESEND_PROFILE)에서 CLI가 읽는다.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const READ_ONLY_COMMANDS = ['domains list', 'domains get', 'logs list', 'logs get', 'emails list', 'emails get'];

const CLI_BIN = fileURLToPath(new URL('../../node_modules/.bin/resend', import.meta.url));

/** 허용 목록에 있는 명령인지. 앞의 두 단어(그룹과 하위 명령)만 본다. */
export function isReadOnlyCommand(args) {
  return READ_ONLY_COMMANDS.includes(args.slice(0, 2).join(' '));
}

/** @param {string[]} args 예: ['domains', 'list', '--limit', '100'] */
export function runResendReadOnly(args, { exec = execFileSync, bin = CLI_BIN, env = process.env } = {}) {
  if (!isReadOnlyCommand(args)) {
    throw new Error(`허용하지 않는 Resend 명령: ${args.slice(0, 2).join(' ')}`);
  }
  const stdout = exec(bin, [...args, '--json'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(stdout);
}
