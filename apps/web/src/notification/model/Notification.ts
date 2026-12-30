import type { FirebaseTimestamp } from '@/shared/model/Timestamp';

export enum NotificationType {
  COMMENT_ON_POST = 'comment_on_post',
  REPLY_ON_COMMENT = 'reply_on_comment',
  REPLY_ON_POST = 'reply_on_post',
  REACTION_ON_COMMENT = 'reaction_on_comment',
  REACTION_ON_REPLY = 'reaction_on_reply',
  LIKE_ON_POST = 'like_on_post',
  MENTION_ON_COMMENT = 'mention_on_comment',
  MENTION_ON_REPLY = 'mention_on_reply',
  POST_PROMOTED = 'post_promoted',
}

interface NotificationBase {
  id: string;
  boardId: string;
  postId: string;
  fromUserId: string;
  fromUserProfileImage?: string;
  message: string;
  timestamp: FirebaseTimestamp;
  read: boolean;
}

export interface CommentNotification extends NotificationBase {
  type: NotificationType.COMMENT_ON_POST;
  commentId: string;
}

export interface ReplyOnCommentNotification extends NotificationBase {
  type: NotificationType.REPLY_ON_COMMENT;
  commentId: string;
  replyId: string;
}

export interface ReplyOnPostNotification extends NotificationBase {
  type: NotificationType.REPLY_ON_POST;
  replyId: string;
}

export interface ReactionOnCommentNotification extends NotificationBase {
  type: NotificationType.REACTION_ON_COMMENT;
  commentId: string;
}

export interface ReactionOnReplyNotification extends NotificationBase {
  type: NotificationType.REACTION_ON_REPLY;
  commentId: string;
  replyId: string;
}

export interface LikeNotification extends NotificationBase {
  type: NotificationType.LIKE_ON_POST;
}

export interface MentionOnCommentNotification extends NotificationBase {
  type: NotificationType.MENTION_ON_COMMENT;
  commentId: string;
}

export interface MentionOnReplyNotification extends NotificationBase {
  type: NotificationType.MENTION_ON_REPLY;
  replyId: string;
}

export interface PostPromotedNotification extends NotificationBase {
  type: NotificationType.POST_PROMOTED;
}

export type Notification =
  | CommentNotification
  | ReplyOnCommentNotification
  | ReplyOnPostNotification
  | ReactionOnCommentNotification
  | ReactionOnReplyNotification
  | LikeNotification
  | MentionOnCommentNotification
  | MentionOnReplyNotification
  | PostPromotedNotification;
