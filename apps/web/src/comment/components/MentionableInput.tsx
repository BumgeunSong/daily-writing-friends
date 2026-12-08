import { EditorContent } from '@tiptap/react';
import { ImagePlus, Loader2, Send } from 'lucide-react';
import { useRef } from 'react';

import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';
import { Button } from '@/shared/ui/button';

import { CommentImageAttachment } from '@/comment/components/CommentImageAttachment';
import { useCommentEditor } from '@/comment/hooks/useCommentEditor';
import { useCommentImageAttachment } from '@/comment/hooks/useCommentImageAttachment';
import { COMMENT_IMAGE_ACCEPT } from '@/comment/utils/commentImage';

interface MentionableInputProps {
  boardId: string;
  participantIds?: string[];
  placeholder?: string;
  initialContent?: string | ProseMirrorDoc;
  disabled?: boolean;
  /** Shows the image button. Off for edit mode: a posted image cannot be changed. */
  allowImage?: boolean;
  onSubmit: (content: string, contentJson: ProseMirrorDoc, imagePath?: string) => Promise<void>;
}

export function MentionableInput({
  boardId,
  participantIds,
  placeholder = '재밌게 읽었다면 댓글로 글값을 남겨볼까요?',
  initialContent = '',
  disabled = false,
  allowImage = false,
  onSubmit,
}: MentionableInputProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachment = useCommentImageAttachment();
  const { editor, submitting, handleSubmit } = useCommentEditor({
    boardId,
    participantIds,
    placeholder,
    initialContent,
    disabled,
    onSubmit,
    image: attachment.image,
    reserveToolbarSpace: allowImage,
    onImageConsumed: attachment.consume,
  });

  const imageBlocksSubmit =
    attachment.image.status === 'uploading' || attachment.image.status === 'failed';

  return (
    <div className='flex w-full items-start space-x-4'>
      <div className='flex-1 space-y-2'>
        <div className='relative'>
          <EditorContent editor={editor} />
          {allowImage && (
            <>
              <input
                ref={fileInputRef}
                type='file'
                accept={COMMENT_IMAGE_ACCEPT}
                aria-label='이미지 파일 선택'
                className='hidden'
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void attachment.select(file);
                }}
              />
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='absolute bottom-0.5 left-1 size-11 text-muted-foreground hover:text-foreground'
                aria-label='이미지 첨부'
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className='size-5' />
              </Button>
            </>
          )}
        </div>
        {allowImage && attachment.image.status !== 'none' && (
          <CommentImageAttachment image={attachment.image} onRemove={attachment.remove} />
        )}
      </div>
      <Button
        type='button'
        variant='default'
        size='icon'
        disabled={disabled || submitting || imageBlocksSubmit}
        aria-label='댓글 등록'
        onClick={() => void handleSubmit()}
      >
        {disabled || submitting ? (
          <Loader2 className='size-4 animate-spin' />
        ) : (
          <Send className='size-4' />
        )}
      </Button>
    </div>
  );
}
