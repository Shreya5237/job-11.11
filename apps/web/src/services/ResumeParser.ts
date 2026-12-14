import { unzipSync, strFromU8 } from 'fflate';
import type { AIModelProvider, ParsedResumeData, ResumeParserProvider } from '@jobs1111/shared-types';
import { parsedResumeSchema } from '@jobs1111/validation';

const KNOWN_LANGUAGES = [
  'Java', 'Python', 'C++', 'C', 'C#', 'JavaScript', 'TypeScript', 'Go', 'Rust', 'Kotlin', 'Swift', 'SQL', 'PHP', 'Ruby',
];
const KNOWN_FRAMEWORKS = [
  'React', 'Next.js', 'Node.js', 'Express', 'Spring Boot', 'Django', 'Flask', 'FastAPI', 'Angular', 'Vue', 'Tailwind CSS', 'TensorFlow', 'PyTorch', 'Flutter',
];
const KNOWN_DATABASES = [
  'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'SQLite', 'Supabase', 'Firebase', 'Oracle', 'DynamoDB',
];
const KNOWN_TOOLS = [
  'Git', 'GitHub', 'Docker', 'Kubernetes', 'AWS', 'GCP', 'Azure', 'Linux', 'Postman', 'Vite', 'Jenkins', 'Terraform',
];
const KNOWN_SKILLS = [
  'Data Structures', 'Algorithms', 'OOP', 'REST API', 'GraphQL', 'System Design', 'CI/CD', 'Machine Learning', 'Deep Learning', 'NLP', 'Computer Vision', 'Microservices', 'Unit Testing', 'Playwright', 'Vitest',
];

function findPresentKeywords(text: string, dictionary: readonly string[]): string[] {
  const lower = text.toLowerCase();
  return dictionary.filter((kw) => {
    const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    return regex.test(lower);
  });
}

