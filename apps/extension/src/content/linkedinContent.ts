import { PlatformProviderRegistry } from '@jobs1111/shared-utils';
import type { ExtractedLinkedInJob, ProfileFillPayload } from '../types/messages';
import { extractNaukriJobFromDocument } from './naukriSelectors';

const registry = new PlatformProviderRegistry();
const linkedInProvider = registry.getProvider('linkedin');

function isBlockedOrAuthWall(doc: Document, url: string): boolean {
  try {
    const parsed = new URL(url);
    if (
      parsed.pathname.startsWith('/checkpoint') ||
      parsed.pathname.startsWith('/login') ||
      parsed.pathname.startsWith('/uas/login') ||
      parsed.pathname.startsWith('/nlogin')
    ) {
      return true;
    }
  } catch {
    return true;
  }

  return Boolean(
    doc.querySelector(
      'iframe[src*="captcha"], iframe[src*="recaptcha"], #captcha-internal, [id*="captcha"], .g-recaptcha, [data-test="checkpoint"], form.login__form, .login-layer',
    ),
  );
}

function getActiveLinkedInJobId(doc: Document, url: string): string | null {
  const fromUrl = linkedInProvider.extractExternalJobId(url);
  if (fromUrl) return fromUrl;

  const activeCard =
    doc.querySelector('.jobs-search-results-list__list-item--active[data-occludable-job-id]') ||
    doc.querySelector('[data-job-id].jobs-search-results__list-item--active') ||
    doc.querySelector('[data-occludable-job-id]') ||
    doc.querySelector('[data-job-id]');

  return (
    activeCard?.getAttribute('data-occludable-job-id') ||
    activeCard?.getAttribute('data-job-id') ||
    null
  );
}

function extractSalaryAndExperience(text: string): { salaryText: string | null; experienceRequirements: string | null } {
  const salaryMatch = text.match(/(?:₹\s*[\d,.]+\s*(?:-\s*[\d,.]+)?\s*(?:LPA|PA|per month|\/month)?|\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*LPA)/i);
  const expMatch = text.match(/(\d+\s*(?:-\s*\d+)?\s*\+?\s*years?(?:\s+of\s+experience)?|fresher|0\s*-\s*1\s*years?)/i);
  return {
    salaryText: salaryMatch?.[0]?.trim() ?? null,
    experienceRequirements: expMatch?.[0]?.trim() ?? null,
  };
}

