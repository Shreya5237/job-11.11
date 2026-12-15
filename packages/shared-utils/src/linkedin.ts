import type { JobPlatformProvider } from '@jobs1111/shared-types';

/**
 * LinkedIn v1 implementation of JobPlatformProvider (Open/Closed Principle).
 * Future platforms (Indeed, Naukri, Wellfound) implement JobPlatformProvider separately.
 */
export class LinkedInPlatformProvider implements JobPlatformProvider {
  public readonly platform = 'linkedin' as const;

  public isSupportedJobPage(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname.endsWith('linkedin.com')) return false;
      return (
        parsed.pathname === '/jobs' ||
        parsed.pathname === '/jobs/' ||
        parsed.pathname.startsWith('/jobs/view/') ||
        parsed.pathname.startsWith('/jobs/search') ||
        parsed.pathname.startsWith('/jobs/collections')
      );
    } catch {
      return false;
    }
  }

  public extractExternalJobId(url: string): string | null {
    try {
      const parsed = new URL(url);
      const viewMatch = parsed.pathname.match(/\/jobs\/view\/(\d+)/);
      if (viewMatch?.[1]) return viewMatch[1];

      const slugMatch = parsed.pathname.match(/\/jobs\/view\/[^/]+-(\d+)/);
      if (slugMatch?.[1]) return slugMatch[1];

      const currentJobId = parsed.searchParams.get('currentJobId');
      if (currentJobId && /^\d+$/.test(currentJobId)) return currentJobId;

      return null;
    } catch {
      return null;
    }
  }

  public normalizeJobUrl(url: string): string {
    const id = this.extractExternalJobId(url);
    if (id) {
      return `https://www.linkedin.com/jobs/view/${id}/`;
    }
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return url;
    }
  }
}
