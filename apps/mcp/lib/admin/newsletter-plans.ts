import type { SupabaseClient } from '@supabase/supabase-js';
import { consentRequestInputProblem, withConsentRequestDefaults } from '../newsletter/consent-request-copy';
import {
  defaultCampaignKey,
  hasVisibleBody,
  renderMail,
  templateConfigFromEnv,
  type NewsletterKind,
  type RenderedMail,
} from '../newsletter/template';
import { UserError, type Plan } from './notice-plans';

const KIND_LABEL: Record<NewsletterKind, string> = {
  newsletter: '뉴스레터(동의한 구독자 전체)',
  consent_request: '재동의 요청(아직 응답하지 않은 회원)',
};

const QUIET_HOURS_MESSAGE = '지금은 야간(한국 시간 21시~8시)이라 발송할 수 없습니다. 오전 8시 이후에 다시 요청하세요. 미리보기와 테스트 발송은 언제든 됩니다.';
const HTML_PREVIEW_MAX = 6000;

/** limit 을 주지 않았을 때 대기열에 넣는 총 인원 상한. 처음엔 작게 보내고 같은 campaignKey 로 늘린다. */
export const DEFAULT_SEND_LIMIT = 20;

export interface NewsletterArgs {
  kind: NewsletterKind;
  /** 재동의 요청에서만 생략할 수 있다. 둘 다 생략하면 확정 문구를 쓴다. */
  subject?: string;
  bodyHtml?: string;
  /** 이 캠페인 대기열의 총 인원 상한. 최근 활동한 사람부터 채운다. 같은 키로 더 큰 값을 주면 모자란 만큼만 더한다. */
  limit: number;
  /** 같은 키로 다시 부르면 새로 들어갈 사람만 더한다. 없으면 종류, 제목, 본문으로 정한다. */
  campaignKey?: string;
}

function dbFailure(what: string, error: { message: string; code?: string }): UserError {
  if (error.message.includes('newsletter_quiet_hours')) return new UserError(QUIET_HOURS_MESSAGE, error.code);
  if (error.message.includes('newsletter_campaign_key_conflict')) {
    return new UserError('같은 campaignKey로 이미 다른 제목이나 본문의 캠페인이 있습니다. 새 campaignKey를 쓰거나 같은 내용으로 호출하세요.', error.code);
  }
  if (error.message.includes('newsletter_campaign_canceled')) {
    return new UserError('취소된 캠페인입니다. 새 campaignKey로 같은 제목, 본문을 다시 요청하면 이미 받은 사람은 제외하고 이어 보냅니다(뉴스레터만). 재동의 요청은 받은 사람 간격과 횟수 규칙이 따로 적용됩니다.', error.code);
  }
  if (error.message.includes('newsletter_campaign_not_found')) {
    return new UserError('해당 campaignKey나 campaignId의 캠페인이 없습니다(테스트 캠페인은 취소 대상이 아닙니다).', error.code);
  }
  if (error.message.includes('newsletter_admin_user_not_found')) {
    return new UserError('내 이메일과 같은 매글프 회원을 찾지 못해 테스트 메일을 보낼 곳이 없습니다.', error.code);
  }
  return new UserError(`${what}: ${error.message}`, error.code);
}

function render(input: Pick<NewsletterArgs, 'kind' | 'subject' | 'bodyHtml'>): RenderedMail {
  const problem = consentRequestInputProblem(input);
  if (problem) throw new UserError(problem);
  const args = withConsentRequestDefaults(input);
  if (/[\r\n]/.test(args.subject)) throw new UserError('제목에 줄바꿈을 넣을 수 없습니다.');
  if (!args.subject.trim()) throw new UserError('제목이 비어 있습니다.');
  if (!hasVisibleBody(args.bodyHtml)) throw new UserError('본문에 남는 글자가 없습니다. 허용되지 않은 태그만 있으면 모두 지워집니다.');
  return renderMail(args, templateConfigFromEnv(process.env));
}

function describeMail(mail: RenderedMail): string[] {
  const html = mail.html.length > HTML_PREVIEW_MAX ? `${mail.html.slice(0, HTML_PREVIEW_MAX)}…` : mail.html;
  return [
    `  제목: ${mail.subject}`,
    '  텍스트 파트:',
    ...mail.text.split('\n').map((line) => `    ${line}`),
    `  HTML(${mail.html.length}자, {{unsubscribe_url}}와 {{consent_url}}은 받는 사람별 링크로 바뀝니다):`,
    `    ${html}`,
    ...(mail.bodyChanged ? ['  (본문이 입력과 달라졌습니다. 허용되지 않은 태그, 속성, 링크를 서버가 지웠습니다.)'] : []),
  ];
}

async function countAudience(supabase: SupabaseClient, kind: NewsletterKind): Promise<number> {
  const { count, error } = await supabase.rpc('newsletter_audience', { p_kind: kind }, { count: 'exact', head: true });
  if (error) throw dbFailure('대상 계산 실패', error);
  return count ?? 0;
}

async function isQuietHours(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc('newsletter_is_quiet_hours');
  if (error) throw dbFailure('야간 여부 확인 실패', error);
  return data === true;
}

/** 이미 같은 키의 캠페인이 있으면 몇 명이 대기열에 있는지 알려 준다. 중복 호출을 미리 보게 하려는 것이다. */
async function existingCampaign(supabase: SupabaseClient, key: string) {
  const { data, error } = await supabase.from('newsletter_campaigns').select('id').eq('campaign_key', key).maybeSingle();
  if (error) throw dbFailure('캠페인 조회 실패', error);
  if (!data) return null;
  const { count, error: countError } = await supabase
    .from('newsletter_deliveries')
    .select('user_id', { count: 'exact', head: true })
    .eq('campaign_id', data.id);
  if (countError) throw dbFailure('대기열 조회 실패', countError);
  return { id: data.id as string, inQueue: count ?? 0 };
}

