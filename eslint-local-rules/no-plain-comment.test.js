import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './no-plain-comment.js';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2022,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const LINK = 'https://example.com/docs';

ruleTester.run('no-plain-comment', rule, {
  valid: [
    { code: 'const a = 1;' },
    { code: '/** 값이다. */\nexport const a = 1;' },
    { code: '/** 함수다. */\nfunction f() {}' },
    { code: '/** 클래스다. */\nexport class A {\n  /** 필드다. */\n  x = 1;\n  /** 메서드다. */\n  m() {}\n}' },
    { code: '/** 타입이다. */\nexport type T = string;\n/** 인터페이스다. */\ninterface I {\n  /** 속성이다. */\n  a: string;\n}' },
    { code: 'const o = {\n  /** 속성이다. */\n  a: 1,\n};' },
    { code: 'function f() {\n  /** 지역 값이다. */\n  const a = 1;\n  return a;\n}' },
    { code: '/// <reference types="vite/client" />\nconst a = 1;' },
    { code: '#!/usr/bin/env node\nconst a = 1;' },
    { code: '/** @file 모듈 설명이다. */\nimport x from "x";' },
    { code: `function f() {\n  /** @external 서버가 빈 문자열을 null로 돌려준다 ${LINK} */\n  return 1;\n}` },
    { code: `const c = <div>{/** @external 브라우저가 폭을 0으로 보고한다 ${LINK} */}</div>;` },
    { code: '// eslint-disable-next-line no-console -- 서버 로그라 콘솔이 필요하다\nconsole.log(1);' },
    { code: 'const a = 1; // eslint-disable-line no-console -- 서버 로그다' },
    { code: '/* eslint-disable no-console -- 서버 로그 파일이다 */\nconsole.log(1);' },
    { code: '// @ts-expect-error 라이브러리 타입이 틀렸다\nconst a: string = 1;' },
    { code: '// prettier-ignore\nconst a = [ 1,2 ];' },
    { code: 'type T = {\n  /** 호출이다. */\n  (x: number): void;\n};' },
    { code: 'const m = import(/* webpackChunkName: "x", webpackMode: "lazy" */ "./x");' },
    { code: '/* istanbul ignore next */\nconst a = 1;' },
    { code: '/** 인덱스다. */\ninterface I {\n  /** 키다. */\n  [k: string]: number;\n}' },
    { code: 'const m = import(/* webpackChunkName: "x" */ "./x");' },
  ],
  invalid: [
    { code: 'const m = import(/* webpackChunkName: "이 모듈은 느려서 나눴다" */ "./x");', errors: [{ messageId: 'plainComment' }] },
    { code: 'const m = import(/* webpackNote: "note" */ "./x");', errors: [{ messageId: 'plainComment' }] },
    { code: 'const m = import(/* webpackIgnore: [이 코드는 옛날 것이다] */ "./x");', errors: [{ messageId: 'plainComment' }] },
    { code: '/* webpackChunkName: "x", 이 모듈은 느려서 나눴다 */\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: '// @ts-check 이 파일은 이런저런 설명이다\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: '// @ts-ignore .\nconst a = 1;', errors: [{ messageId: 'directiveWithoutReason' }] },
    { code: '// prettier-ignore 정렬이 의미 있는 배열이다\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: '/// <reference types="x" /> 긴 설명이다\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: '// 설명\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: 'const a = 1; // 설명', errors: [{ messageId: 'plainComment' }] },
    { code: '/* 설명 */\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: 'const c = <div>{/* 설명 */}</div>;', errors: [{ messageId: 'plainComment' }] },
    { code: '// TODO: 고친다\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: '//// <reference types="x" />\nconst a = 1;', errors: [{ messageId: 'plainComment' }] },
    { code: '// eslint-disable-next-line no-console\nconsole.log(1);', errors: [{ messageId: 'directiveWithoutReason' }] },
    { code: '// @ts-expect-error\nconst a: string = 1;', errors: [{ messageId: 'directiveWithoutReason' }] },
    { code: '// @ts-ignore\nconst a: string = 1;', errors: [{ messageId: 'directiveWithoutReason' }] },
    {
      code: 'function f() {\n  /** 본문 설명이다. */\n  doIt();\n}',
      errors: [{ messageId: 'jsdocNotOnDeclaration' }],
    },
    { code: 'const c = <div>{/** 설명 */}</div>;', errors: [{ messageId: 'jsdocNotOnDeclaration' }] },
    { code: 'const a = 1;\n/** 파일 끝 설명이다. */', errors: [{ messageId: 'jsdocNotOnDeclaration' }] },
    { code: 'const a = 1;\n/** @file 두 번째 위치다. */\nimport x from "x";', errors: [{ messageId: 'jsdocNotOnDeclaration' }] },
    { code: `/** @external 링크가 없다 */\nconst a = 1;`, errors: [{ messageId: 'externalWithoutReasonOrLink' }] },
    { code: `/** @external ${LINK} */\nconst a = 1;`, errors: [{ messageId: 'externalWithoutReasonOrLink' }] },
    { code: '/** @external */\nconst a = 1;', errors: [{ messageId: 'externalWithoutReasonOrLink' }] },
  ],
});
