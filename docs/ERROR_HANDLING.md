# 에러 핸들링

## 원칙

소프트웨어는 온갖 이유로 실패하고, 실패를 다루는 코드는 피할 수 없는 복잡성이다. 이 복잡성은 다음 곱으로 커진다.

> 에러를 처리하는 코드의 수 × 처리 하나에 필요한 지식

필요한 지식은 세 가지다. 여기서 에러가 날 수 있다는 사실, 어떤 종류가 있는지, 각각 어떻게 대응하는지. 처리 하나는 작아도 호출처마다 흩어지면 곱해진다. 요청 함수를 쓰는 화면이 스무 곳이면 실패 처리도 스무 곳에서 짜고 고쳐야 한다.

그래서 처리를 잘 짜기 전에 처리할 곳 자체를 줄인다. 순서는 정해져 있다.

1. 없앤다. 정의를 바꿔 에러 조건이 생기지 않게 한다.
2. 숨긴다. 모듈 안에서 처리해 호출처에 보이지 않게 한다. 숨길 수 있는 것은 일시적이고, 다시 보내도 안전하고, 표시 전용인 값뿐이다.
3. 남은 것만 드러낸다. 누가 어떻게 처리할지 한 곳에서 정한다.

아래 규칙은 모두 이 두 가지, 곧 처리 코드의 수와 처리 하나에 필요한 지식을 줄이는 쪽으로 쓰였다.

## 규칙을 판정하는 방법

규칙마다 판정은 `통과`, `위반`, `적용 불가(이유 한 줄)`, `대상 없음` 넷 중 하나다. 빈 칸은 없다.

판정 방법은 세 종류다.

- 기계 판정은 린트가 같은 입력에 같은 결과를 낸다. CI가 막는다.
- 후보 추출은 기계가 후보를 뽑고 사람이 판정 질문으로 확정한다.
- 의미 판단은 판정 질문으로만 가른다.

규칙별 판정 방법은 [error-handling-rules.json](./error-handling-rules.json)에 기계가 읽는 형태로 모여 있다. 이 문서와 어긋나면 문서를 고친다.

### 기준선

기계 판정 규칙의 기존 위반은 기준선 파일에 파일별 건수로 기록한다. 새 위반이 생기거나 건수가 늘면 `pnpm error-handling:check`가 실패한다. 위반을 고쳐 건수가 줄면 `pnpm error-handling:update`로 기준선을 낮춘다. 기준선은 줄기만 하고, 현재 건수는 기준선 파일이 단일 출처다.

## 에러를 삼키지 않는다

### catch는 던지거나, 값으로 바꾸거나, 이유를 코드로 남긴다

이유 없이 `null`, `[]`, `false`, 문자열을 반환하지 않는다. 호출처가 받을 값(Result, 상태)으로 바꾸거나, 던지거나, 삼키는 이유를 `swallowError`/`swallowSync`의 필수 인자로 남긴다.

- 이유: 실패가 정상 값으로 둔갑하면 호출처마다 "이 값이 진짜인가"를 따로 알아야 한다. 실패를 값으로 드러내면 그 지식이 타입 하나로 모인다.
- 판정: 후보 추출. catch 본문에 throw가 없고 리터럴을 반환하는 곳을 ast-grep으로 뽑는다.
- 판정 질문: 호출처가 실패를 알 수 있는가.

```ts
// ❌ 오류 문구가 정상 제목처럼 화면에 나간다
catch { return 'Error loading title'; }
// ✅ 실패를 던져 호출처와 전역 보고에 맡긴다
catch (error) { throw error; }
```

### 빈 catch를 쓰지 않는다

빈 `catch {}`와 `.catch(() => undefined)`, `.catch(() => null)`을 금지한다. 의도한 삼킴은 이유가 필수인 `swallowError(promise, reason)`(비동기)과 `swallowSync(fn, reason)`(동기)로 쓴다. 이유를 주석으로 다는 방식은 허용하지 않는다.

