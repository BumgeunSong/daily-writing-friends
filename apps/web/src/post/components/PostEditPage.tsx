import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import type React from 'react';
import { useState, Suspense } from 'react';
import { useNavigate, useRequiredParams } from '@/shared/navigation';
import { MORE_FROM_AUTHOR_QUERY_ROOT, postQueryKey } from '@/post/utils/postQueryKeys';
import { fetchPost, updatePost } from '@/post/utils/postUtils';
import type { PostVisibility, ProseMirrorDoc } from '@/post/model/Post';
import { DEFAULT_POST_VISIBILITY } from '@/post/utils/postVisibility';
import { PostVisibilityControl } from './PostVisibilityControl';
import { ErrorBoundary } from '@/shared/components/ErrorBoundary';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { formatDate } from '@/shared/utils/dateUtils';
import { PostEditor } from './PostEditor';
import { PostEditorHeader } from './PostEditorHeader';
import { PostTitleEditor } from './PostTitleEditor';

export default function PostEditPage() {
  const params = useRequiredParams('boardId', 'postId');

  if (!params) {
    return <ErrorState error={new Error('게시판 또는 게시물 ID가 없습니다.')} />;
  }

  const { boardId, postId } = params;

  return (
    <ErrorBoundary fallback={(error) => <ErrorState error={error} />}>
      <Suspense fallback={<LoadingState />}>
        <PostEditForm boardId={boardId} postId={postId} />
      </Suspense>
    </ErrorBoundary>
  );
}

function LoadingState() {
  return (
    <div className='mx-auto max-w-4xl px-6 py-8'>
      <Skeleton className='mb-4 h-12 w-3/4' />
      <Skeleton className='mb-2 h-4 w-full' />
      <Skeleton className='mb-2 h-4 w-full' />
      <Skeleton className='h-4 w-2/3' />
    </div>
  );
}

function ErrorState({ error }: { error: Error }) {
  return (
    <div className='mx-auto max-w-4xl px-6 py-8 text-center'>
      <h1 className='mb-4 text-xl font-semibold md:text-2xl'>게시물을 찾을 수 없습니다.</h1>
      <p className='mb-4 text-destructive'>{error.message}</p>
    </div>
  );
}

function PostEditForm({ boardId, postId }: { boardId: string; postId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: post } = useQuery(postQueryKey(boardId, postId), () => fetchPost(boardId, postId), {
    suspense: true,
    useErrorBoundary: true,
    refetchOnWindowFocus: false,
  });

  const [editState, setEditState] = useState({
    title: post?.title || '',
    content: post?.content || '',
    visibility: post?.visibility ?? DEFAULT_POST_VISIBILITY,
  });
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [contentJson, setContentJson] = useState<ProseMirrorDoc | undefined>();

  const setTitle = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setEditState((prev) => ({ ...prev, title: e.target.value }));
  };

  const setContent = (content: string) => {
    setEditState((prev) => ({ ...prev, content }));
  };

  const setVisibility = (visibility: PostVisibility) => {
    setEditState((prev) => ({ ...prev, visibility }));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!editState.title.trim() || !editState.content.trim()) return;

    try {
      await updatePost({ postId, title: editState.title, content: editState.content, contentJson, visibility: editState.visibility });
      navigate(`/board/${boardId}/post/${postId}`);
      // Invalidate after navigation to avoid unnecessary refetching on edit page
      queryClient.invalidateQueries(postQueryKey(boardId, postId));
      queryClient.invalidateQueries(MORE_FROM_AUTHOR_QUERY_ROOT);
    } catch (error) {
      console.error('Error updating post:', error);
      toast.error('게시물 수정에 실패했습니다.', { position: 'bottom-center' });
    }
  };

  return (
    <div>
      <PostEditorHeader
        rightActions={
          <>
            <PostVisibilityControl
              value={editState.visibility}
              onChange={setVisibility}
              defaultValue={DEFAULT_POST_VISIBILITY}
            />
            <Button
              variant='default'
              type='button'
              onClick={() => handleSubmit()}
              disabled={isImageUploading || !editState.title.trim() || !editState.content.trim()}
            >
              <Save className='mr-2 size-4' /> 수정 완료
            </Button>
          </>
        }
      />

      <div className='mx-auto max-w-4xl px-6 py-4'>
        <form id='post-edit-form' onSubmit={handleSubmit} className='space-y-6'>
          <input type='hidden' value={post?.boardId} />
          <input type='hidden' value={post?.authorId} />
          <input type='hidden' value={post?.authorName} />
          <input type='hidden' value={editState.title} />
          <input type='hidden' value={editState.content} />

          <PostTitleEditor value={editState.title} onChange={setTitle} />
          <PostEditor
            value={editState.content}
            onChange={setContent}
            placeholder='내용을 수정하세요...'
            onUploadingChange={setIsImageUploading}
            onContentJsonChange={setContentJson}
          />

          <div className='flex items-center justify-center pt-4 text-sm text-muted-foreground'>
            <p>
              작성자: {post?.authorName || '?'} | 작성일:{' '}
              {post?.createdAt ? formatDate(post.createdAt.toDate()) : '?'}
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
