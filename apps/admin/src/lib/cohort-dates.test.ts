import { describe, expect, it } from 'vitest'
import { formatKstDate, getFridayOf4thWeekEndKst, getNextMondayKst } from './cohort-dates'

describe('cohort-dates', () => {
  it('종료일은 KST 23:59:59.999(14:59:59.999Z)다', () => {
    const firstDay = new Date('2026-09-06T15:00:00.000Z') // KST 2026-09-07 월 00:00
    expect(getFridayOf4thWeekEndKst(firstDay).toISOString()).toBe('2026-10-02T14:59:59.999Z')
  })

  it('다음 월요일은 KST 00:00이다', () => {
    const sundayKst = new Date('2026-09-06T03:00:00.000Z') // KST 일요일 12:00
    expect(getNextMondayKst(sundayKst).toISOString()).toBe('2026-09-06T15:00:00.000Z')
  })

  it('월요일에 실행하면 다음 주 월요일이다', () => {
    const mondayKst = new Date('2026-09-06T15:00:00.000Z')
    expect(getNextMondayKst(mondayKst).toISOString()).toBe('2026-09-13T15:00:00.000Z')
  })

  it('UTC 날짜와 KST 날짜가 다른 시각에도 KST 날짜를 따른다', () => {
    const lateSundayKst = new Date('2026-09-06T14:30:00.000Z') // KST 일요일 23:30
    expect(getNextMondayKst(lateSundayKst).toISOString()).toBe('2026-09-06T15:00:00.000Z')
  })

  it('설명용 날짜는 KST 기준이다', () => {
    expect(formatKstDate(new Date('2026-10-02T14:59:59.999Z'))).toBe('2026.10.02')
    expect(formatKstDate(new Date('2026-09-06T15:00:00.000Z'))).toBe('2026.09.07')
  })

  it.each(['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Seoul'])(
    '%s 타임존에서도 같은 결과가 나온다',
    (tz) => {
      const original = process.env.TZ
      process.env.TZ = tz
      try {
        const firstDay = getNextMondayKst(new Date('2026-09-02T00:00:00.000Z'))
        expect(firstDay.toISOString()).toBe('2026-09-06T15:00:00.000Z')
        expect(getFridayOf4thWeekEndKst(firstDay).toISOString()).toBe('2026-10-02T14:59:59.999Z')
      } finally {
        if (original === undefined) delete process.env.TZ
        else process.env.TZ = original
      }
    },
  )
})
