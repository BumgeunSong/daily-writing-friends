import { ExternalLink } from "lucide-react"
import { z } from "zod"
import { useLocation, useNavigate } from "react-router-dom"
import { ROUTES } from "@/shared/constants/routes"
import { useAuth } from "@/shared/hooks/useAuth"
import { readLocationState } from "@/shared/navigation"
import { Button } from "@/shared/ui/button"
import { useKakaoOpenchat } from "@/user/hooks/useKakaoOpenchat"
import { OpenchatJoinDetails } from "@/user/components/OpenchatJoinDetails"

const joinCompleteStateSchema = z.object({
  name: z.string().optional(),
  cohort: z.number().optional(),
})

function readState(state: unknown): z.infer<typeof joinCompleteStateSchema> {
  return readLocationState(state, joinCompleteStateSchema) ?? {}
}

export default function JoinCompletePage() {
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const location = useLocation()
  const { name = '' } = readState(location.state)
  const { data: openchat } = useKakaoOpenchat(Boolean(currentUser))

  const handleGoToBoards = () => {
    navigate(ROUTES.BOARDS)
  }

  const handleGoHome = () => {
    navigate("/")
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="flex flex-1 flex-col items-center justify-center px-6">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-4 text-center">
            <h1 className="text-2xl font-semibold text-foreground lg:text-3xl">
              {name ? `${name}님, 신청이 완료되었습니다` : '신청이 완료되었습니다'}
            </h1>
            {openchat ? (
              <p className="leading-relaxed text-muted-foreground lg:text-lg">
                카카오톡 오픈채팅방에 오시면 기수 시작할 때 알려드려요
              </p>
            ) : null}
          </div>
          {openchat ? <OpenchatJoinDetails joinCode={openchat.joinCode} /> : null}
        </div>
      </main>

      <div className="border-t border-border p-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 lg:max-w-4xl">
          {openchat ? (
            <>
              <Button asChild variant="default" className="h-11 w-full" size="lg">
                <a href={openchat.link} target="_blank" rel="noopener noreferrer">
                  카카오톡 오픈채팅방 이동하기
                  <ExternalLink className="size-4" />
                </a>
              </Button>
              <Button variant="outline" onClick={handleGoToBoards} className="h-11 w-full" size="lg">
                게시판 가기
              </Button>
            </>
          ) : (
            <Button
              variant="default"
              onClick={currentUser ? handleGoToBoards : handleGoHome}
              className="h-11 w-full"
              size="lg"
            >
              {currentUser ? '게시판 가기' : '홈으로'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
