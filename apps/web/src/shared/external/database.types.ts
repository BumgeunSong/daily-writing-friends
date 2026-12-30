export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      app_config: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      board_waiting_users: {
        Row: {
          board_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          board_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          board_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_waiting_users_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_waiting_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      boards: {
        Row: {
          cohort: number | null
          created_at: string
          description: string | null
          first_day: string | null
          id: string
          last_day: string | null
          title: string
          updated_at: string
        }
        Insert: {
          cohort?: number | null
          created_at?: string
          description?: string | null
          first_day?: string | null
          id: string
          last_day?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          cohort?: number | null
          created_at?: string
          description?: string | null
          first_day?: string | null
          id?: string
          last_day?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      comments: {
        Row: {
          content: string
          content_json: Json | null
          count_of_replies: number
          created_at: string
          id: string
          image_path: string | null
          post_id: string
          updated_at: string
          user_id: string
          user_name: string
          user_profile_image: string | null
        }
        Insert: {
          content: string
          content_json?: Json | null
          count_of_replies?: number
          created_at?: string
          id: string
          image_path?: string | null
          post_id: string
          updated_at?: string
          user_id: string
          user_name?: string
          user_profile_image?: string | null
        }
        Update: {
          content?: string
          content_json?: Json | null
          count_of_replies?: number
          created_at?: string
          id?: string
          image_path?: string | null
          post_id?: string
          updated_at?: string
          user_id?: string
          user_name?: string
          user_profile_image?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      donations: {
        Row: {
          amount_krw: number
          created_at: string
          donated_at: string
          fairy_email: string
          fairy_message: string | null
          fairy_name: string | null
          id: string
          match_method: string | null
          payment_id: string
          raw_payload: Json
          source: string
          user_id: string | null
        }
        Insert: {
          amount_krw: number
          created_at?: string
          donated_at: string
          fairy_email: string
          fairy_message?: string | null
          fairy_name?: string | null
          id?: string
          match_method?: string | null
          payment_id: string
          raw_payload: Json
          source: string
          user_id?: string | null
        }
        Update: {
          amount_krw?: number
          created_at?: string
          donated_at?: string
          fairy_email?: string
          fairy_message?: string | null
          fairy_name?: string | null
          id?: string
          match_method?: string | null
          payment_id?: string
          raw_payload?: Json
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "donations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      drafts: {
        Row: {
          board_id: string
          content: string
          content_json: Json | null
          id: string
          saved_at: string
          title: string
          user_id: string
          visibility: string | null
        }
        Insert: {
          board_id: string
          content?: string
          content_json?: Json | null
          id: string
          saved_at?: string
          title?: string
          user_id: string
          visibility?: string | null
        }
        Update: {
          board_id?: string
          content?: string
          content_json?: Json | null
          id?: string
          saved_at?: string
          title?: string
          user_id?: string
          visibility?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "drafts_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      failed_notifications: {
        Row: {
          created_at: string | null
          error_message: string | null
          id: number
          payload: Json
          retry_count: number | null
        }
        Insert: {
          created_at?: string | null
          error_message?: string | null
          id?: number
          payload: Json
          retry_count?: number | null
        }
        Update: {
          created_at?: string | null
          error_message?: string | null
          id?: number
          payload?: Json
          retry_count?: number | null
        }
        Relationships: []
      }
      just_three_questions: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          question: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          question: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          question?: string
          updated_at?: string
        }
        Relationships: []
      }
      kakao_openchat: {
        Row: {
          id: boolean
          join_code: string | null
          link: string | null
          updated_at: string
        }
        Insert: {
          id?: boolean
          join_code?: string | null
          link?: string | null
          updated_at?: string
        }
        Update: {
          id?: boolean
          join_code?: string | null
          link?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      likes: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
          user_name: string
          user_profile_image: string | null
        }
        Insert: {
          created_at?: string
          id: string
          post_id: string
          user_id: string
          user_name?: string
          user_profile_image?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
          user_name?: string
          user_profile_image?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      migration_diffs: {
        Row: {
          board_id: string | null
          created_at: string
          feed_type: string
          firestore_ids: string[] | null
          id: number
          missing_in_firestore: string[] | null
          missing_in_postgres: string[] | null
          order_mismatch: boolean | null
          postgres_ids: string[] | null
        }
        Insert: {
          board_id?: string | null
          created_at?: string
          feed_type: string
          firestore_ids?: string[] | null
          id?: number
          missing_in_firestore?: string[] | null
          missing_in_postgres?: string[] | null
          order_mismatch?: boolean | null
          postgres_ids?: string[] | null
        }
        Update: {
          board_id?: string | null
          created_at?: string
          feed_type?: string
          firestore_ids?: string[] | null
          id?: number
          missing_in_firestore?: string[] | null
          missing_in_postgres?: string[] | null
          order_mismatch?: boolean | null
          postgres_ids?: string[] | null
        }
        Relationships: []
      }
      newsletter_campaigns: {
        Row: {
          campaign_key: string
          canceled_at: string | null
          created_at: string
          created_by: string
          html: string
          id: string
          kind: string
          subject: string
          text_body: string
        }
        Insert: {
          campaign_key: string
          canceled_at?: string | null
          created_at?: string
          created_by: string
          html: string
          id?: string
          kind: string
          subject: string
          text_body: string
        }
        Update: {
          campaign_key?: string
          canceled_at?: string | null
          created_at?: string
          created_by?: string
          html?: string
          id?: string
          kind?: string
          subject?: string
          text_body?: string
        }
        Relationships: []
      }
      newsletter_deliveries: {
        Row: {
          attempts: number
          campaign_id: string
          claimed_at: string | null
          created_at: string
          email: string
          error: string | null
          next_attempt_at: string
          priority: string | null
          sent_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          attempts?: number
          campaign_id: string
          claimed_at?: string | null
          created_at?: string
          email: string
          error?: string | null
          next_attempt_at?: string
          priority?: string | null
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempts?: number
          campaign_id?: string
          claimed_at?: string | null
          created_at?: string
          email?: string
          error?: string | null
          next_attempt_at?: string
          priority?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_deliveries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "newsletter_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_deliveries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_email_change_sends: {
        Row: {
          created_at: string
          email: string
          id: number
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: never
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: never
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_email_change_sends_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_email_changes: {
        Row: {
          created_at: string
          id: string
          new_email: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          new_email: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          new_email?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_email_changes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscription_events: {
        Row: {
          action: string
          created_at: string
          email: string
          id: number
          source: string
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          email: string
          id?: never
          source: string
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          email?: string
          id?: never
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_subscription_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscriptions: {
        Row: {
          blocked_at: string | null
          blocked_reason: string | null
          consent_source: string | null
          consented_at: string | null
          created_at: string
          email: string
          status: string
          unsubscribe_source: string | null
          unsubscribed_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          blocked_at?: string | null
          blocked_reason?: string | null
          consent_source?: string | null
          consented_at?: string | null
          created_at?: string
          email: string
          status: string
          unsubscribe_source?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          blocked_at?: string | null
          blocked_reason?: string | null
          consent_source?: string | null
          consented_at?: string | null
          created_at?: string
          email?: string
          status?: string
          unsubscribe_source?: string | null
          unsubscribed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_webhook_events: {
        Row: {
          blocked_count: number
          created_at: string
          event_type: string
          svix_id: string
        }
        Insert: {
          blocked_count?: number
          created_at?: string
          event_type: string
          svix_id: string
        }
        Update: {
          blocked_count?: number
          created_at?: string
          event_type?: string
          svix_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_id: string
          actor_profile_image: string | null
          board_id: string
          comment_id: string | null
          created_at: string
          id: string
          like_id: string | null
          message: string
          post_id: string
          reaction_id: string | null
          read: boolean
          recipient_id: string
          reply_id: string | null
          type: string
        }
        Insert: {
          actor_id: string
          actor_profile_image?: string | null
          board_id: string
          comment_id?: string | null
          created_at?: string
          id?: string
          like_id?: string | null
          message: string
          post_id: string
          reaction_id?: string | null
          read?: boolean
          recipient_id: string
          reply_id?: string | null
          type: string
        }
        Update: {
          actor_id?: string
          actor_profile_image?: string | null
          board_id?: string
          comment_id?: string | null
          created_at?: string
          id?: string
          like_id?: string | null
          message?: string
          post_id?: string
          reaction_id?: string | null
          read?: boolean
          recipient_id?: string
          reply_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "replies"
            referencedColumns: ["id"]
          },
        ]
      }
      personalized_questions: {
        Row: {
          answered_at: string | null
          created_at: string
          id: string
          question: string
          source_post_id: string
          user_id: string
        }
        Insert: {
          answered_at?: string | null
          created_at?: string
          id?: string
          question: string
          source_post_id: string
          user_id: string
        }
        Update: {
          answered_at?: string | null
          created_at?: string
          id?: string
          question?: string
          source_post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personalized_questions_source_post_id_fkey"
            columns: ["source_post_id"]
            isOneToOne: true
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personalized_questions_source_post_id_fkey"
            columns: ["source_post_id"]
            isOneToOne: true
            referencedRelation: "posts_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personalized_questions_source_post_id_fkey"
            columns: ["source_post_id"]
            isOneToOne: true
            referencedRelation: "posts_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personalized_questions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          author_id: string
          author_name: string
          board_id: string
          content: string
          content_json: Json | null
          content_length: number | null
          content_preview: string | null
          count_of_comments: number
          count_of_likes: number
          count_of_replies: number
          created_at: string
          engagement_score: number
          id: string
          notice_badge: string | null
          notice_cta_label: string | null
          notice_cta_url: string | null
          notice_pinned_at: string | null
          promoted_at: string | null
          thumbnail_image_url: string | null
          title: string
          updated_at: string
          visibility: string | null
          week_days_from_first_day: number | null
        }
        Insert: {
          author_id: string
          author_name: string
          board_id: string
          content?: string
          content_json?: Json | null
          content_length?: number | null
          content_preview?: string | null
          count_of_comments?: number
          count_of_likes?: number
          count_of_replies?: number
          created_at?: string
          engagement_score?: number
          id: string
          notice_badge?: string | null
          notice_cta_label?: string | null
          notice_cta_url?: string | null
          notice_pinned_at?: string | null
          promoted_at?: string | null
          thumbnail_image_url?: string | null
          title: string
          updated_at?: string
          visibility?: string | null
          week_days_from_first_day?: number | null
        }
        Update: {
          author_id?: string
          author_name?: string
          board_id?: string
          content?: string
          content_json?: Json | null
          content_length?: number | null
          content_preview?: string | null
          count_of_comments?: number
          count_of_likes?: number
          count_of_replies?: number
          created_at?: string
          engagement_score?: number
          id?: string
          notice_badge?: string | null
          notice_cta_label?: string | null
          notice_cta_url?: string | null
          notice_pinned_at?: string | null
          promoted_at?: string | null
          thumbnail_image_url?: string | null
          title?: string
          updated_at?: string
          visibility?: string | null
          week_days_from_first_day?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      reactions: {
        Row: {
          comment_id: string | null
          created_at: string
          id: string
          reaction_type: string
          reply_id: string | null
          user_id: string
          user_name: string
          user_profile_image: string | null
        }
        Insert: {
          comment_id?: string | null
          created_at?: string
          id: string
          reaction_type: string
          reply_id?: string | null
          user_id: string
          user_name?: string
          user_profile_image?: string | null
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          id?: string
          reaction_type?: string
          reply_id?: string | null
          user_id?: string
          user_name?: string
          user_profile_image?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reactions_reply_id_fkey"
            columns: ["reply_id"]
            isOneToOne: false
            referencedRelation: "replies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      replies: {
        Row: {
          comment_id: string
          content: string
          content_json: Json | null
          created_at: string
          id: string
          image_path: string | null
          post_id: string
          updated_at: string
          user_id: string
          user_name: string
          user_profile_image: string | null
        }
        Insert: {
          comment_id: string
          content: string
          content_json?: Json | null
          created_at?: string
          id: string
          image_path?: string | null
          post_id: string
          updated_at?: string
          user_id: string
          user_name?: string
          user_profile_image?: string | null
        }
        Update: {
          comment_id?: string
          content?: string
          content_json?: Json | null
          created_at?: string
          id?: string
          image_path?: string | null
          post_id?: string
          updated_at?: string
          user_id?: string
          user_name?: string
          user_profile_image?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "replies_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replies_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replies_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replies_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replies_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          board_id: string
          created_at: string
          id: string
          keep_text: string | null
          nps: number | null
          problem_text: string | null
          reviewer_id: string
          reviewer_nickname: string | null
          try_text: string | null
          will_continue: boolean | null
        }
        Insert: {
          board_id: string
          created_at?: string
          id?: string
          keep_text?: string | null
          nps?: number | null
          problem_text?: string | null
          reviewer_id: string
          reviewer_nickname?: string | null
          try_text?: string | null
          will_continue?: boolean | null
        }
        Update: {
          board_id?: string
          created_at?: string
          id?: string
          keep_text?: string | null
          nps?: number | null
          problem_text?: string | null
          reviewer_id?: string
          reviewer_nickname?: string | null
          try_text?: string | null
          will_continue?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "reviews_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      uid_mapping: {
        Row: {
          firebase_uid: string
          supabase_uuid: string
        }
        Insert: {
          firebase_uid: string
          supabase_uuid: string
        }
        Update: {
          firebase_uid?: string
          supabase_uuid?: string
        }
        Relationships: []
      }
      user_board_permissions: {
        Row: {
          board_id: string
          created_at: string
          id: string
          permission: string
          user_id: string
        }
        Insert: {
          board_id: string
          created_at?: string
          id?: string
          permission: string
          user_id: string
        }
        Update: {
          board_id?: string
          created_at?: string
          id?: string
          permission?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_board_permissions_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_board_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          bio: string | null
          created_at: string
          email: string | null
          id: string
          kakao_id: string | null
          known_buddy_uid: string | null
          nickname: string | null
          onboarding_complete: boolean
          phone_number: string | null
          profile_photo_url: string | null
          real_name: string | null
          recovery_status: string | null
          referrer: string | null
          timezone: string | null
          updated_at: string
        }
        Insert: {
          bio?: string | null
          created_at?: string
          email?: string | null
          id: string
          kakao_id?: string | null
          known_buddy_uid?: string | null
          nickname?: string | null
          onboarding_complete?: boolean
          phone_number?: string | null
          profile_photo_url?: string | null
          real_name?: string | null
          recovery_status?: string | null
          referrer?: string | null
          timezone?: string | null
          updated_at?: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          email?: string | null
          id?: string
          kakao_id?: string | null
          known_buddy_uid?: string | null
          nickname?: string | null
          onboarding_complete?: boolean
          phone_number?: string | null
          profile_photo_url?: string | null
          real_name?: string | null
          recovery_status?: string | null
          referrer?: string | null
          timezone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_known_buddy_uid_fkey"
            columns: ["known_buddy_uid"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      write_ops: {
        Row: {
          created_at: string
          op_id: string
        }
        Insert: {
          created_at?: string
          op_id: string
        }
        Update: {
          created_at?: string
          op_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      donator_status: {
        Row: {
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "donations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      posts_detail: {
        Row: {
          author_id: string | null
          author_name: string | null
          author_profile_photo_url: string | null
          board_first_day: string | null
          board_id: string | null
          content: string | null
          content_json: Json | null
          content_length: number | null
          content_preview: string | null
          count_of_comments: number | null
          count_of_likes: number | null
          count_of_replies: number | null
          created_at: string | null
          engagement_score: number | null
          id: string | null
          is_notice: boolean | null
          notice_badge: string | null
          notice_cta_label: string | null
          notice_cta_url: string | null
          notice_pinned_at: string | null
          thumbnail_image_url: string | null
          title: string | null
          updated_at: string | null
          visibility: string | null
          week_days_from_first_day: number | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      posts_feed: {
        Row: {
          author_id: string | null
          author_name: string | null
          author_profile_photo_url: string | null
          board_first_day: string | null
          board_id: string | null
          content: string | null
          content_json: Json | null
          content_length: number | null
          content_preview: string | null
          count_of_comments: number | null
          count_of_likes: number | null
          count_of_replies: number | null
          created_at: string | null
          engagement_score: number | null
          id: string | null
          is_notice: boolean | null
          notice_badge: string | null
          notice_cta_label: string | null
          notice_cta_url: string | null
          notice_pinned_at: string | null
          thumbnail_image_url: string | null
          title: string | null
          updated_at: string | null
          visibility: string | null
          week_days_from_first_day: number | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      can_interact_with_post: { Args: { p_post_id: string }; Returns: boolean }
      can_interact_with_reaction_target: {
        Args: { p_comment_id: string; p_reply_id: string }
        Returns: boolean
      }
      can_view_post_discussion: {
        Args: { p_post_id: string }
        Returns: boolean
      }
      can_view_reaction_discussion: {
        Args: { p_comment_id: string; p_reply_id: string }
        Returns: boolean
      }
      check_counter_integrity: {
        Args: never
        Returns: {
          actual_comments: number
          actual_likes: number
          actual_replies: number
          post_id: string
          stored_comments: number
          stored_likes: number
          stored_replies: number
        }[]
      }
      deny_oauth_client_writes: {
        Args: { p_table: unknown }
        Returns: undefined
      }
      get_app_config: { Args: { config_key: string }; Returns: string }
      has_board_access: { Args: { p_board_id: string }; Returns: boolean }
      is_maegeul_poodle: { Args: { p_user_id: string }; Returns: boolean }
      newsletter_address_suppressed: {
        Args: { p_email: string }
        Returns: boolean
      }
      newsletter_apply: {
        Args: { p_action: string; p_source: string; p_user_id: string }
        Returns: string
      }
      newsletter_audience: {
        Args: { p_kind: string }
        Returns: {
          email: string
          last_active_at: string
          user_id: string
        }[]
      }
      newsletter_block_addresses: {
        Args: {
          p_emails: string[]
          p_event_type: string
          p_reason: string
          p_svix_id: string
        }
        Returns: number
      }
      newsletter_cancel: {
        Args: { p_apply?: boolean; p_campaign: string }
        Returns: Json
      }
      newsletter_claim_batch: {
        Args: { p_campaign_id?: string; p_limit: number }
        Returns: {
          attempts: number
          campaign_id: string
          email: string
          html: string
          kind: string
          subject: string
          text_body: string
          user_id: string
        }[]
      }
      newsletter_complete_delivery: {
        Args: {
          p_campaign_id: string
          p_error?: string
          p_ok: boolean
          p_permanent?: boolean
          p_user_id: string
        }
        Returns: string
      }
      newsletter_consent_reminder_interval: { Args: never; Returns: string }
      newsletter_email_change_cancel: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      newsletter_email_change_confirm: {
        Args: { p_request_id: string; p_user_id: string }
        Returns: string
      }
      newsletter_email_change_request: {
        Args: { p_email: string; p_user_id: string }
        Returns: {
          new_email: string
          outcome: string
          request_id: string
        }[]
      }
      newsletter_enqueue: {
        Args: {
          p_campaign_key: string
          p_created_by: string
          p_html: string
          p_kind: string
          p_limit: number
          p_subject: string
          p_text: string
        }
        Returns: Json
      }
      newsletter_enqueue_test: {
        Args: {
          p_admin_email: string
          p_html: string
          p_subject: string
          p_text: string
        }
        Returns: string
      }
      newsletter_is_quiet_hours: { Args: { p_at?: string }; Returns: boolean }
      newsletter_tick: { Args: never; Returns: undefined }
      normalize_name_for_comparison: {
        Args: { p_name: string }
        Returns: string
      }
      promote_popular_posts: { Args: never; Returns: number }
      set_my_newsletter_subscription: {
        Args: { p_source: string; p_subscribed: boolean }
        Returns: string
      }
      tables_missing_oauth_write_guard: {
        Args: never
        Returns: {
          table_name: string
        }[]
      }
      try_acquire_write_lock: { Args: { p_op_id: string }; Returns: boolean }
      update_comment_reply_counts: { Args: never; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

