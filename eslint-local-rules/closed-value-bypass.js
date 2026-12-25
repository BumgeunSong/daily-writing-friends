import { resolveRegistered } from './lib/registered-closed-values.js';

/**
 * 에러 핸들링 규칙 6: 등록된 결정 값은 `parseClosed`로만 만든다.
 * 막는 것: 등록 타입으로 `as` 단언, 열린 쪽 기본값 대체(`?? Registered.X`, `?? 'literal'`),
 * `default`나 `never` 검사가 없는 `switch`.
 * 한계: 타입 정보 없이 이름으로 판정한다. 등록 타입의 필드 이름이 타입 이름을 포함하는 경우만 문자열 기본값을 잡는다.
 */
function typeName(node) {
  return node?.type === 'TSTypeReference' && node.typeName.type === 'Identifier' ? node.typeName.name : null;
}

function leftName(node) {
  if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') return node.property.name;
  return node.type === 'Identifier' ? node.name : null;
}

function mentionsNever(node) {
  let found = false;
  const visit = (current) => {
    if (found || !current || typeof current.type !== 'string') return;
    if (current.type === 'TSNeverKeyword') found = true;
    if (current.type === 'CallExpression' && current.callee.type === 'Identifier' && current.callee.name === 'assertNever') {
      found = true;
    }
    for (const key of Object.keys(current)) {
      if (key === 'parent') continue;
      const value = current[key];
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  };
  visit(node);
  return found;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Registered closed values must be built with parseClosed only.' },
    messages: {
      assertion:
        '{{name}}은 결정 값입니다. `as` 단언은 검증이 아닙니다. 등록한 parse 함수(parseClosed)로 만드세요.',
      openDefault:
        '결정 값에 열린 쪽 기본값을 대체하지 마세요. 알 수 없는 입력은 parseClosed가 닫는 값으로 바꾸고 보고합니다.',
      switchNotClosed:
        '{{name}}을 분기하는 switch에는 never 검사(assertNever)를 하는 default가 있어야 합니다. 값이 추가될 때 컴파일이 깨져야 합니다.',
    },
    schema: [{ type: 'object', properties: { registeredTypes: { type: 'array', items: { type: 'string' } } }, additionalProperties: false }],
  },

  create(context) {
    const registered = resolveRegistered(context);
    if (registered.size === 0) return {};
    const lowered = [...registered].map((n) => n.toLowerCase());

    function checkAssertion(node) {
      const name = typeName(node.typeAnnotation);
      if (name && registered.has(name)) context.report({ node, messageId: 'assertion', data: { name } });
    }

    function isRegisteredMember(node) {
      return (
        node.type === 'MemberExpression' &&
        node.object.type === 'Identifier' &&
        registered.has(node.object.name)
      );
    }

    return {
      TSAsExpression: checkAssertion,
      TSTypeAssertion: checkAssertion,
      LogicalExpression(node) {
        if (node.operator !== '??' && node.operator !== '||') return;
        if (isRegisteredMember(node.right)) {
          context.report({ node, messageId: 'openDefault' });
          return;
        }
        if (node.right.type !== 'Literal' || typeof node.right.value !== 'string') return;
        const name = leftName(node.left)?.toLowerCase();
        if (name && name.length >= 4 && lowered.some((t) => t.includes(name))) {
          context.report({ node, messageId: 'openDefault' });
        }
      },
      SwitchStatement(node) {
        const used = new Set();
        for (const switchCase of node.cases) {
          if (switchCase.test && isRegisteredMember(switchCase.test)) used.add(switchCase.test.object.name);
        }
        if (used.size === 0) return;
        const fallback = node.cases.find((c) => c.test === null);
        if (!fallback || !mentionsNever(fallback)) {
          context.report({ node, messageId: 'switchNotClosed', data: { name: [...used].join(', ') } });
        }
      },
    };
  },
};
