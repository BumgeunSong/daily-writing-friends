import { Edit, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { CommentContent } from '@/comment/components/CommentContent';
import { CommentImage } from '@/comment/components/CommentImage';
import { hasVisibleText, isImageOnly } from '@/comment/utils/commentImage';
import { MentionableInput } from '@/comment/components/MentionableInput';
import { CommentHeader } from '@/comment/components/CommentHeader';
import ReactionList from '@/comment/components/ReactionList';
import { useDeleteComment, useEditComment } from '@/comment/hooks/useCreateComment';
import { Button } from '@/shared/ui/button';
import Replies from './Replies';
import type { Comment } from '@/comment/model/Comment';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';
import type { PostVisibility } from '@/post/model/Post';
import type React from 'react';

interface CommentRowProps {
  boardId: string;
  postId: string;
  comment: Comment;
  isAuthor: boolean;
  postVisibility?: PostVisibility;
}

const CommentRow: React.FC<CommentRowProps> = ({
  boardId,
  postId,
  comment,
  isAuthor,
  postVisibility: _postVisibility,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const deleteComment = useDeleteComment(boardId, postId, comment.id);
  const editComment = useEditComment(boardId, postId, comment.id);

  const handleEditToggle = async () => {
    setIsEditing((prev) => !prev);
  };

  const handleDelete = async () => {
    if (window.confirm('댓글을 삭제하시겠습니까?')) {
      await deleteComment.mutateAsync();
    }
  };

  const handleEditSubmit = async (content: string, contentJson: ProseMirrorDoc) => {
    await editComment.mutateAsync({ content, contentJson });
    setIsEditing(false);
  };

  const EditIcon = isEditing ? X : Edit;

  return (
    <div id={`comment-${comment.id}`} className='flex flex-col space-y-3 pb-4'>
      <div className='flex items-center justify-between'>
        <CommentHeader
          userId={comment.userId}
          createdAt={comment.createdAt}
          author={comment.author}
          fallbackName={comment.userName}
          fallbackProfileImage={comment.userProfileImage}
        />
        {isAuthor && (
          <div className='flex items-center space-x-1'>
            {!isImageOnly(comment.content, comment.imagePath) && (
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
            initialContent={comment.contentJson ?? comment.content}
          />
        ) : (
          hasVisibleText(comment.content) && (
            <CommentContent
              content={comment.content}
              contentJson={comment.contentJson}
              className='prose prose-slate whitespace-pre-wrap dark:prose-invert'
            />
          )
        )}
      </div>
      {comment.imagePath && <CommentImage path={comment.imagePath} />}
      <ReactionList entity={{ type: 'comment', boardId, postId, commentId: comment.id }} />
      <div className='flex flex-col space-y-1'>
        <Replies boardId={boardId} postId={postId} commentId={comment.id} />
      </div>
    </div>
  );
};

export default CommentRow;
