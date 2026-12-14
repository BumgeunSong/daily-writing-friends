import { z } from "zod"
import { useLocation } from "react-router-dom"
import { useAuth } from "@/shared/hooks/useAuth"
import { readLocationState } from "@/shared/navigation"
import { OpenchatJoinScreen } from "@/user/components/OpenchatJoinScreen"
import { useKakaoOpenchat } from "@/user/hooks/useKakaoOpenchat"

const joinCompleteStateSchema = z.object({
  name: z.string().optional(),
  cohort: z.number().optional(),
})

function readState(state: unknown): z.infer<typeof joinCompleteStateSchema> {
  return readLocationState(state, joinCompleteStateSchema) ?? {}
}

export default function JoinCompletePage() {
  const { currentUser } = useAuth()
  const location = useLocation()
  const { name = '' } = readState(location.state)
  const { data: openchat } = useKakaoOpenchat(Boolean(currentUser))

  return (
    <OpenchatJoinScreen
      heading={name ? `${name}님, 신청이 완료되었습니다` : '신청이 완료되었습니다'}
      openchat={openchat}
    />
  )
}