- 이유: 의도한 삼킴과 실수로 삼킨 코드가 겉모습이 같으면 읽는 사람이 매번 의도를 추측해야 한다. 이유 인자가 필수인 헬퍼로 모으면 삼킴이 전부 검색되고, 이유가 없거나 빈 문자열인 호출은 린트가 막는다. 주석은 컴파일도 린트도 되지 않아 이유를 빠뜨려도 아무도 모른다.
- 판정: 기계 판정. 린트 `local/no-swallowed-error`.

```ts
// ❌
manualSave().catch(() => null);
// ✅
await swallowError(manualSave(), '자동 저장 실패는 작성 흐름을 막지 않는다');
swallowSync(() => localStorage.clear(), '스토리지 정리는 최선 노력이다');
```

### 쓰기 실패를 console.error로만 끝내지 않는다

쓰기를 `try/catch`로 잡았다면 사용자 알림과 보고 중 하나는 한다.

- 이유: `try/catch`로 잡아 삼키면 전역 mutation 핸들러까지 에러가 가지 못한다. 보고가 전역 한 곳에 있다는 전제가 이 지점에서 깨진다.
- 판정: 후보 추출. catch 본문에 `toast`, `Sentry`, `throw`, `return` 없이 `console.error`만 있는 곳을 뽑는다.
- 판정 질문: 이 쓰기가 실패하면 사용자가 알거나 보고가 남는가.

```ts
// ❌ 전역 핸들러까지 가지 못하고 사라진다
try { await addReaction(); } catch (e) { console.error(e); }
// ✅ 잡지 않고 던지면 전역 mutation 핸들러가 보고한다
await addReaction();
```

## 에러를 소비한다

### Supabase 쿼리의 error를 반드시 소비한다

`if (error) throw error`, `throwOnError(...)`, `.throwOnError()` 중 하나로 쓴다. `error`를 받고 버리거나 구조분해하지 않는 코드를 금지한다.

- 이유: 쿼리마다 에러 처리 방식이 다르면 호출처마다 같은 지식을 따로 갖게 된다. 소비 방식을 셋으로 못 박으면 읽는 쪽이 기억할 규칙이 줄고, 실패가 조용히 사라지는 경로가 닫힌다.
- 판정: 기계 판정. 린트 `local/consume-supabase-error`.
- 한계: 한 파일 안에서 `.from()`/`.rpc()` 체인을 바로 `await`한 경우만 잡는다. 쿼리를 변수에 담았다가 나중에 `await`하는 경우는 사람이 본다.

```ts
// ❌ error를 받고 버린다
const { data, error } = await supabase.from('posts').select();
return data;
// ✅
const { data, error } = await supabase.from('posts').select();
if (error) throw error;
```

## 경계에서 값을 검증한다

### 외부 응답은 경계에서 zod로 parse한다

edge function, storage, URL, 스토리지에서 온 값은 `as`로 단언하지 않는다. 경계에서 parse하고 검증한 결과를 타입으로 남긴다.

- 이유: 단언은 형태가 틀린 값을 안쪽 깊숙이 들여보낸다. 경계에서 한 번 검증하면 실패하는 곳이 한 곳으로 줄고, 안쪽 코드는 "정말 있나"를 다시 확인할 필요가 없다.
- 판정: 후보 추출. 경계 레이어의 `as Record`, `as unknown as`, `as any`를 뽑는다.
- 판정 질문: 외부에서 온 값이 경계에서 검증되는가.

```ts
// ❌ 단언은 검증이 아니다
const account = raw as Account;
// ✅
const account = accountSchema.parse(raw);
```

### 결정 값은 fail-closed로 대체한다

권한, 가시성, 동의처럼 결정에 쓰이는 값은 `z.nativeEnum` 스키마에 `.catch(closedCatch(이름, 닫는 값))`를 붙여 만든다. 알 수 없는 입력은 이름 붙은 닫는 값 상수로 바뀌고 Sentry에 보고된다. 표시 전용 값만 기본값으로 대체한다.

