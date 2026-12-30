'use client';

import { SecurityStoryCvePage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { useSearchParams } from 'next/navigation';
import { routes } from '@/lib/routes';
import { EP } from '../../endpoints';

/**
 * One CVE, in plain words and with the stories that cite it. Reached from a story and from a vulnerability in Software;
 * Back returns the way the browser's does, and a directly opened page goes to the stories.
 */
export default function SecurityCveRoute() {
  const cveId = useSearchParams().get('slug') ?? '';
  return (
    <SecurityStoryCvePage
      shell={false}
      cveId={cveId}
      endpoint={EP.securityStories}
      backButton={{ label: 'Back', href: routes.helpCenter.securityStories }}
    />
  );
}
