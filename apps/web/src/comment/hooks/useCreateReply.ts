import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createReply, updateReplyToComment, deleteReplyToComment } from '@/comment/external/reply.api';
import { useAuth } from '@/shared/hooks/useAuth';
import type { ProseMirrorDoc } from '@/shared/model/ProseMirror';
import { badgeQueryKey } from '@/stats/utils/statsQueryKeys';
import { useUser } from '@/user/hooks/useUser';

interface CreateReplyInput {
  content: string;
  contentJson?: ProseMirrorDoc;
  imagePath?: string;
}

export function useCreateReply(boardId: string, postId: string, commentId: string) {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const { userData } = useUser(currentUser?.uid);

  return useMutation(
    async ({ content, contentJson, imagePath }: CreateReplyInput) => {
      if (!currentUser) throw new Error('로그인이 필요합니다.');
      return createReply(
        boardId,
        postId,
        commentId,
        content,
        currentUser.uid,
        userData?.nickname ?? currentUser.displayName ?? '',
        userData?.profilePhotoURL ?? currentUser.photoURL ?? '',
        contentJson,
        imagePath,
      );
    },
    {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['replies', boardId, postId, commentId] });
        queryClient.invalidateQueries({ queryKey: ['replyCount', boardId, postId, commentId] });
        if (currentUser) {
          queryClient.invalidateQueries({ queryKey: badgeQueryKey(currentUser.uid) });
        }
      },
    },
  );
}

interface EditReplyInput {
  content: string;
  contentJson: ProseMirrorDoc;
}

export function useEditReply(boardId: string, postId: string, commentId: string, replyId: string) {
  const queryClient = useQueryClient();
  return useMutation(
    ({ content, contentJson }: EditReplyInput) =>
      updateReplyToComment(boardId, postId, commentId, replyId, content, contentJson),
    {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['replies', boardId, postId, commentId] });
        queryClient.invalidateQueries({ queryKey: ['replyCount', boardId, postId, commentId] });
      },
    },
  );
}

export function useDeleteReply(
  boardId: string,
  postId: string,
  commentId: string,
  replyId: string,
) {
  const queryClient = useQueryClient();
  return useMutation(() => deleteReplyToComment(boardId, postId, commentId, replyId), {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['replies', boardId, postId, commentId] });
      queryClient.invalidateQueries({ queryKey: ['replyCount', boardId, postId, commentId] });
    },
  });
}