- 이유: 기본값으로 숨길 수 있는 것은 틀려도 화면이 어색해지는 데서 끝나는 값뿐이다. 결정 값을 열린 쪽 기본값으로 숨기면 에러가 보안 사고로 바뀌고, 그 사실은 어디에도 남지 않는다. 닫는 동작을 스키마 한 곳에 두면, 이 값이 들어 있는 객체 스키마도 다른 필드는 그대로 둔 채 이 필드만 닫는다. 호출처는 값이 틀렸을 때를 따로 알 필요가 없다.
- 판정: 기계 판정. 린트 `local/closed-value-bypass`. 린트 설정의 결정 값 타입 이름 배열에 든 타입에 `as` 단언, `?? 기본값` 대체, `assertNever`나 `never` 검사 없는 `switch`를 막는다. 그 타입을 참조하는 `z.nativeEnum` 스키마가 `.catch`로 끝나지 않아도 막는다.
- 결정 값은 별도 TS enum을 먼저 정의하고, 스키마는 그 type을 `z.nativeEnum`으로 참조해 만든다. `z.enum` 문자열 리터럴 배열로 결정 값 스키마를 만들지 않는다. 이유는 검증 비용이다. type 이름 하나로 리뷰와 린트가 결정 값을 찾을 수 있고, 값 목록이 타입과 따로 늙지 않는다. 쓰는 비용은 type 정의 몇 줄이다.
- enum으로 통일하는 이유: 값 집합 도메인 타입이 이미 enum이 우세하고, 린트가 enum 이름 하나만 보면 되고, Zod 3에서 `z.nativeEnum`으로 바로 참조한다.
- 경고: `visibility`, `role`, `permission`, `consent`, `access`가 든 변수나 필드를 `z.enum` 리터럴 배열로 만들면 `local/no-enum-literal-closed-value`가 경고한다. 이름 휴리스틱이라 완전하지 않고 기준선에는 넣지 않는다. 표시 전용이면 이유와 함께 끈다.
- 한계: 타입 정보 없이 이름으로 판정한다. 새 결정 값을 배열에 올렸는지는 리뷰가 본다.

새 결정 값을 추가하는 법은 세 줄이다.

1. 닫는 값 상수를 `CLOSED_` 이름으로 정의한다.
2. 린트 설정의 결정 값 타입 이름 배열에 타입 이름을 추가한다.
3. `z.nativeEnum(타입).catch(closedCatch(이름, 상수))`로 스키마를 만들어 쓴다.

```ts
// ❌ 모르는 값이 그대로 들어오거나 열린 쪽으로 대체된다
const visibility = row.visibility as PostVisibility;
const visibility = row.visibility ?? PostVisibility.MEMBERS;
// ✅ 스키마가 닫는다
const schema = z.nativeEnum(PostVisibility).catch(closedCatch('PostVisibility', CLOSED_POST_VISIBILITY));
```

### 실패는 세 종류 중 하나로 분류한다

던지는 에러는 `DomainFailure`, `EnvironmentFailure`, `Defect` 중 하나를 상속한다. `throw new Error(...)`처럼 분류 없는 에러를 던지지 않는다. 분류가 없는 에러는 결함으로 보고한다.

- 이유: 도메인 실패, 환경 실패, 결함은 대응이 다르다. 분류를 던지는 자리에서 한 번 하면, 보고 필터는 클래스만 보고 대응을 정하고 이후 코드는 종류를 다시 알아내지 않는다.
- 판정: 기계 판정. 린트 `local/no-generic-error-throw`. 던지는 클래스가 세 베이스를 상속하는지는 타입 검사가 맡는다.
- 범위: 앱 코드만 본다. `setupTest*`와 `src/test/**` 같은 테스트 부트스트랩은 제외한다. 사용자에게 가지 않고 보고 필터도 거치지 않는 환경 설정 실패라서 분류할 이유가 없다.
- 분류 기준: 실행 환경이 완벽해도 재현되는가. 재현되면 `Defect`다. 아니면 우리 제품이 약속한 규칙의 거절은 `DomainFailure`, 그 밖은 `EnvironmentFailure`다.
- 보고: `DomainFailure`는 Sentry로 보내지 않는다. `EnvironmentFailure`는 경고 수준으로 보낸다. 나머지는 오류 수준이다. 전역 `QueryCache`와 `MutationCache`가 클래스만 보고 정한다.