function decodePdfTextStreams(bytes: Uint8Array): string {
  const raw = new TextDecoder('latin1').decode(bytes);
  const chunks: string[] = [];
  // Extract parenthesized PDF text literals inside BT...ET or general text operators
  const textRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = textRegex.exec(raw)) !== null) {
    const cleaned = match[1]!
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    if (/[a-zA-Z0-9@.]/.test(cleaned)) {
      chunks.push(cleaned);
    }
  }
  const joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length >= 20) return joined;

  // Fallback: extract printable ASCII runs
  return raw.replace(/[^\x20-\x7E\n\r]/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractDocxXmlText(bytes: Uint8Array): string {
  try {
    const archive = unzipSync(bytes);
    const docXml = archive['word/document.xml'];
    if (!docXml) return '';
    const xml = strFromU8(docXml);
    return xml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/[ \t]+/g, ' ')
      .trim();
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/**
 * Single-responsibility ResumeParser implementing ResumeParserProvider.
 * Supports PDF, DOC, DOCX, TXT extraction without fabricating skills or fields.
 */
export class ResumeParser implements ResumeParserProvider {
  public readonly supportedMimeTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ] as const;

  private readonly aiProvider?: AIModelProvider;

  constructor(aiProvider?: AIModelProvider) {
    this.aiProvider = aiProvider;
  }

  public async extractText(file: {
    name: string;
    type: string;
    arrayBuffer: () => Promise<ArrayBuffer>;
  }): Promise<string> {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (ext === 'docx' || file.type.includes('wordprocessingml')) {
      return extractDocxXmlText(bytes);
    }
    if (ext === 'pdf' || file.type === 'application/pdf') {
      return decodePdfTextStreams(bytes);
    }
    if (ext === 'doc' || file.type === 'application/msword') {
      return new TextDecoder('latin1')
        .decode(bytes)
        .replace(/[^\x20-\x7E\n\r]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return new TextDecoder().decode(bytes).trim();
  }

  public async parseStructured(rawText: string): Promise<ParsedResumeData> {
    const deterministic = this.parseDeterministic(rawText);

    // Attempt AI extraction via NVIDIA Nemotron if a remote AI provider is wired
    if (this.aiProvider && this.aiProvider.modelId !== 'local-deterministic-v1') {
      try {
        const { data } = await this.aiProvider.completeJson(
          {
            systemPrompt: 'Extract structured resume JSON strictly from provided text.',
            userPrompt: rawText,
            schemaName: 'resume_extraction',
          },
          (raw) => parsedResumeSchema.parse(raw),
        );
        const mergeUnique = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
        return {
          ...deterministic,
          ...data,
          programmingLanguages: mergeUnique(data.programmingLanguages, deterministic.programmingLanguages),
          technicalSkills: mergeUnique(data.technicalSkills, deterministic.technicalSkills),
          frameworks: mergeUnique(data.frameworks, deterministic.frameworks),
          databases: mergeUnique(data.databases, deterministic.databases),
          tools: mergeUnique(data.tools, deterministic.tools),
        };
      } catch {
        // Fall back safely to deterministic extraction so upload never deadlocks
      }
    }

    return deterministic;
  }

  public parseDeterministic(rawText: string): ParsedResumeData {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = rawText.match(/(?:\+?\d{1,3}[\s-]?)?(?:\d{10}|\d{5}[\s-]\d{5}|\(\d{3}\)\s*\d{3}-\d{4})/);
    const cgpaMatch = rawText.match(/(?:CGPA|GPA)\s*[:-]?\s*(\d+(?:\.\d+)?(?:\s*\/\s*10)?)/i);
    const yearMatch = rawText.match(/(?:202[0-9]|203[0-5])/);

    const degreeMatch = rawText.match(/\b(B\.Tech|B\.E\.|M\.Tech|M\.E\.|MCA|BCA|B\.Sc Computer Science|M\.Sc Computer Science)\b/i);
    const collegeLine = lines.find((l) => /(?:University|Institute|College|IIT|NIT|IIIT|Engineering)/i.test(l));

    // Only treat the first line as name if it looks like a human name (not a header/email)
    const candidateName =
      lines[0] &&
      !lines[0].includes('@') &&
      lines[0].split(/\s+/).length <= 5 &&
      !/resume|curriculum|vitae/i.test(lines[0])
        ? lines[0]
        : null;

    const projectLines = lines
      .filter((l) => /^[-•*]?\s*Project[:\s-]/i.test(l))
      .map((l) => ({
        title: l.replace(/^[-•*]?\s*Project[:\s-]*/i, '').trim(),
      }));

    const internshipLines = lines
      .filter((l) => /intern(?:ship)?\s+at\s+/i.test(l))
      .map((l) => {
        const parts = l.split(/intern(?:ship)?\s+at\s+/i);
        return {
          role: (parts[0] || 'Software Intern').replace(/^[-•*]\s*/, '').trim(),
          company: (parts[1] || 'Company').trim(),
        };
      });

    return parsedResumeSchema.parse({
      fullName: candidateName,
      email: emailMatch?.[0] ?? null,
      phoneNumber: phoneMatch?.[0]?.trim() ?? null,
      college: collegeLine ?? null,
      degree: degreeMatch?.[1] ?? null,
      specialization: /computer science|cse/i.test(rawText) ? 'Computer Science and Engineering' : null,
      graduationYear: yearMatch ? Number(yearMatch[0]) : null,
      cgpa: cgpaMatch?.[1] ?? null,
      programmingLanguages: findPresentKeywords(rawText, KNOWN_LANGUAGES),
      technicalSkills: findPresentKeywords(rawText, KNOWN_SKILLS),
      frameworks: findPresentKeywords(rawText, KNOWN_FRAMEWORKS),
      databases: findPresentKeywords(rawText, KNOWN_DATABASES),
      tools: findPresentKeywords(rawText, KNOWN_TOOLS),
      projects: projectLines,
      internships: internshipLines,
      workExperience: [],
      certifications: [],
      achievements: [],
      rawSummary: rawText.slice(0, 400) || null,
    });
  }
}
