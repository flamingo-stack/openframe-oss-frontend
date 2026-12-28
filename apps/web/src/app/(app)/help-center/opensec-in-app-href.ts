import { platformOfUrl } from '@flamingo-stack/openframe-frontend-core/platform-domains';
import {
  normalizeCveId,
  SECURITY_STORY_BASE_PATH,
  SECURITY_STORY_CVE_BASE_PATH,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { routes } from '@/lib/routes';

/**
 * OpenFrame's own page for an address on opensec.ai: a story, a CVE or the list of stories. Null for everything else,
 * OpenSec's other pages and files (its RSS, a story's PDF) included: OpenFrame has no page for those.
 *
 * A record names its page through `composeContentUrl`; this is for a link an answer writes out as an address.
 */
export function opensecInAppHref(href: string): string | null {
  if (platformOfUrl(href) !== 'opensec') return null;
  const { pathname, search, hash } = new URL(href);
  const path = pathname.replace(/\/$/, '');
  // The list reads its filter and page from the same query parameters here.
  if (path === SECURITY_STORY_BASE_PATH) return `${routes.helpCenter.securityStories}${search}${hash}`;

  const slash = path.lastIndexOf('/');
  const id = decodeSegment(path.slice(slash + 1));
  if (!id) return null;
  switch (path.slice(0, slash)) {
    case SECURITY_STORY_BASE_PATH:
      // A dot is a file beside the stories (`/stories/rss.xml`), never a slug.
      return id.includes('.') ? null : `${routes.helpCenter.securityStory(id)}${hash}`;
    case SECURITY_STORY_CVE_BASE_PATH: {
      const cveId = normalizeCveId(id);
      return cveId ? `${routes.helpCenter.securityCve(cveId)}${hash}` : null;
    }
    default:
      return null;
  }
}

/** A path segment as text; null for one that is not valid encoding (`%E0%A4%A`), which would throw. */
function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
