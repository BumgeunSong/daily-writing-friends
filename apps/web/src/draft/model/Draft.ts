import type { PostVisibility } from '@/post/model/Post';
import type { FirebaseTimestamp } from '@/shared/model/Timestamp';

export interface Draft {
    id: string;
    boardId: string;
    title: string;
    content: string;
    savedAt: FirebaseTimestamp;
    /** 글을 쓰며 고른 공개 범위. 고른 적이 없으면 null이고, 불러올 때 기본값이 된다. */
    visibility?: PostVisibility | null;
}
