/** { 규칙: 이유 }를 { 규칙: 'off' }로 바꾼다. 이유가 비어 있으면 던져서 이유 없는 off를 config 로드에서 막는다. */
export function turnOffWithReasons(reasonsByRule) {
  const offs = {};
  for (const [rule, reason] of Object.entries(reasonsByRule)) {
    if (typeof reason !== 'string' || reason.trim() === '') {
      throw new Error(`${rule}을 끄려면 이유를 적어야 한다.`);
    }
    offs[rule] = 'off';
  }
  return offs;
}
