'use client';

import { SecurityStoryCvePage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { routes } from '@/lib/routes';
import { EP } from '../../endpoints';
import { useOpensecGate } from '../../stories/use-opensec-gate';

/**
 * One CVE, in plain words and with the stories that cite it. Reached from a story and from a vulnerability in Software;
 * Back returns the way the browser's does, and a directly opened page goes to the stories.
 */
export default function SecurityCveRoute() {
  const gate = useOpensecGate();
  const cveId = useSearchParams().get('slug') ?? '';
  return (
    <LoadingWhen loading={gate === 'loading'}>
      <SecurityStoryCvePage
        shell={false}
        cveId={cveId}
        endpoint={EP.securityStories}
        storiesBasePath={routes.helpCenter.securityStories}
        backButton={{ label: 'Back', href: routes.helpCenter.securityStories }}
      />
    </LoadingWhen>
  );
}
