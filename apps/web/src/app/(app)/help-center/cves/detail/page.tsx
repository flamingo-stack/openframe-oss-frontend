'use client';

import { SecurityStoryCvePage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { useSearchParams } from 'next/navigation';
import { EP } from '../../endpoints';
import { HELP_CENTER_LEVELS } from '../../levels';

/**
 * One CVE, in plain words and with the stories that cite it. Reached from a story and from a vulnerability in Software.
 */
export default function SecurityCveRoute() {
  const cveId = useSearchParams().get('slug') ?? '';
  return (
    <SecurityStoryCvePage
      shell={false}
      cveId={cveId}
      endpoint={EP.securityStories}
      breadcrumbs={HELP_CENTER_LEVELS.securityCve}
    />
  );
}
