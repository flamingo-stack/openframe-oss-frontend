'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ContextItemsList } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { ContentErrorBoundary } from '@/app/components/shared/content-error-boundary';
import { noop } from '@/app/components/shared/no-next-page';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { loadErrorProps } from '@/lib/query-state';
import type { ContextItemsProps } from './items-shared';
import { MdmProfileItemsList } from './mdm-profile-items-list';

const NO_SELECTED_KEYS: Set<string> = new Set();

/**
 * With its own boundary, which comes and goes with the picker: each opening reads the profiles under a new key, and a
 * failed read is an error row whose Retry sends the request again (the picker's own boundary has no key to give).
 */
export function MdmProfileItems(props: ContextItemsProps) {
  const enabled = useWindowsMdmProfilesGate() === 'on';
  if (!enabled) return null;
  return (
    <ContentErrorBoundary
      label="MdmProfileItems"
      resetKey={props.query}
      fallback={(retry, { isOffline }) => (
        <div className="px-[var(--spacing-system-mf)] py-[var(--spacing-system-sf)]">
          <SectionLoadError {...loadErrorProps(isOffline, "Couldn't load the configuration profiles.", retry)} />
        </div>
      )}
    >
      <MdmProfileItemsBoundary {...props} />
    </ContentErrorBoundary>
  );
}

function MdmProfileItemsBoundary(props: ContextItemsProps) {
  return (
    <LoadingSuspense label="Loading configuration profiles">
      <MdmProfileItemsReader {...props} />
    </LoadingSuspense>
  );
}

/** In a loading scope it is the list with no items, the skeleton the picker draws for every kind, and reads nothing. */
function MdmProfileItemsReader(props: ContextItemsProps) {
  if (useLoadingScope()) {
    return <ContextItemsList items={[]} selectedKeys={NO_SELECTED_KEYS} onToggle={noop} atLimit={false} />;
  }
  return <MdmProfileItemsList {...props} />;
}
