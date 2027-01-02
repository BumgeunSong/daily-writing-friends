# 웹 호스팅 이전 계획: Firebase Hosting에서 Vercel로

이슈 #903. 이 문서는 1차 범위의 산출물이다. DNS와 production 도메인 연결은 owner 승인 전에 하지 않았다. 베이킹 뒤 Hosting 배포 제거는 아래 "전환 후 정리" 절에 있다.

## 현재 상태 (2026-12-26 측정)

- 도메인 `dailywritingfriends.com`: 레지스트라와 네임서버가 GoDaddy(`ns35/36.domaincontrol.com`).
- apex: `A 199.36.158.100`, TTL 600. Firebase Hosting 주소다.
- `www`: `CNAME artico-app-4f9d4.web.app.`
- apex `TXT "hosting-site=artico-app-4f9d4"`: Firebase 도메인 소유 확인용. 전환 직후에는 지우지 않는다.
- `admin.dailywritingfriends.com`은 이미 Vercel에 있다. 이 레코드는 건드리지 않는다.
- Vercel 팀 `bumgeunsongs-projects`에 도메인 `dailywritingfriends.com`이 이미 등록돼 있다(Third Party 네임서버).

## 준비된 것

- Vercel 프로젝트 `daily-writing-friends-web` (id `prj_czQ0iCMtjkQDq33dm9IkiytbzCQL`, team id `team_c3MvZOSjB7jQF8IHatEHq7UM`).
  - Root Directory `apps/web`, 소스 밖 파일 포함(워크스페이스 설치), Node 22.x, Framework 없음.
  - Git 연결 없음. `apps/web/vercel.json`의 `git.deploymentEnabled: false`로 자동 배포도 꺼 뒀다.
  - Production 도메인 연결 없음. `*.vercel.app` 주소는 SSO 보호 상태다.
