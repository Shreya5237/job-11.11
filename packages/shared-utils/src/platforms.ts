import type { JobPlatform, JobPlatformProvider } from '@jobs1111/shared-types';
import { LinkedInPlatformProvider } from './linkedin.js';

function hashUrlToId(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash * 31 + url.charCodeAt(i)) | 0;
  }
  return `cp-${Math.abs(hash)}`;
}

export class NaukriPlatformProvider implements JobPlatformProvider {
  public readonly platform = 'naukri' as const;

  public isSupportedJobPage(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.endsWith('naukri.com') && (parsed.pathname.includes('/job-listings') || parsed.pathname.includes('-jobs'));
    } catch {
      return false;
    }
  }

  public extractExternalJobId(url: string): string | null {
    try {
      const parsed = new URL(url);
      const match = parsed.pathname.match(/(\d{6,})(?:\?|$|\/)/) || parsed.pathname.match(/-(\d{6,})$/);
      return match?.[1] ?? hashUrlToId(this.normalizeJobUrl(url));
    } catch {
      return null;
    }
  }

  public normalizeJobUrl(url: string): string {
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return url;
    }
  }
}

export class IndeedPlatformProvider implements JobPlatformProvider {
  public readonly platform = 'indeed' as const;

  public isSupportedJobPage(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.endsWith('indeed.com') && (parsed.pathname.includes('/viewjob') || parsed.pathname.includes('/jobs') || parsed.searchParams.has('jk') || parsed.searchParams.has('vjk'));
    } catch {
      return false;
    }
  }

  public extractExternalJobId(url: string): string | null {
    try {
      const parsed = new URL(url);
      return parsed.searchParams.get('jk') || parsed.searchParams.get('vjk') || hashUrlToId(this.normalizeJobUrl(url));
    } catch {
      return null;
    }
  }

  public normalizeJobUrl(url: string): string {
    try {
      const parsed = new URL(url);
      const jk = parsed.searchParams.get('jk') || parsed.searchParams.get('vjk');
      if (jk) return `${parsed.origin}/viewjob?jk=${jk}`;
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return url;
    }
  }
}

export class CareerPagePlatformProvider implements JobPlatformProvider {
  public readonly platform = 'career_page' as const;

  public isSupportedJobPage(url: string): boolean {
    try {
      const parsed = new URL(url);
      return (
        parsed.protocol === 'https:' &&
        !parsed.hostname.endsWith('linkedin.com') &&
        !parsed.hostname.endsWith('naukri.com') &&
        !parsed.hostname.endsWith('indeed.com')
      );
    } catch {
      return false;
    }
  }

  public extractExternalJobId(url: string): string | null {
    return hashUrlToId(this.normalizeJobUrl(url));
  }

  public normalizeJobUrl(url: string): string {
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return url;
    }
  }
}

export class PlatformProviderRegistry {
  private readonly providers: Record<JobPlatform, JobPlatformProvider>;

  constructor() {
    const career = new CareerPagePlatformProvider();
    this.providers = {
      linkedin: new LinkedInPlatformProvider(),
      naukri: new NaukriPlatformProvider(),
      indeed: new IndeedPlatformProvider(),
      career_page: career,
      other: career,
    };
  }

  public getProvider(platform: JobPlatform): JobPlatformProvider {
    return this.providers[platform] ?? this.providers.career_page;
  }

  public detectPlatformFromUrl(url: string): JobPlatform {
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      if (hostname.endsWith('linkedin.com')) return 'linkedin';
      if (hostname.endsWith('naukri.com')) return 'naukri';
      if (hostname.endsWith('indeed.com')) return 'indeed';
      return 'career_page';
    } catch {
      return 'other';
    }
  }
}
