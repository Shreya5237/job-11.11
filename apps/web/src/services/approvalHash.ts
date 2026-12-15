import type { PreparedApplication, ScreeningQuestionAnswer, SubmissionMode } from '@jobs1111/shared-types';

export interface ApprovalHashInput {
  resumeId?: string | null;
  submissionMethod: SubmissionMode;
  recipientEmail?: string | null;
  emailSubject?: string | null;
  generatedCoverLetter: string;
  screeningAnswers: ScreeningQuestionAnswer[];
}

/**
 * Deterministic canonical hash binding an approval to exact draft content.
 * Changing resume, recipient, submission method, cover letter, or answers
 * invalidates any previous approval.
 */
export function computeApprovalContentHash(
  input: Pick<
    PreparedApplication,
    | 'resumeId'
    | 'submissionMethod'
    | 'recipientEmail'
    | 'emailSubject'
    | 'generatedCoverLetter'
    | 'screeningAnswers'
  > | ApprovalHashInput,
): string {
  const canonical = JSON.stringify({
    resumeId: input.resumeId ?? null,
    submissionMethod: input.submissionMethod,
    recipientEmail: input.recipientEmail ?? null,
    emailSubject: input.emailSubject ?? null,
    generatedCoverLetter: input.generatedCoverLetter,
    screeningAnswers: (input.screeningAnswers ?? []).map((a) => ({
      questionId: a.questionId,
      answer: a.answer,
    })),
  });

  // 64-bit split FNV-1a hex digest (synchronous, runtime-agnostic)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}
