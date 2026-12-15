import { useState } from 'react';
import type { PostVisibility } from '@/post/model/Post';
import { POST_VISIBILITY_COPY } from '@/post/utils/postVisibility';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/ui/tooltip';
import { PostVisibilityIcon } from './PostVisibilityIcon';

/**
 * 글 상세 메타 줄의 공개 범위 아이콘. 14px 회색이고, 누르는 영역은 36px로 넓혔다.
 * 데스크톱은 hover나 focus, 모바일은 탭하면 한 줄 설명이 나온다.
 */
export function PostVisibilityBadge({ visibility }: { visibility: PostVisibility }) {
  const [open, setOpen] = useState(false);
  const { label, readerDescription } = POST_VISIBILITY_COPY[visibility];

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <button
            type='button'
            aria-label={`공개 범위: ${label}. ${readerDescription}`}
            onClick={() => setOpen((prev) => !prev)}
            className='-mx-2.5 inline-flex size-9 items-center justify-center rounded-md text-muted-foreground/80 reading-focus'
          >
            <PostVisibilityIcon visibility={visibility} className='size-3.5' />
          </button>
        </TooltipTrigger>
        <TooltipContent side='bottom' align='start'>
          {readerDescription}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
