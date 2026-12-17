import { z } from 'zod';

export const AI_REPORT_CATEGORIES = ['inaccurate', 'inappropriate', 'other'] as const;
export type AiReportCategory = (typeof AI_REPORT_CATEGORIES)[number];

export const reportAiResponseSchema = z.object({
  question: z.string().trim().max(1500).default(''),
  aiResponse: z.string().trim().min(1, 'Nedostaje odgovor asistenta za prijavu.').max(8000),
  language: z
    .enum(['se-lat', 'se', 'en', 'ru'])
    .default('se-lat')
    .transform((val) => (val === 'se' ? 'se-lat' : val)),
  category: z.enum(AI_REPORT_CATEGORIES).default('inaccurate'),
  comment: z.string().trim().max(500).optional(),
  conversationId: z.string().trim().max(128).optional(),
  idToken: z.string().max(4096).optional(),
});

export type ReportAiResponseInput = z.input<typeof reportAiResponseSchema>;
export type ValidatedReportAiResponse = z.output<typeof reportAiResponseSchema>;

export function validateAiReportPayload(
  raw: unknown
): { ok: true; data: ValidatedReportAiResponse } | { ok: false; error: string } {
  const res = reportAiResponseSchema.safeParse(raw);
  if (!res.success) {
    return {
      ok: false,
      error: res.error.issues[0]?.message || 'Neispravni podaci za prijavu odgovora.',
    };
  }
  return { ok: true, data: res.data };
}
