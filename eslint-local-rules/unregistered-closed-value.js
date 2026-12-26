import { resolveRegistered } from './lib/registered-closed-values.js';

const DECISION_NAME_PATTERN = /permission|visibility|role|consent|access/i;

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
      if (DECISION_NAME_PATTERN.test(name) && !registered.has(name)) {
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
