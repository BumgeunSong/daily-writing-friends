// 프로토타입(이슈 1054): diff 경로만으로 PR 유형을 기계 분류한다. CI에 연결하지 않는다.
const TEST_RE = /(\.test\.(ts|tsx|mjs)|\.integration\.test\.tsx|\/__tests__\/|\/tests\/[^/]+-test\.ts|\.test\.sql)$/;
const DOC_RE = /(^docs\/|\.md$|^README)/;
const DEPS_RE = /(package\.json|pnpm-lock\.yaml)$/;
const CONFIG_RE = /(^\.github\/|^\.claude\/|vercel\.json$|firebase\.json$|\.env\.example$|^firebase\/|\.config\.(js|ts)$|baseline\.json$|^scripts\/)/;

export const isVitest = (p) => /^apps\/(web|admin|mcp)\/.*\.test\.tsx?$/.test(p);
export const isTest = (p) => TEST_RE.test(p);

/** 반환: { type: 'behavior'|'refactor'|'exempt'|'undecidable', reason, tests } */
export function classify(title, files) {
  const tests = files.filter(isTest);
  const rest = files.filter((f) => !isTest(f));
  const only = (re) => rest.every((f) => re.test(f));
  if (rest.length === 0) return { type: 'exempt', reason: '테스트만 변경', tests };
  if (only(DOC_RE)) return { type: 'exempt', reason: '문서만 변경', tests };
  if (only(DEPS_RE) ) return { type: 'exempt', reason: '의존성만 변경', tests };
  if (rest.every((f) => DOC_RE.test(f) || DEPS_RE.test(f) || CONFIG_RE.test(f)) && !rest.some((f) => /^(apps|supabase)\/.*\.(ts|tsx|sql)$/.test(f)))
    return { type: 'exempt', reason: '문서/설정/스크립트만 변경', tests };
  const prefix = (title.match(/^(\w+)(\(.*?\))?:/) || [])[1];
  const vitestTests = tests.filter(isVitest);
  if (prefix === 'refactor') return { type: 'refactor', reason: '제목 refactor', tests: vitestTests };
  if (prefix === 'feat' || prefix === 'fix' || prefix === 'perf') {
    if (tests.length) return { type: 'behavior', reason: `제목 ${prefix} + 테스트 변경 ${tests.length}`, tests };
    return { type: 'undecidable', reason: `제목 ${prefix}인데 테스트 변경 없음`, tests };
  }
  return { type: 'undecidable', reason: `prefix=${prefix}`, tests };
}
