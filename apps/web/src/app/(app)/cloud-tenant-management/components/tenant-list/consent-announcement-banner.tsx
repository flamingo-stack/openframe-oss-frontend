'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { CloudIcon, XmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Alert, Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { fetchQuery, graphql, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import type { consentAnnouncementBannerQuery as BannerQueryType } from '@/__generated__/consentAnnouncementBannerQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import {
  type PermissionGate,
  usePermissionOrAdminGate,
  usePermissionRequirement,
  useRolesGate,
} from '@/app/hooks/use-permission-gate';
import { loadErrorProps } from '@/lib/query-state';
import { useDismissConsentAnnouncement } from './use-dismiss-consent-announcement';

// `message` is the backend's ready-made sentence; `providers` and `features` are there for a custom layout.
const consentAnnouncementBannerQuery = graphql`
  query consentAnnouncementBannerQuery {
    directoryConsentAnnouncement {
      message
    }
  }
`;

/** `data-loading-optional`: a part only some workspaces have, measured without by the loading gate. */
interface OptionalMarkProps {
  'data-loading-optional'?: boolean;
}

/** The notice, when there is one, with its own boundary: in its scope the reader draws nothing. */
function AnnouncementAlert(props: OptionalMarkProps) {
  return (
    <LoadingSuspense label="Checking for re-authorization notices">
      <AnnouncementAlertReader {...props} />
    </LoadingSuspense>
  );
}

/**
 * Most workspaces have no notice (it shows only after a release asks for permissions the connected tenants have not
 * granted), so while the query is in flight (a loading scope) nothing is drawn and nothing is read: a placeholder
 * would be a box that most often vanishes. It heads the list, so a workspace that has it reads it first.
 */
function AnnouncementAlertReader(props: OptionalMarkProps) {
  if (useLoadingScope()) return null;
  return <AnnouncementAlertQuery {...props} />;
}

function AnnouncementAlertQuery(props: OptionalMarkProps) {
  const retryKey = useRetryKey();
  const environment = useRelayEnvironment();
  // Reading the notice needs View, which the section already asks; dismissing it needs Manage (RBAC).
  const dismissRequires = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const data = useLazyLoadQuery<BannerQueryType>(
    consentAnnouncementBannerQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // The dismiss answers only `true`; the authoritative "nothing to announce" is the query's own null.
  const { dismiss, isDismissing } = useDismissConsentAnnouncement(() => {
    fetchQuery(environment, consentAnnouncementBannerQuery, {}, { fetchPolicy: 'network-only' }).subscribe({});
  });
  const announcement = data.directoryConsentAnnouncement;
  if (!announcement) return null;

  return (
    <Alert
      {...props}
      variant="warning"
      role="status"
      className="mb-[var(--spacing-system-l)] flex items-center gap-[var(--spacing-system-m)] p-[var(--spacing-system-s)]"
    >
      <span className="shrink-0">
        <CloudIcon size={24} />
      </span>
      <p className="min-w-0 flex-1 text-h3">{announcement.message}</p>
      <RequirementTooltip requires={dismissRequires} className="shrink-0">
        <Button
          variant="transparent"
          size="icon-sm"
          className="shrink-0"
          aria-label="Dismiss for this workspace"
          onClick={dismiss}
          disabled={isDismissing || isUnmet(dismissRequires)}
          leftIcon={<XmarkIcon />}
        />
      </RequirementTooltip>
    </Alert>
  );
}

/**
 * The tenant-wide re-consent notice over the tenant list: a release started asking for permissions
 * the connected tenants have not granted (`directoryConsentAnnouncement`). One banner for both
 * providers; each connection re-authorizes through its own Reconnect. With roles on (RBAC) everyone who sees the list
 * reads it (the query needs View) and Dismiss needs Manage on Cloud tenants, drawn disabled with its reason without it;
 * with roles off only the Owner and Admins see it, as before. A failure here is a strip, never the page.
 */
export function ConsentAnnouncementBanner(props: OptionalMarkProps) {
  const gate = useConsentBannerGate();
  if (gate !== 'allowed') return null;

  return (
    <ContentErrorBoundary
      label="ConsentAnnouncementBanner"
      fallback={(retry, { isOffline }) => (
        <SectionLoadError {...loadErrorProps(isOffline, "Couldn't check for re-authorization notices.", retry)} />
      )}
    >
      <AnnouncementAlert {...props} />
    </ContentErrorBoundary>
  );
}

/** Who reads the notice: with roles on, everyone the list is shown to; with roles off, the Owner and Admins. */
function useConsentBannerGate(): PermissionGate {
  const roles = useRolesGate();
  const admin = usePermissionOrAdminGate('CLOUD_TENANTS_MANAGE');
  if (roles === 'loading') return 'loading';
  return roles === 'on' ? 'allowed' : admin;
}
