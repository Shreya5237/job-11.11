import { LinkedInPlatformProvider } from '@jobs1111/shared-utils';
import type { ExtractedLinkedInJob } from '../types/messages';

const platformProvider = new LinkedInPlatformProvider();

/**
 * Polite, user-authorized LinkedIn Jobs DOM reader.
 * Strictly obeys Section 8 prohibitions:
 * - NO CAPTCHA bypassing
 * - NO hidden background scraping or stealth evasion
 * - NO credential/cookie extraction
 * - Stops immediately if page is blocked or unsupported
 */
export function extractVisibleLinkedInJob(doc: Document, url: string): ExtractedLinkedInJob | null {
  if (!platformProvider.isSupportedJobPage(url)) {
    return null;
  }

  // Stop if LinkedIn presents an auth wall or anti-bot verification gate
  const bodyText = doc.body?.innerText ?? '';
  if (
    /verify you are human|security verification|captcha/i.test(bodyText) ||
    Boolean(doc.querySelector('iframe[src*="captcha"], #captcha-internal'))
  ) {
    return null;
  }

  const externalJobId = platformProvider.extractExternalJobId(url);
  if (!externalJobId) return null;

  const titleEl =
    doc.querySelector('.job-details-jobs-unified-top-card__job-title') ||
    doc.querySelector('h1.t-24') ||
    doc.querySelector('h1');

  const companyEl =
    doc.querySelector('.job-details-jobs-unified-top-card__company-name') ||
    doc.querySelector('.jobs-unified-top-card__company-name');

  const locationEl =
    doc.querySelector('.job-details-jobs-unified-top-card__bullet') ||
    doc.querySelector('.jobs-unified-top-card__bullet');

  const descriptionEl =
    doc.querySelector('.jobs-description__content') ||
    doc.querySelector('#job-details');

  const title = titleEl?.textContent?.trim();
  const company = companyEl?.textContent?.trim();
  const description = descriptionEl?.textContent?.trim();

  if (!title || !company || !description || description.length < 15) {
    return null;
  }

  return {
    externalJobId,
    jobUrl: platformProvider.normalizeJobUrl(url),
    title,
    company,
    location: locationEl?.textContent?.trim() ?? null,
    employmentType: null,
    description: description.slice(0, 8000),
  };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'EXTRACT_VISIBLE_JOB') {
      const job = extractVisibleLinkedInJob(document, window.location.href);
      if (!job) {
        sendResponse({
          ok: false,
          error:
            'No supported LinkedIn job posting is visible, or the page requires manual user sign-in/verification.',
        });
        return;
      }

      chrome.runtime.sendMessage({ type: 'LINKEDIN_JOB_EXTRACTED', job }, (bgRes) => {
        sendResponse(bgRes ?? { ok: true, job });
      });
      return true;
    }
    return false;
  });
}
