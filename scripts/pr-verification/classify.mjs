// 변경 파일 경로로 PR의 변경 종류를 판정한다. 순수 함수. 입출력 없음.
// 법 조문: docs/pr-verification-law.md

export const KINDS = ['UI', 'DB', 'Edge', '메일·알림', '로직'];

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)__tests__\//;
const WEB_SRC = /^apps\/web\/src\//;
const EDGE_FN = /^supabase\/functions\/([^/]+)\//;

function isExempt(path) {
  return path.startsWith('docs/') || path.endsWith('.md');
}

function isMailOrNotification(path) {
  const m = EDGE_FN.exec(path);
  if (!m) return false;
  return m[1].startsWith('newsletter-') || m[1] === 'create-notification';
}

/** 파일 하나가 걸리는 종류 목록. 면제와 테스트 파일은 빈 배열. */
export function classifyFile(path) {
  if (isExempt(path) || TEST_FILE.test(path)) return [];
  const kinds = [];
  if (WEB_SRC.test(path)) {
    kinds.push(/\.(tsx|css)$/.test(path) ? 'UI' : /\.[cm]?[jt]s$/.test(path) ? '로직' : null);
  }
  if (path.startsWith('supabase/migrations/')) kinds.push('DB');
  if (path.startsWith('supabase/functions/')) kinds.push('Edge');
  if (isMailOrNotification(path)) kinds.push('메일·알림');
  return kinds.filter(Boolean);
}

/**
 * PR 전체 판정.
 * @returns {{ required: string[], exempt: boolean }}
 *   exempt: 모든 파일이 면제이거나 작성자가 dependabot이다. 자동 `해당 없음`.
 */
export function classifyPr({ files, author = '' }) {
  if (author === 'dependabot[bot]') return { required: [], exempt: true };
  const required = new Set();
  for (const f of files) classifyFile(f).forEach((k) => required.add(k));
  const exempt = files.length > 0 && files.every(isExempt);
  return { required: KINDS.filter((k) => required.has(k)), exempt };
}

/** 종류별 필수 증적 안내문. 리포트에 쓴다. */
export const REQUIRED_EVIDENCE = {
  UI: '모바일 390, 데스크톱 1280 스크린샷',
  DB: '로컬 `db reset` 적용 로그, RLS 시나리오 SQL 결과(허용 1, 거부 1 이상)',
  Edge: '`deno test` 출력, 로컬 serve 호출 결과',
  '메일·알림': 'Mailpit 수신 캡처(링크 페이지는 버튼 직후 화면 캡처, 응답 계약과 발신 도메인 `deno test` 출력 포함)',
  로직: 'vitest 출력',
};
