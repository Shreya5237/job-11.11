import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Mail,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { DEFAULT_TIMEZONE, type PreparedApplication } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, Dialog, EmptyState } from '@/components/ui/Feedback';
import { Input, Textarea } from '@/components/ui/Input';

export function ApprovalCenterPage() {
  const { user, profile, services } = useApp();
  const queryClient = useQueryClient();
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  const [selected, setSelected] = useState<PreparedApplication | null>(null);
  const [coverLetterDraft, setCoverLetterDraft] = useState('');
  const [recipientEmailDraft, setRecipientEmailDraft] = useState('');
  const [resumeIdDraft, setResumeIdDraft] = useState<string>('');
  const [answersDraft, setAnswersDraft] = useState<PreparedApplication['screeningAnswers']>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: preparedList = [] } = useQuery({
    queryKey: ['preparedApplications', user?.id],
    queryFn: () => services.submissionRepo.listPreparedApplications(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: resumes = [] } = useQuery({
    queryKey: ['resumes', user?.id],
    queryFn: () => services.resumeRepo.listResumes(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: audits = [] } = useQuery({
    queryKey: ['submissionAudits', user?.id],
    queryFn: () => services.submissionRepo.listSubmissionAudits(user!.id, 20),
    enabled: Boolean(user?.id),
  });

  const resumeById = new Map(resumes.map((r) => [r.id, r]));

  const openEditor = (item: PreparedApplication) => {
    setSelected(item);
    setCoverLetterDraft(item.generatedCoverLetter);
    setRecipientEmailDraft(item.recipientEmail ?? '');
    setResumeIdDraft(item.resumeId ?? '');
    setAnswersDraft(item.screeningAnswers.map((a) => ({ ...a })));
  };

  const refreshAll = () => {
    if (!user) return;
    queryClient.invalidateQueries({ queryKey: ['preparedApplications', user.id] });
    queryClient.invalidateQueries({ queryKey: ['submissionAudits', user.id] });
    queryClient.invalidateQueries({ queryKey: ['applications', user.id] });
    queryClient.invalidateQueries({ queryKey: ['dailyUsage', user.id] });
    queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
    queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
  };

  const handleSaveEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selected) return;
    const { prepared: updated, approvalInvalidated } =
      await services.submissionRouter.updatePreparedDraft(user.id, selected.id, {
        resumeId: resumeIdDraft || null,
        generatedCoverLetter: coverLetterDraft,
        screeningAnswers: answersDraft,
        recipientEmail: recipientEmailDraft.trim() || null,
      });
    setSelected(updated);
    refreshAll();
    setFeedback({
      type: 'success',
      text: approvalInvalidated
        ? 'Draft updated — previous approval was invalidated because content changed. Re-approve before submitting.'
        : 'Updated cover letter, resume selection, and screening answers.',
    });
  };

  const handleReconcile = async (
    item: PreparedApplication,
    outcome: 'confirmed_submitted' | 'confirmed_not_submitted',
  ) => {
    if (!user) return;
    setBusyId(item.id);
    try {
      const res = await services.submissionRouter.reconcileUncertainSubmission(
        user.id,
        item.id,
        timezone,
        outcome,
      );
      refreshAll();
      setFeedback({ type: res.submitted ? 'success' : 'error', text: res.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (item: PreparedApplication) => {
    if (!user) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      await services.submissionRouter.approvePreparedApplication(user.id, item.id);
      refreshAll();
      setFeedback({ type: 'success', text: `Approved application packet for ${item.company}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item: PreparedApplication) => {
    if (!user) return;
    setBusyId(item.id);
    try {
      await services.submissionRouter.rejectPreparedApplication(user.id, item.id);
      refreshAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateEmailDraft = async (item: PreparedApplication) => {
    if (!user) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      const resume = item.resumeId ? resumeById.get(item.resumeId) : resumes.find((r) => r.isPrimary);
      await services.emailApplicationService.createDraft(user.id, item, resume);
      refreshAll();
      setFeedback({ type: 'success', text: `Email draft created for ${item.recipientEmail}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Draft creation failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDispatch = async (item: PreparedApplication, browserConfirmed = false) => {
    if (!user) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await services.submissionRouter.dispatchSubmission(user.id, item.id, timezone, {
        browserSubmissionConfirmed: browserConfirmed,
      });
      refreshAll();
      setFeedback({
        type: res.submitted ? 'success' : 'error',
        text: res.message,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Dispatch failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const policyBadgeVariant = (decision: PreparedApplication['policyDecision']) => {
    if (decision === 'API_SUBMISSION_ALLOWED') return 'success';
    if (decision === 'EMAIL_APPROVAL_REQUIRED' || decision === 'BROWSER_ASSISTED_ONLY') return 'accent';
    if (decision === 'BLOCKED') return 'danger';
    return 'warning';
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#172033]">Approval Center</h2>
        <p className="text-xs text-[#64748B]">
          Review prepared cover letters, screening answers, policy decisions, and missing fields before dispatching via Authorized ATS, Email, or Browser Assist.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#16A34A]'
              : 'border-red-200 bg-red-50 text-[#DC2626]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {preparedList.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="h-5 w-5" />}
          title="No prepared applications awaiting review"
          description="Go to Discover Jobs and click 'Prepare in Approval Center' on any opportunity to generate a cover letter, policy decision, and screening answers."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {preparedList.map((item) => {
            const resumeName =
              (item.resumeId && resumeById.get(item.resumeId)?.fileName) || 'Primary Profile Resume';

            return (
              <Card key={item.id}>
                <CardHeader className="flex-row items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      {item.jobTitle} — {item.company}
                    </CardTitle>
                    <CardDescription>
                      Eligibility: <strong>{item.eligibilityScore}%</strong> • Resume: {resumeName} • Method:{' '}
                      <span className="uppercase">{item.submissionMethod.replace('_', ' ')}</span>
                    </CardDescription>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant={policyBadgeVariant(item.policyDecision)}>{item.policyDecision}</Badge>
                    <Badge variant="outline">{item.pipelineStatus}</Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 text-xs">
                  {item.missingFields.length > 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>Missing information: {item.missingFields.join(', ')}</span>
                    </div>
                  )}

                  {item.failureReason && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[#DC2626]">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{item.failureReason}</span>
                    </div>
                  )}

                  <div className="rounded-lg bg-slate-50 p-3 text-[#172033]">
                    <div className="mb-1 font-semibold">Cover Letter Preview</div>
                    <p className="line-clamp-3 whitespace-pre-line text-[#64748B]">
                      {item.generatedCoverLetter}
                    </p>
                  </div>

                  {item.recipientEmail && (
                    <div className="text-[#64748B]">
                      Recipient Email: <strong>{item.recipientEmail}</strong> • Email Status:{' '}
                      <Badge variant="outline">{item.emailDeliveryStatus}</Badge>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Button type="button" size="sm" variant="outline" onClick={() => openEditor(item)}>
                        Review &amp; Edit
                      </Button>
                      <a
                        href={item.jobUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#635BFF] hover:bg-slate-50"
                      >
                        Job URL <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {item.pipelineStatus === 'SUBMITTING' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            loading={busyId === item.id}
                            onClick={() => handleReconcile(item, 'confirmed_submitted')}
                          >
                            Confirm Submitted
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={busyId === item.id}
                            onClick={() => handleReconcile(item, 'confirmed_not_submitted')}
                          >
                            Not Submitted (Release Quota)
                          </Button>
                        </>
                      )}
                      {item.pipelineStatus !== 'SUBMITTED' &&
                        item.pipelineStatus !== 'SUBMITTING' &&
                        item.pipelineStatus !== 'REJECTED' &&
                        item.pipelineStatus !== 'DUPLICATE' &&
                        item.policyDecision !== 'BLOCKED' && (
                          <>
                            {!item.approvedAt ? (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  loading={busyId === item.id}
                                  onClick={() => handleReject(item)}
                                >
                                  <XCircle className="h-3.5 w-3.5 text-[#DC2626]" /> Reject
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  loading={busyId === item.id}
                                  onClick={() => handleApprove(item)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                </Button>
                              </>
                            ) : (
                              <>
                                {item.submissionMethod === 'email' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    loading={busyId === item.id}
                                    onClick={() => handleCreateEmailDraft(item)}
                                  >
                                    <Mail className="h-3.5 w-3.5" /> Create Draft
                                  </Button>
                                )}
                                {item.submissionMethod === 'browser_assisted' ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    loading={busyId === item.id}
                                    onClick={() => handleDispatch(item, true)}
                                  >
                                    <Send className="h-3.5 w-3.5" /> Confirm Browser Submit
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    loading={busyId === item.id}
                                    onClick={() => handleDispatch(item)}
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    {item.submissionMethod === 'ats_api'
                                      ? 'Submit via ATS'
                                      : item.submissionMethod === 'email'
                                        ? 'Send Approved Email'
                                        : 'Mark Manual Handoff'}
                                  </Button>
                                )}
                              </>
                            )}
                          </>
                        )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Immutable Submission Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle>Immutable Submission Audit Trail</CardTitle>
          <CardDescription>
            Append-only log of policy evaluations, approvals, and submission dispatches
          </CardDescription>
        </CardHeader>
        <CardContent>
          {audits.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#64748B]">No audit records yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[#64748B]">
                    <th className="py-2 pr-3 font-medium">Timestamp</th>
                    <th className="py-2 pr-3 font-medium">Policy Decision</th>
                    <th className="py-2 pr-3 font-medium">Method</th>
                    <th className="py-2 pr-3 font-medium">Pipeline Status</th>
                    <th className="py-2 font-medium">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audits.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3 text-[#64748B]">{new Date(a.createdAt).toLocaleString()}</td>
                      <td className="py-2 pr-3 font-medium text-[#172033]">{a.policyDecision}</td>
                      <td className="py-2 pr-3 uppercase text-[#64748B]">{a.submissionMethod}</td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline">{a.pipelineStatus}</Badge>
                      </td>
                      <td className="py-2 text-[#64748B]">{a.actor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Review & Edit Modal */}
      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Review Application: ${selected.jobTitle}` : 'Review Application'}
        description={selected?.company}
      >
        {selected && (
          <form onSubmit={handleSaveEdits} className="space-y-4 text-xs">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="mb-1 font-semibold text-[#172033]">Job Description</div>
              <p className="max-h-28 overflow-y-auto text-[#64748B]">{selected.jobDescription}</p>
            </div>

            {selected.submissionMethod === 'email' && (
              <Input
                label="Recipient Recruitment Email"
                type="email"
                value={recipientEmailDraft}
                onChange={(e) => setRecipientEmailDraft(e.target.value)}
              />
            )}

            {resumes.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033]">
                  Resume Version
                </label>
                <select
                  aria-label="Resume Version"
                  value={resumeIdDraft}
                  onChange={(e) => setResumeIdDraft(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#172033]"
                >
                  <option value="">Primary Profile Resume</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.versionIdentifier ? `${r.fileName} (${r.versionIdentifier})` : r.fileName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Textarea
              label="Generated Cover Letter (Editable)"
              value={coverLetterDraft}
              onChange={(e) => setCoverLetterDraft(e.target.value)}
              className="min-h-[140px]"
            />

            <div className="space-y-2">
              <div className="font-semibold text-[#172033]">Screening Question Answers</div>
              {answersDraft.map((ans, idx) => (
                <Input
                  key={ans.questionId}
                  label={ans.question}
                  value={ans.answer}
                  onChange={(e) => {
                    const next = [...answersDraft];
                    next[idx] = { ...ans, answer: e.target.value };
                    setAnswersDraft(next);
                  }}
                />
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                Close
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
