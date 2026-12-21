'use client';

import { PageBreadcrumbs, useColumnCrumbs } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { usePathname, useRouter } from 'next/navigation';
import { pageTrailOf, sectionOf } from './manhattan-shell/page-crumbs';

/**
 * The OSS shell's crumb row (CU-17tkuw6e71m): above the page's own title, at the page's left edge, in place of the
 * Back its title drew there. The page's module as the classic sidebar names it, the levels above the page, each a
 * link, then the page itself, as Manhattan v2's header draws them on a phone. At every width (the Back was hidden
 * below 720px of content). Nothing on a page without a Back (a module's main page). Inside the shell's
 * `ColumnBackSlot` (`crumbRow`).
 */
export function OssPageCrumbs() {
  const pathname = usePathname();
  const router = useRouter();
  const page = useColumnCrumbs();
  const trail = pageTrailOf(sectionOf(pathname, '', 'flat'), page, href => router.push(href));
  if (!trail) return null;
  return (
    <div data-oss-page-crumbs="" className="px-[var(--spacing-system-l)] pt-[var(--spacing-system-l)]">
      <PageBreadcrumbs parents={trail.parents} current={trail.current} currentLoading={trail.currentLoading} />
    </div>
  );
}
