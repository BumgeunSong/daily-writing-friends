import { CardHeader } from '@/shared/ui/card';
import type { WritingBadge } from '@/stats/model/WritingStats';
import type { PostAuthorData} from './PostUserProfile';
import { PostUserProfile } from './PostUserProfile';
import { NoticePinIcon } from './NoticePinIcon';

// eslint-disable-next-line @typescript-eslint/no-empty-function -- Fallback for optional click handler
const noopClickHandler = () => {};

interface PostCardHeaderProps {
  title: string;
  authorData: PostAuthorData;
  isAuthorLoading: boolean;
  isDonator: boolean;
  badges?: WritingBadge[];
  streak?: boolean[];
  isStreakLoading?: boolean;
  /** `null`이면 작성자를 눌러도 프로필로 이동하지 않는다(공지). */
  onClickProfile?: ((e: React.MouseEvent) => void) | null;
  /** 공지 카드 표시. 생략하면 일반 글 카드다. */
  notice?: { badge: string | null; isPinned: boolean };
  isMobile?: boolean;
}

export const PostCardHeader: React.FC<PostCardHeaderProps> = ({
  title,
  authorData,
  isAuthorLoading,
  isDonator,
  badges,
  streak,
  isStreakLoading,
  onClickProfile,
  notice,
  isMobile = false,
}) => {
  return (
    <CardHeader className={`pb-1 pt-3 ${isMobile ? 'px-3 md:px-4' : 'px-4'}`}>
      <div className='mb-3 flex items-center'>
        <PostUserProfile
          authorData={authorData}
          isLoading={isAuthorLoading}
          isDonator={isDonator}
          onClickProfile={onClickProfile === null ? null : onClickProfile || noopClickHandler}
          noticeBadge={notice?.badge}
          badges={badges}
          streak={streak}
          isStreakLoading={isStreakLoading}
        />
        {notice?.isPinned && <NoticePinIcon />}
      </div>
      <h2
        className={`font-semibold leading-tight text-foreground ${
          isMobile ? 'text-lg md:text-xl' : 'text-xl'
        }`}
      >
        {title}
      </h2>
    </CardHeader>
  );
};
