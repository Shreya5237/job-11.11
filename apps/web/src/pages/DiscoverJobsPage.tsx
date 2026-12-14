import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Compass, ExternalLink, Plus, Send, Sparkles } from 'lucide-react';
import { DEFAULT_TIMEZONE } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge, Dialog, EmptyState } from '@/components/ui/Feedback';

export function DiscoverJobsPage() {
  const { user, profile, services } = useApp();
  const queryClient = useQueryClient();
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('Bangalore');
  const [employmentType, setEmploymentType] = useState('Full-time');
  const [jobUrl, setJobUrl] = useState('https://www.linkedin.com/jobs/view/');
  const [skillsText, setSkillsText] = useState('TypeScript, React, PostgreSQL');
  const [description, setDescription] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [minScoreFilter, setMinScoreFilter] = useState(0);

  const { data: jobs = [] } = useQuery({
    queryKey: ['discoveredJobs', user?.id],
    queryFn: () => services.jobDiscoveryService.listJobs(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: primaryResume } = useQuery({
    queryKey: ['primaryResume', user?.id],
    queryFn: () => services.resumeRepo.getPrimaryResume(user!.id),
    enabled: Boolean(user?.id),
  });

  const handleImportAndEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFeedback(null);
    try {
      const skills = skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const job = await services.jobDiscoveryService.recordDiscoveredJob(user.id, {
        externalJobId: `${Date.now()}`,
        jobUrl,
        title,
        company,
        location,
        employmentType,
        workMode: location.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid',
        experienceRequirements: '0–1 Years',
        salaryText: null,
        description,
        requiredQualifications: ['B.Tech / B.E. in Computer Science'],
        requiredTechnicalSkills: skills,
        preferredSkills: [],
        responsibilities: [],
      });

      await services.jobMatchingService.evaluateJob(user.id, job);

      queryClient.invalidateQueries({ queryKey: ['discoveredJobs', user.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
      queryClient.invalidateQueries({ queryKey: ['applicationEvents', user.id] });

      setAddOpen(false);
      setTitle('');
      setCompany('');
      setDescription('');
      setFeedback({ type: 'success', text: `Evaluated "${job.title}" at ${job.company}.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to evaluate LinkedIn job.',
      });
    }
  };

  const handleApply = async (jobId: string) => {
    if (!user) return;
    setFeedback(null);
    setSubmittingId(jobId);
    try {
      const res = await services.applicationService.submitConfirmedApplication({
        userId: user.id,
        discoveredJobId: jobId,
        resumeId: primaryResume?.id ?? null,
        timezone,
      });

      queryClient.invalidateQueries({ queryKey: ['applications', user.id] });
      queryClient.invalidateQueries({ queryKey: ['dailyUsage', user.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
      queryClient.invalidateQueries({ queryKey: ['applicationEvents', user.id] });

      setFeedback({
        type: 'success',
        text: `Application recorded (${res.usage.submittedCount}/${res.usage.dailyLimit} used today).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not submit application.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const visibleJobs = jobs.filter((j) => (j.match?.matchScore ?? 0) >= minScoreFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">Discover LinkedIn Jobs</h2>
          <p className="text-xs text-[#64748B]">
            Sync jobs from the Sambo Chrome Extension or evaluate a LinkedIn job posting directly.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Minimum match score"
            value={minScoreFilter}
            onChange={(e) => setMinScoreFilter(Number(e.target.value))}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#172033]"
          >
            <option value={0}>All Match Scores</option>
            <option value={60}>60%+ Match</option>
            <option value={80}>80%+ Strong Match</option>
            <option value={85}>85%+ Top Match</option>
          </select>

          <Button type="button" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> Evaluate LinkedIn Job
          </Button>
        </div>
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

      {visibleJobs.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="No discovered LinkedIn jobs yet"
          description="Use the Sambo Chrome Extension while browsing LinkedIn Jobs, or click 'Evaluate LinkedIn Job' to analyze a posting against your resume."
          action={
            <Button type="button" onClick={() => setAddOpen(true)}>
              <Sparkles className="h-4 w-4" /> Evaluate a LinkedIn Job
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleJobs.map((job) => (
            <Card key={job.id}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base">{job.title}</CardTitle>
                  <CardDescription>
                    {job.company} • {job.location ?? 'Location unspecified'} • {job.employmentType ?? 'Full-time'}
                  </CardDescription>
                </div>
                {job.match && (
                  <div className="text-right">
                    <Badge
                      variant={
                        job.match.classification === 'Strong Match'
                          ? 'success'
                          : job.match.classification === 'Good Match'
                            ? 'accent'
                            : job.match.classification === 'Not Eligible'
                              ? 'danger'
                              : 'warning'
                      }
                    >
                      {job.match.matchScore}% • {job.match.classification}
                    </Badge>
                  </div>
                )}
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                {job.match && (
                  <>
                    <p className="text-[#172033]">{job.match.explanation}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {job.match.matchingSkills.map((s) => (
                        <Badge key={s} variant="success">
                          ✓ {s}
                        </Badge>
                      ))}
                      {job.match.missingSkills.map((s) => (
                        <Badge key={s} variant="warning">
                          Missing: {s}
                        </Badge>
                      ))}
                    </div>
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-[#64748B]">
                      <strong>Recommendation:</strong> {job.match.recommendation}
                    </p>
                  </>
                )}

                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <a
                    href={job.jobUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#635BFF] hover:underline"
                  >
                    Open on LinkedIn <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  <Button
                    type="button"
                    size="sm"
                    loading={submittingId === job.id}
                    onClick={() => handleApply(job.id)}
                  >
                    <Send className="h-3.5 w-3.5" /> Confirm &amp; Record Application
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Evaluate LinkedIn Job Opportunity"
        description="Paste a LinkedIn job posting to extract requirements and score compatibility against your resume."
      >
        <form onSubmit={handleImportAndEvaluate} className="space-y-3">
          <Input label="Job Title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Software Engineer - Backend" />
          <Input label="Company" required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g., Razorpay" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
            <Input label="Employment Type" value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} />
          </div>
          <Input label="LinkedIn Job URL" type="url" required value={jobUrl} onChange={(e) => setJobUrl(e.target.value)} />
          <Input label="Required Technical Skills (comma-separated)" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
          <Textarea label="Job Description" required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Paste the full LinkedIn job description..." />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Analyze &amp; Score Match</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
