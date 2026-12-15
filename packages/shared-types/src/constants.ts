export const DAILY_APPLICATION_LIMIT = 20 as const;
export const DEFAULT_TIMEZONE = 'Asia/Kolkata' as const;

export const EDUCATIONAL_DEGREE_OPTIONS = [
  'B.E.',
  'B.Tech',
  'M.E.',
  'M.Tech',
  'MCA',
  'BCA',
  'B.Sc Computer Science',
  'M.Sc Computer Science',
  'Other',
] as const;

export const CSE_ROLE_CATEGORIES: Record<string, readonly string[]> = {
  'Software Development': [
    'Software Engineer',
    'Software Development Engineer (SDE)',
    'Backend Developer',
    'Frontend Developer',
    'Full Stack Developer',
    'Java Developer',
    'Python Developer',
    'C++ Developer',
    'Mobile Application Developer',
    'Android Developer',
    'iOS Developer',
  ],
  'Artificial Intelligence and Data': [
    'AI Engineer',
    'Machine Learning Engineer',
    'Generative AI Engineer',
    'Data Scientist',
    'Data Analyst',
    'Data Engineer',
    'NLP Engineer',
    'Computer Vision Engineer',
    'MLOps Engineer',
  ],
  'Cloud and DevOps': [
    'Cloud Engineer',
    'DevOps Engineer',
    'Site Reliability Engineer',
    'Platform Engineer',
    'Cloud Support Engineer',
    'Infrastructure Engineer',
  ],
  Cybersecurity: [
    'Cybersecurity Analyst',
    'Security Engineer',
    'SOC Analyst',
    'Application Security Engineer',
    'Penetration Testing Engineer',
  ],
  'Database and Systems': [
    'SQL Developer',
    'Database Developer',
    'Database Administrator',
    'Systems Engineer',
    'Embedded Software Engineer',
  ],
  'Testing and Quality Assurance': [
    'QA Engineer',
    'Software Test Engineer',
    'Automation Test Engineer',
    'SDET',
  ],
  'Other Technical Roles': [
    'Technical Support Engineer',
    'Solutions Engineer',
    'Product Engineer',
    'Technical Consultant',
    'Research Engineer',
  ],
} as const;

export const EMPLOYMENT_TYPE_OPTIONS = [
  'Full-time',
  'Internship',
  'Paid Internship',
  'Part-time',
  'Contract',
  'Graduate Trainee',
  'Entry-level',
] as const;

export const EXPERIENCE_LEVEL_OPTIONS = [
  'Student',
  'Fresher',
  'Internship Experience',
  '0–1 Years',
  '1–2 Years',
  '2–3 Years',
  '3+ Years',
] as const;

export const SUGGESTED_LOCATIONS = [
  'Chennai',
  'Bangalore',
  'Hyderabad',
  'Pune',
  'Mumbai',
  'Delhi NCR',
  'Noida',
  'Gurugram',
  'Coimbatore',
  'Kochi',
  'Kolkata',
  'Remote',
  'Anywhere in India',
  'International Opportunities',
] as const;

export const WORK_PREFERENCES = [
  'Work from Office',
  'Hybrid',
  'Remote',
  'Willing to Relocate',
] as const;

export const FULLTIME_SALARY_RANGES = [
  '3–5 LPA',
  '5–8 LPA',
  '8–12 LPA',
  '12–20 LPA',
  '20+ LPA',
  'Negotiable',
] as const;

export const INTERNSHIP_STIPEND_RANGES = [
  'Unpaid',
  '₹5,000–₹10,000',
  '₹10,000–₹15,000',
  '₹15,000–₹25,000',
  '₹25,000+',
] as const;

export const APPLICATION_STATUSES = [
  'Discovered',
  'Evaluated',
  'Awaiting Approval',
  'Applied',
  'Failed',
  'Recruiter Viewed',
  'Response Received',
  'Assessment',
  'Interview',
  'Rejected',
  'Withdrawn',
  'Unknown',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const MATCH_CLASSIFICATIONS = [
  'Strong Match',
  'Good Match',
  'Low Match',
  'Not Eligible',
  'Needs Review',
] as const;

export type MatchClassification = (typeof MATCH_CLASSIFICATIONS)[number];

export interface ScoringWeights {
  technicalSkills: number;
  roleRelevance: number;
  experienceCompatibility: number;
  educationalEligibility: number;
  locationCompatibility: number;
  employmentPreference: number;
  salaryCompatibility?: number;
}

export const DEFAULT_MATCH_WEIGHTS: ScoringWeights = {
  technicalSkills: 30,
  roleRelevance: 20,
  educationalEligibility: 15,
  experienceCompatibility: 10,
  locationCompatibility: 10,
  employmentPreference: 10,
  salaryCompatibility: 5,
};

export const UNIFIED_PIPELINE_STATUSES = [
  'DISCOVERED',
  'QUALIFIED',
  'PREPARING',
  'PENDING_APPROVAL',
  'READY_TO_SUBMIT',
  'SUBMITTING',
  'SUBMITTED',
  'MANUAL_HANDOFF',
  'FAILED',
  'BLOCKED',
  'REJECTED',
  'DUPLICATE',
] as const;

export const POLICY_VERSION = '2026.12.1' as const;

export const ONBOARDING_WELCOME_MESSAGE =
  "Hey! I'm Sambo, your personal AI job application assistant.\n\nI'll help you find relevant opportunities, understand your job compatibility, and manage your LinkedIn applications.\n\nLet's build your professional profile first.";