- `apps/web/vercel.json`: SPA rewrite와 캐시 헤더.
- 빌드 환경변수(Production, Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_FIREBASE_{API_KEY,AUTH_DOMAIN,PROJECT_ID,STORAGE_BUCKET,MESSAGING_SENDER_ID,APP_ID}`. 값은 GitHub secrets와 같다(Supabase 값은 prod 번들에서 일치를 확인했다). 모두 브라우저에 노출되는 공개 값이라 `config` 타입으로 넣었다.
  - 코드가 읽지만 CI에도 없는 변수: `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_SENTRY_TRACES_SAMPLE_RATE`, `VITE_USE_*`, `VITE_EMULATOR_*`. 현재 prod와 같게 비워 둔다.
  - `SENTRY_AUTH_TOKEN`은 Vercel에 넣지 않는다. 아래 Sentry 절 참고.
- 검증 도구: 전환 전 헤더 비교와 smoke 스크립트를 썼다(아래 "전환 후 정리"에서 삭제). 프리뷰 보호 우회(`VERCEL_BYPASS_SECRET`) 코드는 뺐다.

## 헤더 동작 차이 (중요)

당시 Firebase Hosting prod는 `firebase.json`의 의도와 다르게 동작했다. 모든 경로가 `max-age=0, must-revalidate`였다. `/assets/*`와 이미지도 마찬가지였다. 마지막 `**` 규칙이 앞 규칙을 덮어썼다.
`vercel.json`은 의도대로 동작하도록 세 규칙이 서로 겹치지 않게 썼다.

| 경로 | 당시 Firebase Hosting prod | Vercel |
|---|---|---|
| `/assets/*` | max-age=0 | 1년 immutable |
| 이미지 확장자(`jpg jpeg gif png webp svg`) | max-age=0 | 1년 |
| 그 외 | max-age=0 | max-age=0, must-revalidate |
| 없는 `/assets/*` | index.html 200 | 404 |

- 해시 없는 `public/` 이미지(`writing_girl.webp` 등)를 같은 이름으로 교체하면 브라우저가 최대 1년 옛 파일을 쓴다. 교체할 때는 파일명을 바꾼다.
- 없는 `/assets/*`는 HTML 대신 404를 준다. 배포 사이에 사라진 청크를 HTML로 받아 파싱 오류가 나는 일을 막는다. 이 404에도 immutable 헤더가 붙는다(Vercel이 상태와 무관하게 헤더를 붙인다). 해시 URL이라 실해는 작다.
- 이미지 확장자의 없는 파일은 index.html에 1년 캐시가 붙는다. Firebase 의도 설정과 같은 동작이다.
- 부수 차이: Vercel은 정적 응답에 `access-control-allow-origin: *`를 붙이고, `.json`과 `.js`의 `content-type` 표기가 조금 다르다.

## Sentry 소스맵 업로드

지금은 GitHub Actions의 빌드 step이 `SENTRY_AUTH_TOKEN`으로 올린다. `vite.config.ts`는 `CI === 'true'`일 때만 업로드한다. Vercel 빌드의 `CI`는 `1`이라 Vercel 안에서는 업로드되지 않는다.
따라서 이전 후에도 업로드는 GitHub Actions에서 한다. 배포 파이프라인을 이렇게 바꾼다.

1. Actions가 `vercel pull`, `vercel build --prod`를 돈다. 이때 `CI=true`, `SENTRY_AUTH_TOKEN`, `SENTRY_RELEASE_SHA`를 env로 준다. 빌드에서 소스맵이 올라간다.
2. `vercel deploy --prebuilt --prod`로 같은 산출물을 올린다. 올린 소스맵과 배포 번들이 같은 빌드에서 나온다.

대안인 Vercel Git 빌드는 소스맵이 따로 올라가지 않아 릴리스와 번들이 어긋난다. 채택하지 않는다.
workflow는 아래 "배포 workflow" 절에 있다. 필요한 GitHub secrets: `VERCEL_TOKEN`(owner 발급), `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`(위 id).

## 비용

계정 플랜은 `vercel teams ls`와 팀 API로 읽었다: **Hobby**, 팀 멤버 seat 과금 없음. 변경하지 않았다.

| 항목 | 한도 또는 단가(출처) | 예상 사용 | 판단 |
|---|---|---|---|
| 플랜 | Hobby $0. Pro는 seat당 월 $20(Vercel 공개 가격, 이 세션에서 미확인) | | **상업 이용이면 Hobby 약관 위반 가능. owner 확인 필요** |
| CDN 요청 | 월 1M (`vercel pricing`) | 아래 가정에서 월 약 17만 | 여유 |
| Fast Data Transfer | 월 100 GB (`vercel pricing`) | 월 약 5~6 GB | 여유 |
| 빌드 시간 | 동시 빌드 1(팀 API `concurrentBuilds`), 월 한도 분은 미확인 | 프리뷰 배포의 Vercel 빌드 약 1분 20초(실측), main 머지당 1회 | 사전 빌드 방식이면 Vercel 빌드 분은 거의 쓰지 않음 |
| 함수 호출 | 월 1M | 0 (정적 SPA, 함수 없음) | 없음 |
| 이미지 최적화 | 변환 5K, 캐시 읽기 300K | 0 (`/_vercel/image` 안 씀) | 없음 |
| Firebase Hosting | Spark 무료: 저장 10 GB, 전송 약 10 GB/월 | 현재 사용량은 콘솔 확인 필요 | 이전하면 Hosting 비용 소멸 |
| 도메인, DNS | 도메인은 GoDaddy 소유, DNS도 GoDaddy 유지 | 변화 없음 | $0 증가 |

예상 사용 산식은 다음이다. 가입자 188명(Supabase `auth.users`), 최근 30일 로그인 21명, 7일 9명이다. 보수적으로 188명이 월 30회 방문, 방문당 1 MB, 방문당 요청 30건으로 잡는다. 초기 로드 JS와 CSS는 brotli로 약 222 KB(prod 실측)다.
실제 Firebase 트래픽은 콘솔에서 확인하지 못했다. 위 수치는 가입자 수 기반 추정이다.

**결론: 사용량 기준 추가 비용은 $0 예상이다. 불확실한 점은 하나, Hobby 플랜의 상업 이용 제한이다.** 서비스가 수익 사업이면 Pro 월 $20(seat 1)이 새 비용이 된다.

## DNS 전환 계획

전환은 owner가 정한 시각에 한다. 아래는 순서다.

### D-2 이전: 선행

1. owner: Supabase Auth Redirect URLs에 Vercel 프리뷰 주소를 넣고 프리뷰에서 Google 로그인을 실제로 확인한다(1차 검증에서는 로그인 화면 렌더와 Supabase 요청 응답까지만 확인했다). prod 도메인은 이미 허용돼 있어 전환 후 추가 작업이 없다.
2. owner: 위 비용 절의 플랜 문제를 결정한다.
3. 배포 파이프라인: `vercel-web-deploy.yml`은 추가돼 있다. owner가 secrets 3개를 넣고 `workflow_dispatch`로 첫 실행을 확인한다.
4. Firebase 쪽 도메인 구성 확인: 커스텀 도메인 `dailywritingfriends.com`과 `www`가 어떻게 걸려 있는지 콘솔에서 본다.

### D-2: TTL 선인하

GoDaddy에서 apex `A`와 `www CNAME`의 TTL을 600에서 300으로 낮춘다(GoDaddy 최소 600일 수 있다. 그 경우 600 그대로 쓰고 전환 후 대기 시간을 10분으로 본다). 이전 TTL(600) 이상 기다린 뒤 다음 단계로 간다.

### 전환 시각 D

권장: 트래픽이 가장 낮은 시간대(새벽). 담당자 한 명이 즉시 롤백할 수 있어야 한다.

1. Vercel 프로젝트에 도메인 `dailywritingfriends.com`과 `www`를 추가한다(이 시점에는 DNS가 Firebase를 가리키므로 서비스 영향 없음).
2. 최신 main으로 production 배포를 올리고 `*.vercel.app` 주소에서 헤더 비교와 smoke를 다시 돌린다.
3. GoDaddy에서 apex `A`를 Vercel이 안내하는 값(보통 `76.76.21.21`)으로, `www CNAME`을 `cname.vercel-dns.com.`으로 바꾼다. 정확한 값은 Vercel 프로젝트의 Domains 화면이 보여 주는 값을 쓴다.
4. 인증서는 DNS가 Vercel을 가리킨 뒤 발급된다. 전환 직후 수 분은 인증서 오류가 날 수 있다(발급 소요 시간은 미검증).
5. `dig`로 전파를 보고, production 응답의 `x-vercel-id` 헤더로 Vercel이 응답하는지 확인한다.
6. smoke: 로그인, 글 목록, 글 상세 딥링크 새로고침, 글쓰기, 이미지 업로드, 알림 이동.

### 롤백

- 방법: apex `A`를 `199.36.158.100`, `www CNAME`을 `artico-app-4f9d4.web.app.`으로 되돌린다. TTL이 300이면 약 5분 안에 대부분 복귀한다.
- 조건: 롤백 대상이 낡지 않도록 **베이킹 기간(최소 1주) 동안 `firebase-hosting-merge.yml`의 Hosting 배포를 유지하고 Vercel에도 같이 배포했다.** 베이킹 뒤 Hosting 배포를 제거했으므로 지금 Firebase로 되돌리면 마지막 Hosting 배포 시점 코드로 돌아간다.
- 판단 기준(예: smoke 실패, Sentry 오류율 급증)은 owner가 전환 시각에 정한다.

### 전환 후 정리 (베이킹 뒤)

- `firebase-hosting-merge.yml`에서 Hosting 배포 step을 제거하고, Storage rules 배포를 `.github/workflows/firebase-storage-rules-deploy.yml`(workflow 이름 `Deploy Storage Rules on merge`)로 분리했다. `concurrency: firebase-prod-deploy`와 "main의 tip일 때만 배포" 검사를 그대로 옮겼다.
- `firebase.json`에서 `hosting`과 `emulators.hosting` 블록을 제거했다. Storage rules 배포와 Storage 에뮬레이터가 `storage` 설정을 쓰므로 `storage`와 `extensions`는 남긴다.
- `firebase/cors.json`의 `https://artico-app-4f9d4.web.app` origin은 Hosting을 끄면 불필요해진다. 이 파일을 읽는 코드나 workflow는 없고, 실제 버킷 CORS는 `gsutil`로 따로 적용한다. 레거시 도메인이 아직 서빙되는지 확인하지 않았으므로 origin은 지우지 않고 owner 판단으로 남긴다.
- 보호 우회 비밀(자동화용): 스크립트에서 `VERCEL_BYPASS_SECRET` 헤더 코드를 제거했다. Vercel 프로젝트 보호 우회 비밀 자체는 owner가 Vercel에서 폐기한다. 값은 저장소에 없다.
- 호스팅 이전용 스크립트(헤더 비교, smoke)는 삭제했다. Hosting 배포가 없어져 헤더 비교는 비교할 기준 배포가 없고, smoke는 기존 Playwright e2e와 겹친다. 삭제 전에 `package.json`, workflow, 문서에서 참조가 없는지 확인했다.

## 1차 검증 결과 요약

- 프리뷰: 라우팅(딥링크), 로그인 화면, 이미지, 콘솔 에러, Supabase 요청이 모바일 390과 데스크톱 1280 모두 통과했다. 현재 prod에서도 같은 smoke가 통과한다.
- 헤더: 위 표대로 의도한 차이만 나왔다. 원본 출력은 PR 본문에 있다.
- 미검증: Google OAuth 실제 로그인(프리뷰 URL이 Supabase 허용 목록에 없다), 전환 시 인증서 발급 시간, Firebase 실트래픽.

## 배포 workflow

`.github/workflows/vercel-web-deploy.yml`이 main push와 `workflow_dispatch`에서 위 파이프라인(`vercel pull`, `build --prod`, `deploy --prebuilt --prod`)을 돈다.

- secrets(`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`)가 하나라도 없으면 첫 step이 notice를 남기고 나머지를 건너뛴다. job은 성공으로 끝난다.
- 배포 대상은 production 환경이다. DNS 전환으로 apex `A`와 `www` `CNAME`이 Vercel을 가리킨다.
- 베이킹 기간(최소 1주) 동안은 `firebase-hosting-merge.yml`이 Firebase Hosting에도 이중 배포했다. 지금은 Hosting 배포를 제거해 Vercel에만 배포한다(아래 "전환 후 정리").
- Vercel CLI는 프리뷰 검증에 쓴 `69.1.0`으로 고정했다.
- `vercel build`가 `vercel.json`(rewrite, 헤더)을 따르고 Vite 빌드 안에서 Sentry 플러그인이 도는 것은 로컬에서 확인했다. Actions 러너에서의 첫 실행은 secrets 등록 뒤 `workflow_dispatch`로 확인한다(기본 브랜치에 파일이 있어야 dispatch가 된다).

## 배포 건수 절감 (Hobby 일일 한도)

Hobby 팀은 API 배포가 24시간에 100건으로 제한된다. `daily-writing-friends-admin`과 `daily-writing-friends-mcp`는 Git 연동이라 main 머지와 PR push마다 빌드된다. 취소된 빌드도 건수에 들어간다.

- 두 프로젝트의 "영향받은 프로젝트만 배포" 설정(`enableAffectedProjectsDeployments`)은 이미 켜져 있다. 그래도 문서만 바꾼 main 커밋이 빌드됐다. 그래서 각 앱의 `vercel.json`에 `ignoreCommand`를 둔다.
- `ignoreCommand`는 직전 커밋과 비교해 앱 디렉터리, 루트 `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `.npmrc`, `packages/`에 변경이 없으면 빌드를 건너뛴다(종료 코드 0). 비교가 실패하면(얕은 클론에 `HEAD^`가 없을 때 등) 0이 아니므로 빌드한다. 의존 경로를 늘릴 때는 두 파일을 같이 고친다.
- `HEAD^`와 `HEAD`만 비교한다. main은 squash 머지만 허용하므로 main에서는 커밋 하나가 변경 전체다. PR 브랜치에서 여러 커밋을 한 번에 push하면 마지막 커밋만 본다. 앞 커밋이 앱을 바꿨고 마지막이 안 바꿨으면 프리뷰가 건너뛰어진다. production에는 영향이 없다.
- `vercel-web-deploy.yml`은 `apps/web`, `packages`, 루트 의존 파일, 이 workflow 파일이 바뀐 main push에서만 돈다. 걸러진 push는 run이 만들어지지 않아 실패로 보이지 않는다. `workflow_dispatch`는 그대로다.
- Firebase Hosting 배포(`firebase-hosting-merge.yml`)는 GitHub Actions에서 Firebase로 올리므로 Vercel 배포 건수와 무관했다. 지금은 제거했다.
