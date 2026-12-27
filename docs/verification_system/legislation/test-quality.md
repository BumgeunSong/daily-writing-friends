# 테스트 품질

테스트가 실패를 잡는 힘을 지키는 법을 정한다.

- 상태: 구조와 플러그인 recommended 적용은 확정. 테스트 전용 규칙은 `미정`.
- 열린 질문: 테스트 전용 규칙 후보(테스트 안 조건문 등), raw `vi` 위반의 이행 순서와 error 승격 시점.
- 상위 문서: [마스터 플랜](../master-plan.md)
- 형식: [규칙 형식](./rule-format.md)

## 테스트 영역은 한 곳에서 정의한다

테스트 영역의 파일 glob은 `TEST_FILE_GLOBS`에만 둔다. 프로덕션 린트(메인 config, 에러 핸들링 config)는 이 목록을 제외 목록으로 가져다 쓴다. 테스트 린트는 이 목록만 본다.

- 이유: 영역 정의가 두 곳에 있으면 한쪽만 고쳐졌을 때 파일이 어느 규칙 세트에도 안 걸리거나 둘 다에 걸린다. 한 곳이면 영역을 넓히거나 좁히는 변경이 한 줄로 끝난다.
- 구현체: `TEST_FILE_GLOBS`. 실제 `src` 파일마다 프로덕션과 테스트 린트 중 정확히 한 곳에만 걸리는지는 `test-quality:test`의 영역 일치 테스트가 확인한다.
- glob은 디렉터리 전체가 아니라 확장자까지 쓴다. `dir/**`로 끝나는 glob은 ESLint가 파일을 대상으로 잡지 않아 어느 린트에도 안 걸리는 틈이 생긴다.
- 루트 `tests/`(Playwright e2e)는 이 영역에 속하지 않는다. 앱 코드와 분리된 도구 코드라 메인 린트가 이미 제외하고, 테스트 린트도 `apps/web` 안만 본다. 포함할지는 `아직 정하지 않은 것`에 둔다.

## 테스트는 별도 규칙 세트로 린트한다

프로덕션 규칙 세트에 테스트를 섞지 않는다. 테스트 전용 config가 따로 있고, 로컬에서는 `lint:test`로 돌린다.

- 이유: 테스트는 코드 모양이 다르다. 한 세트로 묶으면 프로덕션 규칙을 테스트에 맞춰 흐리거나 테스트의 오탐이 프로덕션 규칙 신뢰를 깎는다. 세트를 나누면 어느 쪽 규칙을 바꿔도 다른 쪽이 흔들리지 않는다.
- 구현체: 테스트 전용 ESLint config. 프로덕션과 공유하는 표준 규칙(`PROJECT_RULES`)과 경계 규칙(`PROJECT_BOUNDARY_CONFIGS`, `local/*`와 import 제한)은 같은 모듈에서 가져와 두 config가 어긋나지 않는다. 경계 규칙은 테스트에서도 끄지 않는다.

## 공식 플러그인의 recommended를 켠다

`eslint-plugin-testing-library`(react 프리셋)와 `@vitest/eslint-plugin`의 recommended를 테스트 영역에서 켠다. 프로젝트 표준 규칙도 프로덕션과 같은 수준으로 켠다.

- 이유: 테스트 품질 규칙을 직접 쓰고 유지하면 규칙마다 구현과 오탐 관리 비용이 든다. 플러그인이 이미 관리하는 규칙을 켜면 우리가 쓸 코드는 config 한 줄이다.
- 구현체: 테스트 전용 ESLint config.

## 끄는 규칙은 이유를 코드로 적는다

테스트에서 끄는 규칙은 `RULES_TURNED_OFF_IN_TESTS`에 `규칙: 이유`로만 적을 수 있다. 이유가 비었거나 문자열이 아니면 config를 로드할 때 던진다.

- 이유: 이유 없는 off는 왜 껐는지 아무도 모른 채 남아 규칙이 조용히 죽는다. 주석은 린트도 컴파일도 되지 않아 빠뜨려도 알 수 없다. 이유를 값으로 강제하면 끄는 일이 곧 이유를 쓰는 일이 되고, 목록 하나로 꺼진 규칙 전체를 한눈에 본다.
- 구현체: `turnOffWithReasons`. 빈 이유가 던지는지는 `test-quality:test`가 확인한다.

## 테스트에서 끄거나 완화한 규칙

켜 둔 규칙이 기본이고, 아래만 다르다.

- `testing-library/render-result-naming-convention`은 끈다. 우리 render 헬퍼가 `userEvent.setup()` 결과를 `user`로 돌려주는 것을 이름만 보고 오탐하고, 이 이름을 지켜서 막히는 버그가 없다. 이유는 config의 `RULES_TURNED_OFF_IN_TESTS`에 같은 문장으로 있다.
- `max-lines-per-function`은 끄지 않고 임계값을 올린다(`MAX_LINES_PER_TEST_FUNCTION`). 이유: `describe`는 케이스 수만큼 길어지는 게 정상이라 프로덕션 기준을 그대로 대면 오탐이 쌓인다. 반대로 끄면 한 테스트나 헬퍼가 끝없이 커져도 아무도 모른다. 값은 정한 시점에 `it`과 헬퍼 함수가 전부 안에 들고 `describe`만 넘는 선으로 골랐다. 선을 넘는 `describe`는 기준선에 담아 늘지 못하게 하고, 새 `it`이나 헬퍼가 넘으면 기준선 검사가 막는다.
- `no-empty-function`, `no-non-null-assertion`을 포함한 나머지 규칙은 프로덕션과 같은 수준으로 켠다.

