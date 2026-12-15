import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import CommentList from '@/comment/components/CommentList';
import { CommentInteractionProvider } from '@/comment/components/CommentInteractionContext';
import { MentionableInput } from '@/comment/components/MentionableInput';
import { useActivity } from '@/comment/hooks/useActivity';
import { useCreateComment } from '@/comment/hooks/useCreateComment';
import { useAuth } from '@/shared/hooks/useAuth';
import { PostVisibility } from '@/post/model/Post';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';
import type React from 'react';

interface CommentsProps {
  boardId: string;
  postId: string;
  postAuthorId: string;
  postAuthorNickname: string | null;
  postVisibility?: PostVisibility;
  /** false면 댓글창을 닫고 안내만 보인다. 기본은 true. */
  canInteract?: boolean;
}

// 로딩 인디케이터 컴포넌트
const LoadingIndicator: React.FC = () => (
  <Loader2 className='ml-2 size-4 animate-spin text-muted-foreground' />
);

const Comments: React.FC<CommentsProps> = ({
  boardId,
  postId,
  postAuthorId,
  postAuthorNickname,
  postVisibility,
  canInteract = true,
}) => {
  const { currentUser, verifiedUser } = useAuth();
  const addComment = useCreateComment(boardId, postId);

  // Activity data for dynamic placeholder
  const fromDaysAgo = 7;
  const { data: activity, isLoading } = useActivity(postAuthorId, fromDaysAgo);
  const totalActivityCounts = (activity?.commentings || 0) + (activity?.replyings || 0);
  const authorNickname = postAuthorNickname || '작성자';
  const isAuthorViewingPrivatePost = postVisibility === PostVisibility.PRIVATE && verifiedUser?.uid === postAuthorId;

  // Create dynamic placeholder
  const getPlaceholder = () => {
    if (isAuthorViewingPrivatePost) {
      return '이 프리라이팅의 내용에서 중요하다고 느껴지는 부분을 요약해보세요. 내가 쓰고 싶은 글감을 찾는데 큰 도움이 될 거예요!';
    }
    if (postVisibility === PostVisibility.PRIVATE) {
      return `${authorNickname}님에게 응원을 남겨보세요.`;
    }
    if (!isLoading && totalActivityCounts > 0) {
      return `${authorNickname}님은 최근 ${fromDaysAgo}일간 나에게 ${totalActivityCounts}개의 댓글을 달아주었어요. 나도 댓글을 달아볼까요?`;
    }
    return '재밌게 읽었다면 댓글로 글값을 남겨볼까요?';
  };
  const placeholder = getPlaceholder();

  const handleSubmit = async (content: string, contentJson: ProseMirrorDoc, imagePath?: string) => {
    try {
      await addComment.mutateAsync({ content, contentJson, imagePath });
    } catch (e) {
      toast.error('댓글을 등록하는 중 문제가 발생했습니다. 다시 시도해 주세요.', {
        position: 'bottom-center',
      });
      // 실패를 삼키면 입력창이 성공으로 간주해 작성 중이던 초안을 지운다. 다시 던져 초안을 지킨다.
      throw e;
    }
  };

  return (
    <CommentInteractionProvider value={canInteract}>
    <section className='space-y-4'>
      <div className='flex items-center'>
        <Suspense fallback={<LoadingIndicator />}>
          {/* Suspense fallback만 담당, 데이터 fetch는 CommentList 내부에서 */}
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <CommentList
          boardId={boardId}
          postId={postId}
          currentUserId={currentUser?.uid}
          postVisibility={postVisibility}
        />
      </Suspense>
      <div className='mt-6 space-y-4 border-t border-border pt-6'>
        {canInteract ? (
          <MentionableInput
            boardId={boardId}
            allowImage
            onSubmit={handleSubmit}
            placeholder={placeholder}
          />
        ) : (
          <p className='flex items-center gap-2 rounded-md bg-muted px-3 py-3 text-sm text-muted-foreground'>
            <Lock aria-hidden='true' className='size-4 shrink-0' />
            이 기수에 참여하지 않아서 댓글창이 닫혀있어요
          </p>
        )}
      </div>
    </section>
    </CommentInteractionProvider>
  );
};

export default Comments;
