// 판정 결과를 마크다운 리포트로 만든다. 순수 함수.
import { REQUIRED_EVIDENCE } from './classify.mjs';

export const MARKER = '<!-- pr-verification-judge -->';

const LABEL = { pass: '통과', fail: '위반 있음', exempt: '면제(자동 해당 없음)' };

export function renderReport(result, { shadow = true } = {}) {
  const out = [MARKER, `### 검증 판정: ${LABEL[result.status]}${shadow ? ' (섀도 모드, PR을 막지 않음)' : ''}`, ''];
  if (result.independentReview) {
    out.push(`독립 리뷰: ${result.independentReview.done ? '했다' : '안 했다'}`, '');
  }
  if (result.required.length) {
    out.push('필수 증적:');
    for (const k of result.required) out.push(`- ${k}: ${REQUIRED_EVIDENCE[k]}`);
    out.push('');
  }
  if (!result.nativeOsChecked) {
    out.push('네이티브 OS 판정 안 함: PR diff를 받지 못했다. 이 종류는 사람이 확인해야 한다.');
    out.push('');
  }
  if (result.nativeOsUsage.length) {
    out.push('네이티브 OS 근거(변경 줄에서 찾은 API):');
    for (const u of result.nativeOsUsage) out.push(`- ${u.path}: ${u.label}`);
    out.push('');
  }
  if (result.findings.length) {
    out.push('위반:');
    for (const f of result.findings) out.push(`- ${f.kind ? `[${f.kind}] ` : ''}${f.message}`);
    out.push('');
  }
  if (result.shadowFindings.length) {
    out.push('섀도 판정(테스트 영역 법의 증적 행과 commit trailer, 판정에 영향 없음):');
    for (const f of result.shadowFindings) out.push(`- [${f.kind}] ${f.message}`);
    out.push('');
  }
  if (result.status !== 'exempt' && !result.commitsChecked) {
    out.push('commit trailer 판정 안 함: commit 목록을 받지 못함');
    out.push('');
  }
  if (result.omissions.length) {
    out.push('생략 기록(법 개정 근거로 집계):');
    for (const o of result.omissions) out.push(`- ${o.kind}: ${o.reason}`);
    out.push('');
  }
  if (result.discretions.length) {
    out.push('재량 판단(기준 목록 밖, 표시만 함):');
    for (const d of result.discretions) out.push(`- ${d.kind}: ${d.reason}`);
    out.push('');
  }
  return out.join('\n');
}
