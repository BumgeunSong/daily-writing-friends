import type { ActionFunctionArgs} from 'react-router-dom';
import { redirect } from 'react-router-dom';
import { deleteDraft } from '@/draft/utils/draftUtils';
import {
  invalidateDraftCaches,
  invalidatePostCaches,
  optimisticallyUpdatePostingStreak,
} from '@/post/utils/postCacheUtils';
import type { PostVisibility } from '@/post/model/Post';
import { createPost } from '@/post/utils/postUtils';
import { DEFAULT_POST_VISIBILITY, isPostVisibility } from '@/post/utils/postVisibility';
import { parseContentJson } from '@/shared/external/proseMirrorContentJson';
import { parseJsonUnknown } from '@/shared/lib/parseJson';

export interface ValidatedCreatePostInput {
  title: string;
  content: string;
  authorId: string;
  authorName: string;
  boardId: string;
  visibility: PostVisibility;
}

export type CreatePostValidation =
  | { valid: true; input: ValidatedCreatePostInput }
  | { valid: false; error: string };

/**
 * Pure validation: read required string fields out of FormData and verify they
 * are non-blank. boardId comes from route params, not FormData, so it is
 * passed separately. Error messages mirror the user-facing copy.
 */
export function validateCreatePostFormData(
  formData: FormData,
  boardId: string | undefined,
): CreatePostValidation {
  const title = ((formData.get('title') as string | null) ?? '').trim();
  const content = ((formData.get('content') as string | null) ?? '').trim();
  const authorId = (formData.get('authorId') as string | null) ?? '';
  const authorName = (formData.get('authorName') as string | null) ?? '';
  const rawVisibility = formData.get('visibility');

  if (!title) return { valid: false, error: '제목을 입력해주세요.' };
  if (!content) return { valid: false, error: '내용을 입력해주세요.' };
  if (!boardId) return { valid: false, error: '게시판 ID가 누락되었습니다.' };
  if (!authorId) return { valid: false, error: '사용자 인증이 필요합니다.' };
  if (!authorName) return { valid: false, error: '사용자 이름이 누락되었습니다.' };

  // 폼에 공개 범위가 없으면 기본값이다. 있는데 모르는 값이면 넓게 공개하지 않도록 거부한다.
  if (rawVisibility !== null && !isPostVisibility(rawVisibility)) {
    return { valid: false, error: '공개 범위가 올바르지 않습니다.' };
  }
  const visibility = rawVisibility ?? DEFAULT_POST_VISIBILITY;

  return { valid: true, input: { title, content, authorId, authorName, boardId, visibility } };
}

/**
 * Pure error-string mapping: turns a thrown error from createPost into the
 * Korean message shown to the user. Falls back to a generic message when the
 * error is unrecognized or not an Error instance.
 */
export function mapCreatePostErrorMessage(error: unknown): string {
  const fallback = '게시물 작성 중 오류가 발생했습니다. 다시 시도해주세요.';
  if (!(error instanceof Error)) return fallback;
  if (error.message.includes('permission-denied')) return '권한이 없습니다. 다시 로그인해주세요.';
  if (error.message.includes('network')) return '네트워크 연결을 확인해주세요.';
  if (error.message.includes('quota-exceeded')) return '저장 공간이 부족합니다.';
  return fallback;
}

export async function createPostAction({ request, params }: ActionFunctionArgs) {
  const { boardId } = params;
  const formData = await request.formData();

  const validation = validateCreatePostFormData(formData, boardId);
  if (!validation.valid) {
    return { error: validation.error };
  }
  const { title, content, authorId, authorName, boardId: validBoardId, visibility } = validation.input;

  const draftId = formData.get('draftId') as string | null;
  const contentJsonStr = formData.get('contentJson') as string | null;
  const contentJson = parseContentJson(parseJsonUnknown(contentJsonStr));

  try {
    await createPost({ boardId: validBoardId, title, content, authorId, authorName, visibility, contentJson });

    if (draftId) {
      try {
        await deleteDraft(authorId, draftId);
        invalidateDraftCaches(authorId, draftId, validBoardId);
      } catch (deleteError) {
        // 게시물은 이미 생성됨 — 삭제 실패로 액션을 실패시키면 사용자가 재시도해
        // 중복 게시물이 생기므로, 고아 draft를 남기는 쪽이 덜 나쁘다.
        console.error('임시 저장 글 삭제 실패 (게시물은 생성됨):', deleteError);
      }
    }

    invalidatePostCaches(validBoardId, authorId);
    optimisticallyUpdatePostingStreak(authorId);

    return redirect(`/create/${validBoardId}/completion?contentLength=${content.length}`);
  } catch (error) {
    console.error('게시물 작성 중 오류가 발생했습니다:', error);
    return { error: mapCreatePostErrorMessage(error) };
  }
}
