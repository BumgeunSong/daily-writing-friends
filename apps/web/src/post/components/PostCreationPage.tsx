import { useState, useEffect, useRef } from 'react';
import { Form, useNavigation, useActionData, useSubmit } from 'react-router-dom';
import { useParams, useSearchParams } from '@/shared/navigation';
import { DraftsDrawer } from '@/draft/components/DraftsDrawer';
import { DraftStatusIndicator } from '@/draft/components/DraftStatusIndicator';
import { useDraftAutosave } from '@/draft/hooks/useDraftAutosave';
import { useDraftLoader } from '@/draft/hooks/useDraftLoader';
import { usePostEditor } from '@/post/hooks/usePostEditor';
import { useAuth } from '@/shared/hooks/useAuth';
import { getUserDisplayName } from '@/shared/utils/userUtils';
import { useUser } from '@/user/hooks/useUser';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import type { PostVisibility, ProseMirrorDoc } from '@/post/model/Post';
import { DEFAULT_POST_VISIBILITY } from '@/post/utils/postVisibility';
import { PostVisibilityControl } from './PostVisibilityControl';
import { PostEditor, type PostEditorHandle } from './PostEditor';
import { PostEditorHeader } from './PostEditorHeader';
import { PostTitleEditor } from './PostTitleEditor';

interface ActionData {
  error?: string;
  success?: boolean;
}

const PUBLISH_DRAFT_FLUSH_TIMEOUT_MS = 2000;

export default function PostCreationPage() {
  const { currentUser } = useAuth();
  const { userData } = useUser(currentUser?.uid);
  const { boardId } = useParams();
  const [searchParams] = useSearchParams();
  const navigation = useNavigation();
  const actionData = useActionData() as ActionData;

  const draftId = searchParams.get('draftId');
  const initialTitle = searchParams.get('title') || '';
  const initialContent = searchParams.get('content') || '';

  const { draft, draftId: loadedDraftId } = useDraftLoader({
    userId: currentUser?.uid,
    boardId,
    draftId,
  });

  const { title, setTitle, content, setContent } = usePostEditor({
    initialDraft: draft,
    initialTitle,
    initialContent,
  });

  const [visibility, setVisibility] = useState<PostVisibility>(DEFAULT_POST_VISIBILITY);
  // 임시 저장 글을 불러오면 그때 골랐던 공개 범위로 돌아온다. 기본값으로 풀리면 "나만"으로 쓰던 글이
  // 확인 없이 넓게 공개될 수 있다.
  useEffect(() => {
    if (draft?.visibility) setVisibility(draft.visibility);
  }, [draft]);

  const [showErrorDialog, setShowErrorDialog] = useState(false);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [isFlushingDraft, setIsFlushingDraft] = useState(false);
  const [contentJson, setContentJson] = useState<ProseMirrorDoc | undefined>();
  const editorRef = useRef<PostEditorHandle>(null);
  const submit = useSubmit();
  const isSubmitting = navigation.state === 'submitting' || isFlushingDraft;

  useEffect(() => {
    if (actionData?.error) {
      setShowErrorDialog(true);
    }
  }, [actionData?.error]);

  const {
    draftId: autoSavedDraftId,
    manualSave,
    isSaving,
    savingError,
    lastSavedAt,
  } = useDraftAutosave({
    boardId: boardId || '',
    userId: currentUser?.uid,
    title,
    content,
    visibility,
    initialDraftId: loadedDraftId || undefined,
    intervalMs: 10000,
    enabled: navigation.state === 'idle' && !isFlushingDraft,
  });

  const draftIdToSubmit = autoSavedDraftId || loadedDraftId || '';

  const flushDraftThenSubmit = async (formData: FormData) => {
    const hasDraftToFlush = Boolean(draftIdToSubmit) || isSaving;
    if (hasDraftToFlush) {
      const savedDraftId = await Promise.race([
        manualSave().catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), PUBLISH_DRAFT_FLUSH_TIMEOUT_MS)),
      ]);
      if (savedDraftId) {
        formData.set('draftId', savedDraftId);
      }
    }
    submit(formData, { method: 'post' });
  };

  const handlePublishSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const formData = new FormData(event.currentTarget);
    const latestContent = editorRef.current?.getCurrentContent();
    if (latestContent) {
      formData.set('content', latestContent.html);
      formData.set('contentJson', JSON.stringify(latestContent.json));
    }
    setIsFlushingDraft(true);
    void flushDraftThenSubmit(formData).finally(() => setIsFlushingDraft(false));
  };

  return (
    <div>
      <PostEditorHeader
        rightActions={
          <>
            <DraftsDrawer userId={currentUser?.uid} boardId={boardId}>
              <Button variant='outline' disabled={isImageUploading}>
                임시 저장 글
              </Button>
            </DraftsDrawer>
            <PostVisibilityControl
              value={visibility}
              onChange={setVisibility}
              defaultValue={DEFAULT_POST_VISIBILITY}
              disabled={isSubmitting}
            />
            <Button
              variant='default'
              type='submit'
              form='post-creation-form'
              disabled={isSubmitting || isImageUploading || !userData || !title.trim() || !content.trim()}
            >
              {isSubmitting ? '저장 중...' : '글 저장'}
            </Button>
          </>
        }
      />

      <div className='mx-auto max-w-2xl px-6 py-4'>
        <Form id='post-creation-form' method='post' onSubmit={handlePublishSubmit}>
          <input type='hidden' name='boardId' value={boardId} />
          <input type='hidden' name='authorId' value={currentUser?.uid} />
          <input
            type='hidden'
            name='authorName'
            value={getUserDisplayName(userData)}
          />
          <input type='hidden' name='title' value={title} />
          <input type='hidden' name='content' value={content} />
          <input type='hidden' name='draftId' value={draftIdToSubmit} />
          <input type='hidden' name='visibility' value={visibility} />
          {contentJson && (
            <input type='hidden' name='contentJson' value={JSON.stringify(contentJson)} />
          )}

          <PostTitleEditor value={title} onChange={(e) => setTitle(e.target.value)} />
          <DraftStatusIndicator
            isSaving={isSaving}
            savingError={savingError}
            lastSavedAt={lastSavedAt}
          />
          <PostEditor
            ref={editorRef}
            value={content}
            onChange={setContent}
            onContentJsonChange={setContentJson}
            onUploadingChange={setIsImageUploading}
          />
        </Form>
      </div>

      <AlertDialog open={showErrorDialog} onOpenChange={setShowErrorDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>오류 발생</AlertDialogTitle>
            <AlertDialogDescription>
              {actionData?.error || '알 수 없는 오류가 발생했습니다.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setShowErrorDialog(false)}>확인</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
