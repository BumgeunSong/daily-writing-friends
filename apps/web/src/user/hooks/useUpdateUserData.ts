import * as Sentry from '@sentry/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RESERVED_NAME_MESSAGE, isMaegeulPoodleName, isReservedNameError } from '@/post/utils/noticeRules';
import { DomainFailure } from '@/shared/model/DomainFailure';
import { userQueryKey } from '@/user/utils/userQueryKeys';
import { useAuth } from '@/shared/hooks/useAuth';
import { updateUser } from '@/user/external/user.api';
import { updateAuthUserMetadata } from '@/shared/auth/supabaseAuth';
import type { User } from '../model/User';

interface UpdateUserDataParams {
  userId: string;
  nickname: string;
  // Pre-uploaded download URL from the avatar upload pipeline (resize + upload
  // happens on file select in useProfilePhoto, not here).
  profilePhotoURL?: string | null;
  bio?: string;
}

/** 사칭 방지 규칙에 걸린 이름. 요청을 보내기 전에 막고, 사용자에게 이유를 보여 준다. */
class ReservedNameError extends DomainFailure {
  constructor() {
    super(RESERVED_NAME_MESSAGE);
  }
}

/** DB 트리거가 던진 사칭 방지 오류를 같은 도메인 실패로 통일한다. */
async function updateUserOrExplainReservedName(userId: string, updates: Partial<User>) {
  try {
    await updateUser(userId, updates);
  } catch (error) {
    if (isReservedNameError(error)) throw new ReservedNameError();
    throw error;
  }
}

export function useUpdateUserData() {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ userId, nickname, profilePhotoURL, bio }: UpdateUserDataParams) => {
      if (!userId) throw new Error('사용자 정보를 찾을 수 없습니다.');
      if (isMaegeulPoodleName(nickname)) throw new ReservedNameError();
      const updates: Partial<User> = { nickname };
      if (bio !== undefined) updates.bio = bio;

      if (profilePhotoURL) {
        updates.profilePhotoURL = profilePhotoURL;
        if (currentUser && currentUser.uid === userId) {
          await updateAuthUserMetadata({ avatar_url: profilePhotoURL });
        }
      }

      await updateUserOrExplainReservedName(userId, updates);

      if (currentUser && currentUser.uid === userId) {
        await updateAuthUserMetadata({ full_name: nickname });
      }
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: userQueryKey(variables.userId) });
      toast.success('프로필이 업데이트되었습니다.', {
        position: 'bottom-center',
      });
    },
    onError: (err: unknown) => {
      if (err instanceof ReservedNameError) {
        toast.error(RESERVED_NAME_MESSAGE, { position: 'bottom-center' });
        return;
      }
      Sentry.captureException(err);
      toast.error('프로필 업데이트 중 문제가 발생했습니다.', {
        position: 'bottom-center',
      });
    },
  });

  return {
    mutate: mutation.mutate,
    mutateAsync: mutation.mutateAsync,
    isLoading: mutation.isLoading,
    error: mutation.error,
  };
}
