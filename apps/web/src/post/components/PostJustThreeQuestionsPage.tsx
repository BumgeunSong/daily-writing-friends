import * as Sentry from '@sentry/react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { CornerDownLeft, Loader2, RefreshCw, Send } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from '@/shared/navigation';
import { toast } from 'sonner';
import { DEFAULT_POST_VISIBILITY } from '@/post/utils/postVisibility';
import { PostJustThreeQuestionAnswerInput } from '@/post/components/PostJustThreeQuestionAnswerInput';
import { markPersonalizedQuestionsAnswered } from '@/post/external/justThreeQuestions.api';
import { useJustThreeQuestions } from '@/post/hooks/useJustThreeQuestions';
import { useJustThreeQuestionsSession } from '@/post/hooks/useJustThreeQuestionsSession';
import { type QuestionCandidate } from '@/post/model/JustThreeQuestion';
import { useKeyboardInset } from '@/post/hooks/useKeyboardInset';
import { mapCreatePostErrorMessage } from '@/post/hooks/useCreatePostAction';
import {
  formatJustThreeQuestionsContent,
  type JustThreeQuestionAnswer,
  removeAngleBrackets,
} from '@/post/utils/justThreeQuestionsContentUtils';
import { countNonWhitespaceCharacters } from '@/post/utils/topicInputUtils';
import { createPost } from '@/post/utils/postUtils';
import { invalidatePostCaches, optimisticallyUpdatePostingStreak } from '@/post/utils/postCacheUtils';
import { useAuth } from '@/shared/hooks/useAuth';
import { Button } from '@/shared/ui/button';
import { ReadingColumn } from '@/shared/ui/reading-column';
import { Stack } from '@/shared/ui/stack';
import { useUserNickname } from '@/user/hooks/useUserNickname';

const TOTAL_QUESTION_COUNT = 3;
const QUESTION_LABEL_ID = 'just-three-questions-current-question';

function SubmitButtonLabel({ isSubmitting, isLastQuestion }: { isSubmitting: boolean; isLastQuestion: boolean }) {
  if (isSubmitting) {
    return (
      <>
        <Loader2 className="mr-2 size-4 animate-spin" />
        게시 중...
      </>
    );
  }
  return isLastQuestion ? (
    <>
      제출
      <Send className="ml-2 size-4" aria-hidden="true" />
    </>
  ) : (
    <>
      다음줄
      <CornerDownLeft className="ml-2 size-4" aria-hidden="true" />
    </>
  );
}

export default function PostJustThreeQuestionsPage() {
  const { currentUser } = useAuth();
  const { data: pool, isLoading } = useJustThreeQuestions(currentUser?.uid ?? null);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // A background refetch (e.g. after regaining focus) can fail while a
  // previously-fetched pool is still cached — isError alone would unmount
  // an in-progress session and discard the user's answers, so only treat
  // "no usable pool" as the error state.
  if (!pool || pool.length < TOTAL_QUESTION_COUNT) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm text-muted-foreground">질문을 불러오지 못했어요. 잠시 후 다시 시도해주세요.</p>
      </div>
    );
  }

  return <JustThreeQuestionsSession pool={pool} />;
}

/**
 * 답한 개인화 질문을 소진 처리한다. 게시는 이미 끝났으므로 실패해도 이동을 막지 않고,
 * 최악의 경우 질문이 한 번 다시 나올 뿐이다. 이 시점에는 페이지를 떠나 질문 쿼리가 비활성이라
 * invalidate는 stale 표시만 하고 옛 풀을 남기므로, 풀 캐시를 결과와 무관하게 삭제한다.
 */
function consumeAnsweredPersonalizedQuestions(
  answers: readonly JustThreeQuestionAnswer[],
  queryClient: QueryClient,
) {
  const answeredIds = answers.flatMap(({ questionId }) => (questionId ? [questionId] : []));
  if (answeredIds.length === 0) return;

  void markPersonalizedQuestionsAnswered(answeredIds)
    .catch((error) =>
      Sentry.captureException(error, { tags: { feature: 'personalized-questions', op: 'consume' } }),
    )
    .finally(() => queryClient.removeQueries({ queryKey: ['justThreeQuestions'] }));
}

