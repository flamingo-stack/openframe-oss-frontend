import type { Metadata } from 'next';
import { routeTitle } from '@/lib/route-title';

export { default } from '@/app/(app)/route-title-layout';

// The URL carries the token that downloads a customer's installer: no index, and no Referer leaves the page.
export const metadata: Metadata = {
  title: routeTitle('Install OpenFrame'),
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
