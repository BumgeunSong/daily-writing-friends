// 메일 발송 기반. 뉴스레터와, 이후 확인 메일(수신 이메일 변경) 같은 거래 메일이 함께 쓴다.
// 운영은 Resend SMTP, 로컬은 Supabase 로컬의 Mailpit(SMTP 54325)이다. 접속 정보만 환경변수로 바꾼다.
//
//   NEWSLETTER_SMTP_HOST  기본 smtp.resend.com
//   NEWSLETTER_SMTP_PORT  기본 465(암묵적 TLS). Edge Function 은 25, 587 포트가 막혀 있어 465를 쓴다.
//   NEWSLETTER_SMTP_USER  기본 resend
//   NEWSLETTER_SMTP_PASS  없으면 RESEND_API_KEY 를 쓴다. 둘 다 없으면 인증 없이 접속한다(로컬 Mailpit).
import nodemailer from 'npm:nodemailer@6.9.16';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
}

export interface OutgoingMail {
  from: string;
  replyTo?: string;
  to: string;
  /** 건별 고정 Message-ID(`<...>`). */
  messageId?: string;
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

export interface Mailer {
  send(mail: OutgoingMail): Promise<void>;
  close(): void;
}

type EnvReader = (name: string) => string | undefined;

function readTrimmed(env: EnvReader, name: string): string | undefined {
  const value = env(name)?.trim();
  return value ? value : undefined;
}

export function smtpConfigFromEnv(env: EnvReader): SmtpConfig {
  const host = readTrimmed(env, 'NEWSLETTER_SMTP_HOST') ?? 'smtp.resend.com';
  const port = Number(readTrimmed(env, 'NEWSLETTER_SMTP_PORT') ?? '465');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('NEWSLETTER_SMTP_PORT is not a valid port');
  }
  const pass = readTrimmed(env, 'NEWSLETTER_SMTP_PASS') ?? readTrimmed(env, 'RESEND_API_KEY');
  return {
    host,
    port,
    secure: port === 465 || port === 2465,
    ...(pass ? { auth: { user: readTrimmed(env, 'NEWSLETTER_SMTP_USER') ?? 'resend', pass } } : {}),
  };
}

export function createMailer(config: SmtpConfig): Mailer {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
    pool: true,
    maxConnections: 1,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return {
    async send(mail) {
      await transport.sendMail({
        from: mail.from,
        replyTo: mail.replyTo,
        to: mail.to,
        messageId: mail.messageId,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        headers: mail.headers,
      });
    },
    close() {
      transport.close();
    },
  };
}

export interface SendFailure {
  /** 다시 시도해도 소용없는 오류(수신 서버가 영구 거부). */
  permanent: boolean;
  message: string;
}

/** SMTP 5xx 응답은 영구 오류로 본다. 접속 실패, 시간 초과, 4xx 는 다시 시도한다. */
export function classifySendError(err: unknown): SendFailure {
  const e = (err ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown };
  const responseCode = typeof e.responseCode === 'number' ? e.responseCode : undefined;
  const code = typeof e.code === 'string' ? e.code : undefined;
  const text = typeof e.message === 'string' ? e.message : String(err);
  return {
    permanent: responseCode !== undefined && responseCode >= 500 && responseCode < 600,
    message: [code, responseCode, text].filter((part) => part !== undefined).join(' ').slice(0, 300),
  };
}

const EMAIL_IN_TEXT = /[^\s<>"',;]+@[^\s<>"',;]+/g;

/**
 * 운영 로그에 남길 발송 실패 설명. 수신 서버가 돌려준 거부 사유까지 남겨야 원인을 찾는다.
 * 서버 응답이 받는 사람 주소를 되풀이하는 일이 있어서 주소는 가리고 길이를 자른다.
 */
export function describeSendError(err: unknown): string {
  const e = (err ?? {}) as { code?: unknown; command?: unknown; responseCode?: unknown; response?: unknown };
  const parts: string[] = [];
  if (typeof e.code === 'string') parts.push(`code=${e.code}`);
  if (typeof e.command === 'string') parts.push(`command=${e.command}`);
  if (typeof e.responseCode === 'number') parts.push(`responseCode=${e.responseCode}`);
  if (typeof e.response === 'string') parts.push(`response=${JSON.stringify(e.response.replace(EMAIL_IN_TEXT, '<address>').slice(0, 300))}`);
  return parts.length > 0 ? parts.join(' ') : `name=${err instanceof Error ? err.name : typeof err}`;
}