```ts
// ❌ 종류를 알 수 없다
throw new Error('파일이 너무 큽니다');
// ✅
throw new DomainFailure('파일이 너무 큽니다');
```

## 에러를 한 곳에서 보고한다

### 한 에러는 한 곳에서만 보고한다

`useQuery`와 `useMutation`의 `onError`에서 `Sentry.captureException`을 부르지 않는다. 보고는 전역 `QueryCache`와 `MutationCache`가 한다.

- 이유: 보고가 곳곳에 있으면 같은 에러가 이중으로 올라가고, 보고 형식을 바꿀 때 고칠 곳이 호출처 수만큼 늘어난다. 전역 한 곳이면 형식, 필터링, 개인정보 제거를 한 번에 바꾼다.
- 판정: 기계 판정. 린트 `local/no-capture-in-on-error`. 전역 캐시 자체의 `onError`는 보고 주체라 제외한다.

```ts
// ❌ 전역 캐시와 이중 보고
useQuery({ queryKey, queryFn, onError: (e) => Sentry.captureException(e) });
// ✅ 보고는 전역에 맡기고 화면 반응만 한다
useQuery({ queryKey, queryFn, onError: () => toast.error('불러오지 못했어요') });
```

### 쿼리 에러는 경계로, 쓰기 에러는 공용 핸들러로 모은다

쿼리 에러는 컴포넌트가 `error`를 직접 분기하지 않고 에러 경계로 올린다. 쓰기 에러는 공용 핸들러로 모은다. 훅은 `isLoading`, `data`, `error`를 따로 노출하지 않는다.

- 이유: 컴포넌트마다 `error` 분기를 짜면 화면 수만큼 같은 처리가 생긴다. 경계와 공용 핸들러가 받으면 화면은 성공한 경우만 알면 된다. 세 값을 따로 노출하면 불가능한 조합(로딩 중인데 에러도 있음)을 호출처가 방어해야 한다.
- 판정: 후보 추출. `useQuery` 반환에서 세 값을 따로 구조분해해 노출하는 훅을 뽑는다.
- 판정 질문: 이 에러를 경계나 공용 핸들러가 받는가.

## 사용자에게 알리는 문구

### 사용자가 할 수 있는 일이 없는 실패는 공용 상수 문구 하나로 알린다

실패를 화면에 알릴 때 사용자가 할 수 있는 일이 없으면 `NO_ACTION_ERROR_MESSAGE` 상수만 쓴다. 사용자가 입력을 고쳐서 풀 수 있는 실패는 구체적으로 안내한다.

- 이유: 할 수 있는 일이 없는 사용자에게 원인이나 재시도를 안내해도 얻는 것이 없다. 문구가 화면마다 다르면 고칠 곳이 화면 수만큼 늘고, 바꿀 때마다 흩어진 문구를 찾아야 한다. 상수 하나면 문구와 운영자 안내 방식을 한 번에 바꾼다.
- 판정: 기계 판정. 린트 `local/no-literal-no-action-message`.
- 분류 기준
  - 사용자가 고칠 수 있는 입력 문제는 `DomainFailure`다. 검증 오류, 중복, 제한 초과, 4xx로 돌아온 링크가 여기에 든다. 구체 안내를 유지한다.
  - 그 밖은 사용자가 할 수 있는 일이 없다. `Defect`는 코드 결함이라 사용자가 할 수 없다. `EnvironmentFailure`(네트워크 끊김, 서버 일시 장애)는 아래 결정대로 같은 문구를 쓴다.
