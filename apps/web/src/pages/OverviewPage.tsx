import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  BookmarkCheck,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  MessageSquare,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { APPLICATION_STATUSES, DEFAULT_TIMEZONE } from '@jobs1111/shared-types';
import { getLocalCalendarDate } from '@jobs1111/shared-utils';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, EmptyState, Progress } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function OverviewPage() {
  const { user, profile, services } = useApp();
  const queryClient = useQueryClient();
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [portalFilter, setPortalFilter] = useState<'ALL' | 'linkedin' | 'naukri'>('ALL');
  const [sortBy, setSortBy] = useState<'date_desc' | 'score_desc'>('date_desc');
  const [runningPass, setRunningPass] = useState(false);

  const { data: portalStatuses = [] } = useQuery({
    queryKey: ['portalStatuses', user?.id],
    queryFn: () => services.agentOrchestrator.getAllPortalStatuses(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: preparedApps = [] } = useQuery({
    queryKey: ['preparedApplications', user?.id],
    queryFn: () => services.submissionRepo.listPreparedApplications(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: kpis } = useQuery({
    queryKey: ['dashboardKpis', user?.id, timezone],
    queryFn: () => services.applicationService.getDashboardKpis(user!.id, timezone),
    enabled: Boolean(user?.id),
  });

  const { data: dailyUsage } = useQuery({
    queryKey: ['dailyUsage', user?.id, timezone],
    queryFn: () => services.dailyLimitService.getUsage(user!.id, timezone),
    enabled: Boolean(user?.id),
  });

  const { data: applications = [] } = useQuery({
    queryKey: ['applications', user?.id],
    queryFn: () => services.applicationService.listApplications(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: discoveredJobs = [] } = useQuery({
    queryKey: ['discoveredJobs', user?.id],
    queryFn: () => services.jobDiscoveryService.listJobs(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: events = [] } = useQuery({
    queryKey: ['applicationEvents', user?.id],
    queryFn: () => services.applicationService.listEvents(user!.id, 25),
    enabled: Boolean(user?.id),
  });

  const { data: automationRuns = [] } = useQuery({
    queryKey: ['automationRuns', user?.id],
    queryFn: () => services.schedulerService.listRuns(user!.id, 10),
    enabled: Boolean(user?.id),
  });

  const analytics = useMemo(() => {
    const sourceMap: Record<string, number> = {};
    for (const app of applications) {
      const src = app.platform ?? 'linkedin';
      sourceMap[src] = (sourceMap[src] ?? 0) + 1;
    }

    let strong = 0;
    let moderate = 0;
    let weak = 0;
    for (const j of discoveredJobs) {
      if (!j.match) continue;
      if (j.match.classification === 'Strong Match') strong += 1;
      else if (j.match.classification === 'Good Match') moderate += 1;
      else weak += 1;
    }

    // Weekly activity over last 7 local calendar days
    const days: Array<{ date: string; label: string; count: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = getLocalCalendarDate(d, timezone);
      const count = applications.filter((a) => {
        const ref = a.appliedAt ?? a.createdAt;
        return getLocalCalendarDate(new Date(ref), timezone) === key;
      }).length;
      days.push({
        date: key,
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        count,
      });
    }

    const followUps = applications.filter((a) => Boolean(a.followUpDate));

    return { sourceMap, strong, moderate, weak, weeklyDays: days, followUps };
  }, [applications, discoveredJobs, timezone]);

  const filteredApplications = useMemo(() => {
    return applications
      .filter((app) => {
        if (portalFilter !== 'ALL' && (app.platform ?? 'linkedin') !== portalFilter) return false;
        if (statusFilter !== 'ALL' && app.status !== statusFilter) return false;
        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase();
          return (
            app.jobTitle.toLowerCase().includes(q) ||
            app.company.toLowerCase().includes(q) ||
            (app.location ?? '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'score_desc') {
          return (b.matchScore ?? 0) - (a.matchScore ?? 0);
        }
        return new Date(b.appliedAt ?? b.createdAt).getTime() - new Date(a.appliedAt ?? a.createdAt).getTime();
      });
  }, [applications, searchTerm, statusFilter, portalFilter, sortBy]);

  const submittedToday = dailyUsage?.submittedCount ?? 0;
  const dailyLimit = dailyUsage?.dailyLimit ?? 20;
  const remainingToday = Math.max(0, dailyLimit - submittedToday);
  const progressPct = Math.round((submittedToday / dailyLimit) * 100);
  const limitReached = submittedToday >= dailyLimit;

  const handleRunEvaluationPass = async () => {
    if (!user || runningPass) return;
    setRunningPass(true);
    try {
      await services.schedulerService.runEvaluationPass(user.id, 'manual');
      queryClient.invalidateQueries({ queryKey: ['automationRuns', user.id] });
      queryClient.invalidateQueries({ queryKey: ['discoveredJobs', user.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
    } finally {
      setRunningPass(false);
    }
  };

  const preparingCount = preparedApps.filter((p) => p.pipelineStatus === 'PREPARING').length;
  const pendingApprovalCount = preparedApps.filter((p) => p.pipelineStatus === 'PENDING_APPROVAL').length;
  const failedCount =
    preparedApps.filter((p) => p.pipelineStatus === 'FAILED' || p.pipelineStatus === 'BLOCKED').length +
    applications.filter((a) => a.status === 'Failed').length;

  const kpiCards = [
    { label: 'Total Jobs Discovered', value: kpis?.totalJobsDiscovered ?? 0, icon: Compass },
    { label: 'Jobs Matched', value: kpis?.jobsMatched ?? 0, icon: Sparkles },
    { label: 'In Preparation / Pending Approval', value: preparingCount + pendingApprovalCount, icon: Clock },
    { label: 'Applications Submitted', value: kpis?.applicationsSubmitted ?? 0, icon: Briefcase },
    { label: 'Failed / Blocked', value: failedCount, icon: ShieldAlert },
    { label: 'Applications Remaining', value: kpis?.applicationsRemaining ?? remainingToday, icon: CheckCircle2 },
    { label: 'Responses Received', value: kpis?.responsesReceived ?? 0, icon: MessageSquare },
    { label: 'Interviews Scheduled', value: kpis?.interviewsScheduled ?? 0, icon: CalendarClock },
    { label: 'Jobs Shortlisted', value: kpis?.jobsShortlisted ?? 0, icon: BookmarkCheck },
  ];

  const maxWeekly = Math.max(1, ...analytics.weeklyDays.map((d) => d.count));

  return (
    <div className="space-y-6">
      {/* Portal Agent Connections (LinkedIn + Naukri) */}
      <section className="grid gap-4 md:grid-cols-2">
        {portalStatuses.map((ps) => (
          <Card key={ps.portal}>
            <CardContent className="flex items-start justify-between gap-3 py-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold capitalize text-[#172033]">
                    {ps.portal} Agent
                  </span>
                  <Badge
                    variant={
                      ps.connectionStatus === 'connected'
                        ? 'success'
                        : ps.connectionStatus === 'session_expired'
                          ? 'warning'
                          : 'outline'
                    }
                  >
                    {ps.connectionStatus.replace('_', ' ')}
                  </Badge>
                </div>
                <p className="text-xs text-[#64748B]">{ps.currentOperation}</p>
                {ps.lastSuccessfulSync && (
                  <p className="text-[11px] text-slate-400">
                    Last sync: {new Date(ps.lastSuccessfulSync).toLocaleString()}
                  </p>
                )}
              </div>
              {ps.manualInterventionRequired && (
                <Badge variant="warning">Review Needed</Badge>
              )}
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Database-Backed KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpiCards.map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="flex items-start justify-between py-4">
              <div>
                <p className="text-xs font-medium text-[#64748B]">{label}</p>
                <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#172033]">{value}</p>
              </div>
              <div className="rounded-lg bg-[#635BFF]/10 p-2 text-[#635BFF]">
                <Icon className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Daily Application Progress */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Applications Today</CardTitle>
            <CardDescription>
              Midnight-to-midnight calendar day limit ({timezone}) • Resets at 12:00 AM
            </CardDescription>
          </div>
          <Badge variant={limitReached ? 'warning' : 'accent'}>
            {submittedToday} / {dailyLimit}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={submittedToday} max={dailyLimit} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>
              <strong>{submittedToday} / {dailyLimit}</strong> applications completed ({progressPct}% completed)
            </span>
            <span>
              <strong>{remainingToday}</strong> Applications Remaining • Next Reset:{' '}
              {dailyUsage?.nextResetAt
                ? new Date(dailyUsage.nextResetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '12:00 AM'}
            </span>
          </div>

          {limitReached && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                Daily limit of {dailyLimit} applications reached. Further submissions are paused until midnight ({timezone}); job discovery remains available.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Analytics Row: Weekly Activity, Source Breakdown, Match Distribution */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Weekly Activity (7 Days)</CardTitle>
            <CardDescription>Daily applications submitted in {timezone}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex h-28 items-end justify-between gap-2">
              {analytics.weeklyDays.map((d) => (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] font-medium text-[#172033]">{d.count}</span>
                  <div className="flex h-16 w-full items-end rounded-md bg-slate-100 p-0.5">
                    <div
                      className="w-full rounded-sm bg-[#635BFF]"
                      style={{ height: `${Math.max(8, Math.round((d.count / maxWeekly) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-[#64748B]">{d.label}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Application Source Breakdown</CardTitle>
            <CardDescription>Platforms across your tracked applications</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {Object.keys(analytics.sourceMap).length === 0 ? (
              <p className="py-6 text-center text-[#64748B]">No submitted applications yet.</p>
            ) : (
              Object.entries(analytics.sourceMap).map(([src, count]) => (
                <div key={src} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="font-medium capitalize text-[#172033]">{src.replace('_', ' ')}</span>
                  <Badge variant="accent">{count}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Job Match Distribution</CardTitle>
            <CardDescription>Evaluated opportunities by compatibility tier</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2">
              <span className="font-medium text-[#16A34A]">Strong Match (80%+)</span>
              <Badge variant="success">{analytics.strong}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#635BFF]/5 px-3 py-2">
              <span className="font-medium text-[#635BFF]">Moderate / Good Match</span>
              <Badge variant="accent">{analytics.moderate}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="font-medium text-[#64748B]">Weak / Needs Review</span>
              <Badge variant="outline">{analytics.weak}</Badge>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Follow-up Reminders & Automation Execution History */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Automation Execution History</CardTitle>
              <CardDescription>Scheduled &amp; manual discovery evaluation passes</CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" loading={runningPass} onClick={handleRunEvaluationPass}>
              <Play className="h-3.5 w-3.5" /> Run Evaluation Pass
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {automationRuns.length === 0 ? (
              <p className="py-4 text-center text-[#64748B]">
                No automation passes recorded yet. Configure schedules in Settings or run a pass now.
              </p>
            ) : (
              automationRuns.slice(0, 5).map((run) => (
                <div key={run.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 p-2.5">
                  <div>
                    <div className="font-medium text-[#172033]">
                      {run.summary || run.errorMessage || `Run (${run.status})`}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#64748B]">
                      {run.triggerType} • {new Date(run.startedAt).toLocaleString()}
                    </div>
                  </div>
                  <Badge
                    variant={
                      run.status === 'completed'
                        ? 'success'
                        : run.status === 'paused'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {run.status}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <BellRing className="h-4 w-4 text-[#635BFF]" /> Follow-Up Reminders
            </CardTitle>
            <CardDescription>Applications with scheduled follow-up dates</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {analytics.followUps.length === 0 ? (
              <p className="py-4 text-center text-[#64748B]">
                No follow-up reminders scheduled yet. Set reminders inside My Applications.
              </p>
            ) : (
              analytics.followUps.map((app) => (
                <div key={app.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5">
                  <div>
                    <div className="font-medium text-[#172033]">{app.jobTitle} — {app.company}</div>
                    {app.notes && <div className="text-[#64748B]">{app.notes}</div>}
                  </div>
                  <Badge variant="warning">
                    {new Date(app.followUpDate!).toLocaleDateString()}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {/* Recent Applications + Recent Activity */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Recent Applications</CardTitle>
                <CardDescription>Search, sort, and filter your submitted applications</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
                  <Input
                    placeholder="Search title or company..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 text-xs"
                  />
                </div>
                <select
                  aria-label="Filter by portal"
                  value={portalFilter}
                  onChange={(e) => setPortalFilter(e.target.value as 'ALL' | 'linkedin' | 'naukri')}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#172033]"
                >
                  <option value="ALL">All Portals</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="naukri">Naukri</option>
                </select>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#172033]"
                >
                  <option value="ALL">All Statuses</option>
                  {APPLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort applications"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'date_desc' | 'score_desc')}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#172033]"
                >
                  <option value="date_desc">Newest First</option>
                  <option value="score_desc">Highest Match</option>
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {filteredApplications.length === 0 ? (
              <EmptyState
                icon={<Briefcase className="h-5 w-5" />}
                title="No applications recorded yet"
                description="Discover jobs via the Discover Jobs tab or the Sambo Chrome Extension to evaluate matches and submit applications."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[#64748B]">
                      <th className="py-2.5 pr-3 font-medium">Job Title</th>
                      <th className="py-2.5 pr-3 font-medium">Company</th>
                      <th className="py-2.5 pr-3 font-medium">Source</th>
                      <th className="py-2.5 pr-3 font-medium">Match</th>
                      <th className="py-2.5 pr-3 font-medium">Date</th>
                      <th className="py-2.5 pr-3 font-medium">Status</th>
                      <th className="py-2.5 font-medium">Link</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredApplications.map((app) => (
                      <tr key={app.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-3 font-medium text-[#172033]">{app.jobTitle}</td>
                        <td className="py-3 pr-3 text-[#64748B]">{app.company}</td>
                        <td className="py-3 pr-3 capitalize text-[#64748B]">{(app.platform ?? 'linkedin').replace('_', ' ')}</td>
                        <td className="py-3 pr-3">
                          {app.matchScore !== null && app.matchScore !== undefined ? (
                            <Badge variant={app.matchScore >= 80 ? 'success' : 'accent'}>
                              {app.matchScore}%
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 pr-3 text-[#64748B]">
                          {new Date(app.appliedAt ?? app.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 pr-3">
                          <Badge
                            variant={
                              app.status === 'Interview' || app.status === 'Applied'
                                ? 'success'
                                : app.status === 'Failed' || app.status === 'Rejected'
                                  ? 'danger'
                                  : 'default'
                            }
                          >
                            {app.status}
                          </Badge>
                        </td>
                        <td className="py-3">
                          <a
                            href={app.linkedinUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#635BFF] hover:underline"
                          >
                            View <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Activity Timeline */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Live chronological timeline of Sambo actions</CardDescription>
          </CardHeader>
          <CardContent>
            {events.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#64748B]">
                No activity events recorded yet.
              </p>
            ) : (
              <ol className="space-y-4">
                {events.map((ev) => (
                  <li key={ev.id} className="relative pl-5">
                    <span className="absolute left-0 top-1.5 h-2 w-2 rounded-full bg-[#635BFF]" />
                    <div className="text-xs font-medium text-[#172033]">{ev.title}</div>
                    {ev.description && (
                      <div className="mt-0.5 text-xs text-[#64748B]">{ev.description}</div>
                    )}
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      {new Date(ev.createdAt).toLocaleString()}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
