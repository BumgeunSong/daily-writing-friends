import { useAuth } from '@/shared/hooks/useAuth';
import { OpenchatJoinScreen } from '@/user/components/OpenchatJoinScreen';
import { useKakaoOpenchat } from '@/user/hooks/useKakaoOpenchat';

export default function OpenchatPage() {
  const { currentUser } = useAuth();
  const { data: openchat, isLoading } = useKakaoOpenchat(Boolean(currentUser));

  if (isLoading) return <div className="min-h-screen bg-background" />;

  return (
    <OpenchatJoinScreen
      heading="카카오톡 오픈채팅"
      openchat={openchat}
      emptyNote="준비 중이에요. 열리면 여기서 알려드릴게요."
    />
  );
}
