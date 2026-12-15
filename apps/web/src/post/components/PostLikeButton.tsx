import { Heart } from 'lucide-react';
import { useId } from 'react';
import { toast } from 'sonner';
import { usePostLikes } from '@/post/hooks/usePostLikes';
import { useAuth } from '@/shared/hooks/useAuth';
import { Button } from '@/shared/ui/button';

const NO_PARTICIPATION_NOTICE = '이 기수에 참여하지 않아서 공감할 수 없어요';

interface PostLikeButtonProps {
  boardId: string;
  postId: string;
  authorId: string;
  /** false면 비활성으로 그린다. 게시판 권한이 없는 회원이 읽는 글이 그렇다. */
  canLike?: boolean;
}

export function PostLikeButton({ boardId, postId, authorId, canLike = true }: PostLikeButtonProps) {
  const { verifiedUser } = useAuth();
  const noParticipationNoticeId = useId();
  const { hasLiked, likeCount, toggleLike } = usePostLikes({ boardId, postId });

  const handleToggleLike = async () => {
    if (!verifiedUser) {
      toast.error('로그인이 필요합니다.', {
        position: 'bottom-center',
      });
      return;
    }

    try {
      await toggleLike();
    } catch (error) {
      console.error('좋아요 처리 중 오류 발생:', error);
      toast.error('공감 처리 중 문제가 발생했습니다. 다시 시도해 주세요.', {
        position: 'bottom-center',
      });
    }
  };

  // Don't show if not logged in
  if (!verifiedUser) {
    return null;
  }

  const isAuthor = verifiedUser.uid === authorId;
  const showCount = isAuthor && likeCount > 0;
  const isDisabled = isAuthor || !canLike;

  return (
    <>
    <Button
      variant='ghost'
      size='sm'
      className={`
        flex items-center gap-1.5 rounded-full border border-border bg-transparent px-3 py-1.5
        text-foreground transition-[transform,background-color] hover:bg-muted hover:text-foreground
        active:scale-[0.96]
        ${isDisabled ? 'cursor-not-allowed opacity-50' : ''}
      `}
      onClick={handleToggleLike}
      disabled={isDisabled}
      title={canLike ? undefined : NO_PARTICIPATION_NOTICE}
      aria-describedby={canLike ? undefined : noParticipationNoticeId}
    >
      <Heart className={`size-4 transition-[transform,fill,opacity] duration-200 ${hasLiked ? 'fill-current scale-110' : 'scale-100'}`} />
      <span className='text-sm font-medium'>공감</span>
      {showCount && <span className='text-sm font-semibold tabular-nums'>{likeCount}</span>}
    </Button>
    {!canLike && (
      <span id={noParticipationNoticeId} className='sr-only'>
        {NO_PARTICIPATION_NOTICE}
      </span>
    )}
    </>
  );
}
