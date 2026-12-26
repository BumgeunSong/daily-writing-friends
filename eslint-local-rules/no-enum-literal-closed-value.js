const DECISION_NAME_PATTERN = /visibility|role|permission|consent|access/i;

function declaredName(node) {
  let current = node.parent;
  while (current?.type === 'MemberExpression' || current?.type === 'CallExpression') current = current.parent;
  if (current?.type === 'VariableDeclarator' && current.id.type === 'Identifier') return current.id.name;
  if (current?.type === 'Property' && current.key.type === 'Identifier') return current.key.name;
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Warn when a decision-like name is built from a z.enum string-literal array.' },
    messages: {
      enumLiteral:
        '결정 값처럼 보이는 이름({{name}})을 z.enum 문자열 배열로 만들었습니다. 별도 type(TS enum 또는 as const 객체)을 먼저 정의하고 z.nativeEnum으로 참조하세요. 표시 전용이면 이유와 함께 끄세요.',
    },
    schema: [],
  },

  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        const isZodEnum =
          callee.type === 'MemberExpression' &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'z' &&
          callee.property.name === 'enum';
        if (!isZodEnum || node.arguments[0]?.type !== 'ArrayExpression') return;
        const name = declaredName(node);
        if (name && DECISION_NAME_PATTERN.test(name)) {
          context.report({ node, messageId: 'enumLiteral', data: { name } });
        }
      },
    };
  },
};
