'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { captureDesktopPageview, startDesktopPostHog } from '@/lib/posthog/desktop-posthog';

/**
 * Starts the desktop app's PostHog client and sends a page view whenever the page changes: a new path,
 * or a new entity on a detail page (`?id=`, `?slug=` on the Help Center's). Tabs, filters, search and
 * paging are the same page. Renders nothing, and does nothing on the web or a phone.
 */
export function DesktopAnalytics() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const page = [pathname, searchParams.get('id'), searchParams.get('slug')].join('\n');

  useEffect(() => {
    startDesktopPostHog();
  }, []);

  useEffect(() => {
    captureDesktopPageview();
  }, [page]);

  return null;
}
