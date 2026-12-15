import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  GraduationCap,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CSE_ROLE_CATEGORIES,
  EDUCATIONAL_DEGREE_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  EXPERIENCE_LEVEL_OPTIONS,
  FULLTIME_SALARY_RANGES,
  INTERNSHIP_STIPEND_RANGES,
  ONBOARDING_WELCOME_MESSAGE,
  SUGGESTED_LOCATIONS,
  WORK_PREFERENCES,
  type ParsedResumeData,
} from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge, Progress } from '@/components/ui/Feedback';
import { SupabaseResumeRepository } from '@/repositories/supabase/SupabaseResumeRepository';

const STEP_TITLES = [
  'Resume Upload & Review',
  'Educational Background',
  'Target CSE Roles',
  'Employment Type',
  'Experience Level',
  'Job Locations & Mode',
  'Salary Expectations',
  'Additional Preferences',
  'LinkedIn & Extension',
  'Review & Activate Sambo',
] as const;

export function OnboardingChatbotPage() {
  const { user, profile, services, isSupabaseMode, signIn, signUp, refreshProfile } = useApp();
  const navigate = useNavigate();

  // Auth inline state when user hasn't signed in yet
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [step, setStep] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 1: Resume state
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [resumeFileName, setResumeFileName] = useState<string | null>(null);
  const [parsedResume, setParsedResume] = useState<ParsedResumeData>({
    fullName: '',
    email: '',
    phoneNumber: '',
    college: '',
    degree: '',
    specialization: '',
    graduationYear: null,
    cgpa: '',
    programmingLanguages: [],
    technicalSkills: [],
    frameworks: [],
    databases: [],
    tools: [],
    projects: [],
    internships: [],
    workExperience: [],
    certifications: [],
    achievements: [],
    rawSummary: null,
  });
  const [newSkillInput, setNewSkillInput] = useState('');

  // Step 2: Education
  const [college, setCollege] = useState('');
  const [degree, setDegree] = useState<string>('B.Tech');
  const [specialization, setSpecialization] = useState('Computer Science and Engineering');
  const [graduationYear, setGraduationYear] = useState('2026');
  const [academicStatus, setAcademicStatus] = useState('Final Year Student');
  const [cgpa, setCgpa] = useState('');

  // Step 3: Roles
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [customRoles, setCustomRoles] = useState<string[]>([]);
  const [customRoleInput, setCustomRoleInput] = useState('');

  // Step 4: Employment type
  const [employmentTypes, setEmploymentTypes] = useState<string[]>([]);

  // Step 5: Experience
  const [experienceLevel, setExperienceLevel] = useState<string>('Fresher');

  // Step 6: Locations & Work Mode
  const [locations, setLocations] = useState<string[]>([]);
  const [customLocationInput, setCustomLocationInput] = useState('');
  const [workPreferences, setWorkPreferences] = useState<string[]>([]);

  // Step 7: Salary
  const [fullTimeSalaryRange, setFullTimeSalaryRange] = useState('5–8 LPA');
  const [internshipStipendRange, setInternshipStipendRange] = useState('₹15,000–₹25,000');
  const [customSalaryExpectation, setCustomSalaryExpectation] = useState('');

  // Step 8: Additional Preferences
  const [preferredIndustries, setPreferredIndustries] = useState('');
  const [preferredCompanySizes, setPreferredCompanySizes] = useState('');
  const [requiredTechnologies, setRequiredTechnologies] = useState('');
  const [technologiesToLearn, setTechnologiesToLearn] = useState('');
  const [excludedCompanies, setExcludedCompanies] = useState('');
  const [excludedJobTypes, setExcludedJobTypes] = useState('');
  const [otherPreferences, setOtherPreferences] = useState('');

  // Step 10 Preview modal toggle
  const [showPreviewJson, setShowPreviewJson] = useState(false);

  // Resume saved progress on mount
  useEffect(() => {
    if (!user || !profile) return;
    let active = true;

    async function hydrateSavedState() {
      if (!user || !profile) return;
      if (profile.onboardingCompleted && profile.samboActivated) {
        navigate('/dashboard', { replace: true });
        return;
      }

      setStep(profile.onboardingStep || 1);

      const [existingResume, existingEdu, existingPrefs] = await Promise.all([
        services.resumeRepo.getPrimaryResume(user.id),
        services.profileService.getEducation(user.id),
        services.profileService.getPreferences(user.id),
      ]);

      if (!active) return;

      if (existingResume) {
        setResumeId(existingResume.id);
        setResumeFileName(existingResume.fileName);
        setParsedResume(existingResume.parsedData);
      }

      if (existingEdu[0]) {
        const edu = existingEdu[0];
        setCollege(edu.college);
        setDegree(edu.degree);
        setSpecialization(edu.specialization ?? '');
        setGraduationYear(edu.graduationYear ? String(edu.graduationYear) : '2026');
        setAcademicStatus(edu.academicStatus ?? 'Final Year Student');
        setCgpa(edu.cgpaOrPercentage ?? '');
      }

      if (existingPrefs) {
        setSelectedRoles(existingPrefs.roles);
        setCustomRoles(existingPrefs.customRoles);
        setEmploymentTypes(existingPrefs.employmentTypes);
        setExperienceLevel(existingPrefs.experienceLevel);
        setLocations(existingPrefs.locations);
        setWorkPreferences(existingPrefs.workPreferences);
        if (existingPrefs.fullTimeSalaryRange) setFullTimeSalaryRange(existingPrefs.fullTimeSalaryRange);
        if (existingPrefs.internshipStipendRange) setInternshipStipendRange(existingPrefs.internshipStipendRange);
        if (existingPrefs.customSalaryExpectation) setCustomSalaryExpectation(existingPrefs.customSalaryExpectation);
        setPreferredIndustries(existingPrefs.preferredIndustries.join(', '));
        setPreferredCompanySizes(existingPrefs.preferredCompanySizes.join(', '));
        setRequiredTechnologies(existingPrefs.requiredTechnologies.join(', '));
        setTechnologiesToLearn(existingPrefs.technologiesToLearn.join(', '));
        setExcludedCompanies(existingPrefs.excludedCompanies.join(', '));
        setExcludedJobTypes(existingPrefs.excludedJobTypes.join(', '));
        setOtherPreferences(existingPrefs.otherPreferences ?? '');
      }
    }

    hydrateSavedState();
    return () => {
      active = false;
    };
  }, [user, profile, services, navigate]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (authMode === 'signup') {
        await signUp(authEmail.trim(), authPassword, authName.trim() || authEmail.split('@')[0] || 'Student');
      } else {
        await signIn(authEmail.trim(), authPassword);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const ext = file.name.split('.').pop()?.toUpperCase();
      const fileType = (['PDF', 'DOC', 'DOCX', 'TXT'].includes(ext ?? '') ? ext : 'PDF') as
        | 'PDF'
        | 'DOC'
        | 'DOCX'
        | 'TXT';

      const rawText = await services.resumeParser.extractText(file);
      const extracted = await services.resumeParser.parseStructured(rawText);

      let storagePath = `local/${user.id}/${file.name}`;
      if (services.resumeRepo instanceof SupabaseResumeRepository) {
        storagePath = await services.resumeRepo.uploadFileToPrivateBucket(user.id, file);
      }

      const saved = await services.resumeRepo.saveResume({
        userId: user.id,
        fileName: file.name,
        fileType,
        storagePath,
        fileSizeBytes: file.size,
        rawText,
        parsedData: extracted,
        isPrimary: true,
      });

      setResumeId(saved.id);
      setResumeFileName(saved.fileName);
      setParsedResume(saved.parsedData);

      // Pre-fill education hints only if extracted directly from resume
      if (extracted.college && !college) setCollege(extracted.college);
      if (extracted.degree) setDegree(extracted.degree);
      if (extracted.cgpa && !cgpa) setCgpa(extracted.cgpa);
      if (extracted.graduationYear) setGraduationYear(String(extracted.graduationYear));
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Failed to parse resume';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  };

  const parseCsv = (val: string) =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const persistAndAdvance = async (nextStep: number) => {
    if (!user) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      if (step === 1 && resumeId) {
        await services.resumeRepo.updateParsedData(user.id, resumeId, parsedResume);
        if (parsedResume.fullName) {
          await services.profileService.updateProfile({
            userId: user.id,
            fullName: parsedResume.fullName,
            phone: parsedResume.phoneNumber ?? undefined,
          });
        }
      }

      if (step === 2) {
        if (!college.trim()) {
          setErrorMsg('Please enter your college or university name.');
          setSaving(false);
          return;
        }
        await services.profileService.addEducation(user.id, {
          college: college.trim(),
          degree,
          specialization: specialization.trim() || null,
          graduationYear: graduationYear ? Number(graduationYear) : null,
          academicStatus: academicStatus.trim() || null,
          cgpaOrPercentage: cgpa.trim() || null,
        });
      }

      if (step === 3 && selectedRoles.length === 0 && customRoles.length === 0) {
        setErrorMsg('Please select at least one CSE role or add a custom title.');
        setSaving(false);
        return;
      }

      if (step === 4 && employmentTypes.length === 0) {
        setErrorMsg('Please select at least one employment type.');
        setSaving(false);
        return;
      }

      if (step === 6 && locations.length === 0) {
        setErrorMsg('Please select at least one preferred location.');
        setSaving(false);
        return;
      }

      if (step >= 3 && step <= 8) {
        await services.profileService.savePreferences(user.id, {
          roles: selectedRoles,
          customRoles,
          employmentTypes,
          experienceLevel,
          locations,
          workPreferences,
          fullTimeSalaryRange,
          internshipStipendRange,
          customSalaryExpectation: customSalaryExpectation.trim() || null,
          preferredIndustries: parseCsv(preferredIndustries),
          preferredCompanySizes: parseCsv(preferredCompanySizes),
          requiredTechnologies: parseCsv(requiredTechnologies),
          technologiesToLearn: parseCsv(technologiesToLearn),
          excludedCompanies: parseCsv(excludedCompanies),
          excludedJobTypes: parseCsv(excludedJobTypes),
          otherPreferences: otherPreferences.trim() || null,
        });
      }

      await services.profileService.saveOnboardingStep(user.id, nextStep);
      setStep(nextStep);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save onboarding step');
    } finally {
      setSaving(false);
    }
  };

  const handleActivateSambo = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await services.profileService.savePreferences(
        user.id,
        {
          roles: selectedRoles.length > 0 ? selectedRoles : ['Software Engineer'],
          customRoles,
          employmentTypes: employmentTypes.length > 0 ? employmentTypes : ['Full-time'],
          experienceLevel,
          locations: locations.length > 0 ? locations : ['Remote'],
          workPreferences,
          fullTimeSalaryRange,
          internshipStipendRange,
          customSalaryExpectation: customSalaryExpectation.trim() || null,
          preferredIndustries: parseCsv(preferredIndustries),
          preferredCompanySizes: parseCsv(preferredCompanySizes),
          requiredTechnologies: parseCsv(requiredTechnologies),
          technologiesToLearn: parseCsv(technologiesToLearn),
          excludedCompanies: parseCsv(excludedCompanies),
          excludedJobTypes: parseCsv(excludedJobTypes),
          otherPreferences: otherPreferences.trim() || null,
        },
        true,
      );
      await services.samboAgentService.setAgentStatus(user.id, 'active');
      await services.profileService.activateSambo(user.id);
      await refreshProfile();
      navigate('/dashboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Activation failed');
    } finally {
      setSaving(false);
    }
  };

  const progressPct = user ? Math.round((step / 10) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Top Brand + Progress Header */}
        <header className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#635BFF] text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-[#172033]">jobs$11:11</span>
                <Badge variant="accent">Sambo AI</Badge>
              </div>
              <p className="text-xs text-[#64748B]">
                One profile. One AI agent. A smarter job search.
              </p>
            </div>
          </div>

          {user && (
            <div className="w-full sm:w-56">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[#172033]">Step {step} of 10</span>
                <span className="text-[#64748B]">{progressPct}% complete</span>
              </div>
              <Progress value={step} max={10} />
            </div>
          )}
        </header>

        {!isSupabaseMode && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <strong>Local Sandbox Mode:</strong> Supabase environment variables are not configured yet. Your onboarding profile is saved locally in this browser; add your keys in <code>.env</code> for cloud persistence &amp; live NVIDIA Nemotron.
          </div>
        )}

        {/* Sambo Conversational Welcome Bubble */}
        <div className="flex items-start gap-3">
          <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#635BFF]/10 text-[#635BFF]">
            <Sparkles className="h-4 w-4" />
          </div>
          <Card className="flex-1 border-slate-200/90">
            <CardContent className="space-y-2 py-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#635BFF]">Sambo</div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-[#172033]">
                {ONBOARDING_WELCOME_MESSAGE}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Unauthenticated: Conversational Account Creation / Sign In */}
        {!user ? (
          <div className="flex items-start gap-3">
            <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#635BFF]/10 text-[#635BFF]">
              <Bot className="h-4 w-4" />
            </div>
            <Card className="flex-1">
              <CardContent className="space-y-4 py-5">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033]">
                    {authMode === 'signup'
                      ? 'First, what should I call you and where can I save your profile?'
                      : 'Welcome back! Sign in to resume your onboarding or open your dashboard.'}
                  </h2>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Your progress is saved automatically after every step so you can resume anytime.
                  </p>
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-3">
                  {authMode === 'signup' && (
                    <Input
                      label="Full Name"
                      placeholder="e.g., Aarav Sharma"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      required
                    />
                  )}
                  <Input
                    label="Email Address"
                    type="email"
                    placeholder="you@college.edu"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    required
                  />
                  <Input
                    label="Password"
                    type="password"
                    placeholder="Minimum 6 characters"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    minLength={6}
                    required
                  />
                  {authError && <p className="text-xs text-[#DC2626]">{authError}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <Button type="submit" loading={authLoading}>
                      {authMode === 'signup' ? 'Start Onboarding with Sambo' : 'Sign In & Continue'}
                    </Button>
                    <button
                      type="button"
                      onClick={() => setAuthMode(authMode === 'signup' ? 'signin' : 'signup')}
                      className="text-xs font-medium text-[#635BFF] hover:underline cursor-pointer"
                    >
                      {authMode === 'signup' ? 'Already have an account? Sign in' : 'New here? Create profile'}
                    </button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        ) : (
          /* Authenticated 10-Step Conversational Wizard */
          <div className="flex items-start gap-3">
            <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#635BFF]/10 text-[#635BFF]">
              <Bot className="h-4 w-4" />
            </div>
            <Card className="flex-1">
              <CardContent className="space-y-5 py-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#635BFF]">
                      Step {step}: {STEP_TITLES[step - 1]}
                    </span>
                    <h2 className="mt-1 text-base font-semibold text-[#172033]">
                      {step === 1 &&
                        "Let's start with your resume. Upload your latest resume so I can understand your professional background."}
                      {step === 2 && 'What is your current educational qualification?'}
                      {step === 3 && 'What kind of job are you looking for?'}
                      {step === 4 && 'What type of opportunity are you interested in?'}
                      {step === 5 && 'What is your current experience level?'}
                      {step === 6 && 'Where would you prefer to work?'}
                      {step === 7 && 'What are your compensation expectations?'}
                      {step === 8 && 'Any additional preferences or companies to exclude?'}
                      {step === 9 && 'Connect the Sambo Chrome Extension for LinkedIn'}
                      {step === 10 && 'Your professional profile is ready! Shall we activate Sambo?'}
                    </h2>
                  </div>
                </div>

                {/* STEP 1: Resume Upload & Review */}
                {step === 1 && (
                  <div className="space-y-4">
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-6 py-8 text-center transition hover:border-[#635BFF]/60 hover:bg-slate-50">
                      <Upload className="mb-2 h-7 w-7 text-[#635BFF]" />
                      <span className="text-sm font-medium text-[#172033]">
                        {resumeFileName ? `Uploaded: ${resumeFileName}` : 'Click to upload resume (PDF, DOC, DOCX, TXT)'}
                      </span>
                      <span className="mt-1 text-xs text-[#64748B]">
                        Stored securely in private storage. Extracted fields remain editable below.
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,.txt"
                        className="hidden"
                        onChange={handleResumeUpload}
                        data-testid="resume-file-input"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label="Full Name"
                        value={parsedResume.fullName ?? ''}
                        onChange={(e) => setParsedResume({ ...parsedResume, fullName: e.target.value })}
                        placeholder="Extracted or enter manually"
                      />
                      <Input
                        label="Email"
                        value={parsedResume.email ?? ''}
                        onChange={(e) => setParsedResume({ ...parsedResume, email: e.target.value || null })}
                        placeholder="Email on resume"
                      />
                      <Input
                        label="Phone Number"
                        value={parsedResume.phoneNumber ?? ''}
                        onChange={(e) => setParsedResume({ ...parsedResume, phoneNumber: e.target.value })}
                        placeholder="+91 ..."
                      />
                      <Input
                        label="Programming Languages (comma-separated)"
                        value={parsedResume.programmingLanguages.join(', ')}
                        onChange={(e) =>
                          setParsedResume({
                            ...parsedResume,
                            programmingLanguages: parseCsv(e.target.value),
                          })
                        }
                        placeholder="Java, Python, TypeScript"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-medium text-[#172033]">
                        Extracted Technical Skills, Frameworks &amp; Databases (Review &amp; Edit)
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          ...parsedResume.technicalSkills,
                          ...parsedResume.frameworks,
                          ...parsedResume.databases,
                          ...parsedResume.tools,
                        ].map((skill) => (
                          <Badge key={skill} variant="accent" className="gap-1">
                            {skill}
                            <button
                              type="button"
                              aria-label={`Remove ${skill}`}
                              onClick={() =>
                                setParsedResume({
                                  ...parsedResume,
                                  technicalSkills: parsedResume.technicalSkills.filter((s) => s !== skill),
                                  frameworks: parsedResume.frameworks.filter((s) => s !== skill),
                                  databases: parsedResume.databases.filter((s) => s !== skill),
                                  tools: parsedResume.tools.filter((s) => s !== skill),
                                })
                              }
                              className="ml-0.5 hover:text-[#DC2626] cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                        {parsedResume.technicalSkills.length === 0 &&
                          parsedResume.frameworks.length === 0 &&
                          parsedResume.databases.length === 0 && (
                            <span className="text-xs text-[#64748B]">
                              No skills assumed automatically. Upload a resume or add skills below.
                            </span>
                          )}
                      </div>

                      <div className="flex gap-2">
                        <Input
                          placeholder="Add a verified skill (e.g., React, Spring Boot, PostgreSQL)"
                          value={newSkillInput}
                          onChange={(e) => setNewSkillInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newSkillInput.trim()) {
                              e.preventDefault();
                              setParsedResume({
                                ...parsedResume,
                                technicalSkills: [...parsedResume.technicalSkills, newSkillInput.trim()],
                              });
                              setNewSkillInput('');
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            if (!newSkillInput.trim()) return;
                            setParsedResume({
                              ...parsedResume,
                              technicalSkills: [...parsedResume.technicalSkills, newSkillInput.trim()],
                            });
                            setNewSkillInput('');
                          }}
                        >
                          <Plus className="h-4 w-4" /> Add
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 2: Educational Information */}
                {step === 2 && (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#172033]">Degree</label>
                      <div className="flex flex-wrap gap-2">
                        {EDUCATIONAL_DEGREE_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setDegree(opt)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                              degree === opt
                                ? 'border-[#635BFF] bg-[#635BFF]/10 text-[#635BFF]'
                                : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label="College / University"
                        placeholder="e.g., Anna University / NIT Trichy"
                        value={college}
                        onChange={(e) => setCollege(e.target.value)}
                        required
                      />
                      <Input
                        label="Specialization"
                        placeholder="Computer Science & Engineering"
                        value={specialization}
                        onChange={(e) => setSpecialization(e.target.value)}
                      />
                      <Input
                        label="Graduation Year"
                        type="number"
                        value={graduationYear}
                        onChange={(e) => setGraduationYear(e.target.value)}
                      />
                      <Input
                        label="Current Academic Status"
                        placeholder="Final Year Student / Graduated"
                        value={academicStatus}
                        onChange={(e) => setAcademicStatus(e.target.value)}
                      />
                      <Input
                        label="CGPA or Percentage"
                        placeholder="e.g., 8.6 CGPA or 84%"
                        value={cgpa}
                        onChange={(e) => setCgpa(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {/* STEP 3: CSE Job Role Selection */}
                {step === 3 && (
                  <div className="space-y-4">
                    <div className="max-h-96 space-y-4 overflow-y-auto pr-1">
                      {Object.entries(CSE_ROLE_CATEGORIES).map(([category, roles]) => (
                        <div key={category} className="space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                            {category}
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {roles.map((role) => {
                              const active = selectedRoles.includes(role);
                              return (
                                <button
                                  key={role}
                                  type="button"
                                  onClick={() => toggleItem(selectedRoles, role, setSelectedRoles)}
                                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                                    active
                                      ? 'border-[#635BFF] bg-[#635BFF] text-white'
                                      : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                                  }`}
                                >
                                  {role}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2 border-t border-slate-100 pt-3">
                      <Input
                        placeholder="Add custom CSE job title (e.g., Rust Systems Developer)"
                        value={customRoleInput}
                        onChange={(e) => setCustomRoleInput(e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (!customRoleInput.trim()) return;
                          setCustomRoles([...customRoles, customRoleInput.trim()]);
                          setCustomRoleInput('');
                        }}
                      >
                        Add Role
                      </Button>
                    </div>
                    {customRoles.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {customRoles.map((r) => (
                          <Badge key={r} variant="accent">
                            {r}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 4: Employment Type */}
                {step === 4 && (
                  <div className="flex flex-wrap gap-2.5">
                    {EMPLOYMENT_TYPE_OPTIONS.map((opt) => {
                      const active = employmentTypes.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleItem(employmentTypes, opt, setEmploymentTypes)}
                          className={`rounded-lg border px-4 py-2 text-sm font-medium transition cursor-pointer ${
                            active
                              ? 'border-[#635BFF] bg-[#635BFF] text-white'
                              : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* STEP 5: Experience Level */}
                {step === 5 && (
                  <div className="flex flex-wrap gap-2.5">
                    {EXPERIENCE_LEVEL_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setExperienceLevel(opt)}
                        className={`rounded-lg border px-4 py-2 text-sm font-medium transition cursor-pointer ${
                          experienceLevel === opt
                            ? 'border-[#635BFF] bg-[#635BFF] text-white'
                            : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {/* STEP 6: Job Location & Work Preferences */}
                {step === 6 && (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-2 block text-xs font-medium text-[#172033]">
                        Preferred Locations (multi-select)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {SUGGESTED_LOCATIONS.map((loc) => {
                          const active = locations.includes(loc);
                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={() => toggleItem(locations, loc, setLocations)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                                active
                                  ? 'border-[#635BFF] bg-[#635BFF] text-white'
                                  : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                              }`}
                            >
                              {loc}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Input
                        placeholder="Add custom city or country..."
                        value={customLocationInput}
                        onChange={(e) => setCustomLocationInput(e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (!customLocationInput.trim()) return;
                          setLocations([...locations, customLocationInput.trim()]);
                          setCustomLocationInput('');
                        }}
                      >
                        Add
                      </Button>
                    </div>

                    <div>
                      <label className="mb-2 block text-xs font-medium text-[#172033]">Work Mode</label>
                      <div className="flex flex-wrap gap-2">
                        {WORK_PREFERENCES.map((mode) => {
                          const active = workPreferences.includes(mode);
                          return (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => toggleItem(workPreferences, mode, setWorkPreferences)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                                active
                                  ? 'border-[#635BFF] bg-[#635BFF]/10 text-[#635BFF]'
                                  : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                              }`}
                            >
                              {mode}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 7: Salary Expectations */}
                {step === 7 && (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-2 block text-xs font-medium text-[#172033]">Full-time Roles</label>
                      <div className="flex flex-wrap gap-2">
                        {FULLTIME_SALARY_RANGES.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setFullTimeSalaryRange(r)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                              fullTimeSalaryRange === r
                                ? 'border-[#635BFF] bg-[#635BFF] text-white'
                                : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-2 block text-xs font-medium text-[#172033]">
                        Internship Stipend (Monthly)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {INTERNSHIP_STIPEND_RANGES.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setInternshipStipendRange(r)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                              internshipStipendRange === r
                                ? 'border-[#635BFF] bg-[#635BFF] text-white'
                                : 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    <Input
                      label="Custom Compensation Note (Optional)"
                      placeholder="e.g., Open to equity + 10 LPA base"
                      value={customSalaryExpectation}
                      onChange={(e) => setCustomSalaryExpectation(e.target.value)}
                    />
                  </div>
                )}

                {/* STEP 8: Additional Preferences */}
                {step === 8 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label="Preferred Industries"
                      placeholder="FinTech, Cloud SaaS, AI"
                      value={preferredIndustries}
                      onChange={(e) => setPreferredIndustries(e.target.value)}
                    />
                    <Input
                      label="Preferred Company Sizes"
                      placeholder="Startup, Mid-size, Enterprise"
                      value={preferredCompanySizes}
                      onChange={(e) => setPreferredCompanySizes(e.target.value)}
                    />
                    <Input
                      label="Required Technologies"
                      placeholder="TypeScript, Java, PostgreSQL"
                      value={requiredTechnologies}
                      onChange={(e) => setRequiredTechnologies(e.target.value)}
                    />
                    <Input
                      label="Technologies Willing to Learn"
                      placeholder="Kubernetes, Go, Rust"
                      value={technologiesToLearn}
                      onChange={(e) => setTechnologiesToLearn(e.target.value)}
                    />
                    <Input
                      label="Excluded Companies"
                      placeholder="Comma-separated companies to skip"
                      value={excludedCompanies}
                      onChange={(e) => setExcludedCompanies(e.target.value)}
                    />
                    <Input
                      label="Excluded Job Types"
                      placeholder="e.g., Unpaid, Sales, Commission-only"
                      value={excludedJobTypes}
                      onChange={(e) => setExcludedJobTypes(e.target.value)}
                    />
                    <div className="sm:col-span-2">
                      <Textarea
                        label="Other Preferences"
                        placeholder="Any specific instructions for Sambo..."
                        value={otherPreferences}
                        onChange={(e) => setOtherPreferences(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {/* STEP 9: LinkedIn Connection Guide */}
                {step === 9 && (
                  <div className="space-y-4">
                    <ol className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-[#172033]">
                      <li>1. Install the <strong>Sambo Chrome Extension</strong> (Manifest V3) in Google Chrome.</li>
                      <li>2. Open <strong>LinkedIn</strong> in Chrome and log in directly through LinkedIn.</li>
                      <li>3. Keep your authenticated LinkedIn browser session active.</li>
                      <li>4. Return to <strong>jobs$11:11</strong> and authorize the extension from the popup.</li>
                    </ol>

                    <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                      <span>
                        <strong>Security Guarantee:</strong> jobs$11:11 and Sambo NEVER request, read, or store your LinkedIn password, cookies, or authentication tokens.
                      </span>
                    </div>
                  </div>
                )}

                {/* STEP 10: Profile Review & Activation */}
                {step === 10 && (
                  <div className="space-y-4">
                    <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 text-xs sm:grid-cols-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-[#172033]">
                          <FileText className="h-3.5 w-3.5 text-[#635BFF]" /> Resume &amp; Skills
                        </div>
                        <p className="text-[#64748B]">
                          {resumeFileName || 'Manual profile'} •{' '}
                          {[...parsedResume.programmingLanguages, ...parsedResume.technicalSkills].slice(0, 6).join(', ') || 'No skills added'}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-[#172033]">
                          <GraduationCap className="h-3.5 w-3.5 text-[#635BFF]" /> Education
                        </div>
                        <p className="text-[#64748B]">
                          {degree} {college ? `at ${college}` : ''} {graduationYear ? `(${graduationYear})` : ''}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <div className="font-semibold text-[#172033]">Target CSE Roles</div>
                        <p className="text-[#64748B]">{[...selectedRoles, ...customRoles].join(', ') || 'None'}</p>
                      </div>
                      <div className="space-y-1">
                        <div className="font-semibold text-[#172033]">Locations &amp; Type</div>
                        <p className="text-[#64748B]">
                          {locations.join(', ')} • {employmentTypes.join(', ')} ({experienceLevel})
                        </p>
                      </div>
                    </div>

                    {showPreviewJson && (
                      <pre className="max-h-48 overflow-auto rounded-lg bg-[#172033] p-3 text-xs text-slate-100">
                        {JSON.stringify(
                          {
                            education: { college, degree, specialization, graduationYear, cgpa },
                            roles: [...selectedRoles, ...customRoles],
                            employmentTypes,
                            experienceLevel,
                            locations,
                            workPreferences,
                            salary: { fullTimeSalaryRange, internshipStipendRange, customSalaryExpectation },
                          },
                          null,
                          2,
                        )}
                      </pre>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" onClick={() => setStep(1)}>
                        Edit Profile
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setShowPreviewJson((prev) => !prev)}
                      >
                        {showPreviewJson ? 'Hide Preview' : 'Preview Preferences'}
                      </Button>
                      <Button type="button" loading={saving} onClick={handleActivateSambo}>
                        <CheckCircle2 className="h-4 w-4" /> Activate Sambo
                      </Button>
                    </div>
                  </div>
                )}

                {errorMsg && <p className="text-xs font-medium text-[#DC2626]">{errorMsg}</p>}

                {/* Step Navigation Footer */}
                {step < 10 && (
                  <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={step === 1 || saving}
                      onClick={() => setStep((s) => Math.max(1, s - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" /> Back
                    </Button>
                    <Button
                      type="button"
                      loading={saving}
                      onClick={() => persistAndAdvance(step + 1)}
                    >
                      Continue <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
