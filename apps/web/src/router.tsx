import { lazy, Suspense } from 'react';
import { redirect, useMatches, type LoaderFunctionArgs } from 'react-router-dom';
import type { Toaster as ToasterComponent } from '@/shared/ui/sonner';
import { sentryCreateBrowserRouter } from '@/sentry';
import './index.css';

// Lazy-mount Toaster — not visible until a toast fires.
const Toaster = lazy<typeof ToasterComponent>(() =>
  import('@/shared/ui/sonner').then((m) => ({ default: m.Toaster })),
);

function LocationAwareToaster() {
  const matches = useMatches();
  const hasBottomNav = matches.some(
    (m) => (m.handle as { hasBottomNav?: boolean } | undefined)?.hasBottomNav,
  );
  return <Toaster position="bottom-center" offset={hasBottomNav ? '4.5rem' : undefined} />;
}

// Critical-path eager imports (always rendered on first paint or referenced
// by errorElement / RouterProvider — adding a dynamic-import round trip would
// pay zero bundle savings). See design.md Decision 3.
import { AppShellSkeleton } from '@/shared/components/AppShellSkeleton';
import { AppWithTracking } from '@/shared/components/AppWithTracking';
import { RootRedirect } from '@/shared/components/auth/RootRedirect';
import { PrivateRoutes, PublicRoutes } from '@/shared/components/auth/RouteGuards';
import { BottomNavigatorLayout } from '@/shared/components/BottomNavigatorLayout';
import { ErrorBoundary } from '@/shared/components/ErrorBoundary';
import { NavigationProgressBar } from '@/shared/components/NavigationProgressBar';
import { PermissionErrorBoundary } from '@/shared/components/PermissionErrorBoundary';
import StatusMessage from '@/shared/components/StatusMessage';
import { BottomTabHandlerProvider } from './shared/contexts/BottomTabHandlerContext';
import { NavigationProvider } from './shared/contexts/NavigationContext';

// Root layout component with router-dependent providers and tracking.
// 스크롤 복원은 라우트별로 useRouteScrollRestoration이 담당한다. RR의
// <ScrollRestoration />은 view transition과 함께 POP 복원을 누락하는 케이스가 있어
// 자식 컴포넌트의 useLayoutEffect 복원을 덮어쓰는 문제가 있었기에 제거했다.
function RootLayout() {
  return (
    <NavigationProvider debounceTime={500} topThreshold={30} ignoreSmallChanges={10}>
      <BottomTabHandlerProvider>
        <NavigationProgressBar />
        <AppWithTracking />
        <Suspense fallback={null}>
          <LocationAwareToaster />
        </Suspense>
      </BottomTabHandlerProvider>
    </NavigationProvider>
  );
}

// --- Route Block 분리 ---

// Root redirect
const rootRedirectRoute = {
  index: true,
  element: <RootRedirect />,
};

// Catch-all redirect
const catchAllRedirectRoute = {
  path: '*',
  loader: () => redirect('/'),
};

// Public routes — all lazy. LoginPage was previously eager on the cold-visit
// argument, but the perf harness measures authenticated flows where LoginPage
// is never reached; making it lazy strips react-hook-form / zod / form-field
// code from the entry chunk.
const publicRoutes = {
  path: '',
  element: <PublicRoutes />,
  children: [
    {
      path: 'login',
      lazy: async () => {
        const { default: LoginPage } = await import('@/login/components/LoginPage');
        return { Component: LoginPage };
      },
    },
    {
      path: 'newsletter/consent',
      lazy: async () => {
        const { default: NewsletterConsentPage } = await import('@/user/components/NewsletterConsentPage');
        return { Component: NewsletterConsentPage };
      },
    },
    {
      path: 'newsletter/email',
      lazy: async () => {
        const { default: NewsletterEmailConfirmPage } = await import('@/user/components/NewsletterEmailConfirmPage');
        return { Component: NewsletterEmailConfirmPage };
      },
    },
    {
      path: 'newsletter/unsubscribe',
      lazy: async () => {
        const { default: NewsletterUnsubscribePage } = await import('@/user/components/NewsletterUnsubscribePage');
        return { Component: NewsletterUnsubscribePage };
      },
    },
    {
      path: 'privacy',
      lazy: async () => {
        const { default: PrivacyPolicyPage } = await import('@/user/components/PrivacyPolicyPage');
        return { Component: PrivacyPolicyPage };
      },
    },
    {
      path: 'signup',
      lazy: async () => {
        const { default: SignupPage } = await import('@/login/components/SignupPage');
        return { Component: SignupPage };
      },
    },
    {
      path: 'verify-email',
      lazy: async () => {
        const { default: VerifyEmailPage } = await import('@/login/components/VerifyEmailPage');
        return { Component: VerifyEmailPage };
      },
    },
    {
      path: 'forgot-password',
      lazy: async () => {
        const { default: ForgotPasswordPage } = await import('@/login/components/ForgotPasswordPage');
        return { Component: ForgotPasswordPage };
      },
    },
    {
      path: 'set-password',
      lazy: async () => {
        const { default: SetPasswordPage } = await import('@/login/components/SetPasswordPage');
        return { Component: SetPasswordPage };
      },
    },
    {
      path: 'join',
      lazy: async () => {
        const { default: JoinIntroPage } = await import('@/login/components/JoinIntroPage');
        return { Component: JoinIntroPage };
      },
    },
    {
      path: 'free-writing/tutorial',
      lazy: async () => {
        const { default: PostFreewritingTutorial } = await import(
          '@/post/components/PostFreewritingTutorial'
        );
        return { Component: PostFreewritingTutorial };
      },
    },
    {
      path: 'preview',
      lazy: async () => {
        const { default: PreviewBoardPage } = await import('@/preview/components/PreviewBoardPage');
        return { Component: PreviewBoardPage };
      },
    },
    {
      path: 'preview/post/:previewPostId',
      lazy: async () => {
        const { default: PreviewPostDetailPage } = await import(
          '@/preview/components/PreviewPostDetailPage'
        );
        return { Component: PreviewPostDetailPage };
      },
    },
  ],
};