끄는 규칙을 더하려면 `RULES_TURNED_OFF_IN_TESTS`에 이유와 함께 적는다. 임계값을 바꾸면 기준선도 같이 갱신한다.

## eslint-disable는 이유를 적는다

테스트 영역에서 `eslint-disable`을 쓰려면 `-- 이유`를 적어야 하고, 규칙 이름 없는 전체 disable은 막는다. 더 이상 필요 없는 disable은 오류다.

- 이유: 주석으로 규칙을 끄면 `turnOffWithReasons`의 이유 강제를 우회하고 위반이 사라진 것처럼 보여 기준선이 거짓으로 낮아진다. 이유를 필수로 하면 우회도 검색 가능한 이유를 남긴다.
- 구현체: 테스트 config의 `eslint-comments` 규칙(`require-description`, `no-unlimited-disable`)과 `reportUnusedDisableDirectives`.
- 한계: 이유의 내용이 타당한지는 리뷰가 본다.

## 위반은 테스트 기준선에 담고 줄기만 한다

테스트 영역의 린트 위반(경고 포함)은 `test-quality` 기준선 파일에 규칙별, 파일별 건수로 기록한다. 새 위반이 생기거나 건수가 늘면 `pnpm test-quality:check`가 실패하고 CI가 막는다. 위반을 고쳐 건수가 줄면 `pnpm test-quality:update`로 낮춘다. 규칙을 새로 켜서 기준선이 늘어야 할 때만 `pnpm test-quality:seed`로 덮어쓰고, 늘어난 diff는 리뷰가 본다.

- 이유: 규칙을 켜는 날 기존 위반을 전부 고치게 하면 규칙을 켜는 비용이 커져 켜지 않게 된다. 기준선은 기존 위반을 인정하되 늘리지 못하게 해서 켜는 비용을 없애고, 건수가 줄기만 하므로 개선이 되돌아가지 않는다. 프로덕션 기준선과 파일을 나누면 한쪽의 규칙 변경이 다른 쪽 건수를 흔들지 않는다.
- 구현체: `pnpm test-quality:check`와 `Test Quality Gate` 워크플로. 기준선 비교 로직은 에러 핸들링 기준선과 같은 함수를 쓴다.

## 테스트에서 raw `vi`를 쓰지 않는다

테스트 파일은 `vi`(같은 객체인 `vitest` 포함)를 직접 쓰지 않는다. `vi.fn`, `vi.mock`, `vi.spyOn`, 타이머와 전역 stub 모두 포함하고 예외는 없다. `vi`는 공인 double 경로(`src/test/**`, `setupTest`)에서만 쓴다. 지금은 경고로 켜 두고 기존 위반은 기준선에 담았다.

- 상태: 확정(경고, 기준선). error 승격과 위반 이행은 이후 작업이다.
- 이유: `vi.fn`은 호출 횟수와 인자를 단언하게 만들어 테스트가 구현에 묶인다. 내부를 고치면 사용자가 보는 결과는 그대로인데 테스트가 깨진다. 반대로 mock이 실제 모듈과 어긋나도 초록이어서 실제 버그를 못 막는다. 서버는 msw로, 나머지는 화면에 나타난 결과(토스트, 이동, 목록, msw가 받은 요청)로 단언하면 리팩토링에 강하고 요구사항과 같은 말로 테스트가 쓰인다.
- 구현체: 테스트 config의 `no-restricted-syntax`(import 지점과 식별자 사용 지점. 별칭, namespace import, 변수에 담기, 구조분해도 잡는다). 예외 경로는 `AUTHORIZED_DOUBLE_GLOBS`. 잡히는지와 예외가 열리는지는 `test-quality:test`가 확인한다.
- `shared/ui`(shadcn류)는 테스트하지 않는다.

## 공인 double은 정리와 미등록 입력 에러를 타입으로 강제한다

raw `vi`가 하던 일은 `src/test/doubles`의 공인 double이 맡는다. 새 double은 `installDouble`로만 만든다. 정리 함수를 타입상 필수로 받고 `beforeEach`와 `afterEach`를 대신 등록하므로, 테스트마다 새로 설치되고 반드시 정리된다. 입력에 답하는 double은 `registeredLookup`으로 등록된 입력에만 답하고 그 밖은 던지고, 던진 에러를 호출 코드가 삼켜도 기록을 남겨 그 테스트를 정리 단계에서 실패시킨다.

- 상태: 확정.
- 이유: 정리를 호출자에게 맡기면 한 테스트의 stub이 다음 테스트로 새어 순서에 따라 결과가 바뀐다. 미등록 입력에 기본값으로 답하면 코드가 모르는 입력을 보내도 초록이어서 방어력이 사라진다. 둘 다 규칙을 외우게 하지 않고 시그니처가 강제하게 했다.
- 호출 기록(`calls` 등)은 열지 않는다. 관찰은 화면과 double이 주는 구동용 API(`advance`, `intersect`)로만 한다. 열면 호출 단언이 다시 돌아온다.
- 구현체: `installDouble`, `registeredLookup`, 그리고 `fakeClock`, `installBrowserFakes`, `withEnv`, `renderToaster`. 동작은 같은 디렉터리의 테스트가 확인한다.
- 새 double이 필요하면 raw `vi`를 풀어 주지 말고 이 디렉터리에 추가한다.

## 아직 정하지 않은 것

- 테스트 전용 규칙 후보. 결정적으로 판정되는 것만 넣는다. 의미 판단이 필요한 규칙은 넣지 않는다.
- admin, mcp, Edge Functions, 루트 e2e `tests/`의 테스트로 영역을 넓힐지.
