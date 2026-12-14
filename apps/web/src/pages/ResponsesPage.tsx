import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, MessageSquare, Plus, ShieldCheck } from 'lucide-react';
import type { ApplicationResponseRecord } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, Dialog, EmptyState } from '@/components/ui/Feedback';
import { Input, Textarea } from '@/components/ui/Input';

export function ResponsesPage() {
  const { user, services } = useApp();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [applicationId, setApplicationId] = useState('');
  const [responseType, setResponseType] =
    useState<ApplicationResponseRecord['responseType']>('Recruiter Response');
  const [notes, setNotes] = useState('');
  const [interviewDate, setInterviewDate] = useState('');
  const [interviewLink, setInterviewLink] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: responses = [] } = useQuery({
    queryKey: ['responses', user?.id],
    queryFn: () => services.applicationService.listResponses(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: applications = [] } = useQuery({
    queryKey: ['applications', user?.id],
    queryFn: () => services.applicationService.listApplications(user!.id),
    enabled: Boolean(user?.id),
  });

  const appById = new Map(applications.map((a) => [a.id, a]));

  const handleSaveResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg(null);
    try {
      await services.applicationService.addResponse(user.id, {
        applicationId: applicationId || applications[0]?.id || '',
        responseType,
        source: 'user_entered',
        notes: notes.trim() || null,
        interviewDate: interviewDate || null,
        interviewLinkOrLocation: interviewLink.trim() || null,
        followUpDate: followUpDate || null,
      });

      queryClient.invalidateQueries({ queryKey: ['responses', user.id] });
      queryClient.invalidateQueries({ queryKey: ['applications', user.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });

      setOpen(false);
      setNotes('');
      setInterviewDate('');
      setInterviewLink('');
      setFollowUpDate('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save response update');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">Application Responses &amp; Interviews</h2>
          <p className="text-xs text-[#64748B]">
            Track recruiter replies, assessments, and interviews. Verified updates and user-entered updates are clearly labeled.
          </p>
        </div>

        <Button
          type="button"
          disabled={applications.length === 0}
          onClick={() => {
            setApplicationId(applications[0]?.id ?? '');
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Record Response Update
        </Button>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-[#64748B]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#635BFF]" />
        <span>
          LinkedIn does not expose every recruiter message through accessible interfaces. Sambo never fabricates responses — verified updates are tagged <strong>Verified LinkedIn</strong> and manual logs are tagged <strong>User Entered</strong>.
        </span>
      </div>

      {responses.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5" />}
          title="No responses recorded yet"
          description={
            applications.length === 0
              ? 'Submit an application first to log recruiter replies or schedule interviews.'
              : 'Log a recruiter reply, coding assessment, or interview invitation to track follow-ups.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {responses.map((resp) => {
            const app = appById.get(resp.applicationId);
            return (
              <Card key={resp.id}>
                <CardHeader className="flex-row items-start justify-between gap-2">
                  <div>
                    <CardTitle>{app ? `${app.jobTitle} — ${app.company}` : 'Application Update'}</CardTitle>
                    <CardDescription>{resp.responseType}</CardDescription>
                  </div>
                  <Badge variant={resp.source === 'verified_linkedin' ? 'success' : 'outline'}>
                    {resp.source === 'verified_linkedin' ? 'Verified LinkedIn' : 'User Entered'}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {resp.notes && <p className="text-[#172033]">{resp.notes}</p>}
                  {resp.interviewDate && (
                    <div className="flex items-center gap-1.5 text-[#635BFF]">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>
                        Interview: {new Date(resp.interviewDate).toLocaleString()}
                        {resp.interviewLinkOrLocation ? ` • ${resp.interviewLinkOrLocation}` : ''}
                      </span>
                    </div>
                  )}
                  {resp.followUpDate && (
                    <div className="text-[#64748B]">
                      Follow-up reminder: {new Date(resp.followUpDate).toLocaleDateString()}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Record Application Response"
        description="Log a recruiter reply, assessment link, or interview schedule."
      >
        <form onSubmit={handleSaveResponse} className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-[#172033]">Application</label>
            <select
              value={applicationId}
              onChange={(e) => setApplicationId(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              required
            >
              {applications.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.jobTitle} — {a.company}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-[#172033]">Response Type</label>
            <select
              value={responseType}
              onChange={(e) => setResponseType(e.target.value as ApplicationResponseRecord['responseType'])}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="Recruiter Response">Recruiter Response</option>
              <option value="Assessment Invitation">Assessment Invitation</option>
              <option value="Interview Invitation">Interview Invitation</option>
              <option value="Rejection">Rejection</option>
              <option value="General Update">General Update</option>
            </select>
          </div>

          <Textarea
            label="Notes"
            placeholder="Details from recruiter email or LinkedIn message..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Interview Date/Time (Optional)"
              type="datetime-local"
              value={interviewDate}
              onChange={(e) => setInterviewDate(e.target.value)}
            />
            <Input
              label="Follow-up Date (Optional)"
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
          </div>

          <Input
            label="Interview Link / Location (Optional)"
            placeholder="https://meet.google.com/..."
            value={interviewLink}
            onChange={(e) => setInterviewLink(e.target.value)}
          />

          {errorMsg && <p className="text-xs text-[#DC2626]">{errorMsg}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Response</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
