/**
 * 환경변수 값을 앞뒤 공백과 개행을 떼고 읽는다.
 * 대시보드나 CLI로 붙여 넣은 값 끝에 개행이 남기 쉽고, URL이나 헤더 값에 섞이면 조용히 깨진다.
 * trim 뒤 빈 문자열이면 미설정(undefined)으로 본다.
 */
export function readTrimmedEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}
