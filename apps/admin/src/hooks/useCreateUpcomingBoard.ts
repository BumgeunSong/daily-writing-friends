import { useState } from 'react'
import { adminQueryKeys, createBoard, getLastBoard } from '@/apis/admin-api'
import { formatKstDate, getFridayOf4thWeekEndKst, getNextMondayKst } from '@/lib/cohort-dates'
import { useMutation, useQueryClient } from '@tanstack/react-query'

interface CreateBoardData {
  cohort: number
  title: string
  description: string
  firstDay: Date
  lastDay: Date
}

export function useCreateUpcomingBoard() {
  const queryClient = useQueryClient()
  const [isCreating, setIsCreating] = useState(false)

  const createBoardMutation = useMutation({
    mutationFn: async (data: CreateBoardData) => {
      const board = await createBoard({
        id: crypto.randomUUID(),
        title: data.title,
        description: data.description,
        firstDay: data.firstDay.toISOString(),
        lastDay: data.lastDay.toISOString(),
        cohort: data.cohort,
      })
      return { id: board.id, ...data }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.boards })
    }
  })

  const generateNextCohort = async (): Promise<CreateBoardData | null> => {
    try {
      setIsCreating(true)

      const lastBoard = await getLastBoard()

      if (!lastBoard) {
        const firstDay = getNextMondayKst(new Date())
        const lastDay = getFridayOf4thWeekEndKst(firstDay)
        return {
          cohort: 1,
          title: '매일 글쓰기 프렌즈 1기',
          description: `${formatKstDate(firstDay)} - ${formatKstDate(lastDay)}`,
          firstDay,
          lastDay,
        }
      }

      const nextCohort = (lastBoard.cohort || 0) + 1
      const baseDate = lastBoard.last_day ? new Date(lastBoard.last_day) : new Date()
      const firstDay = getNextMondayKst(baseDate)
      const lastDay = getFridayOf4thWeekEndKst(firstDay)

      return {
        cohort: nextCohort,
        title: `매일 글쓰기 프렌즈 ${nextCohort}기`,
        description: `${formatKstDate(firstDay)} - ${formatKstDate(lastDay)}`,
        firstDay,
        lastDay,
      }
    } catch (error) {
      console.error('Error generating next cohort:', error)
      return null
    } finally {
      setIsCreating(false)
    }
  }

  const createNextCohort = async () => {
    const nextCohortData = await generateNextCohort()
    if (nextCohortData) {
      return createBoardMutation.mutateAsync(nextCohortData)
    }
    throw new Error('Failed to generate next cohort data')
  }

  return {
    createNextCohort,
    generateNextCohort,
    createBoard: createBoardMutation.mutate,
    isCreating: isCreating || createBoardMutation.isPending,
    error: createBoardMutation.error
  }
}
