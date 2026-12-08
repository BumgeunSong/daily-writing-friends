import { AlertCircle, Loader2, X } from 'lucide-react';

import type { CommentImageState } from '@/comment/utils/commentImage';
import { cn } from '@/shared/utils/cn';

interface CommentImageAttachmentProps {
  image: Exclude<CommentImageState, { status: 'none' }>;
  onRemove: () => void;
}

/**
 * Pending-image thumbnail in the composer. Upload state is shown only as an
 * overlay on the thumbnail (spinner / alert icon), never as text.
 */
export function CommentImageAttachment({ image, onRemove }: CommentImageAttachmentProps) {
  const showsOverlay = image.status !== 'uploaded';
  return (
    <div
      data-testid='comment-image-attachment'
      data-status={image.status}
      className='relative size-[72px] shrink-0 overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]'
    >
      <img
        src={image.previewUrl}
        alt='댓글 이미지'
        className={cn('size-full object-cover', showsOverlay && 'saturate-50')}
      />
      {showsOverlay && (
        <div
          className={cn(
            'absolute inset-0 flex items-center justify-center text-white',
            image.status === 'uploading' ? 'bg-black/45' : 'bg-destructive/50',
          )}
        >
          {image.status === 'uploading' ? (
            <Loader2 aria-label='업로드 중' className='size-6 animate-spin' />
          ) : (
            <AlertCircle aria-label='업로드 실패' className='size-6 drop-shadow' />
          )}
        </div>
      )}
      <button
        type='button'
        aria-label='이미지 제거'
        onClick={onRemove}
        className="absolute right-0.5 top-0.5 flex size-6 items-center justify-center rounded-full bg-black/60 text-white before:absolute before:-inset-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className='size-3' />
      </button>
    </div>
  );
}
