import { resolveRegistered } from './lib/registered-closed-values.js';

/**
 * 에러 핸들링 규칙 6 보조: 결정 값처럼 보이는 이름의 타입이 레지스트리에 없으면 경고한다.
 * 이름 휴리스틱이라 완전하지 않다. 오탐은 `eslint-disable-next-line`과 이유로 넘긴다.
 */
const DECISION_WORDS = /permission|visibility|role|consent|access/i;

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Warn when a decision-like type is not in the closed-value registry.' },
    messages: {
      unregistered:
        '{{name}}은 결정 값처럼 보입니다. 맞다면 *.closedValues.ts에 등록하고 parseClosed로 만드세요. 표시 전용이면 이 경고를 이유와 함께 끄세요.',
    },
    schema: [{ type: 'object', properties: { registeredTypes: { type: 'array', items: { type: 'string' } } }, additionalProperties: false }],
  },

  create(context) {
    const registered = resolveRegistered(context);

    function check(node) {
      const name = node.id.name;
      if (DECISION_WORDS.test(name) && !registered.has(name)) {
        context.report({ node: node.id, messageId: 'unregistered', data: { name } });
      }
    }

    return {
      TSTypeAliasDeclaration: check,
      TSInterfaceDeclaration: check,
      TSEnumDeclaration: check,
    };
  },
};
