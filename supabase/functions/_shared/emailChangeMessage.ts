// 수신 이메일 변경 확인 메일. 거래성 메일이라 수신 거부 링크와 List-Unsubscribe 헤더를 달지 않는다.
// 순수 함수라서 시계와 비밀은 밖에서 받는다.
import { signEmailChangeToken } from '../newsletter-subscription/_token.ts';
import type { OutgoingMail } from './mailer.ts';
import type { MessageConfig } from './newsletterMessage.ts';

export const EMAIL_CHANGE_SUBJECT = '[매글프] 뉴스레터 받을 이메일을 확인해 주세요';

export interface EmailChangeMailInput {
  to: string;
  userId: string;
  requestId: string;
}

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export async function buildEmailChangeMail(
  input: EmailChangeMailInput,
  config: MessageConfig,
  nowSeconds: number,
): Promise<OutgoingMail> {
  const token = await signEmailChangeToken(input.userId, input.requestId, config.tokenSecret, nowSeconds);
  const url = `${config.appUrl}/newsletter/email?token=${token}`;
  const address = escapeHtml(input.to);

  const text = [
    '매글프 뉴스레터를 이 주소로 받으려면 아래 링크를 눌러 확인해 주세요.',
    '',
    url,
    '',
    '링크를 누르기 전까지는 이전 주소로 계속 받아요.',
    '직접 요청한 것이 아니라면 이 메일은 무시해 주세요. 아무것도 바뀌지 않아요.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="ko"><body style="margin:0;background:#f6f6f4;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;color:#1f1f1f">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px 28px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.4">뉴스레터 받을 이메일을 확인해 주세요</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:#4a4a4a"><strong>${address}</strong> 주소로 매글프 뉴스레터를 받으려면 아래 버튼을 눌러 확인해 주세요.</p>
<p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;background:#1f1f1f;color:#ffffff;text-decoration:none;border-radius:8px;padding:12px 20px;font-size:15px">이 주소로 받기</a></p>
<p style="margin:0;font-size:13px;line-height:1.7;color:#767676">링크를 누르기 전까지는 이전 주소로 계속 받아요. 직접 요청한 것이 아니라면 이 메일은 무시해 주세요. 아무것도 바뀌지 않아요.</p>
</div></body></html>`;

  return {
    from: config.from,
    ...(config.replyTo ? { replyTo: config.replyTo } : {}),
    to: input.to,
    subject: EMAIL_CHANGE_SUBJECT,
    html,
    text,
    headers: {},
  };
}
