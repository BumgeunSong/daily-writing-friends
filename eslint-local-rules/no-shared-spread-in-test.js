const OBJECT_WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion', 'TSNonNullExpression']);

function unwrap(node) {
  let current = node;
  while (current && OBJECT_WRAPPERS.has(current.type)) current = current.expression;
  return current;
}

function findVariable(scope, name) {
  for (let current = scope; current; current = current.upper) {
    const variable = current.set.get(name);
    if (variable) return variable;
  }
  return null;
}

function isModuleLevelObjectConstant(variable) {
  const [definition] = variable?.defs ?? [];
  if (definition?.type !== 'Variable') return false;
  const declaration = definition.parent;
  const atModuleLevel = declaration.parent.type === 'Program' || declaration.parent.type === 'ExportNamedDeclaration';
  return (
    atModuleLevel &&
    declaration.kind === 'const' &&
    definition.node.id.type === 'Identifier' &&
    unwrap(definition.node.init)?.type === 'ObjectExpression'
  );
}

/** 모듈 최상위 객체 리터럴 상수를 객체에 펼치는 곳을 잡는다. 입력은 각 테스트 안에 적어야 읽힌다. */
const rule = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      sharedSpread:
        '`{{name}}`은 모듈 최상위 객체 상수다. 펼쳐 쓰면 상수를 바꿀 때 무관한 테스트가 함께 바뀌고 이 테스트가 무엇을 검증하는지 안에서 읽히지 않는다. 입력을 테스트 안에 직접 적는다.',
    },
  },
  create(context) {
    return {
      SpreadElement(node) {
        const spread = unwrap(node.argument);
        if (node.parent.type !== 'ObjectExpression' || spread.type !== 'Identifier') return;
        const variable = findVariable(context.sourceCode.getScope(node), spread.name);
        if (isModuleLevelObjectConstant(variable)) {
          context.report({ node, messageId: 'sharedSpread', data: { name: spread.name } });
        }
      },
    };
  },
};

export default rule;
