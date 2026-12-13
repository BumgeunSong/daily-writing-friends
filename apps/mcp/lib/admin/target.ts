/** 미리보기 첫 줄에 보여 줄 대상 환경. */
export function describeTarget(): string {
  const url = process.env.SUPABASE_URL ?? '';
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
  return `${isLocal ? 'LOCAL' : 'REMOTE'} ${url}`;
}
