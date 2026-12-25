# Error Handling & Monitoring Guide

## Overview

Comprehensive error handling strategy for the application, including error boundaries, Supabase write error tracking, React Query error monitoring with Sentry, and debugging practices.

## 컨벤션 규칙 10개

이 절이 단일 출처다. 판정 방법은 [error-handling-rules.json](./error-handling-rules.json)에 기계가 읽는 형태로 있다.

판정은 `통과` `위반` `적용 불가(이유 한 줄)` `대상 없음` 넷 중 하나다. 빈 행은 없다.

### 기계 판정 (CI가 막는다)

`pnpm error-handling:check`가 규칙 2, 4, 9를 검사한다. 기존 위반은 `scripts/error-handling/baseline.json`에 파일별 건수로 기록돼 있다. 건수가 늘면 실패한다. 줄었으면 `pnpm error-handling:update`로 기준선을 낮춘다. 기준선은 줄기만 한다.

**규칙 2. 빈 `catch`와 빈 `.catch(() => undefined/null)`을 금지한다.** 의도한 삼킴은 이유가 필수인 `swallowError(promise, reason)`(`shared/utils/swallowError.ts`)로 쓴다. 린트: `local/no-swallowed-error`.

```ts
// ❌
manualSave().catch(() => null);
try { await run(); } catch {}
// ✅
await swallowError(manualSave(), '자동 저장 실패는 작성 흐름을 막지 않는다');
```

**규칙 4. Supabase 쿼리의 `error`는 소비한다.** `if (error) throw error`, `throwOnError(...)`, `.throwOnError()` 중 하나로 쓴다. 린트: `local/consume-supabase-error`. 한 파일 안에서 `.from()`/`.rpc()` 체인을 바로 `await`한 경우만 잡는다. 쿼리를 변수에 담았다가 나중에 `await`하는 경우는 사람이 본다.

```ts
// ❌ error를 받고 버린다
const { data, error } = await supabase.from('posts').select();
return data;
// ✅
const { data, error } = await supabase.from('posts').select();
if (error) throw error;
```

**규칙 9. 한 에러는 한 곳에서만 보고한다.** `onError` 안에서 `captureException`을 부르지 않는다. 전역 `QueryCache`/`MutationCache`가 보고한다. 린트: `local/no-capture-in-on-error`.

```ts
// ❌ 전역 캐시와 이중 보고
useQuery({ queryKey, queryFn, onError: (e) => Sentry.captureException(e) });
// ✅ 보고는 전역에 맡기고, 화면 반응만 한다
useQuery({ queryKey, queryFn, onError: () => toast.error('불러오지 못했어요') });
```

### 부분 기계 판정 (후보를 뽑고 사람이 본다)

| 규칙 | 후보 추출 | 판정 질문 |
| --- | --- | --- |
| 1. `catch`는 던지거나, 호출처가 받을 값으로 바꾸거나, 삼키는 이유 주석을 단다. 이유 없이 `null/[]/false/문자열`을 반환하지 않는다. | catch 본문에 throw가 없고 리터럴을 반환하는 곳을 ast-grep으로 | 호출처가 실패를 알 수 있는가 |
| 3. 쓰기를 `try/catch`로 잡아 `console.error`만 하고 끝내지 않는다. | catch 본문에 `toast`/`Sentry`/`throw`/`return` 없이 `console.error`만 있는 곳 | 실패하면 사용자가 알거나 보고가 남는가 |
| 5. 외부 응답은 `as`로 단언하지 않고 경계에서 zod로 parse한다. | `external/`의 `as Record`/`as unknown as`/`as any` | 외부에서 온 값이 경계에서 검증되는가 |
| 7. 재시도는 react-query 한 층에서만. 4xx/RLS 거부는 재시도하지 않는다. | `setTimeout` 재시도 루프, `retry` 옵션 | 재시도가 두 층에 있는가 |
| 10. 쿼리 에러는 에러 경계로, 쓰기 에러는 공용 핸들러로. 훅은 `isLoading/data/error`를 따로 노출하지 않는다. | `useQuery` 반환에서 셋을 따로 구조분해하는 훅 | 이 에러를 경계나 핸들러가 받는가 |

### 의미 판단 (이슈 3에서 기계화 예정)

