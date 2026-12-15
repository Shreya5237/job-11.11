import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Download, KeyRound, Mail, Play, Plus, Server, Shield, Trash2, Unplug } from 'lucide-react';
import {
  DAILY_APPLICATION_LIMIT,
  DEFAULT_TIMEZONE,
  type ATSProviderName,
  type NotificationPreferences,
} from '@jobs1111/shared-types';
import { scoringWeightsSchema } from '@jobs1111/validation';
import { useApp } from '@/hooks/useAppContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Feedback';

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Singapore',
];

const NOTICE_PERIOD_OPTIONS = [
  { label: 'Immediate', days: 0 },
  { label: '15 days', days: 15 },
  { label: '30 days', days: 30 },
  { label: '60 days', days: 60 },
  { label: '90 days', days: 90 },
];

export function SettingsPage() {
  const { user, profile, services, refreshProfile, signOut } = useApp();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [headline, setHeadline] = useState(profile?.headline ?? '');
  const [noticePeriodLabel, setNoticePeriodLabel] = useState(profile?.noticePeriodLabel ?? 'Immediate');
  const [timezone, setTimezone] = useState(profile?.timezone ?? DEFAULT_TIMEZONE);
  const [requireApproval, setRequireApproval] = useState(true);
  const [dailyLimit, setDailyLimit] = useState<number>(DAILY_APPLICATION_LIMIT);
  const [weights, setWeights] = useState({
    technicalSkills: 35,
    roleRelevance: 20,
    experienceCompatibility: 15,
    educationalEligibility: 10,
    locationCompatibility: 10,
    employmentPreference: 10,
  });

  // Automation Schedule state
  const [schedEnabled, setSchedEnabled] = useState(false);
  const [schedCadence, setSchedCadence] = useState<'daily' | 'weekdays' | 'manual'>('daily');
  const [schedTime, setSchedTime] = useState('09:00');
  const [schedMinScore, setSchedMinScore] = useState(70);
  const [schedMaxDaily, setSchedMaxDaily] = useState(20);
  const [schedLocations, setSchedLocations] = useState('');

  // Profile record quick-add inputs
  const [expCompany, setExpCompany] = useState('');
  const [expRole, setExpRole] = useState('');
  const [projTitle, setProjTitle] = useState('');
  const [projTech, setProjTech] = useState('');
  const [certName, setCertName] = useState('');
  const [certIssuer, setCertIssuer] = useState('');

  // Mode A & Mode B integration metadata (secrets live strictly server-side)
  const [atsProviderInput, setAtsProviderInput] = useState<ATSProviderName>('greenhouse');
  const [atsBoardToken, setAtsBoardToken] = useState('');
  const [atsPermissionGranted, setAtsPermissionGranted] = useState(false);
  const [atsHasCreds, setAtsHasCreds] = useState(false);
  const [gmailSenderEmail, setGmailSenderEmail] = useState('');
  const [gmailOAuthConnected, setGmailOAuthConnected] = useState(false);
  const [gmailDraftDefault, setGmailDraftDefault] = useState(true);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionTokenPreview, setSessionTokenPreview] = useState<string | null>(null);

  const { data: agentSettings } = useQuery({
    queryKey: ['agentSettings', user?.id],
    queryFn: () => services.samboAgentService.getSettings(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: extConnection } = useQuery({
    queryKey: ['extensionConnection', user?.id],
    queryFn: () => services.linkedInService.getConnection(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: notifPrefs } = useQuery({
    queryKey: ['notificationPrefs', user?.id],
    queryFn: () => services.notificationService.getPreferences(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: schedule } = useQuery({
    queryKey: ['automationSchedule', user?.id],
    queryFn: () => services.schedulerService.getSchedule(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: workExperiences = [] } = useQuery({
    queryKey: ['workExperience', user?.id],
    queryFn: () => services.profileService.getWorkExperience(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: projects = [] } = useQuery({
    queryKey: ['projects', user?.id],
    queryFn: () => services.profileService.getProjects(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: certifications = [] } = useQuery({
    queryKey: ['certifications', user?.id],
    queryFn: () => services.profileService.getCertifications(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: atsIntegrations = [] } = useQuery({
    queryKey: ['atsIntegrations', user?.id],
    queryFn: () => services.submissionRepo.listATSIntegrations(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: emailConn } = useQuery({
    queryKey: ['emailConnection', user?.id],
    queryFn: () => services.submissionRepo.getEmailConnection(user!.id),
    enabled: Boolean(user?.id),
  });

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setPhone(profile.phone ?? '');
      setHeadline(profile.headline ?? '');
      setNoticePeriodLabel(profile.noticePeriodLabel ?? 'Immediate');
      setTimezone(profile.timezone);
    }
  }, [profile]);

  useEffect(() => {
    if (agentSettings) {
      setRequireApproval(agentSettings.requireApprovalBeforeSubmit);
      setDailyLimit(agentSettings.dailyLimit);
      setWeights(agentSettings.scoringWeights);
    }
  }, [agentSettings]);

  useEffect(() => {
    if (schedule) {
      setSchedEnabled(schedule.enabled);
      setSchedCadence(schedule.cadence);
      setSchedTime(schedule.runTimeLocal);
      setSchedMinScore(schedule.minMatchScore);
      setSchedMaxDaily(schedule.maxDailyLimit);
      setSchedLocations(schedule.locationFilters.join(', '));
    }
  }, [schedule]);

  useEffect(() => {
    if (emailConn) {
      setGmailSenderEmail(emailConn.senderEmail ?? '');
      setGmailOAuthConnected(emailConn.oauthConnected);
      setGmailDraftDefault(emailConn.defaultCreateDraft);
    }
  }, [emailConn]);

  const handleSaveProfileAndAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setStatusMessage(null);
    setErrorMessage(null);

    const parsedWeights = scoringWeightsSchema.safeParse(weights);
    if (!parsedWeights.success) {
      setErrorMessage('Scoring weights must sum to 100%.');
      return;
    }

    const noticeOpt = NOTICE_PERIOD_OPTIONS.find((n) => n.label === noticePeriodLabel);

    await services.profileService.updateProfile({
      userId: user.id,
      fullName: fullName.trim(),
      phone: phone.trim() || null,
      headline: headline.trim() || null,
      noticePeriodLabel,
      noticePeriodDays: noticeOpt?.days ?? 0,
      timezone,
    });

    await services.samboAgentService.updateSettings(user.id, {
      requireApprovalBeforeSubmit: requireApproval,
      dailyLimit: Math.min(DAILY_APPLICATION_LIMIT, Math.max(1, dailyLimit)),
      scoringWeights: parsedWeights.data,
    });

    await refreshProfile();
    queryClient.invalidateQueries({ queryKey: ['agentSettings', user.id] });
    queryClient.invalidateQueries({ queryKey: ['dailyUsage', user.id] });
    setStatusMessage('Profile and Sambo settings saved.');
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setStatusMessage(null);
    await services.schedulerService.saveSchedule(user.id, {
      enabled: schedEnabled,
      cadence: schedCadence,
      runTimeLocal: schedTime,
      timezone,
      minMatchScore: schedMinScore,
      maxDailyLimit: Math.min(20, Math.max(1, schedMaxDaily)),
      locationFilters: schedLocations
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    queryClient.invalidateQueries({ queryKey: ['automationSchedule', user.id] });
    setStatusMessage('Automation schedule saved.');
  };

  const handleToggleNotifPref = async (key: keyof Omit<NotificationPreferences, 'userId'>) => {
    if (!user || !notifPrefs) return;
    await services.notificationService.updatePreferences(user.id, {
      [key]: !notifPrefs[key],
    });
    queryClient.invalidateQueries({ queryKey: ['notificationPrefs', user.id] });
  };

  const handleExportData = async () => {
    if (!user) return;
    const [apps, jobs, resumes, responses] = await Promise.all([
      services.applicationService.listApplications(user.id),
      services.jobDiscoveryService.listJobs(user.id),
      services.resumeRepo.listResumes(user.id),
      services.applicationService.listResponses(user.id),
    ]);
    const exportObj = { exportedAt: new Date().toISOString(), profile, apps, jobs, resumes, responses };
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobs1111-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyExtensionToken = async () => {
    let generated = `local-ext-session-${user?.id}`;
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        generated = data.session.access_token;
      }
    }
    setSessionTokenPreview(generated);
    try {
      await navigator.clipboard?.writeText(generated);
      setStatusMessage('Extension authorization token copied to clipboard.');
    } catch {
      setStatusMessage('Extension token generated below — select and copy it.');
    }
  };

  const handleDeleteAccount = async () => {
    if (!user) return;
    if (supabase) {
      await supabase.functions.invoke('delete-account');
    } else {
      services.localContext?.clearAll();
    }
    await signOut();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#172033]">Settings, Profile &amp; Automation</h2>
        <p className="text-xs text-[#64748B]">
          Manage your candidate profile, timezone, Sambo scoring weights, discovery schedule, Chrome extension, and privacy.
        </p>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-[#16A34A]">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-[#DC2626]">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSaveProfileAndAgent} className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Personal Info &amp; Daily Reset Timezone</CardTitle>
            <CardDescription>Daily limit resets at 12:00 AM in your selected timezone</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." />
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-[#172033]">Notice Period</label>
                <select
                  value={noticePeriodLabel}
                  onChange={(e) => setNoticePeriodLabel(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  {NOTICE_PERIOD_OPTIONS.map((n) => (
                    <option key={n.label} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Input
              label="Headline"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g., B.Tech CSE '26 | Java & React Developer"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-[#172033]">Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Daily Application Limit (Max 20)"
                type="number"
                min={1}
                max={20}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Math.min(20, Number(e.target.value)))}
              />
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs font-medium text-[#172033]">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
              />
              Require explicit approval before submitting each application
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Configurable Job Matching Weights</CardTitle>
            <CardDescription>Must sum to 100% (currently {Object.values(weights).reduce((a, b) => a + b, 0)}%)</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <Input
              label="Technical Skills (%)"
              type="number"
              value={weights.technicalSkills}
              onChange={(e) => setWeights({ ...weights, technicalSkills: Number(e.target.value) })}
            />
            <Input
              label="Role Relevance (%)"
              type="number"
              value={weights.roleRelevance}
              onChange={(e) => setWeights({ ...weights, roleRelevance: Number(e.target.value) })}
            />
            <Input
              label="Experience (%)"
              type="number"
              value={weights.experienceCompatibility}
              onChange={(e) => setWeights({ ...weights, experienceCompatibility: Number(e.target.value) })}
            />
            <Input
              label="Education (%)"
              type="number"
              value={weights.educationalEligibility}
              onChange={(e) => setWeights({ ...weights, educationalEligibility: Number(e.target.value) })}
            />
            <Input
              label="Location (%)"
              type="number"
              value={weights.locationCompatibility}
              onChange={(e) => setWeights({ ...weights, locationCompatibility: Number(e.target.value) })}
            />
            <Input
              label="Employment Type (%)"
              type="number"
              value={weights.employmentPreference}
              onChange={(e) => setWeights({ ...weights, employmentPreference: Number(e.target.value) })}
            />
          </CardContent>
        </Card>

        <div className="lg:col-span-2">
          <Button type="submit">Save Profile &amp; Sambo Settings</Button>
        </div>
      </form>

      {/* Experience, Projects & Certifications */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Work Experience &amp; Internships</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-2">
              <Input placeholder="Company" value={expCompany} onChange={(e) => setExpCompany(e.target.value)} />
              <Input placeholder="Role (e.g., SDE Intern)" value={expRole} onChange={(e) => setExpRole(e.target.value)} />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!user || !expCompany.trim() || !expRole.trim()) return;
                  await services.profileService.addWorkExperience(user.id, {
                    company: expCompany.trim(),
                    roleTitle: expRole.trim(),
                    experienceType: 'Internship',
                    isCurrent: false,
                  });
                  setExpCompany('');
                  setExpRole('');
                  queryClient.invalidateQueries({ queryKey: ['workExperience', user.id] });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Experience
              </Button>
            </div>
            <div className="space-y-1.5">
              {workExperiences.map((w) => (
                <div key={w.id} className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5">
                  <span>{w.roleTitle} @ {w.company}</span>
                  <button
                    type="button"
                    aria-label={`Delete ${w.roleTitle}`}
                    onClick={async () => {
                      if (!user) return;
                      await services.profileService.deleteWorkExperience(user.id, w.id);
                      queryClient.invalidateQueries({ queryKey: ['workExperience', user.id] });
                    }}
                    className="text-[#DC2626] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Projects</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-2">
              <Input placeholder="Project Title" value={projTitle} onChange={(e) => setProjTitle(e.target.value)} />
              <Input placeholder="Technologies (comma-separated)" value={projTech} onChange={(e) => setProjTech(e.target.value)} />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!user || !projTitle.trim()) return;
                  await services.profileService.addProject(user.id, {
                    title: projTitle.trim(),
                    technologies: projTech.split(',').map((s) => s.trim()).filter(Boolean),
                  });
                  setProjTitle('');
                  setProjTech('');
                  queryClient.invalidateQueries({ queryKey: ['projects', user.id] });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </Button>
            </div>
            <div className="space-y-1.5">
              {projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5">
                  <span>{p.title}</span>
                  <button
                    type="button"
                    aria-label={`Delete ${p.title}`}
                    onClick={async () => {
                      if (!user) return;
                      await services.profileService.deleteProject(user.id, p.id);
                      queryClient.invalidateQueries({ queryKey: ['projects', user.id] });
                    }}
                    className="text-[#DC2626] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Certifications</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-2">
              <Input placeholder="Certification Name" value={certName} onChange={(e) => setCertName(e.target.value)} />
              <Input placeholder="Issuer (e.g., AWS, Coursera)" value={certIssuer} onChange={(e) => setCertIssuer(e.target.value)} />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!user || !certName.trim()) return;
                  await services.profileService.addCertification(user.id, {
                    name: certName.trim(),
                    issuer: certIssuer.trim() || null,
                  });
                  setCertName('');
                  setCertIssuer('');
                  queryClient.invalidateQueries({ queryKey: ['certifications', user.id] });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Certification
              </Button>
            </div>
            <div className="space-y-1.5">
              {certifications.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5">
                  <span>{c.name}{c.issuer ? ` (${c.issuer})` : ''}</span>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    onClick={async () => {
                      if (!user) return;
                      await services.profileService.deleteCertification(user.id, c.id);
                      queryClient.invalidateQueries({ queryKey: ['certifications', user.id] });
                    }}
                    className="text-[#DC2626] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Automation Scheduler */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#635BFF]" /> Discovery &amp; Shortlist Schedule
            </CardTitle>
            <CardDescription>
              Configure daily relevance filtering &amp; shortlisting schedules (respects pause controls and daily cap)
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              if (!user) return;
              await services.schedulerService.runEvaluationPass(user.id, 'manual');
              queryClient.invalidateQueries({ queryKey: ['automationRuns', user.id] });
              queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });
              setStatusMessage('Evaluation pass executed and daily summary sent.');
            }}
          >
            <Play className="h-3.5 w-3.5" /> Run Now
          </Button>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSchedule} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex items-center gap-2 text-xs font-medium text-[#172033]">
              <input
                type="checkbox"
                checked={schedEnabled}
                onChange={(e) => setSchedEnabled(e.target.checked)}
              />
              Enable Scheduled Runs
            </label>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">Cadence</label>
              <select
                value={schedCadence}
                onChange={(e) => setSchedCadence(e.target.value as 'daily' | 'weekdays' | 'manual')}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
                <option value="manual">Manual Only</option>
              </select>
            </div>
            <Input label="Run Time (Local)" type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} />
            <Input
              label="Min Match (%)"
              type="number"
              min={0}
              max={100}
              value={schedMinScore}
              onChange={(e) => setSchedMinScore(Number(e.target.value))}
            />
            <Input
              label="Location Filters"
              placeholder="Bangalore, Remote"
              value={schedLocations}
              onChange={(e) => setSchedLocations(e.target.value)}
            />
            <div className="sm:col-span-2 lg:col-span-5">
              <Button type="submit" size="sm">Save Schedule</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Mode A (Authorized ATS) & Mode B (Approved Email) Integration Metadata */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#635BFF]" /> Mode A: Authorized ATS Connectors
            </CardTitle>
            <CardDescription>
              Greenhouse, Lever, and Ashby metadata (API credentials stay strictly on the server)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label className="font-medium">ATS Provider</label>
                <select
                  value={atsProviderInput}
                  onChange={(e) => setAtsProviderInput(e.target.value as ATSProviderName)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="greenhouse">Greenhouse</option>
                  <option value="lever">Lever</option>
                  <option value="ashby">Ashby</option>
                </select>
              </div>
              <Input
                label="Board / Site Token"
                placeholder="e.g., stripe"
                value={atsBoardToken}
                onChange={(e) => setAtsBoardToken(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={atsPermissionGranted}
                  onChange={(e) => setAtsPermissionGranted(e.target.checked)}
                />
                <span>Explicit ATS submission permission granted</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={atsHasCreds}
                  onChange={(e) => setAtsHasCreds(e.target.checked)}
                />
                <span>Server-side ATS credentials configured</span>
              </label>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                if (!user || !atsBoardToken.trim()) return;
                await services.submissionRepo.upsertATSIntegration(user.id, {
                  provider: atsProviderInput,
                  boardToken: atsBoardToken.trim(),
                  hasSubmissionCredentials: atsHasCreds,
                  permissionGranted: atsPermissionGranted,
                  authStatus: atsHasCreds && atsPermissionGranted ? 'authorized' : 'unconfigured',
                  lastVerifiedAt: new Date().toISOString(),
                });
                queryClient.invalidateQueries({ queryKey: ['atsIntegrations', user.id] });
                setStatusMessage(`Saved ${atsProviderInput} ATS integration metadata.`);
              }}
            >
              Save ATS Connector
            </Button>
            {atsIntegrations.length > 0 && (
              <div className="space-y-1 border-t border-slate-100 pt-2">
                {atsIntegrations.map((i) => (
                  <div key={i.id} className="flex items-center justify-between">
                    <span className="capitalize">{i.provider} ({i.boardToken})</span>
                    <Badge variant={i.authStatus === 'authorized' ? 'success' : 'outline'}>
                      {i.authStatus}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#635BFF]" /> Mode B: Approved Email (Gmail OAuth)
            </CardTitle>
            <CardDescription>
              Creates drafts by default; sends only after Approval Center confirmation (OAuth secrets stay server-side)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <Input
              label="Authorized Sender Email"
              type="email"
              placeholder="you@gmail.com"
              value={gmailSenderEmail}
              onChange={(e) => setGmailSenderEmail(e.target.value)}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={gmailOAuthConnected}
                onChange={(e) => setGmailOAuthConnected(e.target.checked)}
              />
              <span>Gmail OAuth server credentials connected</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={gmailDraftDefault}
                onChange={(e) => setGmailDraftDefault(e.target.checked)}
              />
              <span>Create Gmail drafts by default (require explicit Send approval)</span>
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                if (!user) return;
                await services.submissionRepo.upsertEmailConnection(user.id, {
                  provider: 'gmail',
                  senderEmail: gmailSenderEmail.trim() || null,
                  oauthConnected: gmailOAuthConnected,
                  defaultCreateDraft: gmailDraftDefault,
                  lastVerifiedAt: new Date().toISOString(),
                });
                queryClient.invalidateQueries({ queryKey: ['emailConnection', user.id] });
                setStatusMessage('Saved Gmail OAuth email integration preferences.');
              }}
            >
              Save Email Configuration
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Chrome Extension & Notification Preferences */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Sambo Chrome Extension</CardTitle>
              <CardDescription>Manifest V3 LinkedIn, Naukri, Indeed &amp; Career Page assistant</CardDescription>
            </div>
            <Badge variant={extConnection?.connectionState === 'Disconnected' || !extConnection ? 'outline' : 'success'}>
              {extConnection?.connectionState ?? 'Disconnected'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[#64748B]">
              Last synchronization:{' '}
              {extConnection?.lastSyncAt ? new Date(extConnection.lastSyncAt).toLocaleString() : 'Never'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={handleCopyExtensionToken}>
                <KeyRound className="h-3.5 w-3.5" /> Generate Extension Token
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!user) return;
                  await services.linkedInService.disconnect(user.id);
                  queryClient.invalidateQueries({ queryKey: ['extensionConnection', user.id] });
                }}
              >
                <Unplug className="h-3.5 w-3.5" /> Disconnect Extension
              </Button>
            </div>
            {sessionTokenPreview && (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#64748B]">
                  Extension Token (click to select, keep private):
                </label>
                <input
                  type="text"
                  readOnly
                  value={sessionTokenPreview}
                  onClick={(e) => e.currentTarget.select()}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-[#172033]"
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification Preferences</CardTitle>
            <CardDescription>Choose which events trigger notifications</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-xs">
            {notifPrefs &&
              (
                [
                  ['highMatchJob', 'High-match job found'],
                  ['applicationSubmitted', 'Application submitted'],
                  ['applicationFailed', 'Application failed'],
                  ['dailyLimitReached', 'Daily limit reached'],
                  ['linkedinSessionUnavailable', 'Session unavailable'],
                  ['extensionDisconnected', 'Extension disconnected'],
                  ['approvalRequired', 'Approval required'],
                  ['verifiedResponse', 'Verified response arrives'],
                  ['interviewScheduled', 'Interview invitation'],
                  ['followUpReminder', 'Follow-up reminders'],
                  ['dailySummary', 'Daily job search summaries'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(notifPrefs[key])}
                    onChange={() => handleToggleNotifPref(key)}
                  />
                  <span>{label}</span>
                </label>
              ))}
          </CardContent>
        </Card>
      </div>

      {/* Privacy & Data Management */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#635BFF]" /> Privacy &amp; Account Controls
          </CardTitle>
          <CardDescription>
            Export your data anytime or permanently delete your account and private resume files.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={handleExportData}>
            <Download className="h-4 w-4" /> Export My Data (JSON)
          </Button>
          <Button type="button" variant="danger" onClick={handleDeleteAccount}>
            <Trash2 className="h-4 w-4" /> Delete Account &amp; Data
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
