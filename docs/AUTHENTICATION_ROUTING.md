# 인증과 라우팅

웹 앱의 인증 흐름과 라우트 보호 방식을 설명한다. 함수 시그니처와 라우트 표는 코드가 진실이므로 적지 않는다. 코드에서 읽히지 않는 판단과 이유만 남긴다.

## 구조

- 라우팅은 React Router 데이터 API를 쓴다.
- 인증은 Supabase Auth(Google OAuth, 이메일과 비밀번호)다.
- 데이터는 두 방식을 섞는다.
  - 로더: 첫 렌더에 꼭 필요한 데이터.
  - React Query: 무한 스크롤, 실시간성 데이터, 낙관적 업데이트.

## 인증 상태

- `AuthProvider`는 `onAuthStateChange`만 구독한다. 마운트 때 `INITIAL_SESSION`이 오므로 `getSession()`을 따로 부르지 않는다.
- 마지막 `currentUser`를 `localStorage`에 두고 첫 렌더에 동기로 복원한다. 이유는 세션 확인이 끝날 때까지 첫 페인트가 막히지 않게 하려는 것이다.
- `createUserIfNotExists`는 `SIGNED_IN`과 `INITIAL_SESSION`에서 호출한다. 멱등이라 중복 호출돼도 안전하다.

## 라우트 보호

- 비공개 라우트는 `PrivateRoutes`, 공개 라우트는 `PublicRoutes` 아래에 둔다. 새 라우트는 둘 중 하나의 children에 추가한다.
- 가드는 인증 로딩 중 `null`을 렌더한다. 이유는 리다이렉트나 잘못된 화면이 깜빡이지 않게 하려는 것이다.
- 판정 로직은 순수 함수(`resolvePrivateRoute`, `resolveRootRedirect`)로 분리돼 있다. 분기를 바꿀 때는 그 함수와 테스트를 고친다.

## 로그인 후 복귀 경로

- 비로그인으로 비공개 라우트에 오면 원래 경로를 `sessionStorage['returnTo']`에 쓰고 `/login`으로 보낸다.
- Google 로그인은 페이지를 떠났다 돌아오므로 React 상태로는 경로를 보존할 수 없다. 그래서 `sessionStorage`를 쓴다.
- 로그인 뒤 `RootRedirect`가 `returnTo`를 읽어 이동하고 키를 지운다. 읽기는 판정 함수를 부르기 전에 한다.

## 로더

- 로더는 `getCurrentUser()`로 세션을 비동기로 확인한다.
- 사용자가 없으면 인증 에러를 던지지 않고 빈 값을 돌려준다. 리다이렉트는 가드의 몫이다. 이유는 로더와 가드가 서로 리다이렉트하면 무한 루프가 생기기 때문이다.
- HTTP 에러 상황은 `Response`를 던져 `PermissionErrorBoundary`가 잡게 한다.

## 캐시 무효화

- 라우터 액션은 라우터 로더만 재검증한다. React Query 캐시는 건드리지 않는다.
- 액션이 React Query로 보여 주는 데이터를 바꾸면 액션 안에서 `queryClient.invalidateQueries`를 직접 부른다. 무효화는 좁은 query key로 한다.

## 자주 겪는 문제

- 무한 리다이렉트: 가드와 로더가 서로 리다이렉트하는지 본다.
- 깜빡임: 로딩 상태가 `null`이 아니라 리다이렉트를 렌더하는지 본다.
- 변이 뒤 오래된 데이터: 액션에서 React Query 무효화를 빠뜨렸는지 본다.
- `returnTo`가 소비되지 않음: `RootRedirect`가 판정 전에 읽고 이동 뒤에 지우는지 본다.
- 확인 위치: Session Storage의 `returnTo`, Local Storage의 `currentUser`, Network의 Supabase Auth 요청.