| 규칙 | 판정 질문 |
| --- | --- |
| 6. 결정 값(권한, 가시성, 동의)은 알 수 없는 입력에서 fail-closed로 대체하고 보고한다. 표시 전용 값만 기본값으로 대체한다. | 이 값이 틀리면 화면이 어색해지는 데서 끝나는가 |
| 8. 도메인 실패는 `DomainFailure`로 분류해 Sentry로 보내지 않는다. 모르는 에러는 결함으로 보고한다. | 실행 환경이 완벽해도 재현되는가 |

---

## Error Handling Architecture

```
User action
  └── React Query mutation / Router loader
        └── executeTrackedWrite / throwOnError   (apps/web/src/shared/external/supabaseClient.ts)
              ├── SupabaseNetworkError  →  Sentry breadcrumb (warning)
              └── SupabaseWriteError   →  Sentry breadcrumb + captureException
                    └── Postgres code 42501 → special fingerprint "permission-denied"

React Query global cache
  └── QueryCache.onError → trackQueryError   (apps/web/src/shared/lib/queryErrorTracking.ts)
  └── MutationCache.onError → trackMutationError

Component tree errors
  └── ErrorBoundary   (apps/web/src/shared/components/ErrorBoundary.tsx)   — class-based
  └── PermissionErrorBoundary (apps/web/src/shared/components/PermissionErrorBoundary.tsx)
        — router error element, handles 403 / 503 / generic route errors
```

---

## Supabase Write Error Chain

**Location**: `apps/web/src/shared/external/supabaseClient.ts`

### Error Classes

```typescript
class SupabaseWriteError extends Error {
  postgrestError: PostgrestError;  // code, message, details, hint
}

class SupabaseNetworkError extends Error {
  postgrestError: PostgrestError;
}
```

`SupabaseNetworkError` is thrown when the Postgres error has no `code` and the message matches a network-failure pattern (`'Load failed'`, `'Failed to fetch'`, `'NetworkError'`, etc.).

`SupabaseWriteError` is thrown for all other Postgres errors, including RLS violations (code `42501`).

### throwOnError

```typescript
throwOnError(result: { error: PostgrestError | null }, operation?: string): void
```

Called after every Supabase query that should raise on failure.

- No error → returns normally.
- Network error → adds a Sentry breadcrumb at `warning` level, throws `SupabaseNetworkError`.
- Other error → adds a Sentry breadcrumb at `error` level, sets Sentry context `supabaseError`, calls `Sentry.captureException`, throws `SupabaseWriteError`.  
  For Postgres code `42501` (RLS permission denied), sets a custom Sentry fingerprint `['supabase', 'permission-denied', operation]`.

### executeTrackedWrite

```typescript
executeTrackedWrite(
  operation: string,
  fn: () => Promise<{ error: PostgrestError | null }>,
): Promise<void>
```

Wraps a single Supabase write with:

1. A Sentry breadcrumb at start (`'Supabase write started: <operation>'`).
2. Timing — if the write takes ≥ 1 000 ms, adds a `warning` breadcrumb and a `console.warn`.
3. Delegates to `throwOnError` for error reporting and throwing.

**Usage**:

```typescript
await executeTrackedWrite('insertLike', () =>
  supabase.from('likes').insert({ post_id: postId, user_id: userId }),
);
```

### Postgres Error Code Reference

| Code | Meaning | Thrown as |
|------|---------|-----------|
| `42501` | Insufficient privilege (RLS violation) | `SupabaseWriteError` |
| `23505` | Unique violation (duplicate key) | `SupabaseWriteError` |
| `23503` | Foreign key violation | `SupabaseWriteError` |
| `42P01` | Undefined table | `SupabaseWriteError` |
| *(empty)* | Network / connectivity failure | `SupabaseNetworkError` |

---

## React Query Global Error Tracking

**Location**: `apps/web/src/shared/lib/queryErrorTracking.ts`  
**Wired in**: `apps/web/src/shared/lib/queryClient.ts`

The `QueryClient` is created with `QueryCache` and `MutationCache` callbacks that automatically call `trackQueryError` / `trackMutationError` for every failed query or mutation — no per-query `onError` needed.