// Private routes with bottom navigation.
// `board/:boardId` and `board/:boardId/post/:postId` use the "true parallel" pattern
// (static loader + Component-only lazy) so RR fires the loader and the chunk fetch
// in parallel on route match — eliminates the waterfall on the hottest routes.
// See design.md Decision 2.
const privateRoutesWithNav = {
  path: '',
  element: <PrivateRoutes />,
  children: [
    {
      path: '',
      element: <BottomNavigatorLayout />,
      handle: { hasBottomNav: true },
      children: [
        {
          path: 'boards',
          lazy: async () => {
            const { default: RecentBoard } = await import('@/board/components/RecentBoard');
            return { Component: RecentBoard };
          },
        },
        {
          path: 'boards/list',
          loader: async () => {
            const { boardsLoader } = await import('@/board/hooks/useBoardsLoader');
            return boardsLoader();
          },
          lazy: async () => {
            const { default: BoardListPage } = await import('@/board/components/BoardListPage');
            return { Component: BoardListPage };
          },
        },
        {
          path: 'board/:boardId',
          loader: async (args: LoaderFunctionArgs) => {
            const { boardLoader } = await import('@/board/hooks/useBoardLoader');
            return boardLoader(args);
          },
          lazy: async () => {
            const { default: BoardPage } = await import('@/board/components/BoardPage');
            return { Component: BoardPage, errorElement: <PermissionErrorBoundary /> };
          },
        },
        {
          path: 'create/:boardId/completion',
          lazy: async () => {
            const { default: PostCompletionPage } = await import(
              '@/post/components/PostCompletionPage'
            );
            return { Component: PostCompletionPage };
          },
        },
        {
          path: 'board/:boardId/post/:postId',
          loader: async (args: LoaderFunctionArgs) => {
            const { postDetailLoader } = await import('@/post/hooks/usePostDetailLoader');
            return postDetailLoader(args);
          },
          lazy: async () => {
            const { default: PostDetailPage } = await import('@/post/components/PostDetailPage');
            return { Component: PostDetailPage, errorElement: <PermissionErrorBoundary /> };
          },
        },
        {
          path: 'notifications',
          lazy: async () => {
            const { default: NotificationsPage } = await import(
              '@/notification/components/NotificationsPage'
            );
            return { Component: NotificationsPage };
          },
        },
        {
          path: 'account/edit/:userId',
          lazy: async () => {
            const { default: EditAccountPage } = await import('@/user/components/EditAccountPage');
            return { Component: EditAccountPage };
          },
        },
        {
          path: 'stats',
          lazy: async () => {
            const { default: StatsPage } = await import('@/stats/components/StatsPage');
            return { Component: StatsPage };
          },
        },
        {
          path: 'user',
          lazy: async () => {
            const { default: UserPage } = await import('@/user/components/UserPage');
            return { Component: UserPage };
          },
        },
        {
          path: 'user/:userId',
          lazy: async () => {
            const { default: UserPage } = await import('@/user/components/UserPage');
            return { Component: UserPage };
          },
        },
        {
          path: 'user/settings',
          lazy: async () => {
            const [{ default: UserSettingPage }, { NextCohortMenuItem }] = await Promise.all([
              import('@/user/components/UserSettingPage'),
              import('@/login/components/NextCohortMenuItem'),
            ]);
            return {
              Component: () => <UserSettingPage nextCohortMenuItem={<NextCohortMenuItem />} />,
            };
          },
        },
        {
          path: 'user/blocked-users',
          lazy: async () => {
            const { default: BlockedUsersPage } = await import(
              '@/user/components/BlockedUsersPage'
            );
            return { Component: BlockedUsersPage };
          },
        },
      ],
    },
  ],
};

