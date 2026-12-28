'use client';

import { LoadingSuspense, TextLinesByBreakpointSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateCoverageQuery as AutoUpdateCoverageQueryType } from '@/__generated__/autoUpdateCoverageQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useRevealHeld, useRevealPart } from '@/app/components/shared/reveal-together';
import { routes } from '@/lib/routes';
import { type CoverageSurface, coverageCopy } from './auto-update-coverage/coverage-copy';
import { RevealErrorBoundary } from './reveal-error-boundary';

const autoUpdateCoverageQuery = graphql`
  query autoUpdateCoverageQuery($organizationIds: [String!]) {
    osUpdatePolicyDeviceCounts(organizationIds: $organizationIds) {
      deviceCount
      enabledPolicyDeviceCount
      disabledPolicyDeviceCount
      noPolicyDeviceCount
      notManageableDeviceCount
    }
  }
`;

/** The line's part of a `RevealTogether` page. */
const COVERAGE_REVEAL = 'auto-update-coverage';

interface AutoUpdateCoverageProps {
  surface: CoverageSurface;
  organizationIds: readonly string[];
  /** Bumped by the page after a change, so the counts are read again. */
  revision: number;
  /** Opens the devices with no auto-update. */
  onOpenDevices: () => void;
  /** The module's flag has not answered: the line waits, reading nothing. */
  loading?: boolean;
}

/**
 * How many of the tenant's Windows devices get updates on their own, as one line (designs U1, U1b, P1): the devices
 * left out open the list of them, and an all-off tenant is sent to Settings. Nothing for a tenant with no Windows
 * device OpenFrame can manage.
 */
export function AutoUpdateCoverage({ loading = false, ...props }: AutoUpdateCoverageProps) {
  return (
    <RevealErrorBoundary
      revealId={COVERAGE_REVEAL}
      message="Couldn't load how many devices have auto-update."
      resetKey={props.organizationIds.join()}
    >
      <AutoUpdateCoverageLoading loading={loading} {...props} />
    </RevealErrorBoundary>
  );
}

/** The line's read, the whole output of its own component. */
function AutoUpdateCoverageLoading({ loading, ...props }: AutoUpdateCoverageProps) {
  return (
    <LoadingSuspense label="Loading auto-update" gated={loading}>
      <AutoUpdateCoverageReader {...props} />
    </LoadingSuspense>
  );
}

function AutoUpdateCoverageReader(props: Omit<AutoUpdateCoverageProps, 'loading'>) {
  if (useLoadingScope()) return <CoverageLineSkeleton />;
  return <AutoUpdateCoverageLine {...props} />;
}

/**
 * The line's loading lines, by the width of the page: the sentence ("Auto-update is on for 1 of 7 devices. 3 aren't in
 * any policy, and OpenFrame can't manage 3.") takes two lines in the split view's column and on a phone, one from
 * `content-md` up. One bar everywhere dropped the page 24px in the column when the line arrived.
 */
const COVERAGE_SKELETON_LINES = { phone: 2, md: 1, lg: 1 } as const;

function CoverageLineSkeleton() {
  return <TextLinesByBreakpointSkeleton type="h6" lines={COVERAGE_SKELETON_LINES} className="max-w-[32rem]" />;
}

function AutoUpdateCoverageLine({
  surface,
  organizationIds,
  revision,
  onOpenDevices,
}: Omit<AutoUpdateCoverageProps, 'loading'>) {
  const retryKey = useRetryKey();
  const ids = organizationIds.length > 0 ? [...organizationIds] : null;
  const data = useLazyLoadQuery<AutoUpdateCoverageQueryType>(
    autoUpdateCoverageQuery,
    { organizationIds: ids },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${revision}` },
  );
  useRevealPart(COVERAGE_REVEAL, true);
  const held = useRevealHeld();
  const copy = coverageCopy(surface, data.osUpdatePolicyDeviceCounts);
  if (held) return <CoverageLineSkeleton />;
  if (!copy) return null;

  return (
    <p className="text-ods-text-secondary text-h6">
      {copy.lead}
      {copy.link && (
        <Button
          variant="link"
          size="compact"
          noPaddingX
          // In the sentence's own line: the button's 24px box made the line 4px taller than its text.
          className="h-auto align-baseline text-ods-accent"
          {...(copy.link.target === 'settings' ? { href: routes.software.osSettings } : { onClick: onOpenDevices })}
        >
          {copy.link.label}
        </Button>
      )}
      {copy.tail}
    </p>
  );
}
