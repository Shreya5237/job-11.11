import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Compass,
  ExternalLink,
  MessageSquare,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { APPLICATION_STATUSES, DEFAULT_TIMEZONE } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, EmptyState, Progress } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';

export function OverviewPage() {
  const { user, profile, services } = useApp();
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'date_desc' | 'score_desc'>('date_desc');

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

  const { data: events = [] } = useQuery({
    queryKey: ['applicationEvents', user?.id],
    queryFn: () => services.applicationService.listEvents(user!.id, 25),
    enabled: Boolean(user?.id),
  });

  const filteredApplications = useMemo(() => {
    return applications
      .filter((app) => {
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
  }, [applications, searchTerm, statusFilter, sortBy]);

  const submittedToday = dailyUsage?.submittedCount ?? 0;
  const dailyLimit = dailyUsage?.dailyLimit ?? 20;
  const remainingToday = Math.max(0, dailyLimit - submittedToday);
  const progressPct = Math.round((submittedToday / dailyLimit) * 100);
  const limitReached = submittedToday >= dailyLimit;

  const kpiCards = [
    { label: 'Total Jobs Discovered', value: kpis?.totalJobsDiscovered ?? 0, icon: Compass },
    { label: 'Jobs Matched', value: kpis?.jobsMatched ?? 0, icon: Sparkles },
    { label: 'Applications Submitted', value: kpis?.applicationsSubmitted ?? 0, icon: Briefcase },
    { label: 'Applications Remaining', value: kpis?.applicationsRemaining ?? remainingToday, icon: CheckCircle2 },
    { label: 'Responses Received', value: kpis?.responsesReceived ?? 0, icon: MessageSquare },
    { label: 'Interviews Scheduled', value: kpis?.interviewsScheduled ?? 0, icon: CalendarClock },
  ];

  return (
    <div className="space-y-6">
      {/* 6 Database-Backed KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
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
                description="Discover LinkedIn jobs via the Discover Jobs tab or the Sambo Chrome Extension to evaluate matches and submit applications."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[#64748B]">
                      <th className="py-2.5 pr-3 font-medium">Job Title</th>
                      <th className="py-2.5 pr-3 font-medium">Company</th>
                      <th className="py-2.5 pr-3 font-medium">Location</th>
                      <th className="py-2.5 pr-3 font-medium">Type</th>
                      <th className="py-2.5 pr-3 font-medium">Match</th>
                      <th className="py-2.5 pr-3 font-medium">Date</th>
                      <th className="py-2.5 pr-3 font-medium">Status</th>
                      <th className="py-2.5 font-medium">LinkedIn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredApplications.map((app) => (
                      <tr key={app.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-3 font-medium text-[#172033]">{app.jobTitle}</td>
                        <td className="py-3 pr-3 text-[#64748B]">{app.company}</td>
                        <td className="py-3 pr-3 text-[#64748B]">{app.location ?? '—'}</td>
                        <td className="py-3 pr-3 text-[#64748B]">{app.employmentType ?? '—'}</td>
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