export async function planSend(supabase: SupabaseClient, args: NewsletterArgs, adminEmail: string): Promise<Plan> {
  const mail = render(args);
  const key = args.campaignKey ?? defaultCampaignKey(args.kind, mail);
  const [eligible, quiet, existing] = await Promise.all([
    countAudience(supabase, args.kind),
    isQuietHours(supabase),
    existingCampaign(supabase, key),
  ]);
  const alreadyQueued = existing?.inQueue ?? 0;
  const lines = [
    `뉴스레터 발송 요청: ${KIND_LABEL[args.kind]}`,
    `  campaignKey: ${key}`,
    `  지금 대상 수: ${eligible}명(대기열 총 ${args.limit}명까지, 최근 활동한 사람부터)`,
    ...(existing ? [`  같은 캠페인이 이미 있습니다: 대기열 ${alreadyQueued}명. 이미 들어간 사람은 다시 넣지 않습니다.`] : []),
    `  지금 시각: ${quiet ? '야간(KST 21~8시): apply 요청은 거부됩니다' : '발송 가능한 시간'}`,
    ...describeMail(mail),
  ];
  return {
    summary: lines,
    execute: async () => {
      if (quiet) throw new UserError(QUIET_HOURS_MESSAGE);
      const { data, error } = await supabase.rpc('newsletter_enqueue', {
        p_campaign_key: key,
        p_kind: args.kind,
        p_subject: mail.subject,
        p_html: mail.html,
        p_text: mail.text,
        p_created_by: adminEmail,
        p_limit: args.limit,
      });
      if (error) throw dbFailure('대기열 추가 실패', error);
      const result = data as { campaign_id: string; created: boolean; queued: number; total_in_campaign: number };
      return [
        result.created ? '대기열에 넣었습니다.' : '이미 있는 캠페인입니다. 새로 들어갈 사람만 더했습니다.',
        `  campaignId: ${result.campaign_id}`,
        `  이번에 추가: ${result.queued}명 / 캠페인 전체 대기열: ${result.total_in_campaign}명`,
        '  백그라운드 작업이 1분마다 작은 묶음으로 보냅니다. 야간(KST 21~8시)에는 멈추고 8시 이후에 이어서 보냅니다.',
      ].join('\n');
    },
  };
}

/** 테스트 발송. 받는 사람은 호출한 admin 본인뿐이다. 대기열 워커를 그대로 쓰므로 실제 발송과 같은 경로를 탄다. */
export async function sendTestToAdmin(supabase: SupabaseClient, adminEmail: string, args: Pick<NewsletterArgs, 'kind' | 'subject' | 'bodyHtml'>): Promise<string> {
  const mail = render(args);
  const { data: campaignId, error } = await supabase.rpc('newsletter_enqueue_test', {
    p_admin_email: adminEmail,
    p_subject: `[테스트] ${mail.subject}`,
    p_html: mail.html,
    p_text: mail.text,
  });
  if (error) throw dbFailure('테스트 발송 준비 실패', error);

  const { data: result, error: invokeError } = await supabase.functions.invoke('newsletter-send', {
    body: { action: 'tick', campaignId },
  });
  if (invokeError) throw new UserError('테스트 메일 발송 요청이 실패했습니다. 발송 서버(newsletter-send)와 SMTP 설정을 확인하세요.');
  const outcome = result as { sent?: number; retry?: number; failed?: number } | null;
  if (outcome?.sent === 1) return `테스트 메일을 ${adminEmail} 로 보냈습니다. 받은편지함을 확인하세요.`;
  throw new UserError(`테스트 메일을 보내지 못했습니다(재시도 대기 ${outcome?.retry ?? 0}, 실패 ${outcome?.failed ?? 0}). SMTP 설정을 확인하세요.`);
}

/** 캠페인 취소. 아직 보내지 않은 건(pending)만 canceled 로 바꾸고 이미 보낸 건은 그대로 둔다. 야간에도 된다. */
export async function planCancel(supabase: SupabaseClient, campaign: string): Promise<Plan> {
  const preview = await callCancel(supabase, campaign, false);
  return {
    summary: [
      '뉴스레터 캠페인 취소',
      `  campaignKey: ${preview.campaign_key}`,
      `  제목: ${preview.subject}`,
      `  현재: 대기 ${preview.pending}명(취소됨으로 바뀝니다) / 전송 중 ${preview.sending}명 / 이미 보냄 ${preview.sent}명(그대로입니다)`,
      '  이어 보내려면 새 campaignKey로 같은 제목, 본문을 다시 보내세요. 뉴스레터는 이미 받은 주소를 제외합니다. 제목이나 본문을 바꾸면 모두 다시 받습니다.',
    ],
    execute: async () => {
      const result = await callCancel(supabase, campaign, true);
      return `대기 중이던 ${result.pending}명을 취소했습니다. 전송 중인 ${result.sending}명은 곧 끝나고, 이미 보낸 ${result.sent}명은 되돌릴 수 없습니다.`;
    },
  };
}

type CancelResult = { campaign_key: string; subject: string; pending: number; sending: number; sent: number };

async function callCancel(supabase: SupabaseClient, campaign: string, apply: boolean): Promise<CancelResult> {
  const { data, error } = await supabase.rpc('newsletter_cancel', { p_campaign: campaign, p_apply: apply });
  if (error) throw dbFailure('캠페인 취소 실패', error);
  return data as CancelResult;
}
