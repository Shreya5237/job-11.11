import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, KeyRound, Shield, Trash2, Unplug } from 'lucide-react';
import { DAILY_APPLICATION_LIMIT, DEFAULT_TIMEZONE, type NotificationPreferences } from '@jobs1111/shared-types';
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

export function SettingsPage() {
  const { user, profile, services, refreshProfile, signOut } = useApp();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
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

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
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

    await services.profileService.updateProfile({
      userId: user.id,
      fullName: fullName.trim(),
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
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        setSessionTokenPreview(token);
        await navigator.clipboard?.writeText(token);
        setStatusMessage('Extension authorization JWT copied to clipboard.');
        return;
      }
    }
    const localToken = `local-ext-session-${user?.id}`;
    setSessionTokenPreview(localToken);
    await navigator.clipboard?.writeText(localToken);
    setStatusMessage('Local sandbox extension token generated.');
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
        <h2 className="text-lg font-semibold text-[#172033]">Settings &amp; Privacy</h2>
        <p className="text-xs text-[#64748B]">
          Manage your profile, timezone, Sambo scoring weights, Chrome extension, and data privacy.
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
            <CardTitle>Profile &amp; Daily Reset Timezone</CardTitle>
            <CardDescription>Daily limit resets at 12:00 AM in your selected timezone</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />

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

      {/* Chrome Extension & Notification Preferences */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Sambo Chrome Extension</CardTitle>
              <CardDescription>Manifest V3 LinkedIn browser integration</CardDescription>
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
              <p className="break-all rounded-md bg-slate-50 p-2 font-mono text-[11px] text-[#64748B]">
                Token ready for Chrome extension popup (keep private).
              </p>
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
                  ['linkedinSessionUnavailable', 'LinkedIn session unavailable'],
                  ['extensionDisconnected', 'Extension disconnected'],
                  ['approvalRequired', 'Approval required'],
                  ['verifiedResponse', 'Verified response arrives'],
                  ['interviewScheduled', 'Interview invitation'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={notifPrefs[key]}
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
