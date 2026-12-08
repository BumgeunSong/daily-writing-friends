import { Edit, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { CommentContent } from '@/comment/components/CommentContent';
import { CommentImage } from '@/comment/components/CommentImage';
import { hasVisibleText, isImageOnly } from '@/comment/utils/commentImage';
import { CommentHeader } from '@/comment/components/CommentHeader';
import { MentionableInput } from '@/comment/components/MentionableInput';
import ReactionList from '@/comment/components/ReactionList';
import { useDeleteReply, useEditReply } from '@/comment/hooks/useCreateReply';
import { REPLY_PLACEHOLDER, type Reply } from '@/comment/model/Reply';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';
import { Button } from '@/shared/ui/button';
import type React from 'react';

interface ReplyRowProps {
  reply: Reply;
  boardId: string;
  commentId: string;
  postId: string;
  isAuthor: boolean;
}

const ReplyRow: React.FC<ReplyRowProps> = ({ boardId, reply, commentId, postId, isAuthor }) => {
  const [isEditing, setIsEditing] = useState(false);
  const deleteReply = useDeleteReply(boardId, postId, commentId, reply.id);
  const editReply = useEditReply(boardId, postId, commentId, reply.id);

  const handleEditToggle = () => {
    setIsEditing((prev) => !prev);
  };

  const handleDelete = async () => {
    if (window.confirm('답글을 삭제하시겠습니까?')) {
      await deleteReply.mutateAsync();
    }
  };

  const handleEditSubmit = async (content: string, contentJson: ProseMirrorDoc) => {
    await editReply.mutateAsync({ content, contentJson });
    setIsEditing(false);
  };

  const EditIcon = isEditing ? X : Edit;

  return (
    <div id={`reply-${reply.id}`} className='group flex flex-col space-y-3 pb-4'>
      <div className='flex items-center justify-between'>
        <CommentHeader
          userId={reply.userId}
          createdAt={reply.createdAt}
          author={reply.author}
          fallbackName={reply.userName}
          fallbackProfileImage={reply.userProfileImage}
        />
        {isAuthor && (
          <div className='flex items-center space-x-1'>
            {!isImageOnly(reply.content, reply.imagePath) && (
              <Button variant='ghost' size='icon' onClick={handleEditToggle} className='size-9'>
                <EditIcon className='size-4' />
              </Button>
            )}
            <Button variant='destructive' size='icon' onClick={handleDelete} className='size-9'>
              <Trash2 className='size-4' />
            </Button>
          </div>
        )}
      </div>
      <div className='text-base'>
        {isEditing ? (
          <MentionableInput
            boardId={boardId}
            onSubmit={handleEditSubmit}
            initialContent={reply.contentJson ?? reply.content}
            placeholder={REPLY_PLACEHOLDER}
          />
        ) : (
          hasVisibleText(reply.content) && (
            <CommentContent
              content={reply.content}
              contentJson={reply.contentJson}
              className='prose prose-slate whitespace-pre-wrap dark:prose-invert'
            />
          )
        )}
      </div>
      {reply.imagePath && <CommentImage path={reply.imagePath} />}

      <ReactionList entity={{ type: 'reply', boardId, postId, commentId, replyId: reply.id }} />
    </div>
  );
};

export default ReplyRow;
