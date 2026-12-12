import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/*
 * service role 격리 규칙.
 * 플랫 설정은 같은 규칙을 여러 블록에서 합치지 않고 마지막 블록이 통째로 덮어쓴다.
 * 그래서 블록마다 `isolation()`으로 전체 설정을 만들고, 예외 파일에만 필요한 구멍을 연다.
 *
 * 금지 목록
 *  - SERVICE_ROLE 이름을 가진 식별자나 문자열(process.env.X, process.env["X"], 구조 분해 모두)
 *  - `createClient`를 `@supabase/supabase-js`에서 가져오기(네임스페이스 import 포함)
 *  - `service-client` 모듈 가져오기
 *  - 동적 `import()`와 `require()`(정적 import 검사를 우회하는 길)
 * 허용 위치
 *  - service-client.ts: 키를 읽고 클라이언트를 만드는 단 하나의 모듈
 *  - run-admin-tool.ts: service-client를 가져오는 단 하나의 모듈(admin 검사 뒤에만 부른다)
 *  - lib/app/supabase.ts: 사용자 토큰용 createClient
 */
const SERVICE_ROLE_MESSAGE = "service role 키는 lib/admin/service-client.ts에서만 읽는다.";
const DYNAMIC_LOAD_MESSAGE = "동적 import와 require는 쓰지 않는다. 격리 규칙을 우회할 수 있다.";

function isolation({ createClient = false, serviceClient = false, serviceRoleName = false, dynamicLoad = false, adminDir = false }) {
  const paths = createClient
    ? []
    : [
        {
          name: "@supabase/supabase-js",
          importNames: ["createClient"],
          allowTypeImports: true,
          message: "createClient는 lib/app/supabase.ts(사용자 토큰)와 lib/admin/service-client.ts(service role)에서만 쓴다.",
        },
      ];
  const patterns = [
    ...(serviceClient
      ? []
      : [{ group: ["**/service-client", "**/service-client.ts"], message: "service-client는 lib/admin/run-admin-tool.ts만 가져온다." }]),
    ...(adminDir
      ? [{ group: ["**/admin/*", "@/lib/admin/*"], message: "읽기 경로(lib/app)는 lib/admin을 가져오지 않는다." }]
      : []),
  ];
  const syntax = [
    ...(serviceRoleName
      ? []
      : [
          { selector: "Identifier[name=/SERVICE_ROLE/i]", message: SERVICE_ROLE_MESSAGE },
          { selector: "Literal[value=/SERVICE_ROLE/i]", message: SERVICE_ROLE_MESSAGE },
          { selector: "TemplateElement[value.raw=/SERVICE_ROLE/i]", message: SERVICE_ROLE_MESSAGE },
        ]),
    ...(dynamicLoad
      ? []
      : [
          { selector: "ImportExpression", message: DYNAMIC_LOAD_MESSAGE },
          { selector: "CallExpression[callee.name='require']", message: DYNAMIC_LOAD_MESSAGE },
        ]),
  ];
  return {
    "no-restricted-imports": ["error", { paths, patterns }],
    // 옵션 없는 ["error"]는 앞 블록의 옵션을 물려받으므로 비었을 때는 끈다.
    "no-restricted-syntax": syntax.length > 0 ? ["error", ...syntax] : "off",
  };
}

// 설정 파일은 규칙 문구에 금지어를 적으므로 제외한다. 앱 코드(ts, tsx)만 대상이다.
const sources = ["**/*.{ts,tsx}"];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { files: sources, rules: isolation({}) },
  { files: ["lib/app/**/*.{ts,tsx}"], rules: isolation({ adminDir: true }) },
  { files: ["lib/app/supabase.ts"], rules: isolation({ createClient: true, adminDir: true }) },
  { files: ["lib/admin/service-client.ts"], rules: isolation({ createClient: true, serviceRoleName: true }) },
  { files: ["lib/admin/run-admin-tool.ts"], rules: isolation({ serviceClient: true }) },
  // 격리 규칙을 검사하는 테스트는 우회 코드를 문자열로 들고 있고, 모듈을 모의(mock)하려고 서비스 클라이언트를 가져온다.
  { files: ["**/*.test.ts"], rules: isolation({ serviceClient: true, serviceRoleName: true, dynamicLoad: true }) },
  // Override default ignores of eslint-config-next.
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
