import { describe, expect, it } from 'vitest';
import { ResumeParser } from '../../apps/web/src/services/ResumeParser.js';

describe('ResumeParser', () => {
  const parser = new ResumeParser();

  it('extracts explicit skills, email, phone, and degree without fabricating missing fields', async () => {
    const sample = `
      Aarav Kumar
      aarav.kumar@example.edu | +91 9876543210
      National Institute of Technology Trichy
      B.Tech in Computer Science and Engineering (2026) | CGPA: 8.75
      Skills: Java, TypeScript, React, Spring Boot, PostgreSQL, Docker, Git
      Project: Distributed Task Queue using Redis and Node.js
      Software Intern at Acme Cloud
    `;

    const parsed = await parser.parseStructured(sample);
    expect(parsed.fullName).toBe('Aarav Kumar');
    expect(parsed.email).toBe('aarav.kumar@example.edu');
    expect(parsed.degree).toBe('B.Tech');
    expect(parsed.graduationYear).toBe(2026);
    expect(parsed.cgpa).toBe('8.75');
    expect(parsed.programmingLanguages).toContain('Java');
    expect(parsed.programmingLanguages).toContain('TypeScript');
    expect(parsed.frameworks).toContain('React');
    expect(parsed.frameworks).toContain('Spring Boot');
    expect(parsed.databases).toContain('PostgreSQL');
    expect(parsed.tools).toContain('Docker');
    expect(parsed.projects.length).toBe(1);
    expect(parsed.internships.length).toBe(1);
  });

  it('does not invent skills or degrees when absent in resume text', async () => {
    const sparse = `
      Priya Nair
      priya@example.com
      Looking for opportunities.
    `;

    const parsed = await parser.parseStructured(sparse);
    expect(parsed.programmingLanguages).toEqual([]);
    expect(parsed.frameworks).toEqual([]);
    expect(parsed.databases).toEqual([]);
    expect(parsed.degree).toBeNull();
    expect(parsed.cgpa).toBeNull();
  });

  it('sanitizes null bytes and handles empty Project lines without throwing', async () => {
    const noisy = 'Aarav\u0000\nProject:\nIntern at \nbad@@email.com\nSkills: Python';
    const parsed = await parser.parseStructured(noisy);
    expect(parsed.programmingLanguages).toContain('Python');
    expect(parsed.email).toBeNull();
    expect(parsed.projects).toEqual([]);
  });
});
