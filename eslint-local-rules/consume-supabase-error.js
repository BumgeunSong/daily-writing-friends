/**
 * 에러 핸들링 규칙 4: Supabase 쿼리의 `{ error }`는 반드시 소비한다.
 * 판정은 파일 하나 안에서 끝난다. await 대상 체인에 `.from(` 또는 `.rpc(`가 있으면 Supabase 쿼리로 본다.
 * 체인에 `.throwOnError()`가 있으면 이미 소비된 것으로 본다.
 */
const QUERY_ROOTS = new Set(['from', 'rpc']);

function chainMethodNames(node) {
  const names = [];
  let current = node;
  while (current) {
    if (current.type === 'CallExpression') {
      current = current.callee;
    } else if (current.type === 'MemberExpression') {
      if (!current.computed && current.property.type === 'Identifier') names.push(current.property.name);
      current = current.object;
    } else if (current.type === 'TSNonNullExpression' || current.type === 'TSAsExpression') {
      current = current.expression;
    } else {
      break;
    }
  }
  return names;
}

function isUnconsumedSupabaseQuery(awaited) {
  const names = chainMethodNames(awaited);
  return names.some((n) => QUERY_ROOTS.has(n)) && !names.includes('throwOnError');
}

function errorProperty(pattern) {
  return pattern.properties.find(
    (p) => p.type === 'Property' && !p.computed && p.key.type === 'Identifier' && p.key.name === 'error',
  );
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Require Supabase query errors to be consumed.' },
    messages: {
      errorUnused:
        'Supabase 쿼리의 error를 받고 쓰지 않습니다. if (error) throw error 또는 throwOnError()로 소비하세요.',
      errorDropped:
        'Supabase 쿼리의 error를 구조분해하지 않아 실패가 조용히 사라집니다. error를 받아 소비하거나 throwOnError()를 쓰세요.',
      resultIgnored:
        'Supabase 쓰기의 결과를 버립니다. error를 소비하거나 throwOnError()/executeTrackedWrite를 쓰세요.',
    },
    schema: [],
  },

  create(context) {
    function checkDeclarator(node) {
      if (node.id.type !== 'ObjectPattern' || node.init?.type !== 'AwaitExpression') return;
      if (!isUnconsumedSupabaseQuery(node.init.argument)) return;
      if (node.id.properties.some((p) => p.type === 'RestElement')) return;

      const prop = errorProperty(node.id);
      if (!prop) {
        context.report({ node, messageId: 'errorDropped' });
        return;
      }
      if (prop.value.type !== 'Identifier') return;
      const variable = context.sourceCode
        .getDeclaredVariables(node)
        .find((v) => v.name === prop.value.name);
      const used = variable?.references.some((ref) => !ref.init);
      if (!used) context.report({ node: prop, messageId: 'errorUnused' });
    }

    return {
      VariableDeclarator: checkDeclarator,
      ExpressionStatement(node) {
        if (node.expression.type !== 'AwaitExpression') return;
        if (isUnconsumedSupabaseQuery(node.expression.argument)) {
          context.report({ node, messageId: 'resultIgnored' });
        }
      },
    };
  },
};
