import { Globe, Lock, Users, type LucideIcon } from 'lucide-react';
import { PostVisibility } from '@/post/model/Post';

const ICONS: Record<PostVisibility, LucideIcon> = {
  [PostVisibility.MEMBERS]: Globe,
  [PostVisibility.BOARD]: Users,
  [PostVisibility.PRIVATE]: Lock,
};

export function PostVisibilityIcon({ visibility, className }: { visibility: PostVisibility; className?: string }) {
  const Icon = ICONS[visibility];
  return <Icon aria-hidden='true' className={className} />;
}
