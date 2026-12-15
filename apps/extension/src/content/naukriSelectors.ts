import type { JobApplicationType } from '@jobs1111/shared-types';

export const NAUKRI_CONTENT_SELECTORS = {
  title: [
    'h1.styles_jd-header-title__rZwM1',
    'h1.jd-header-title',
    '[class*="jd-header-title"]',
    'h1',
  ].join(', '),
  company: [
    '.styles_jd-header-comp-name__MvqAI a',
    '.jd-header-comp-name a',
    '[class*="jd-header-comp-name"] a',
    'a.comp-name',
  ].join(', '),
  location: [
    '.styles_jhc__location__W_pVs',
    '.styles_jhc__loc___Du2H',
    '.loc a',
    '.location',
  ].join(', '),
  description: [
    '.styles_JDC__dang-inner-html__h0K4t',
    '.dang-inner-html',
    '[class*="JDC__dang-inner-html"]',
    '.job-desc',
  ].join(', '),
  applyButton: '#apply-button, button[id*="apply"], button[class*="apply-button"], .apply-btn',
};

export function extractNaukriJobFromDocument(
  doc: Document,
  url: string,
): {
  title: string;
  company: string;
  location: string | null;
  description: string;
  applicationType: JobApplicationType;
} | null {
  const title = doc.querySelector(NAUKRI_CONTENT_SELECTORS.title)?.textContent?.trim();
  const company = doc.querySelector(NAUKRI_CONTENT_SELECTORS.company)?.textContent?.trim();
  const location = doc.querySelector(NAUKRI_CONTENT_SELECTORS.location)?.textContent?.trim() ?? null;
  const desc = doc.querySelector(NAUKRI_CONTENT_SELECTORS.description)?.textContent?.trim();

  if (!title || !company || !desc || desc.length < 15) {
    return null;
  }

  const applyText = doc.querySelector(NAUKRI_CONTENT_SELECTORS.applyButton)?.textContent?.toLowerCase() ?? '';
  const applicationType: JobApplicationType =
    applyText.includes('company site') || applyText.includes('apply on company')
      ? 'external_ats'
      : 'browser_assisted';

  return {
    title,
    company,
    location,
    description: desc.slice(0, 8000),
    applicationType,
  };
}
