// Svix 서명 검증(Resend 웹훅이 쓴다). https://docs.svix.com/receiving/verifying-payloads/how-manual
//   서명 대상: `${svix-id}.${svix-timestamp}.${요청 본문 원문}`
//   키: 시크릿에서 `whsec_` 접두를 떼고 base64 로 푼 바이트
//   svix-signature: 공백으로 구분한 `v1,<base64>` 목록. 하나라도 맞으면 통과한다(키 교체 기간).
// 시계는 밖에서 받는다. 서명 비교는 crypto.subtle.verify 가 상수 시간으로 한다.

/** 오래된 요청을 다시 보내는 공격(replay)을 막는 허용 오차. Svix 권장값. */
export const TOLERANCE_SECONDS = 5 * 60;

export type SvixResult = { ok: true } | { ok: false; reason: 'missing_headers' | 'bad_timestamp' | 'bad_signature' };

function decodeBase64(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export async function verifySvixSignature(input: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowSeconds: number;
}): Promise<SvixResult> {
  const { id, timestamp, signature } = input;
  if (!id || !timestamp || !signature) return { ok: false, reason: 'missing_headers' };

  const sentAt = Number(timestamp);
  if (!Number.isInteger(sentAt) || Math.abs(input.nowSeconds - sentAt) > TOLERANCE_SECONDS) {
    return { ok: false, reason: 'bad_timestamp' };
  }

  const keyBytes = decodeBase64(input.secret.startsWith('whsec_') ? input.secret.slice('whsec_'.length) : input.secret);
  if (!keyBytes) return { ok: false, reason: 'bad_signature' };
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signedContent = new TextEncoder().encode(`${id}.${timestamp}.${input.body}`);

  for (const candidate of signature.split(' ')) {
    const [version, value] = candidate.split(',');
    if (version !== 'v1' || !value) continue;
    const bytes = decodeBase64(value);
    if (bytes && (await crypto.subtle.verify('HMAC', key, bytes, signedContent))) return { ok: true };
  }
  return { ok: false, reason: 'bad_signature' };
}

/** 테스트와 로컬 시험용. 같은 방식으로 서명한 svix-signature 값을 만든다. */
export async function signSvixPayload(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const keyBytes = decodeBase64(secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret)!;
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)),
  );
  let binary = '';
  for (const b of signature) binary += String.fromCharCode(b);
  return `v1,${btoa(binary)}`;
}
