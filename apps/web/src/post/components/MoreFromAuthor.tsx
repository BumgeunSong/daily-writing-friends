import type { ReactNode } from 'react';
import { useMoreFromAuthor } from '@/post/hooks/useMoreFromAuthor';
import type { MoreFromAuthorCard } from '@/post/utils/moreFromAuthor';
import { Link } from '@/shared/navigation';
import { Skeleton } from '@/shared/ui/skeleton';
import { Stack } from '@/shared/ui/stack';

const SKELETON_TILE_COUNT = 3;

interface MoreFromAuthorProps {
  authorId: string;
  postId: string;
}

/** 글 본문과 댓글 사이에서 같은 작성자의 다른 최근 글로 이어 읽게 하는 섹션. 보여줄 글이 없으면 렌더링하지 않는다. */
export function MoreFromAuthor({ authorId, postId }: MoreFromAuthorProps) {
  const { cards, isLoading } = useMoreFromAuthor(authorId, postId);

  if (isLoading) return <MoreFromAuthorSkeleton />;
  if (cards.length === 0) return null;

  return (
    <MoreFromAuthorSection>
      {cards.map((card) => (
        <MoreFromAuthorTile key={card.postId} card={card} />
      ))}
    </MoreFromAuthorSection>
  );
}

function MoreFromAuthorSection({ children }: { children: ReactNode }) {
  return (
    <Stack asChild gap='md'>
      <section aria-labelledby='more-from-author-heading'>
        <h2 id='more-from-author-heading' className='text-lg font-semibold text-foreground'>
          더보기
        </h2>
        <div className='grid grid-cols-1 gap-3 md:grid-cols-3'>{children}</div>
      </section>
    </Stack>
  );
}

function MoreFromAuthorTile({ card }: { card: MoreFromAuthorCard }) {
  const titleId = `more-from-author-title-${card.postId}`;
  const excerptId = `more-from-author-excerpt-${card.postId}`;
  return (
    <Link
      to={`/board/${card.boardId}/post/${card.postId}`}
      aria-labelledby={titleId}
      aria-describedby={card.excerpt ? excerptId : undefined}
      className='reading-hover reading-focus flex min-h-11 flex-col gap-2 rounded-lg border border-border bg-muted p-4 transition-[transform,background-color] duration-200 active:scale-[0.99]'
    >
      <span
        id={titleId}
        className='line-clamp-2 text-balance text-base font-semibold leading-snug text-foreground'
      >
        {card.title}
      </span>
      {card.excerpt && (
        <span
          id={excerptId}
          className='text-reading-sm line-clamp-2 text-pretty text-sm text-muted-foreground md:line-clamp-4'
        >
          {card.excerpt}
        </span>
      )}
    </Link>
  );
}

function MoreFromAuthorSkeleton() {
  return (
    <MoreFromAuthorSection>
      <div role='status' aria-label='더보기 불러오는 중' className='contents'>
        {Array.from({ length: SKELETON_TILE_COUNT }, (_, index) => (
          <div key={index} className='flex flex-col gap-2 rounded-lg border border-border bg-muted p-4'>
            <Skeleton className='h-5 w-4/5 bg-border' />
            <Skeleton className='h-3.5 w-full bg-border' />
            <Skeleton className='h-3.5 w-3/5 bg-border' />
          </div>
        ))}
      </div>
    </MoreFromAuthorSection>
  );
}