function extractSchemaOrgJobPosting(doc: Document, url: string): ExtractedLinkedInJob | null {
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const script of scripts) {
    try {
      const raw = JSON.parse(script.textContent || '{}');
      const items = Array.isArray(raw) ? raw : [raw];
      const posting = items.find((item) => item?.['@type'] === 'JobPosting');
      if (!posting) continue;

      const title = String(posting.title || '').trim();
      const company = String(posting.hiringOrganization?.name || '').trim();
      const desc = String(posting.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const loc =
        posting.jobLocation?.address?.addressLocality ||
        posting.jobLocation?.address?.addressRegion ||
        null;

      if (title && company && desc.length >= 15) {
        const platform = registry.detectPlatformFromUrl(url);
        const provider = registry.getProvider(platform);
        return {
          platform,
          externalJobId: provider.extractExternalJobId(url) || `cp-${Date.now()}`,
          jobUrl: provider.normalizeJobUrl(url),
          title,
          company,
          location: loc ? String(loc) : null,
          employmentType: posting.employmentType ? String(posting.employmentType) : null,
          ...extractSalaryAndExperience(desc),
          description: desc.slice(0, 8000),
        };
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

export function extractVisibleLinkedInJob(doc: Document, url: string): ExtractedLinkedInJob | null {
  if (!linkedInProvider.isSupportedJobPage(url) || isBlockedOrAuthWall(doc, url)) {
    return null;
  }

  const externalJobId = getActiveLinkedInJobId(doc, url);
  if (!externalJobId) return null;

  const titleEl =
    doc.querySelector('.job-details-jobs-unified-top-card__job-title h1') ||
    doc.querySelector('.job-details-jobs-unified-top-card__job-title') ||
    doc.querySelector('.jobs-unified-top-card__job-title') ||
    doc.querySelector('.jobs-search__job-details h1') ||
    doc.querySelector('h1.t-24') ||
    doc.querySelector('h1');

  const companyEl =
    doc.querySelector('.job-details-jobs-unified-top-card__company-name a') ||
    doc.querySelector('.job-details-jobs-unified-top-card__company-name') ||
    doc.querySelector('.jobs-unified-top-card__company-name a') ||
    doc.querySelector('.jobs-unified-top-card__company-name') ||
    doc.querySelector('.jobs-search__job-details .artdeco-entity-lockup__subtitle');

  const locationEl =
    doc.querySelector('.job-details-jobs-unified-top-card__primary-description-container .tvm__text') ||
    doc.querySelector('.job-details-jobs-unified-top-card__bullet') ||
    doc.querySelector('.jobs-unified-top-card__bullet');

  const descriptionEl =
    doc.querySelector('.jobs-description__content .jobs-box__html-content') ||
    doc.querySelector('.jobs-description__content') ||
    doc.querySelector('#job-details') ||
    doc.querySelector('[class*="jobs-description"]');

  const title = titleEl?.textContent?.trim();
  const company = companyEl?.textContent?.trim();
  const description = descriptionEl?.textContent?.trim();

  if (!title || !company || !description || description.length < 15) {
    return null;
  }

  return {
    platform: 'linkedin',
    externalJobId,
    jobUrl: `https://www.linkedin.com/jobs/view/${externalJobId}/`,
    title,
    company,
    location: locationEl?.textContent?.trim() ?? null,
    employmentType: null,
    ...extractSalaryAndExperience(description),
    description: description.slice(0, 8000),
  };
}

function extractNaukriOrIndeedJob(doc: Document, url: string): ExtractedLinkedInJob | null {
  const platform = registry.detectPlatformFromUrl(url);
  if (platform === 'naukri') {
    const naukriData = extractNaukriJobFromDocument(doc, url);
    if (naukriData) {
      const provider = registry.getProvider('naukri');
      return {
        platform: 'naukri',
        externalJobId: provider.extractExternalJobId(url) || `naukri-${Date.now()}`,
        jobUrl: provider.normalizeJobUrl(url),
        title: naukriData.title,
        company: naukriData.company,
        location: naukriData.location,
        employmentType: null,
        applicationType: naukriData.applicationType,
        ...extractSalaryAndExperience(naukriData.description),
        description: naukriData.description,
      };
    }
  }

  if (platform === 'indeed') {
    const title = doc.querySelector('.jobsearch-JobInfoHeader-title, h1')?.textContent?.trim();
    const company = doc.querySelector('[data-company-name="true"], .jobsearch-InlineCompanyRating a')?.textContent?.trim();
    const location = doc.querySelector('[data-testid="inlineHeader-companyLocation"]')?.textContent?.trim() ?? null;
    const desc = doc.querySelector('#jobDescriptionText')?.textContent?.trim();
    if (title && company && desc && desc.length >= 15) {
      const provider = registry.getProvider('indeed');
      return {
        platform: 'indeed',
        externalJobId: provider.extractExternalJobId(url) || `indeed-${Date.now()}`,
        jobUrl: provider.normalizeJobUrl(url),
        title,
        company,
        location,
        employmentType: null,
        ...extractSalaryAndExperience(desc),
        description: desc.slice(0, 8000),
      };
    }
  }

  return extractSchemaOrgJobPosting(doc, url);
}

/**
 * Reads visible job cards from LinkedIn, Naukri, Indeed, or Company Career Pages.
 */
export function extractVisibleJobCards(doc: Document, url: string): ExtractedLinkedInJob[] {
  if (isBlockedOrAuthWall(doc, url)) {
    return [];
  }

  const platform = registry.detectPlatformFromUrl(url);
  if (platform !== 'linkedin') {
    const nonLinkedIn = extractNaukriOrIndeedJob(doc, url);
    return nonLinkedIn ? [nonLinkedIn] : [];
  }

  if (!linkedInProvider.isSupportedJobPage(url)) {
    return [];
  }

  const results: ExtractedLinkedInJob[] = [];
  const activeDetail = extractVisibleLinkedInJob(doc, url);
  if (activeDetail) results.push(activeDetail);

  const cards = Array.from(
    doc.querySelectorAll('[data-occludable-job-id], .job-card-container[data-job-id]'),
  ).slice(0, 10);

  for (const card of cards) {
    const id =
      card.getAttribute('data-occludable-job-id') || card.getAttribute('data-job-id');
    if (!id || results.some((r) => r.externalJobId === id)) continue;

    const title = card
      .querySelector('.job-card-list__title, .job-card-container__link, strong')
      ?.textContent?.trim();
    const company = card
      .querySelector('.job-card-container__primary-description, .artdeco-entity-lockup__subtitle')
      ?.textContent?.trim();
    const location = card
      .querySelector('.job-card-container__metadata-wrapper li, .artdeco-entity-lockup__caption')
      ?.textContent?.trim();

    if (title && company) {
      results.push({
        platform: 'linkedin',
        externalJobId: id,
        jobUrl: `https://www.linkedin.com/jobs/view/${id}/`,
        title,
        company,
        location: location ?? null,
        employmentType: null,
        description: `${title} at ${company}${location ? ` in ${location}` : ''}. Open this card on LinkedIn to read the full description.`,
      });
    }
  }

  if (results.length === 0) {
    const anchors = Array.from(
      doc.querySelectorAll<HTMLAnchorElement>('a[href*="/jobs/view/"], a[href*="currentJobId="]'),
    );
    for (const anchor of anchors) {
      if (results.length >= 10) break;
      const href = anchor.href || anchor.getAttribute('href') || '';
      const id = linkedInProvider.extractExternalJobId(
        href.startsWith('http') ? href : `https://www.linkedin.com${href}`,
      );
      if (!id || results.some((r) => r.externalJobId === id)) continue;

      const cardRoot = anchor.closest('li, [data-view-name], .job-card-container, div');
      const lines = (cardRoot?.textContent || anchor.textContent || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 1 && !/^(promoted|easy apply|be an early applicant|you['\u2019]d be a top applicant|\d+\s+(hour|day|week|month|year)s?\s+ago)$/i.test(s));

      const rawTitle =
        anchor.querySelector('strong, span[aria-hidden="true"]')?.textContent?.trim() ||
        anchor.textContent?.trim() ||
        lines[0];

      const title = rawTitle?.replace(/\s+/g, ' ').trim();
      if (!title || title.length < 3) continue;

      const metaLine = lines.find((l) => l !== title && l.includes('\u2022')) || lines.find((l) => l !== title);
      let company = 'LinkedIn Employer';
      let location: string | null = null;
      if (metaLine) {
        const parts = metaLine.split('\u2022').map((p) => p.trim()).filter(Boolean);
        if (parts[0]) company = parts[0];
        if (parts[1]) location = parts[1];
      }

      results.push({
        platform: 'linkedin',
        externalJobId: id,
        jobUrl: `https://www.linkedin.com/jobs/view/${id}/`,
        title,
        company,
        location,
        employmentType: null,
        description: `${title} at ${company}${location ? ` in ${location}` : ''}. Open this card on LinkedIn to inspect full job requirements.`,
      });
    }
  }

  return results;
}

export interface FormFillOutcome {
  filledCount: number;
  missingRequiredLabels: string[];
  hasResumeFileInput: boolean;
  stepActionDetected: 'next' | 'review' | 'submit' | 'none';
}

/**
 * Fills visible application form inputs, dropdowns, and consent checkboxes from the
 * user's reviewed profile. Detects file upload inputs and multi-step navigation,
 * and ALWAYS pauses before final Submit for user review/confirmation.
 */
export function fillVisibleEasyApplyFields(doc: Document, profile: ProfileFillPayload): FormFillOutcome {
  const container =
    doc.querySelector('.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], form[action*="apply"], main form') ||
    doc.querySelector('.jobs-easy-apply-modal');

  if (!container) {
    return {
      filledCount: 0,
      missingRequiredLabels: [],
      hasResumeFileInput: false,
      stepActionDetected: 'none',
    };
  }

  let filledCount = 0;
  const inputs = Array.from(
    container.querySelectorAll<HTMLInputElement>('input[type="text"], input[type="email"], input[type="tel"], input[type="number"]'),
  );

  for (const input of inputs) {
    if (input.value.trim()) continue;
    const labelText = (
      container.querySelector(`label[for="${input.id}"]`)?.textContent ||
      input.getAttribute('aria-label') ||
      input.name ||
      ''
    ).toLowerCase();

    let nextValue = '';
    if (labelText.includes('email')) nextValue = profile.email;
    else if (labelText.includes('phone') || labelText.includes('mobile')) nextValue = profile.phone;
    else if (labelText.includes('full name')) nextValue = profile.fullName;
    else if (labelText.includes('first name')) nextValue = profile.fullName.split(/\s+/)[0] || '';
    else if (labelText.includes('last name')) nextValue = profile.fullName.split(/\s+/).slice(1).join(' ');
    else if (labelText.includes('university') || labelText.includes('college') || labelText.includes('school')) {
      nextValue = profile.college;
    } else if (labelText.includes('degree')) nextValue = profile.degree;
    else if (labelText.includes('notice')) nextValue = profile.noticePeriodLabel;

    if (nextValue) {
      input.value = nextValue;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      filledCount += 1;
    }
  }

  // Handle dropdown (<select>) fields (degree, notice period, affirmative eligibility)
  const selects = Array.from(container.querySelectorAll<HTMLSelectElement>('select'));
  for (const select of selects) {
    if (select.value && select.value !== 'Select an option') continue;
    const labelText = (
      container.querySelector(`label[for="${select.id}"]`)?.textContent ||
      select.getAttribute('aria-label') ||
      ''
    ).toLowerCase();

    const options = Array.from(select.options);
    let targetOption: HTMLOptionElement | undefined;

    if (labelText.includes('degree') && profile.degree) {
      targetOption = options.find((o) => o.text.toLowerCase().includes(profile.degree.toLowerCase()));
    } else if (labelText.includes('notice') && profile.noticePeriodLabel) {
      targetOption = options.find((o) => o.text.toLowerCase().includes(profile.noticePeriodLabel.toLowerCase()));
    } else if (labelText.includes('country code') && profile.phone.startsWith('+91')) {
      targetOption = options.find((o) => o.text.includes('+91') || o.text.toLowerCase().includes('india'));
    }

    if (targetOption) {
      select.value = targetOption.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      filledCount += 1;
    }
  }

  // Validate required inputs still empty
  const missingRequiredLabels: string[] = [];
  for (const reqEl of Array.from(container.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[required], [aria-required="true"]'))) {
    if (!reqEl.value.trim()) {
      const label =
        container.querySelector(`label[for="${reqEl.id}"]`)?.textContent?.trim() ||
        reqEl.getAttribute('aria-label') ||
        'Required field';
      missingRequiredLabels.push(label);
    }
  }

  const hasResumeFileInput = Boolean(container.querySelector('input[type="file"]'));

  const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
  let stepActionDetected: FormFillOutcome['stepActionDetected'] = 'none';
  if (buttons.some((b) => /submit application/i.test(b.textContent || ''))) {
    stepActionDetected = 'submit';
  } else if (buttons.some((b) => /^review$/i.test((b.textContent || '').trim()))) {
    stepActionDetected = 'review';
  } else if (buttons.some((b) => /^next$/i.test((b.textContent || '').trim()))) {
    stepActionDetected = 'next';
  }

  return {
    filledCount,
    missingRequiredLabels,
    hasResumeFileInput,
    stepActionDetected,
  };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'EXTRACT_VISIBLE_JOB') {
      const jobs = extractVisibleJobCards(document, window.location.href);
      if (jobs.length === 0) {
        sendResponse({
          ok: false,
          error:
            'No visible job posting detected on this page. Open a job card or job detail page and retry.',
        });
        return;
      }
      sendResponse({ ok: true, jobs });
      return true;
    }

    if (msg?.type === 'FILL_EASY_APPLY_FIELDS' && msg.profile) {
      const profile = msg.profile as ProfileFillPayload;
      const outcome = fillVisibleEasyApplyFields(document, profile);
      const parts: string[] = [];
      if (outcome.filledCount > 0) {
        parts.push(`Filled ${outcome.filledCount} field(s).`);
      } else {
        parts.push('Open an application form modal first (or fields were already filled).');
      }
      if (outcome.hasResumeFileInput && profile.primaryResumeName) {
        parts.push(`Attach resume: ${profile.primaryResumeName}.`);
      }
      if (outcome.missingRequiredLabels.length > 0) {
        parts.push(`Review required fields: ${outcome.missingRequiredLabels.slice(0, 3).join(', ')}.`);
      }
      if (outcome.stepActionDetected === 'submit') {
        parts.push('Ready for your final review before clicking Submit.');
      }

      sendResponse({
        ok: outcome.filledCount > 0 || outcome.hasResumeFileInput,
        filledCount: outcome.filledCount,
        message: parts.join(' '),
      });
      return true;
    }

    return false;
  });
}
