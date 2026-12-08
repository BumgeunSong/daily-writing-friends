import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useState } from 'react';

import { getPublicImageUrl } from '@/shared/external/imageStorage';

const ALT = '댓글 이미지';

interface CommentImageProps {
  path: string;
}

/** Posted comment/reply image: a thumbnail that opens a full-size viewer on click. */
export function CommentImage({ path }: CommentImageProps) {
  const [open, setOpen] = useState(false);
  const url = getPublicImageUrl('comment-images', path);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <button
          type='button'
          aria-label='이미지 크게 보기'
          className="relative block aspect-[4/3] w-[min(100%,280px)] cursor-zoom-in overflow-hidden rounded-lg bg-muted after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] after:content-[''] dark:after:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img src={url} alt={ALT} loading='lazy' className='size-full object-cover' />
        </button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className='fixed inset-0 z-50 bg-black/90 data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0' />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onClick={() => setOpen(false)}
          className='fixed inset-0 z-50 flex items-center justify-center p-4 focus:outline-none'
        >
          <DialogPrimitive.Title className='sr-only'>{ALT}</DialogPrimitive.Title>
          <img src={url} alt={ALT} className='max-h-full max-w-full object-contain' />
          <DialogPrimitive.Close
            aria-label='닫기'
            className='absolute right-3 top-3 flex size-11 items-center justify-center rounded-full bg-black/60 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
          >
            <X className='size-5' />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
