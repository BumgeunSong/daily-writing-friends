// 코드의 발신 도메인 허용 목록이 Resend에서 발송 가능한 verified 도메인인지 대조한다. 읽기 전용이다.
//   node scripts/ops/check-resend-domains.mjs [--logs] [--since-hours 24]
// 종료 코드: 도메인 대조에 이상이 있으면 1. --logs의 발송 거부는 경고만 하고 종료 코드에 영향을 주지 않는다.
// 자격: `resend login --web --profile qa-check` 후 RESEND_PROFILE=qa-check, 또는 환경변수 RESEND_API_KEY. 값은 출력하지 않는다.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runResendReadOnly } from './resend-readonly.mjs';

const SENDER_DOMAINS_PATH = fileURLToPath(new URL('../../supabase/functions/_shared/sender-domains.json', import.meta.url));
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

/** 허용 목록의 각 도메인이 Resend에 있고 status가 verified, 발송이 enabled인지 본다. 어긋난 이유를 모두 돌려준다. */
export function evaluateDomains(allowed, listed) {
  const problems = [];
  for (const name of allowed) {
    const found = listed.find((d) => d.name === name);
    if (!found) problems.push(`${name}: Resend에 없다`);
    else if (found.status !== 'verified') problems.push(`${name}: status가 ${found.status}이다(verified여야 한다)`);
    else if (found.capabilities?.sending !== 'enabled') problems.push(`${name}: 발송이 ${found.capabilities?.sending ?? '알 수 없음'}이다(enabled여야 한다)`);
  }
  return problems;
}

/** created_at은 '2026-03-30 13:43:54.622865+00' 모양이다. */
function parseCreatedAt(value) {
  const parsed = new Date(String(value).replace(' ', 'T').replace(/\+00$/, 'Z'));
  if (Number.isNaN(parsed.getTime())) throw new Error('로그의 created_at을 읽을 수 없다');
  return parsed;
}

/** 최근 시간 안에서 메일 발송(POST /emails)이 거부된(4xx, 5xx) 로그. 사유는 `logs get`으로 따로 본다. */
export function recentRejectedSends(logs, now, sinceHours) {
  const since = now.getTime() - sinceHours * 3_600_000;
  return logs.filter(
    (l) => l.endpoint === '/emails' && l.method === 'POST' && l.response_status >= 400 && parseCreatedAt(l.created_at).getTime() >= since,
  );
}

/** has_more가 끝날 때까지 쪽을 이어 읽는다. isDone이 true를 돌려주면 거기서 멈춘다(로그처럼 오래된 쪽이 필요 없을 때). */
function listAll(run, command, { isDone = () => false } = {}) {
  const items = [];
  let after;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = run([...command, '--limit', String(PAGE_SIZE), ...(after ? ['--after', after] : [])]);
    if (!Array.isArray(result?.data)) throw new Error(`${command.join(' ')}: 응답에 data 목록이 없다`);
    items.push(...result.data);
    if (!result.has_more || result.data.length === 0 || isDone(items)) return items;
    after = result.data[result.data.length - 1].id;
  }
  throw new Error(`${command.join(' ')}: ${MAX_PAGES}쪽을 넘게 이어진다`);
}

export function main({ argv = process.argv.slice(2), run = runResendReadOnly, now = new Date(), log = console.log } = {}) {
  const allowed = JSON.parse(readFileSync(SENDER_DOMAINS_PATH, 'utf8')).domains;
  const domains = listAll(run, ['domains', 'list']);
  const problems = evaluateDomains(allowed, domains);
  const warnings = [];
  log(`허용 목록 ${allowed.length}개 중 이상 ${problems.length}개. Resend 도메인 ${domains.map((d) => `${d.name}(${d.status})`).join(', ') || '없음'}`);

  if (argv.includes('--logs')) {
    const hoursIndex = argv.indexOf('--since-hours');
    const sinceHours = hoursIndex >= 0 ? Number(argv[hoursIndex + 1]) : 24;
    if (!Number.isFinite(sinceHours) || sinceHours <= 0) throw new Error('--since-hours는 0보다 큰 숫자여야 한다');
    const windowStart = now.getTime() - sinceHours * 3_600_000;
    const isOlderThanWindow = (items) => parseCreatedAt(items[items.length - 1].created_at).getTime() < windowStart;
    const rejected = recentRejectedSends(listAll(run, ['logs', 'list'], { isDone: isOlderThanWindow }), now, sinceHours);
    log(`최근 ${sinceHours}시간 거부된 발송 ${rejected.length}건${rejected.length ? `: ${rejected.map((l) => `${l.id}(${l.response_status})`).join(', ')}` : ''}`);
    // 로그는 경고만 한다. 과거 거부가 시간 창에 남아 있다는 사실을 보이되 종료 코드는 도메인 검사만 정한다.
    if (rejected.length) warnings.push(`최근 ${sinceHours}시간 발송 거부 ${rejected.length}건. 사유는 resend logs get <id>로 본다`);
  }

  for (const warning of warnings) log(`경고: ${warning}`);
  for (const problem of problems) log(`문제: ${problem}`);
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
