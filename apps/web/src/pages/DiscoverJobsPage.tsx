import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Compass, ExternalLink, FileCheck2, Plus, Send, Sparkles, Star } from 'lucide-react';
import { DEFAULT_TIMEZONE, type DiscoveredJob, type JobMatchResult } from '@jobs1111/shared-types';
import { computeJobFreshness } from '@jobs1111/shared-utils';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge, Dialog, EmptyState } from '@/components/ui/Feedback';

export function DiscoverJobsPage() {
  const { user, profile, services } = useApp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  const [addOpen, setAddOpen] = useState(false);
  const [detailJob, setDetailJob] = useState<(DiscoveredJob & { match?: JobMatchResult | null }) | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<'linkedin' | 'naukri'>('linkedin');
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('Bangalore');
  const [employmentType, setEmploymentType] = useState('Full-time');
  const [salaryText, setSalaryText] = useState('');
  const [jobUrl, setJobUrl] = useState('https://www.linkedin.com/jobs/view/');
  const [skillsText, setSkillsText] = useState('TypeScript, React, PostgreSQL');
  const [description, setDescription] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [minScoreFilter, setMinScoreFilter] = useState(0);
  const [portalFilter, setPortalFilter] = useState<'ALL' | 'linkedin' | 'naukri'>('ALL');
  const [viewFilter, setViewFilter] = useState<'all' | 'saved' | 'shortlisted'>('all');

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

      const [savedJob] = await services.agentOrchestrator.discoverJobs({
        userId: user.id,
        portal: selectedPlatform,
        rawJobs: [
          {
            externalJobId: `${Date.now()}`,
            jobUrl,
            title,
            company,
            location,
            employmentType,
            workMode: location.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid',
            experienceRequirements: '0–1 Years',
            salaryText: salaryText.trim() || null,
            description,
            requiredQualifications: ['B.Tech / B.E. in Computer Science'],
            requiredTechnicalSkills: skills,
            preferredSkills: [],
            responsibilities: [],
            postedAt: new Date().toISOString(),
          },
        ],
      });
      const job = savedJob!;

      await services.jobMatchingService.evaluateJob(user.id, job);

      queryClient.invalidateQueries({ queryKey: ['discoveredJobs', user.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
      queryClient.invalidateQueries({ queryKey: ['applicationEvents', user.id] });

      setAddOpen(false);
      setTitle('');
      setCompany('');
      setSalaryText('');
      setDescription('');
      setFeedback({ type: 'success', text: `Evaluated "${job.title}" at ${job.company}.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to evaluate job.',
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

  const toggleFlag = async (jobId: string, flags: { isSaved?: boolean; isShortlisted?: boolean }) => {
    if (!user) return;
    await services.jobDiscoveryService.setJobFlags(user.id, jobId, flags);
    queryClient.invalidateQueries({ queryKey: ['discoveredJobs', user.id] });
    queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
  };

  const handlePrepareInApprovalCenter = async (job: DiscoveredJob & { match?: JobMatchResult | null }) => {
    if (!user) return;
    setPreparingId(job.id);
    setFeedback(null);
    try {
      await services.applicationPrepService.prepareApplication({
        userId: user.id,
        job,
        match: job.match ?? null,
      });
      queryClient.invalidateQueries({ queryKey: ['preparedApplications', user.id] });
      navigate('/approvals');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to prepare application.',
      });
    } finally {
      setPreparingId(null);
    }
  };

  const visibleJobs = jobs.filter((j) => {
    if (portalFilter !== 'ALL' && j.platform !== portalFilter) return false;
    if ((j.match?.matchScore ?? 0) < minScoreFilter) return false;
    if (viewFilter === 'saved' && !j.isSaved) return false;
    if (viewFilter === 'shortlisted' && !j.isShortlisted) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">Discover LinkedIn &amp; Naukri Jobs</h2>
          <p className="text-xs text-[#64748B]">
            Combined LinkedIn and Naukri job feed with cross-portal duplicate detection and weighted eligibility scoring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by portal"
            value={portalFilter}
            onChange={(e) => setPortalFilter(e.target.value as 'ALL' | 'linkedin' | 'naukri')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#172033]"
          >
            <option value="ALL">All Portals</option>
            <option value="linkedin">LinkedIn</option>
            <option value="naukri">Naukri</option>
          </select>

          <select
            aria-label="Filter saved or shortlisted"
            value={viewFilter}
            onChange={(e) => setViewFilter(e.target.value as 'all' | 'saved' | 'shortlisted')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#172033]"
          >
            <option value="all">All Discovered</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="saved">Saved</option>
          </select>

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
          title="No discovered jobs match this filter"
          description="Use the Sambo Chrome Extension while browsing LinkedIn, Naukri, Indeed, or career pages, or click 'Evaluate LinkedIn Job' to analyze a posting."
          action={
            <Button type="button" onClick={() => setAddOpen(true)}>
              <Sparkles className="h-4 w-4" /> Evaluate a Job Posting
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleJobs.map((job) => {
            const freshness = computeJobFreshness(job.postedAt, job.discoveredAt);
            return (
              <Card key={job.id}>
                <CardHeader className="flex-row items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CardTitle className="text-base">{job.title}</CardTitle>
                      <Badge variant="outline" className="capitalize">
                        {job.platform.replace('_', ' ')}
                      </Badge>
                      <Badge variant={freshness.label === 'Fresh' ? 'success' : 'outline'}>
                        {freshness.label}
                      </Badge>
                    </div>
                    <CardDescription>
                      {job.company} • {job.location ?? 'Location unspecified'} • {job.employmentType ?? 'Full-time'}
                      {job.salaryText ? ` • ${job.salaryText}` : ''}
                    </CardDescription>
                  </div>
                  {job.match && (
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

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailJob(job)}
                        className="inline-flex items-center gap-1 font-medium text-[#172033] hover:text-[#635BFF] cursor-pointer"
                      >
                        Details
                      </button>
                      <a
                        href={job.jobUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#635BFF] hover:underline"
                      >
                        Open Listing <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <Button
                        type="button"
                        size="sm"
                        variant={job.isSaved ? 'secondary' : 'ghost'}
                        onClick={() => toggleFlag(job.id, { isSaved: !job.isSaved })}
                      >
                        <Bookmark className="h-3.5 w-3.5" /> {job.isSaved ? 'Saved' : 'Save'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={job.isShortlisted ? 'secondary' : 'ghost'}
                        onClick={() => toggleFlag(job.id, { isShortlisted: !job.isShortlisted })}
                      >
                        <Star className="h-3.5 w-3.5" /> {job.isShortlisted ? 'Shortlisted' : 'Shortlist'}
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={preparingId === job.id}
                        onClick={() => handlePrepareInApprovalCenter(job)}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" /> Prepare for Approval
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        loading={submittingId === job.id}
                        onClick={() => handleApply(job.id)}
                      >
                        <Send className="h-3.5 w-3.5" /> Confirm &amp; Record Application
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Evaluate Job Opportunity"
        description="Import a LinkedIn or Naukri job posting (or ATS link) to extract requirements and score compatibility."
      >
        <form onSubmit={handleImportAndEvaluate} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#172033]">Source Portal</label>
            <select
              aria-label="Source Portal"
              value={selectedPlatform}
              onChange={(e) => {
                const next = e.target.value as 'linkedin' | 'naukri';
                setSelectedPlatform(next);
                setJobUrl(
                  next === 'naukri'
                    ? 'https://www.naukri.com/job-listings-'
                    : 'https://www.linkedin.com/jobs/view/',
                );
              }}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-[#172033]"
            >
              <option value="linkedin">LinkedIn</option>
              <option value="naukri">Naukri</option>
            </select>
          </div>
          <Input label="Job Title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Software Engineer - Backend" />
          <Input label="Company" required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g., Razorpay" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
            <Input label="Employment Type" value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} />
            <Input label="Salary (Optional)" value={salaryText} onChange={(e) => setSalaryText(e.target.value)} placeholder="e.g., 8-12 LPA" />
          </div>
          <Input label="LinkedIn Job URL" type="url" required value={jobUrl} onChange={(e) => setJobUrl(e.target.value)} />
          <Input label="Required Technical Skills (comma-separated)" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
          <Textarea label="Job Description" required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Paste the full job description..." />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Analyze &amp; Score Match</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(detailJob)}
        onClose={() => setDetailJob(null)}
        title={detailJob ? `${detailJob.title} — ${detailJob.company}` : 'Job Detail'}
        description={
          detailJob
            ? `${detailJob.platform.toUpperCase()} • ${detailJob.location ?? 'Location unspecified'}${detailJob.salaryText ? ` • ${detailJob.salaryText}` : ''}`
            : ''
        }
      >
        {detailJob && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="capitalize">
                {detailJob.platform}
              </Badge>
              {detailJob.applicationType && (
                <Badge variant="accent">{detailJob.applicationType.replace('_', ' ')}</Badge>
              )}
              {detailJob.experienceRequirements && (
                <Badge variant="outline">Exp: {detailJob.experienceRequirements}</Badge>
              )}
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="mb-1 font-semibold text-[#172033]">Full Description</div>
              <p className="max-h-56 overflow-y-auto whitespace-pre-line text-[#64748B]">
                {detailJob.description}
              </p>
            </div>
            {detailJob.match && (
              <div className="rounded-lg border border-slate-100 p-3">
                <div className="font-semibold text-[#172033]">
                  Match Score: {detailJob.match.matchScore}% ({detailJob.match.classification})
                </div>
                <p className="mt-1 text-[#64748B]">{detailJob.match.explanation}</p>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
