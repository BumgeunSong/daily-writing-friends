'use client';

import type { PostCardPrefetchedData } from '@/post/hooks/useBatchPostCardData';
import { usePostCard } from '@/post/hooks/usePostCard';
import { usePrefetchPost } from '@/post/hooks/usePrefetchPost';
import { type Post } from '@/post/model/Post';
import { Card } from '@/shared/ui/card';
import { PostCardContent } from './PostCardContent';
import { PostCardFooter } from './PostCardFooter';
import { PostCardHeader } from './PostCardHeader';
import { PostCardThumbnail } from './PostCardThumbnail';
import type React from 'react';

interface PostCardProps {
  post: Post;
  onClick: (postId: string) => void;
  onClickProfile?: (userId: string) => void;
  prefetchedData?: PostCardPrefetchedData;
  isBatchMode?: boolean;
}

function handleKeyDown(e: React.KeyboardEvent, onClick: (e: React.KeyboardEvent | React.MouseEvent) => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    onClick(e);
  }
}

const PostCard: React.FC<PostCardProps> = ({ post, onClick, onClickProfile, prefetchedData, isBatchMode }) => {
  usePrefetchPost(post.boardId, post.id);

  const {
    authorData,
    isAuthorLoading,
    badges,
    streak,
    isStreakLoading,
    isPrivate,
    isDonator,
    contentPreview,
  } = usePostCard(post, prefetchedData, isBatchMode);

  const handleCardClick = () => {
    onClick(post.id);
  };

  const handleProfileClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onClickProfile && post.authorId) {
      onClickProfile(post.authorId);
    }
  };

  const notice = post.notice
    ? { badge: post.notice.badge, isPinned: post.notice.pinnedAt !== null }
    : undefined;
  // 공지의 작성자는 프로필이 없는 캐릭터라 프로필로 이동하지 않는다.
  const profileClickHandler = notice ? null : handleProfileClick;

  return (
    <Card
      className='reading-shadow nav-hover reading-focus cursor-pointer border-border/50 transition-[transform,border-color] duration-200 hover:border-border active:scale-[0.99]'
      onClick={handleCardClick}
      role='button'
      tabIndex={0}
      aria-label='게시글 상세로 이동'
      onKeyDown={(e) => handleKeyDown(e, handleCardClick)}
    >
      {/* Mobile layout: vertical stack */}
      <div className='block lg:hidden'>
        <PostCardHeader
          title={post.title}
          isPrivate={isPrivate}
          visibility={post.visibility}
          authorData={authorData}
          isAuthorLoading={isAuthorLoading}
          isDonator={isDonator}
          badges={badges}
          streak={streak}
          isStreakLoading={isStreakLoading}
          onClickProfile={profileClickHandler}
          notice={notice}
          isMobile={true}
        />
        <PostCardContent
          contentPreview={contentPreview}
          thumbnailImageURL={post.thumbnailImageURL}
          isPrivate={isPrivate}
          isMobile={true}
        />
      </div>

      {/* Desktop layout: side-by-side */}
      <div className='hidden lg:block'>
        <div className='flex'>
          {/* Main content area */}
          <div className='flex flex-1 flex-col'>
            <PostCardHeader
              title={post.title}
              isPrivate={isPrivate}
              visibility={post.visibility}
              authorData={authorData}
              isAuthorLoading={isAuthorLoading}
              isDonator={isDonator}
              badges={badges}
              streak={streak}
              isStreakLoading={isStreakLoading}
              onClickProfile={profileClickHandler}
              notice={notice}
              isMobile={false}
            />
            <PostCardContent
              contentPreview={contentPreview}
              thumbnailImageURL={post.thumbnailImageURL}
              isPrivate={isPrivate}
              isMobile={false}
              isDesktop={true}
            />
          </div>

          {/* Desktop thumbnail */}
          <PostCardThumbnail thumbnailImageURL={post.thumbnailImageURL} isPrivate={isPrivate} />
        </div>
      </div>

      <PostCardFooter
        countOfComments={post.countOfComments}
        countOfReplies={post.countOfReplies}
        weekDaysFromFirstDay={notice ? undefined : post.weekDaysFromFirstDay}
      />
    </Card>
  );
};

export default PostCard;
