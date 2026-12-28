import requireSortCompare from './eslint-local-rules/require-sort-compare.js';
import noNewSharedSupabaseFetch from './eslint-local-rules/no-new-shared-supabase-fetch.js';
import enforceFeatureBoundaries from './eslint-local-rules/enforce-feature-boundaries.js';
import noTransitionAll from './eslint-local-rules/no-transition-all.js';
import awaitBeforeAbsenceAssertion from './eslint-local-rules/await-before-absence-assertion.js';
import noSharedSpreadInTest from './eslint-local-rules/no-shared-spread-in-test.js';
import { PROJECT_RULES } from './eslint.project-rules.js';

// 프로덕션과 테스트가 함께 받는 프로젝트 경계 규칙(local 플러그인, 규칙 수준, import 경계).
export const PROJECT_BOUNDARY_CONFIGS = [
  // Local plugin
  {
    plugins: {
      local: {
        rules: {
          'require-sort-compare': requireSortCompare,
          'no-new-shared-supabase-fetch': noNewSharedSupabaseFetch,
          'enforce-feature-boundaries': enforceFeatureBoundaries,
          'no-transition-all': noTransitionAll,
          'await-before-absence-assertion': awaitBeforeAbsenceAssertion,
          'no-shared-spread-in-test': noSharedSpreadInTest,
        },
      },
    },
  },

  // Project rules
  {
    rules: {
      ...PROJECT_RULES,

      // Tier 3: Sorting safety
      'local/require-sort-compare': 'warn',
      'local/no-new-shared-supabase-fetch': 'error',
      'local/no-transition-all': 'error',

      // ADR-0001: Feature tier enforcement (shared < core < app)
      'local/enforce-feature-boundaries': ['error', {
        // Baseline — shrink only, never add. "file -> feature". Every entry is a
        // genuine smell to invert or relocate over time; new violations are blocked.
        baseline: [
          // shared/ reaching into a feature — inject the dependency or move into shared/
          'shared/components/SentryFeedbackDialog.tsx -> user',
          'shared/components/auth/RootRedirect.tsx -> login',
          'shared/hooks/useAuth.tsx -> user',
          'shared/utils/uploadFeedbackScreenshot.ts -> post',
          // app -> app lateral coupling — route through shared/ or a core feature
          'draft/components/DraftsDrawer.tsx -> board',
          'login/components/GoalSection.tsx -> stats',
          'login/components/JoinFormCardForActiveUser.tsx -> board',
          'login/components/JoinFormPageForActiveUser.tsx -> board',
          'login/hooks/useOnboardingSubmit.ts -> board',
          'login/hooks/useUpcomingBoard.ts -> board',
          // core -> app inversion — domain core depending on a derived feature.
          // The post<->stats cluster (author streak/badges) is the top refactor target.
          'comment/components/CommentHeader.tsx -> stats',
          'comment/hooks/useActivity.ts -> stats',
          'post/components/CountupWritingTimer.tsx -> stats',
          'post/components/PostCreationPage.tsx -> draft',
          'post/components/PostDetailPage.tsx -> stats',
          'post/components/PostFreewritingPage.tsx -> stats',
          'post/components/PostUserProfile.tsx -> stats',
          'post/hooks/useBatchPostCardData.ts -> stats',
          'post/hooks/useCompletionMessage.ts -> stats',
          'post/hooks/useCountupTimer.ts -> stats',
          'post/hooks/useCreatePostAction.ts -> draft',
          'post/hooks/usePostCard.ts -> stats',
          'post/hooks/usePostSubmit.ts -> draft',
          'post/utils/batchPostCardDataUtils.ts -> stats',
        ],
      }],
    },
  },

  // Import boundaries. Two zones live in one no-restricted-imports rule because
  // ESLint flat config replaces (not merges) the rule across matching blocks, so a
  // second block would silently drop the first's restrictions on shared files.
  //   1. raw Supabase access + generated types are confined to */external/**.
  //   2. page-routing params (useParams/useSearchParams) go through the
  //      @/shared/navigation chokepoint so the RN port swaps a single module.
  // external/** and shared/navigation/** are the respective boundary zones, exempt
  // below. Existing Supabase violations carry a visible eslint-disable; only new
  // ones are blocked. Exempting navigation/** also lifts the Supabase restrictions
  // there, which is harmless: the routing chokepoint never touches Supabase.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/external/**', 'src/shared/navigation/**'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [
          {
            // Building a raw client outside external/ would bypass the getSupabaseClient boundary.
            name: '@supabase/supabase-js',
            importNames: ['createClient'],
            message:
              'raw Supabase 클라이언트 생성(createClient)은 shared/external/supabaseClient.ts에서만 합니다. 다른 곳은 external/의 fetch*/read* 함수를 통해 도메인 타입을 받으세요.',
          },
          {
            // Route params are a string | undefined runtime boundary; the chokepoint
            // owns the react-router-dom dependency and offers useRequiredParams.
            name: 'react-router-dom',
            importNames: ['useParams', 'useSearchParams'],
            message:
              'URL 파라미터 접근(useParams/useSearchParams)은 @/shared/navigation 초크포인트를 통해 가져오세요. 필수 파라미터는 useRequiredParams로 받을 수 있습니다.',
          },
        ],
        // Patterns (not exact paths) so both the `@/` alias and relative imports
        // (e.g. `../../shared/external/supabaseClient`) are covered.
        patterns: [
          {
            group: ['**/external/supabaseClient'],
            importNames: ['getSupabaseClient'],
            message:
              'raw Supabase 접근(getSupabaseClient)은 <feature>/external/ 레이어에서만 허용됩니다. hooks/components는 external/의 fetch*/read* 함수를 통해 도메인 타입을 받으세요.',
          },
          {
            group: ['**/external/database.types'],
            message:
              'database.types(Supabase 생성 타입)는 external/ 레이어에서만 import하세요. UI는 도메인 타입만 다룹니다.',
          },
        ],
      }],
    },
  },
];
