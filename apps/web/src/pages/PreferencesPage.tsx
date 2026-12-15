import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import {
  CSE_ROLE_CATEGORIES,
  EMPLOYMENT_TYPE_OPTIONS,
  EXPERIENCE_LEVEL_OPTIONS,
  FULLTIME_SALARY_RANGES,
  INTERNSHIP_STIPEND_RANGES,
  SUGGESTED_LOCATIONS,
} from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function PreferencesPage() {
  const { user, services } = useApp();
  const queryClient = useQueryClient();

  const { data: prefs } = useQuery({
    queryKey: ['preferences', user?.id],
    queryFn: () => services.profileService.getPreferences(user!.id),
    enabled: Boolean(user?.id),
  });

  const [roles, setRoles] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [employmentTypes, setEmploymentTypes] = useState<string[]>([]);
  const [experienceLevel, setExperienceLevel] = useState('Fresher');
  const [minimumMatchScore, setMinimumMatchScore] = useState(65);
  const [fullTimeSalaryRange, setFullTimeSalaryRange] = useState('5–8 LPA');
  const [internshipStipendRange, setInternshipStipendRange] = useState('₹15,000–₹25,000');
  const [customSalaryExpectation, setCustomSalaryExpectation] = useState('');
  const [excludedCompanies, setExcludedCompanies] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!prefs) return;
    setRoles(prefs.roles);
    setLocations(prefs.locations);
    setEmploymentTypes(prefs.employmentTypes);
    setExperienceLevel(prefs.experienceLevel);
    setMinimumMatchScore(prefs.minimumMatchScore);
    if (prefs.fullTimeSalaryRange) setFullTimeSalaryRange(prefs.fullTimeSalaryRange);
    if (prefs.internshipStipendRange) setInternshipStipendRange(prefs.internshipStipendRange);
    setCustomSalaryExpectation(prefs.customSalaryExpectation ?? '');
    setExcludedCompanies(prefs.excludedCompanies.join(', '));
  }, [prefs]);

  const toggle = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavedNotice(null);
    await services.profileService.savePreferences(user.id, {
      roles,
      locations,
      employmentTypes,
      experienceLevel,
      minimumMatchScore,
      fullTimeSalaryRange,
      internshipStipendRange,
      customSalaryExpectation: customSalaryExpectation.trim() || null,
      excludedCompanies: excludedCompanies
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    queryClient.invalidateQueries({ queryKey: ['preferences', user.id] });
    setSavedNotice('Preferences updated successfully.');
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#172033]">Job Preferences</h2>
          <p className="text-xs text-[#64748B]">
            Customize target CSE roles, locations, employment types, and minimum match threshold.
          </p>
        </div>
        <Button type="submit">
          <Save className="h-4 w-4" /> Save Preferences
        </Button>
      </div>

      {savedNotice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-[#16A34A]">
          {savedNotice}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>CSE Job Roles</CardTitle>
          <CardDescription>Select the roles Sambo should prioritize</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {Object.entries(CSE_ROLE_CATEGORIES).map(([cat, list]) => (
            <div key={cat} className="space-y-1.5">
              <div className="text-xs font-semibold text-[#64748B]">{cat}</div>
              <div className="flex flex-wrap gap-1.5">
                {list.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggle(roles, role, setRoles)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      roles.includes(role)
                        ? 'border-[#635BFF] bg-[#635BFF] text-white'
                        : 'border-slate-200 bg-white text-[#172033]'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Preferred Locations</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {SUGGESTED_LOCATIONS.map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => toggle(locations, loc, setLocations)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  locations.includes(loc)
                    ? 'border-[#635BFF] bg-[#635BFF] text-white'
                    : 'border-slate-200 bg-white text-[#172033]'
                }`}
              >
                {loc}
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Employment &amp; Experience</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {EMPLOYMENT_TYPE_OPTIONS.map((emp) => (
                <button
                  key={emp}
                  type="button"
                  onClick={() => toggle(employmentTypes, emp, setEmploymentTypes)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    employmentTypes.includes(emp)
                      ? 'border-[#635BFF] bg-[#635BFF] text-white'
                      : 'border-slate-200 bg-white text-[#172033]'
                  }`}
                >
                  {emp}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium">Experience Level</label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {EXPERIENCE_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Minimum Match Score (%)"
                type="number"
                min={0}
                max={100}
                value={minimumMatchScore}
                onChange={(e) => setMinimumMatchScore(Number(e.target.value))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium">Full-time Salary Expectation</label>
                <select
                  value={fullTimeSalaryRange}
                  onChange={(e) => setFullTimeSalaryRange(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {FULLTIME_SALARY_RANGES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium">Internship Stipend</label>
                <select
                  value={internshipStipendRange}
                  onChange={(e) => setInternshipStipendRange(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {INTERNSHIP_STIPEND_RANGES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Input
              label="Custom Compensation Note (Optional)"
              value={customSalaryExpectation}
              onChange={(e) => setCustomSalaryExpectation(e.target.value)}
              placeholder="e.g., Open to equity + 12 LPA base"
            />

            <Input
              label="Excluded Companies (comma-separated)"
              value={excludedCompanies}
              onChange={(e) => setExcludedCompanies(e.target.value)}
              placeholder="Companies Sambo should skip"
            />
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
