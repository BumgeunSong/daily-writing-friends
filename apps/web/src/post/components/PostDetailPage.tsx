import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useLayoutEffect } from 'react';
import { useNavigate, useParams } from '@/shared/navigation';

// Comments below the fold — lazy chunk lets LCP candidate paint first.
const Comments = lazy(() => import('@/comment/components/Comments'));
import { usePostDelete } from '@/post/hooks/usePostDelete';
import { useScrollToDeepLinkTarget } from '@/post/hooks/useScrollToDeepLinkTarget';
import { MAEGEUL_POODLE_AVATAR_URL, MAEGEUL_POODLE_NAME } from '@/post/utils/noticeRules';
import { checkBoardAccess } from '@/post/utils/postLoaderAccess';
import { canParticipateInPost } from '@/post/utils/postVisibility';
import { postQueryKey } from '@/post/utils/postQueryKeys';
import { fetchPost } from '@/post/utils/postUtils';
import { useAuth } from '@/shared/hooks/useAuth';
import { ReadingColumn } from '@/shared/ui/reading-column';
import { Skeleton } from '@/shared/ui/skeleton';
import { getUserDisplayName } from '@/shared/utils/userUtils';
import { usePostProfileBadges } from '@/stats/hooks/usePostProfileBadges';
import { usePostingStreak } from '@/stats/hooks/usePostingStreak';
import { useUser } from '@/user/hooks/useUser';
import type { PostAuthorData } from './PostUserProfile';
import { PostAdjacentButtons } from './PostAdjacentButtons';
import { PostBackButton } from './PostBackButton';
import { NoticeCtaButton } from './NoticeCtaButton';
import { PostContent } from './PostContent';
import { PostDetailHeader } from './PostDetailHeader';
import { PostDetailLayout } from './PostDetailLayout';
import { PostLikeButton } from './PostLikeButton';
import { MoreFromAuthor } from './MoreFromAuthor';
import { PostMetaHelmet } from './PostMetaHelmet';

export default function PostDetailPage() {
  const { postId, boardId } = useParams();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const handleDelete = usePostDelete();

  const {
    data: post,
    isLoading,
    error,
  } = useQuery(postQueryKey(boardId!, postId!), () => fetchPost(boardId!, postId!), {
    enabled: !!boardId && !!postId,
  });

  // PostCard에서 이미 캐시된 author 데이터 활용
  // 공지 글(매글푸들)은 작성자 조회와 통계 조회를 하지 않는다.
  const isNotice = !!post?.notice;
  const statsAuthorId = isNotice ? '' : post?.authorId ?? '';
  const { userData: authorUserData, isLoading: isAuthorLoading } = useUser(isNotice ? null : post?.authorId ?? null);
  const { userData: viewerData } = useUser(currentUser?.uid ?? null);
  const { data: badges } = usePostProfileBadges(statsAuthorId);
  const { data: streakData, isLoading: isStreakLoading } = usePostingStreak(statsAuthorId);

  // PostDetail은 진입 시 항상 상단부터 보여야 한다. BoardPage(긴 피드) → PostDetail(짧은 글)
  // 전환 시 브라우저가 이전 scrollY를 새 문서의 max로 클램프하므로, 그대로 두면 글의 하단
  // (또는 중간)부터 보인다. mutation phase 안에서 동기적으로 0으로 맞춰 view-transition
  // 새 스냅샷이 상단을 캡처하게 한다 — useEffect는 paint 이후라 잠깐 클램프된 위치가
  // 보였다가 점프하므로 부적합. postId 의존성은 PostAdjacentButtons로 같은 컴포넌트가
  // 재사용되는 경우(다음/이전 글) 대비.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [postId]);

  useScrollToDeepLinkTarget();

  if (isLoading) return <PostDetailSkeleton />;
  if (error || !post) return <PostDetailError boardId={boardId} />;

  const isAuthor = currentUser?.uid === post.authorId;
  // viewerData가 아직 없으면 권한이 없는 것으로 보지 않고 기존처럼 연다. 막는 일은 DB가 한다.
  const hasBoardAccess = !viewerData || (!!boardId && checkBoardAccess(viewerData, boardId) === null);
  const canParticipate = canParticipateInPost({ isAuthor, hasBoardAccess });
  // post에 이미 작성 시점의 닉네임·프로필 이미지가 내장되어 있으므로,
  // useUser가 아직 로딩 중이더라도 기본 데이터가 있으면 스켈레톤을 보이지 않는다.
  const hasEmbeddedAuthorData = !!(post.authorName || post.authorProfileImageURL) || !!post.notice;
  const authorData: PostAuthorData = {
    id: post.authorId,
    displayName: authorUserData ? getUserDisplayName(authorUserData) : (post.authorName ?? '??'),
    profileImageURL: authorUserData?.profilePhotoURL || post.authorProfileImageURL || '',
  };
  if (post.notice) {
    authorData.displayName = MAEGEUL_POODLE_NAME;
    authorData.profileImageURL = MAEGEUL_POODLE_AVATAR_URL;
  }

  return (
    <PostDetailLayout>
      <PostMetaHelmet post={post} boardId={boardId} postId={postId} />
      <PostBackButton className='mb-4' />
      <PostDetailLayout.Article>
        <PostDetailHeader
          post={post}
          authorData={authorData}
          isAuthorLoading={isAuthorLoading && !hasEmbeddedAuthorData}
          isDonator={false}
          badges={badges}
          streak={streakData?.streak}
          isStreakLoading={!isNotice && isStreakLoading}
          isAuthor={isAuthor}
          boardId={boardId}
          postId={postId}
          onDelete={handleDelete}
          navigate={navigate}
        />
        <PostContent post={post} isAuthor={isAuthor} />
        {post.notice?.cta && <NoticeCtaButton cta={post.notice.cta} />}
      </PostDetailLayout.Article>
      {boardId && postId && (
        <PostDetailLayout.Actions>
          <PostLikeButton boardId={boardId} postId={postId} authorId={post.authorId} canLike={canParticipate} />
          {hasBoardAccess && <PostAdjacentButtons boardId={boardId} postId={postId} />}
        </PostDetailLayout.Actions>
      )}
      {postId && !post.notice && (
        <PostDetailLayout.More>
          <MoreFromAuthor authorId={post.authorId} postId={postId} />
        </PostDetailLayout.More>
      )}
      {boardId && postId && (
        <PostDetailLayout.Comments>
          <Suspense fallback={null}>
            <Comments
              boardId={boardId}
              postId={postId}
              postAuthorId={post.authorId}
              postAuthorNickname={authorData.displayName ?? null}
              postVisibility={post.visibility}
              canInteract={canParticipate}
            />
          </Suspense>
        </PostDetailLayout.Comments>
      )}
    </PostDetailLayout>
  );
}

// 로딩 UI
function PostDetailSkeleton() {
  return (
    <div className='min-h-screen bg-background'>
      <ReadingColumn>
        <Skeleton className='mb-4 h-12 w-3/4' />
        <Skeleton className='mb-2 h-4 w-full' />
        <Skeleton className='mb-2 h-4 w-full' />
        <Skeleton className='h-4 w-2/3' />
      </ReadingColumn>
    </div>
  );
}

// 에러 UI
function PostDetailError({ boardId }: { boardId?: string }) {
  return (
    <div className='min-h-screen bg-background'>
      <ReadingColumn className='text-center'>
        <h1 className='mb-4 text-xl font-semibold text-foreground md:text-2xl'>
          게시물을 찾을 수 없습니다.
        </h1>
        {boardId && <PostBackButton />}
      </ReadingColumn>
    </div>
  );
}
