'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateBannerQuery as AutoUpdateBannerQueryType } from '@/__generated__/autoUpdateBannerQuery.graphql';
import { useRevealHeld, useRevealPart, useRevealWait } from '@/app/components/shared/reveal-together';
import { AutoUpdateBannerModals } from './auto-update-banner/auto-update-banner-modals';
import { type AutoUpdateBannerSurface, autoUpdateNoticeContent } from './auto-update-banner/auto-update-notice-content';
import { useAutoUpdateBannerModals } from './auto-update-banner/use-auto-update-banner-modals';
import { type OsNoticeAction, OsNotice } from './os-notice';
import { TURN_ON_FOR_ALL_LABEL } from './turn-on-for-all/turn-on-target-columns';

/** The first devices without a policy the Settings notice names ("RV-WS-011, … and 4 more"). */
const NAMED_DEVICES = 3;

const autoUpdateBannerQuery = graphql`
  query autoUpdateBannerQuery($organizationIds: [String!], $filter: DeviceFilterInput, $named: Int) {
    osUpdatePolicyDeviceCounts(organizationIds: $organizationIds) {
      deviceCount
      enabledPolicyDeviceCount
      disabledPolicyDeviceCount
      noPolicyDeviceCount
      notManageableDeviceCount
    }
    osUpdatePolicyAssignableDevices(filter: $filter, first: $named) {
      edges {
        node {
          id
          hostname
          displayName
          nickname
        }
      }
    }
  }
`;

/** The banner's part of a `RevealTogether` page. */
const AUTO_UPDATE_REVEAL = 'auto-update';

interface AutoUpdateBannerProps {
  surface: AutoUpdateBannerSurface;
  organizationIds: readonly string[];
  /** Bumped by the page after a change, so the counts are read again. */
  revision: number;
  onChanged: () => void;
  /** The module's flag has not answered: the banner waits, reading nothing. */
  loading?: boolean;
}

/**
 * How many of the tenant's Windows devices get updates on their own, and the way to the rest: View Devices (the ones
 * without a policy) and Turn On for All. Drawn only while there is something to say: nothing at all for a tenant
 * with no Windows device. Nothing in its place while it loads; on a `RevealTogether` page it appears with the sections
 * below in one step, so they do not move for it.
 */
export function AutoUpdateBanner({ loading = false, ...props }: AutoUpdateBannerProps) {
  useRevealWait(AUTO_UPDATE_REVEAL, true);
  return (
    <LoadingSuspense label="Loading auto-update" gated={loading}>
      <AutoUpdateBannerReader {...props} />
    </LoadingSuspense>
  );
}

function AutoUpdateBannerReader(props: Omit<AutoUpdateBannerProps, 'loading'>) {
  if (useLoadingScope()) return null;
  return <AutoUpdateBannerQuery {...props} />;
}

function AutoUpdateBannerQuery({
  surface,
  organizationIds,
  revision,
  onChanged,
}: Omit<AutoUpdateBannerProps, 'loading'>) {
  const ids = organizationIds.length > 0 ? [...organizationIds] : null;
  const data = useLazyLoadQuery<AutoUpdateBannerQueryType>(
    autoUpdateBannerQuery,
    { organizationIds: ids, filter: ids ? { organizationIds: ids } : null, named: NAMED_DEVICES },
    { fetchPolicy: 'store-and-network', fetchKey: revision },
  );
  const modals = useAutoUpdateBannerModals(onChanged);
  const named = data.osUpdatePolicyAssignableDevices.edges.map(edge => getDeviceName(edge.node) || edge.node.id);
  const content = autoUpdateNoticeContent(surface, data.osUpdatePolicyDeviceCounts, named);
  useRevealPart(AUTO_UPDATE_REVEAL, true);
  const held = useRevealHeld();
  const shown = content && !held && !(content.dismissible && modals.dismissed) ? content : null;

  const actions: OsNoticeAction[] = [];
  if (shown?.view) actions.push({ label: 'View Devices', onClick: modals.openDevices });
  if (shown?.turnOn) actions.push({ label: TURN_ON_FOR_ALL_LABEL, primary: true, onClick: modals.openTurnOn });

  return (
    <>
      {shown && (
        <OsNotice
          tone={shown.tone}
          title={shown.title}
          description={shown.description}
          actions={actions}
          onDismiss={shown.dismissible ? modals.dismiss : undefined}
        />
      )}
      <AutoUpdateBannerModals state={modals} organizationIds={organizationIds} />
    </>
  );
}