```typescript
// queryClient.ts (simplified)
const queryCache = new QueryCache({
  onError: (error, query) => trackQueryError(error, query),
});
const mutationCache = new MutationCache({
  onError: (error, _vars, _ctx, mutation) => trackMutationError(error, mutation),
});
```

### trackQueryError

For each failing query it:

1. Redacts PII from query keys that match `REDACTED_QUERY_KEY_PREFIXES` (e.g. `userPostSearch`).
2. Handles iOS IndexedDB connection errors at `warning` level (breadcrumb only; full Sentry report only after 3 retries).
3. Adds a Sentry breadcrumb and sets Sentry context and tags with the query key, retry count, and user id.
4. For `FirebaseError` (legacy path, kept for safety): routes to `handleFirebaseQueryError`.
5. For all other errors: calls `captureQueryError` which uses `Sentry.captureException` with a fingerprint derived from the query key.

### trackMutationError

Same structure as `trackQueryError` but for mutations. Uses `mutation.options.mutationKey` for the description.

### Manual Breadcrumbs

```typescript
import { addSentryBreadcrumb } from '@/sentry';

addSentryBreadcrumb(
  'User started editing post',
  'user-action',
  { postId, boardId },
  'info',
);
```

### Manual Context / Tags

```typescript
import { setSentryContext, setSentryTags } from '@/sentry';

setSentryContext('currentOperation', {
  action: 'saving-post',
  boardId,
  postId,
});

setSentryTags({
  feature: 'post-editor',
  userRole: 'member',
});
```

---

## Error Boundaries

### ErrorBoundary (`apps/web/src/shared/components/ErrorBoundary.tsx`)

A class-based React error boundary that catches **component tree** JavaScript errors.

**Props**:

```typescript
interface ErrorBoundaryProps {
  fallback: ReactNode | ((error: Error) => ReactNode);
  children: ReactNode;
  context?: string;  // Optional label added to Sentry tags/context
}
```

**Behavior**: On `componentDidCatch`, sets Sentry tags (`errorBoundary`, `errorLocation`), sets context (`errorBoundary.componentStack`), and calls `Sentry.captureException`.

**Usage**:

```typescript
<ErrorBoundary context="post-editor" fallback={<ErrorFallback />}>
  <PostEditor />
</ErrorBoundary>
```

### PermissionErrorBoundary (`apps/web/src/shared/components/PermissionErrorBoundary.tsx`)

A **React Router error element** (uses `useRouteError()`) — not a class-based boundary. Attach it to a route's `errorElement` prop.

It handles three cases:

| HTTP Status | UI shown |
|-------------|----------|
| `503` | 네트워크 오류 dialog — retry or go home |
| `403` | 읽기 권한 없음 dialog — go home |
| Other / non-Response | Generic error page with back button |

Loaders should `throw new Response(message, { status: 403 })` or `throw new Response(message, { status: 503 })` to trigger the appropriate dialog.

### Other Boundaries

| Component | Location | Purpose |
|-----------|----------|---------|
| `CopyErrorBoundary` | `apps/web/src/post/components/CopyErrorBoundary.tsx` | Handles copy-to-clipboard failures |
| `NotificationsErrorBoundary` | `apps/web/src/notification/components/NotificationsErrorBoundary.tsx` | Isolates notification errors |

---

## Sentry User Identification

**Location**: `apps/web/src/sentry.ts`, `apps/web/src/shared/hooks/useAuth.tsx`

`AuthProvider` calls `setSentryUser` on every auth state change via `syncUserState`:

- On sign-in: sets `{ uid, email, displayName }`.
- On sign-out: calls `setSentryUser(null)` to clear user context.

---

## Error Handling Best Practices

### 1. Use executeTrackedWrite for Supabase Writes

Always use `executeTrackedWrite` (or at minimum `throwOnError`) instead of checking `.error` manually:

```typescript
// Good
await executeTrackedWrite('deleteComment', () =>
  supabase.from('comments').delete().eq('id', commentId),
);

// Avoid (규칙 4, 3)
const { error } = await supabase.from('comments').delete().eq('id', commentId);
if (error) console.error(error); // no Sentry, no breadcrumb
```

### 2. Throw Typed Route Errors from Loaders

