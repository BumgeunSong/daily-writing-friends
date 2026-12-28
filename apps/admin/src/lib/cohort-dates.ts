const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** KST 달력 날짜를 담은 Date. UTC getter로 읽으면 KST 값이 나온다. */
function toKstView(date: Date): Date {
  return new Date(date.getTime() + KST_OFFSET_MS)
}

function fromKstWallClock(
  year: number,
  month: number,
  day: number,
  hours = 0,
  minutes = 0,
  seconds = 0,
  ms = 0,
): Date {
  return new Date(Date.UTC(year, month, day, hours, minutes, seconds, ms) - KST_OFFSET_MS)
}

/** 주어진 시각 다음 월요일의 KST 00:00. 월요일이어도 다음 주 월요일이다. */
export function getNextMondayKst(fromDate: Date): Date {
  const kst = toKstView(fromDate)
  const day = kst.getUTCDay()
  const daysUntilMonday = day === 0 ? 1 : (8 - day) % 7 || 7
  return fromKstWallClock(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + daysUntilMonday)
}

/** 시작일(월요일) 기준 4주차 금요일의 KST 23:59:59.999. 실행 환경 타임존과 무관하다. */
export function getFridayOf4thWeekEndKst(firstDay: Date): Date {
  const kst = toKstView(firstDay)
  return fromKstWallClock(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + 25, 23, 59, 59, 999)
}

/** KST 기준 `YYYY.MM.DD`. */
export function formatKstDate(date: Date): string {
  const kst = toKstView(date)
  const year = kst.getUTCFullYear()
  const month = String(kst.getUTCMonth() + 1).padStart(2, '0')
  const day = String(kst.getUTCDate()).padStart(2, '0')
  return `${year}.${month}.${day}`
}
