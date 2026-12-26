# apps/admin

관리자 대시보드다. Next.js App Router, TypeScript, Tailwind v4, shadcn/ui, TanStack Query v5를 쓴다.
루트 `AGENTS.md`가 먼저 적용된다. 여기에는 관리자 앱에만 해당하는 사실을 적는다.

## 인증과 데이터

- 로그인은 Firebase Auth(Google)다. 서버는 ID 토큰을 검증하고 `ADMIN_EMAILS` 허용 목록으로 관리자를 가린다.
- 데이터는 모두 Supabase에 있다. Firestore는 쓰지 않는다. `types/firestore.ts`는 이름만 남은 옛 타입 정의이며 Firestore에 접근하지 않는다.
- Supabase 호출은 `/api/admin/**` Route Handler에서만 한다. 클라이언트는 `@/apis/admin-api`를 쓴다. 이유는 service role 키가 브라우저에 노출되면 RLS가 무력화되기 때문이다. 결정 배경은 [ADR-0002](../../docs/adr/0002-admin-supabase-server-routes.md)에 있다.
- 클라이언트에서 `@/lib/supabase`를 import하면 ESLint가 막는다.

## 파일 저장

- Firebase Storage 초기화는 `lib/firebase.ts`에 있고 접근 규칙은 `firebase/storage.rules`다.

## 작업 방식

- 명령은 `apps/admin/package.json`의 scripts를 따른다.
- 새 UI는 `components/ui/`의 shadcn/ui 컴포넌트를 재사용한다.
- Firebase 설정은 `NEXT_PUBLIC_FIREBASE_*` 환경변수로 주입한다.