// Private routes without bottom navigation.
// `board/:boardId/edit/:postId` shares postDetailLoader with the detail route,
// also using the true-parallel pattern.
const privateRoutesWithoutNav = {
  path: '',
  element: <PrivateRoutes />,
  children: [
    {
      path: 'board/:boardId/free-writing/intro',
      lazy: async () => {
        const { default: PostFreewritingIntro } = await import(
          '@/post/components/PostFreewritingIntro'
        );
        return { Component: PostFreewritingIntro };
      },
    },
    {
      path: 'create/:boardId/free-writing',
      lazy: async () => {
        const { default: PostFreewritingPage } = await import(
          '@/post/components/PostFreewritingPage'
        );
        return { Component: PostFreewritingPage };
      },
    },
    {
      path: 'create/:boardId/just-three-questions',
      lazy: async () => {
        const { default: PostJustThreeQuestionsPage } = await import(
          '@/post/components/PostJustThreeQuestionsPage'
        );
        return { Component: PostJustThreeQuestionsPage };
      },
    },
    {
      path: 'create/:boardId',
      lazy: async () => {
        const [{ default: PostCreationPage }, { createPostAction }] = await Promise.all([
          import('@/post/components/PostCreationPage'),
          import('@/post/hooks/useCreatePostAction'),
        ]);
        return { Component: PostCreationPage, action: createPostAction };
      },
    },
    {
      path: 'board/:boardId/edit/:postId',
      loader: async (args: LoaderFunctionArgs) => {
        const { postDetailLoader } = await import('@/post/hooks/usePostDetailLoader');
        return postDetailLoader(args);
      },
      lazy: async () => {
        const { default: PostEditPage } = await import('@/post/components/PostEditPage');
        return { Component: PostEditPage, errorElement: <PermissionErrorBoundary /> };
      },
    },
    {
      path: 'join/form',
      lazy: async () => {
        const { JoinDispatcher } = await import('@/login/components/JoinDispatcher');
        return { Component: JoinDispatcher };
      },
    },
    {
      path: 'join/form/active-user',
      lazy: async () => {
        const { default: JoinFormPageForActiveUser } = await import(
          '@/login/components/JoinFormPageForActiveUser'
        );
        return { Component: JoinFormPageForActiveUser };
      },
    },
    {
      path: 'join/onboarding',
      lazy: async () => {
        const { default: OnboardingPage } = await import('@/login/components/OnboardingPage');
        return { Component: OnboardingPage };
      },
    },
    {
      path: 'join/already-applied',
      lazy: async () => {
        const { default: JoinAlreadyAppliedPage } = await import(
          '@/login/components/JoinAlreadyAppliedPage'
        );
        return { Component: JoinAlreadyAppliedPage };
      },
    },
    {
      path: 'join/complete',
      lazy: async () => {
        const { default: JoinCompletePage } = await import('@/login/components/JoinCompletePage');
        return { Component: JoinCompletePage };
      },
    },
    {
      path: 'oauth/consent',
      lazy: async () => {
        const { default: OAuthConsentPage } = await import('@/login/components/OAuthConsentPage');
        return { Component: OAuthConsentPage };
      },
    },
    {
      path: 'settings/add-login-method',
      lazy: async () => {
        const { default: AddLoginMethodPage } = await import(
          '@/user/components/AddLoginMethodPage'
        );
        return { Component: AddLoginMethodPage };
      },
    },
    {
      path: 'settings/change-password',
      lazy: async () => {
        const { default: ChangePasswordPage } = await import(
          '@/user/components/ChangePasswordPage'
        );
        return { Component: ChangePasswordPage };
      },
    },
    {
      path: 'settings/newsletter',
      lazy: async () => {
        const { default: NewsletterEmailPage } = await import('@/user/components/NewsletterEmailPage');
        return { Component: NewsletterEmailPage };
      },
    },
    {
      path: 'settings/openchat',
      lazy: async () => {
        const { default: OpenchatPage } = await import('@/user/components/OpenchatPage');
        return { Component: OpenchatPage };
      },
    },
    {
      path: 'debug-info',
      lazy: async () => {
        const { DebugInfo } = await import('@/shared/components/DebugInfo');
        return { Component: DebugInfo };
      },
    },
  ],
};

// Dev-only routes (tree-shaken in production)
const devRoutes = import.meta.env.DEV ? {
  path: 'test',
  children: [
    {
      path: 'editor',
      lazy: async () => {
        const { default: EditorTestPage } = await import('@/test/EditorTestPage');
        return { Component: EditorTestPage };
      },
    },
  ],
} : null;

// --- Router 생성 ---

export const router = sentryCreateBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    HydrateFallback: AppShellSkeleton,
    errorElement: (
      <ErrorBoundary
        fallback={
          <StatusMessage
            error
            errorMessage='페이지를 불러오는 중에 문제가 생겼어요. 잠시 후 다시 시도해주세요.'
          />
        }
      >
        <></>
      </ErrorBoundary>
    ),
    children: [
      rootRedirectRoute,
      publicRoutes,
      privateRoutesWithNav,
      privateRoutesWithoutNav,
      ...(devRoutes ? [devRoutes] : []),
      catchAllRedirectRoute,
    ],
  },
], {
  future: {
    v7_relativeSplatPath: true,
    v7_partialHydration: true,
    v7_normalizeFormMethod: true,
    v7_startTransition: true,
    v7_fetcherPersist: true,
  },
});
