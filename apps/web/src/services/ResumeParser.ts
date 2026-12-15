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

function sanitizeExtractedText(text: string): string {
  // Remove NULL bytes (\u0000) and non-printable control chars that PostgreSQL TEXT rejects
  return text.replace(/\u0000/g, '').replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ').trim();
}

function findPresentKeywords(text: string, dictionary: readonly string[]): string[] {
  const lower = text.toLowerCase();
  return dictionary.filter((kw) => {
    const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    return regex.test(lower);
  });
}

function decodePdfTextStreamsFallback(bytes: Uint8Array): string {
  const raw = new TextDecoder('latin1').decode(bytes);
  const chunks: string[] = [];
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
  if (joined.length >= 20) return sanitizeExtractedText(joined);

  return sanitizeExtractedText(raw.replace(/[^\x20-\x7E\n\r]/g, ' ').replace(/\s+/g, ' '));
}

async function extractPdfTextWithPdfJs(bytes: Uint8Array): Promise<string> {
  if (typeof window === 'undefined') {
    return decodePdfTextStreamsFallback(bytes);
  }
  try {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();

    const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const pageLines: string[] = [];
      let lastY: number | null = null;

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const text = item.str;
        const transform = 'transform' in item ? item.transform : null;
        const y = Array.isArray(transform) ? Number(transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          pageLines.push('\n');
        }
        pageLines.push(text);
        if (y !== null) lastY = y;
      }
      pages.push(pageLines.join(' ').replace(/ *\n */g, '\n'));
    }

    const extracted = sanitizeExtractedText(pages.join('\n\n'));
    return extracted.length > 0 ? extracted : decodePdfTextStreamsFallback(bytes);
  } catch {
    return decodePdfTextStreamsFallback(bytes);
  }
}

function extractDocxXmlText(bytes: Uint8Array): string {
  try {
    const archive = unzipSync(bytes);
    const docXml = archive['word/document.xml'];
    if (!docXml) return '';
    const xml = strFromU8(docXml);
    return sanitizeExtractedText(
      xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/[ \t]+/g, ' '),
    );
  } catch {
    return sanitizeExtractedText(new TextDecoder().decode(bytes));
  }
}

/**
 * Single-responsibility ResumeParser implementing ResumeParserProvider.
 * Supports PDF (pdfjs-dist + stream fallback), DOC, DOCX, TXT extraction
 * without fabricating skills or fields.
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
      return extractPdfTextWithPdfJs(bytes);
    }
    if (ext === 'doc' || file.type === 'application/msword') {
      return sanitizeExtractedText(
        new TextDecoder('latin1')
          .decode(bytes)
          .replace(/[^\x20-\x7E\n\r]/g, ' ')
          .replace(/\s+/g, ' '),
      );
    }
    return sanitizeExtractedText(new TextDecoder().decode(bytes));
  }

  public async parseStructured(rawText: string): Promise<ParsedResumeData> {
    const cleanText = sanitizeExtractedText(rawText);
    const deterministic = this.parseDeterministic(cleanText);

    if (cleanText.length < 20) {
      return deterministic;
    }

    // Attempt AI extraction via NVIDIA Nemotron if a remote AI provider is wired
    if (this.aiProvider && this.aiProvider.modelId !== 'local-deterministic-v1') {
      try {
        const { data } = await this.aiProvider.completeJson(
          {
            systemPrompt: 'Extract structured resume JSON strictly from provided text.',
            userPrompt: cleanText,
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
    const clean = sanitizeExtractedText(rawText);
    const lines = clean
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const emailMatch = clean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const validEmail =
      emailMatch?.[0] && parsedResumeSchema.shape.email.safeParse(emailMatch[0]).success
        ? emailMatch[0]
        : null;

    const phoneMatch = clean.match(/(?:\+?\d{1,3}[\s-]?)?(?:\d{10}|\d{5}[\s-]\d{5}|\(\d{3}\)\s*\d{3}-\d{4})/);
    const cgpaMatch = clean.match(/(?:CGPA|GPA)\s*[:-]?\s*(\d+(?:\.\d+)?(?:\s*\/\s*10)?)/i);
    const yearMatch = clean.match(/(?:199\d|20[0-3]\d)/);

    const degreeMatch = clean.match(
      /\b(B\.Tech|B\.E\.|M\.Tech|M\.E\.|MCA|BCA|B\.Sc Computer Science|M\.Sc Computer Science)\b/i,
    );
    const collegeLine = lines.find((l) =>
      /(?:University|Institute|College|IIT|NIT|IIIT|Engineering)/i.test(l),
    );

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
      }))
      .filter((p) => p.title.length > 0);

    const internshipLines = lines
      .filter((l) => /intern(?:ship)?\s+at\s+/i.test(l))
      .map((l) => {
        const parts = l.split(/intern(?:ship)?\s+at\s+/i);
        return {
          role: (parts[0] || 'Software Intern').replace(/^[-•*]\s*/, '').trim() || 'Software Intern',
          company: (parts[1] || 'Company').trim() || 'Company',
        };
      });

    const parsedYear = yearMatch ? Number(yearMatch[0]) : null;
    const safeYear = parsedYear && parsedYear >= 1990 && parsedYear <= 2035 ? parsedYear : null;

    return {
      fullName: candidateName,
      email: validEmail,
      phoneNumber: phoneMatch?.[0]?.trim() ?? null,
      college: collegeLine ?? null,
      degree: degreeMatch?.[1] ?? null,
      specialization: /computer science|cse/i.test(clean) ? 'Computer Science and Engineering' : null,
      graduationYear: safeYear,
      cgpa: cgpaMatch?.[1] ?? null,
      programmingLanguages: findPresentKeywords(clean, KNOWN_LANGUAGES),
      technicalSkills: findPresentKeywords(clean, KNOWN_SKILLS),
      frameworks: findPresentKeywords(clean, KNOWN_FRAMEWORKS),
      databases: findPresentKeywords(clean, KNOWN_DATABASES),
      tools: findPresentKeywords(clean, KNOWN_TOOLS),
      projects: projectLines,
      internships: internshipLines,
      workExperience: [],
      certifications: [],
      achievements: [],
      rawSummary: clean.slice(0, 400) || null,
    };
  }
}