```typescript
// In a loader
const { data, error } = await supabase.from('posts').select('*').eq('board_id', boardId);

if (error?.code === '42501') {
  throw new Response('이 기수에 참여하지 않아서 글을 읽을 수 없어요.', { status: 403 });
}
if (!navigator.onLine || isNetworkError(error)) {
  throw new Response('네트워크 연결에 문제가 있어요.', { status: 503 });
}
```

### 3. Capture Errors with Context

보고는 한 곳에서만 한다(규칙 9). 던지는 에러는 전역 `QueryCache`/`MutationCache`가 보고하므로, 호출처는 맥락만 `meta`나 breadcrumb으로 붙인다.

```typescript
addSentryBreadcrumb('save post', 'user-action', { boardId, postId }, 'info');
await savePost(data); // 실패하면 그대로 던진다. 보고는 전역이 한다.
```

### 4. Handle Async Errors in React Query

React Query errors are captured automatically by the global `QueryCache` / `MutationCache`. Add `meta` for extra Sentry context when needed:

```typescript
useQuery({
  queryKey: ['posts', boardId],
  queryFn: fetchPosts,
  meta: {
    feature: 'board-view',
    errorContext: 'Loading posts',
  },
});
```

### 5. Offline / Network Errors

```typescript
if (!navigator.onLine) {
  toast.error('You appear to be offline. Please check your connection.');
  return;
}
```

---

## Debugging Guide

### Reading Sentry Errors

1. **Check User Context**: Identify affected user (`uid`, `email`)
2. **Review Breadcrumbs**: Trace the sequence — `supabase.write started`, any slow-write warning, then `supabase.write failed`
3. **Examine `supabaseError` Context**: `code`, `message`, `details`, `hint`, `operation`
4. **Check Tags**: `query.key`, `error.source`
5. **Fingerprint**: `['supabase', 'permission-denied', '<operation>']` groups all RLS errors for one operation

### Common Issues and Solutions

#### "Insufficient privilege" / RLS violation (Postgres code 42501)

This is a Row-Level Security policy failure. In Sentry it appears as `SupabaseWriteError` with `code: '42501'`.

Debugging steps:
1. Confirm the user is authenticated (`auth.uid()` is set).
2. Check the relevant RLS policy in `supabase/migrations/` or Supabase Studio.
3. Verify the user has the required row in `user_board_permissions` or equivalent.
4. Review the `supabaseError` Sentry context for `operation` to identify which table/mutation failed.

#### "Failed to fetch" / "Load failed" (SupabaseNetworkError)

- Check network context in Sentry (`navigator.onLine` at time of error).
- Verify Supabase project status.
- Review request URL and method via breadcrumbs.

#### "TypeError" in components

- Check for null/undefined data (e.g., missing `?.` guards).
- Verify data schema matches query result shape.
- Add optional chaining or default values.

---

## Error Types Reference

### Application Errors

| Class | Location | When thrown |
|-------|----------|-------------|
| `SupabaseWriteError` | `apps/web/src/shared/external/supabaseClient.ts` | Any Postgres error with a non-empty code |
| `SupabaseNetworkError` | `apps/web/src/shared/external/supabaseClient.ts` | Network/connectivity failures (empty code) |

### Error Severity Levels

- **Fatal**: App crashes, data loss risks
- **Error**: Feature failures, broken flows
- **Warning**: Degraded experience, recoverable errors
- **Info**: Non-critical issues, performance concerns

---

## Testing Error Handling

### Manual Testing

1. Disconnect network to test offline handling.
2. Use browser dev tools to block Supabase requests.
3. Modify RLS policies in Supabase Studio to test 42501 errors.
4. Inject errors in development for boundary testing.

### Automated Testing

```typescript
// Test error boundary
it('handles component errors gracefully', () => {
  const ThrowError = () => {
    throw new Error('Test error');
  };

  render(
    <ErrorBoundary fallback={<div>Error occurred</div>}>
      <ThrowError />
    </ErrorBoundary>
  );

  expect(screen.getByText('Error occurred')).toBeInTheDocument();
});

// Test throwOnError
it('throws SupabaseWriteError for Postgres errors', () => {
  const error = { message: 'conflict', code: '23505', details: '', hint: '' };
  expect(() => throwOnError({ error })).toThrow(SupabaseWriteError);
});
```