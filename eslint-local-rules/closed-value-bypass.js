// 타입 정보 없이 이름으로 판정한다. 문자열 기본값은 필드 이름이 등록 타입 이름에 포함될 때만 잡는다.
const MIN_FIELD_NAME_LENGTH = 4;

function referencedTypeName(node) {
  return node?.type === 'TSTypeReference' && node.typeName.type === 'Identifier' ? node.typeName.name : null;
}

function accessedName(node) {
  if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') return node.property.name;
  return node.type === 'Identifier' ? node.name : null;
}

function assertsExhaustiveness(node) {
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
    docs: { description: 'Registered closed values must be built from a nativeEnum schema ending in .catch.' },
    messages: {
      assertion:
        '{{name}}은 결정 값입니다. `as` 단언은 검증이 아닙니다. nativeEnum 스키마에 .catch(closedCatch(...))를 붙여 parse하세요.',
      openDefault:
        '결정 값에 열린 쪽 기본값을 대체하지 마세요. 알 수 없는 입력은 스키마의 .catch(closedCatch(...))가 닫는 값으로 바꾸고 보고합니다.',
      switchNotClosed:
        '{{name}}을 분기하는 switch에는 never 검사(assertNever)를 하는 default가 있어야 합니다. 값이 추가될 때 컴파일이 깨져야 합니다.',
      schemaNotClosed:
        '{{name}}을 참조하는 zod 스키마는 .catch(closedCatch(...))로 끝나야 합니다. 그래야 알 수 없는 입력이 닫는 값으로 바뀌고 보고됩니다.',
      enumForClosedValue:
        '결정 값은 z.enum 문자열 배열이 아니라 z.nativeEnum으로 만드세요. 값 목록이 타입과 따로 늙지 않습니다.',
    },
    schema: [{ type: 'object', properties: { registeredTypes: { type: 'array', items: { type: 'string' } } }, additionalProperties: false }],
  },

  create(context) {
    const registered = new Set(context.options[0]?.registeredTypes ?? []);
    if (registered.size === 0) return {};
    const lowered = [...registered].map((n) => n.toLowerCase());

    function checkAssertion(node) {
      const name = referencedTypeName(node.typeAnnotation);
      if (name && registered.has(name)) context.report({ node, messageId: 'assertion', data: { name } });
    }

    function isRegisteredMember(node) {
      return (
        node.type === 'MemberExpression' &&
        node.object.type === 'Identifier' &&
        registered.has(node.object.name)
      );
    }

    function lastChainedMethod(callNode) {
      let current = callNode;
      let last = null;
      while (current.parent?.type === 'MemberExpression' && current.parent.object === current) {
        const call = current.parent.parent;
        if (call?.type !== 'CallExpression' || call.callee !== current.parent) break;
        last = current.parent.property.name;
        current = call;
      }
      return last;
    }

    function declaredName(node) {
      let current = node.parent;
      while (current?.type === 'MemberExpression' || current?.type === 'CallExpression') current = current.parent;
      if (current?.type === 'VariableDeclarator' && current.id.type === 'Identifier') return current.id.name;
      if (current?.type === 'Property' && current.key.type === 'Identifier') return current.key.name;
      return null;
    }

    function isZodMethod(callee, method) {
      return (
        callee.type === 'MemberExpression' &&
        callee.object.type === 'Identifier' &&
        callee.object.name === 'z' &&
        callee.property.name === method
      );
    }

    return {
      CallExpression(node) {
        if (isZodMethod(node.callee, 'nativeEnum')) {
          const argument = node.arguments[0];
          if (argument?.type === 'Identifier' && registered.has(argument.name) && lastChainedMethod(node) !== 'catch') {
            context.report({ node, messageId: 'schemaNotClosed', data: { name: argument.name } });
          }
        }
        if (isZodMethod(node.callee, 'enum')) {
          const name = declaredName(node)?.toLowerCase();
          if (name && [...lowered].some((t) => name.includes(t))) {
            context.report({ node, messageId: 'enumForClosedValue' });
          }
        }
      },
      TSAsExpression: checkAssertion,
      TSTypeAssertion: checkAssertion,
      LogicalExpression(node) {
        if (node.operator !== '??' && node.operator !== '||') return;
        if (isRegisteredMember(node.right)) {
          context.report({ node, messageId: 'openDefault' });
          return;
        }
        if (node.right.type !== 'Literal' || typeof node.right.value !== 'string') return;
        const name = accessedName(node.left)?.toLowerCase();
        if (name && name.length >= MIN_FIELD_NAME_LENGTH && lowered.some((t) => t.includes(name))) {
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
        if (!fallback || !assertsExhaustiveness(fallback)) {
          context.report({ node, messageId: 'switchNotClosed', data: { name: [...used].join(', ') } });
        }
      },
    };
  },
};
