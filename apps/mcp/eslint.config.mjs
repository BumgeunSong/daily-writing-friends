import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // 읽기 경로는 service role 클라이언트에 닿을 수 없다. 쓰기 도구는 lib/admin에서 admin 검사 뒤에만 만든다.
    files: ["lib/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/admin/*", "@/lib/admin/*"],
              message: "읽기 경로(lib/app)는 service role 클라이언트를 쓸 수 없다. 쓰기 도구는 lib/admin에 둔다.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