- 환경 실패도 같은 상수를 쓴다: 두 문구로 나누면 상수, 린트, 사용처가 모두 둘로 늘고 화면마다 어느 쪽을 쓸지 매번 판단해야 한다. 반면 사용자가 얻는 정보는 거의 달라지지 않는다. 연결을 기다리는 일은 앱이 재시도로 이미 대신하고, 사용자가 연결을 직접 고칠 수 있는지는 앱이 알 수 없다. 환경 실패를 따로 안내해야 할 화면이 생기면 그 화면이 에러를 읽어 분기한다.
- 린트가 보는 자리
  - 에러를 분기 조건에 쓰지 않는 `onError` 콜백과 `catch` 안의 문구 리터럴(`toast.error` 인자, 본문 요소의 텍스트).
  - `isError`, `error`처럼 이름이 `error`로 끝나는 값을 조건으로 쓰는 분기 안의 본문 텍스트.
  - `errorMessage`, `errorNote`, `errorText`라는 이름에 담긴 리터럴(기본 인자, 속성, 객체 필드).
- 통과하는 자리: 에러를 `if`, 삼항, `switch`의 조건에 쓰는 처리는 분류를 하는 것이므로 막지 않는다. `console.error(e)`나 `Sentry.captureException(e)`처럼 에러를 읽기만 하는 것은 분류가 아니다. 버튼 라벨 같은 동작 문구와 입력 검증 토스트는 실패 자리 밖이라 막지 않는다.
- 한계: 에러 타입을 모르고 자리와 이름으로만 판정한다. 에러를 상태에 담았다가 나중에 보여 주는 코드, 실패 자리 안의 중첩 콜백, 삼항 안의 리터럴은 잡지 못한다. 에러를 변수에 옮겨 담은 뒤 그 변수로 분기하는 코드는 분류로 보지 않아 막는다. 문구 안에 사용자가 할 수 있는 동작이 들어 있는 실패는 에러를 읽어 분기하거나 이유와 함께 끈다.

```tsx
// ❌ 사용자가 할 수 없는 실패를 화면마다 다른 문구로 쓴다
useMutation({ onError: () => toast.error('저장하지 못했어요. 다시 시도해 주세요') });
// ✅
useMutation({ onError: () => toast.error(NO_ACTION_ERROR_MESSAGE) });
// ✅ 사용자가 고칠 수 있는 실패는 분류해서 구체적으로 안내한다
useMutation({
  onError: (error) => toast.error(error instanceof DomainFailure ? error.message : NO_ACTION_ERROR_MESSAGE),
});
```

## 구성 요소

에러 처리의 실제 구현은 코드가 단일 출처다. 아래는 각 요소의 역할만 적는다.

- 쓰기 보조: `throwOnError`와 `executeTrackedWrite`가 Supabase 쓰기의 실패를 에러 클래스로 바꿔 던진다. 네트워크 실패는 `SupabaseNetworkError`, 그 밖의 Postgres 에러는 `SupabaseWriteError`다. RLS 거부(코드 `42501`)는 별도 fingerprint로 묶인다.
- 전역 추적: `QueryCache`와 `MutationCache`의 `onError`가 실패한 쿼리와 mutation을 실패 종류에 따라 Sentry로 보고한다. 추가 맥락은 쿼리의 `meta`로 붙인다.
- 컴포넌트 트리 에러: 클래스형 `ErrorBoundary`가 받는다. 라우트 에러는 `PermissionErrorBoundary`가 `errorElement`로 받고, 로더는 `throw new Response(message, { status })`로 403과 503을 구분해 던진다.

## 디버깅

Sentry에서 에러를 읽는 순서는 사용자 맥락, breadcrumb, `supabaseError` 맥락, 태그, fingerprint다.

RLS 위반(`42501`)은 이렇게 좁힌다.

1. 사용자가 인증됐는지(`auth.uid()`)를 확인한다.
2. 해당 테이블의 RLS 정책과 권한 행(`user_board_permissions` 등)을 확인한다.
3. `supabaseError` 맥락의 `operation`으로 어느 쓰기가 실패했는지 찾는다.

`Failed to fetch`와 `Load failed`는 환경 실패다. 코드 결함이 아니라 연결 상태와 서버 상태를 본다.