function JustThreeQuestionsSession({ pool }: { pool: readonly QuestionCandidate[] }) {
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const { boardId } = useParams();
  const { nickname: userNickname } = useUserNickname(currentUser?.uid ?? null);
  const keyboardInset = useKeyboardInset();

  const session = useJustThreeQuestionsSession(pool);
  const [answer, setAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const postTitle = userNickname ? `${userNickname}님의 3줄 쓰기` : '3줄 쓰기';
  // Count non-whitespace chars after stripping <, > (same normalization the
  // content formatter applies), so an answer like "<<<" can't pass this check
  // and then get published as a blank line once the brackets are removed.
  const canSubmitAnswer = countNonWhitespaceCharacters(removeAngleBrackets(answer)) > 0;
  const isLastQuestion = session.progress === TOTAL_QUESTION_COUNT - 1;

  const submitJustThreeQuestions = async (finalAnswers: typeof session.answers) => {
    if (!currentUser || !boardId) {
      toast.error('로그인 세션이 만료되었습니다. 답변을 기억해두고 페이지를 새로고침해주세요.', { position: 'bottom-center' });
      return;
    }

    setIsSubmitting(true);
    try {
      const content = formatJustThreeQuestionsContent(finalAnswers);
      const newPost = await createPost({
        boardId,
        title: postTitle,
        content,
        authorId: currentUser.uid,
        authorName: userNickname ?? '??',
        visibility: DEFAULT_POST_VISIBILITY,
      });

      consumeAnsweredPersonalizedQuestions(finalAnswers, queryClient);
      invalidatePostCaches(boardId, currentUser.uid);
      optimisticallyUpdatePostingStreak(currentUser.uid);
      navigate(`/board/${boardId}/post/${newPost.id}`, { replace: true });
    } catch (error) {
      console.error('3줄쓰기 게시 중 오류:', error);
      toast.error(mapCreatePostErrorMessage(error), { position: 'bottom-center' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNext = async () => {
    if (isSubmittingRef.current || !canSubmitAnswer) return;
    isSubmittingRef.current = true;

    if (!isLastQuestion) {
      session.recordAnswer(answer);
      setAnswer('');
      isSubmittingRef.current = false;
      return;
    }

    // Only commit the last answer to session state after createPost succeeds,
    // so a failed submit leaves progress/answer untouched for retry.
    const finalAnswers = [
      ...session.answers,
      { question: session.currentQuestion, questionId: session.currentQuestionId, answer },
    ];
    await submitJustThreeQuestions(finalAnswers);
    isSubmittingRef.current = false;
  };

  const handleSkip = () => {
    session.skip();
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <ReadingColumn className="grow py-8">
        <Stack gap="lg">
          {session.answers.map(({ question, answer: lockedAnswer }, index) => (
            <section key={index} className="space-y-3">
              <h2 id={`${QUESTION_LABEL_ID}-${index}`} className="text-lg font-bold text-muted-foreground break-keep">
                {question}
              </h2>
              <PostJustThreeQuestionAnswerInput
                question={question}
                value={lockedAnswer}
                onChange={() => {}}
                questionLabelId={`${QUESTION_LABEL_ID}-${index}`}
                disabled
              />
            </section>
          ))}
          <section className="space-y-3">
            <h2 id={QUESTION_LABEL_ID} className="text-2xl font-bold text-foreground break-keep">
              {session.currentQuestion}
            </h2>
            <PostJustThreeQuestionAnswerInput
              question={session.currentQuestion}
              value={answer}
              onChange={setAnswer}
              questionLabelId={QUESTION_LABEL_ID}
            />
          </section>
        </Stack>
      </ReadingColumn>

      <div
        className="sticky bottom-0 left-0 right-0 border-t border-border bg-background p-4"
        style={keyboardInset > 0 ? { bottom: `${keyboardInset}px` } : undefined}
      >
        <ReadingColumn as="div" className="flex gap-3 py-0">
          <Button
            variant="outline"
            onClick={handleSkip}
            className="h-11"
            disabled={!session.canSkip || isSubmitting}
          >
            <RefreshCw className="mr-2 size-4" aria-hidden="true" />
            다른 질문
          </Button>
          <Button
            variant="default"
            className="h-11 flex-1"
            onClick={handleNext}
            disabled={!canSubmitAnswer || isSubmitting}
          >
            <SubmitButtonLabel isSubmitting={isSubmitting} isLastQuestion={isLastQuestion} />
          </Button>
        </ReadingColumn>
      </div>
    </div>
  );
}
