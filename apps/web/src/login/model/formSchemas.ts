import { z } from 'zod';

/**
 * 기존 사용자 폼 스키마
 * KPT(Keep, Problem, Try) 회고 및 NPS 점수, 계속 참여 여부를 수집합니다.
 */
export const activeUserFormSchema = z.object({
  keep: z.string().optional(),
  problem: z.string().optional(),
  try: z.string().optional(),
  nps: z.number().min(1).max(10),
  willContinue: z.enum(["yes", "no"]),
});

export type ActiveUserFormData = z.infer<typeof activeUserFormSchema>;
