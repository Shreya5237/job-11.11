import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, ExternalLink, Search } from 'lucide-react';
import { APPLICATION_STATUSES, type ApplicationStatus, type JobApplication } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, Dialog, EmptyState } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';

export function ApplicationsPage() {
  const { user, services } = useApp();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedApp, setSelectedApp] = useState<JobApplication | null>(null);

  const { data: applications = [] } = useQuery({
    queryKey: ['applications', user?.id],
    queryFn: () => services.applicationService.listApplications(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: events = [] } = useQuery({
    queryKey: ['applicationEvents', user?.id],
    queryFn: () => services.applicationService.listEvents(user!.id, 100),
    enabled: Boolean(user?.id),
  });

  const filtered = useMemo(
    () =>
      applications.filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return a.jobTitle.toLowerCase().includes(q) || a.company.toLowerCase().includes(q);
        }
        return true;
      }),
    [applications, search, statusFilter],
  );

  const handleStatusChange = async (appId: string, status: ApplicationStatus) => {
    if (!user) return;
    const updated = await services.applicationService.updateStatus(user.id, appId, status);
    queryClient.invalidateQueries({ queryKey: ['applications', user.id] });
    queryClient.invalidateQueries({ queryKey: ['dashboardKpis', user.id] });
    queryClient.invalidateQueries({ queryKey: ['applicationEvents', user.id] });
    if (selectedApp?.id === appId) setSelectedApp(updated);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">My Applications</h2>
          <p className="text-xs text-[#64748B]">
            Track every job you applied to, its match score, LinkedIn URL, and activity history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
            <Input
              placeholder="Search job or company..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 text-xs"
            />
          </div>
          <select
            aria-label="Filter applications by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Statuses</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="No applications found"
          description="Confirmed LinkedIn applications will appear here with full audit history."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Submitted Applications ({filtered.length})</CardTitle>
            <CardDescription>Click a row or update status directly</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[#64748B]">
                    <th className="py-2.5 pr-3 font-medium">Job Title</th>
                    <th className="py-2.5 pr-3 font-medium">Company</th>
                    <th className="py-2.5 pr-3 font-medium">Match</th>
                    <th className="py-2.5 pr-3 font-medium">Applied Date</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 font-medium text-[#172033]">
                        <button
                          type="button"
                          onClick={() => setSelectedApp(app)}
                          className="text-left hover:text-[#635BFF] hover:underline cursor-pointer"
                        >
                          {app.jobTitle}
                        </button>
                      </td>
                      <td className="py-3 pr-3 text-[#64748B]">{app.company}</td>
                      <td className="py-3 pr-3">
                        {app.matchScore != null ? <Badge variant="accent">{app.matchScore}%</Badge> : '—'}
                      </td>
                      <td className="py-3 pr-3 text-[#64748B]">
                        {new Date(app.appliedAt ?? app.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`Status for ${app.jobTitle}`}
                          value={app.status}
                          onChange={(e) => handleStatusChange(app.id, e.target.value as ApplicationStatus)}
                          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                        >
                          {APPLICATION_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3">
                        <a
                          href={app.linkedinUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#635BFF] hover:underline"
                        >
                          LinkedIn <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(selectedApp)}
        onClose={() => setSelectedApp(null)}
        title={selectedApp ? `${selectedApp.jobTitle} — ${selectedApp.company}` : 'Application Details'}
        description={selectedApp?.location ?? 'LinkedIn Application'}
      >
        {selectedApp && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
              <div>
                <span className="text-[#64748B]">Status:</span>{' '}
                <strong className="text-[#172033]">{selectedApp.status}</strong>
              </div>
              <div>
                <span className="text-[#64748B]">Match Score:</span>{' '}
                <strong className="text-[#172033]">{selectedApp.matchScore ?? 'N/A'}%</strong>
              </div>
              <div>
                <span className="text-[#64748B]">Applied At:</span>{' '}
                <span>{new Date(selectedApp.appliedAt ?? selectedApp.createdAt).toLocaleString()}</span>
              </div>
              <div>
                <a
                  href={selectedApp.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#635BFF] hover:underline"
                >
                  View LinkedIn Job <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div>
              <h4 className="mb-2 font-semibold text-[#172033]">Activity History</h4>
              <ul className="space-y-2">
                {events
                  .filter((ev) => ev.applicationId === selectedApp.id)
                  .map((ev) => (
                    <li key={ev.id} className="rounded-lg border border-slate-100 p-2.5">
                      <div className="font-medium text-[#172033]">{ev.title}</div>
                      {ev.description && <div className="text-[#64748B]">{ev.description}</div>}
                      <div className="mt-1 text-[10px] text-slate-400">
                        {new Date(ev.createdAt).toLocaleString()}
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
