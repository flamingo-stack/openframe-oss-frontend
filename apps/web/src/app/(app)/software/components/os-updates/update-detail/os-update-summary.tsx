'use client';

import { ExternalLinkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useFragment } from 'react-relay';
import type {
  osUpdateSummary_osUpdate$data,
  osUpdateSummary_osUpdate$key,
} from '@/__generated__/osUpdateSummary_osUpdate.graphql';
import { formatCvssScore } from '@/lib/cvss';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { parseInstant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { type SummaryField, SummaryCard } from '../../shared/summary-card';
import { classificationLabel, kbLabel, rebootLabel, severityTag } from '../shared/os-update-presentation';
import { tenantStabilityValue } from '../shared/os-update-stability';
import { WarningValue } from '../shared/warning-value';

const osUpdateSummaryFragment = graphql`
  fragment osUpdateSummary_osUpdate on OsUpdate {
    classification
    severity
    kbArticleIds
    publishedAt
    rebootBehavior
    firstSeenAt
    installedDeviceCount
    pendingDeviceCount
    releaseNotesUrl
    osProductNames
    cvssScore
    stability {
      medianScore
      ratedDeviceCount
      collectingDeviceCount
      worseDeviceCount
      blueScreenDeviceCount
      problem
    }
  }
`;

const LABELS = [
  'Type',
  'Severity',
  'KB',
  'Published',
  'Restart Required',
  'First Detected',
  'Installed',
  'Stability Index',
  'CVSS',
  'Release Notes',
  'Editions',
] as const;

function dateOf(instant: string | null | undefined): Date | null {
  return instant ? parseInstant(instant) : null;
}

/** The summary's values, in the order of `LABELS`. */
function summaryValues(update: osUpdateSummary_osUpdate$data) {
  const severity = severityTag(update.severity);
  const published = dateOf(update.publishedAt);
  const firstSeen = dateOf(update.firstSeenAt);
  const total = update.installedDeviceCount + update.pendingDeviceCount;
  return [
    classificationLabel(update.classification) ?? EMPTY_VALUE,
    severity ? <Tag label={severity.label} variant={severity.variant} size="compact" /> : EMPTY_VALUE,
    kbLabel(update.kbArticleIds) ?? EMPTY_VALUE,
    published ? (
      <span key="published">
        {formatDate(published)} <span className="text-ods-text-secondary">· {formatRelativeTime(published)}</span>
      </span>
    ) : (
      EMPTY_VALUE
    ),
    rebootLabel(update.rebootBehavior) ?? EMPTY_VALUE,
    firstSeen ? formatDate(firstSeen) : EMPTY_VALUE,
    `${formatCount(update.installedDeviceCount)} of ${pluralize(total, 'device')}`,
    <WarningValue key="stability" value={tenantStabilityValue(update.stability)} />,
    update.cvssScore == null ? EMPTY_VALUE : formatCvssScore(update.cvssScore),
    update.releaseNotesUrl ? (
      <Button
        variant="link"
        size="compact"
        noPaddingX
        className="underline underline-offset-2"
        href={update.releaseNotesUrl}
        openInNewTab
        rightIcon={<ExternalLinkIcon size={16} className="text-ods-text-secondary" />}
      >
        Microsoft Support
      </Button>
    ) : (
      EMPTY_VALUE
    ),
    // Every edition, where the list's row names the first: two updates can share a name and a KB, one per edition.
    update.osProductNames.length > 0 ? update.osProductNames.join(', ') : EMPTY_VALUE,
  ];
}

/** The update's summary card (design U2); while it is read, every label with its value as a bar. */
export function OsUpdateSummary({ update: ref }: { update: osUpdateSummary_osUpdate$key | null }) {
  const update = useFragment(osUpdateSummaryFragment, useLoadingScope() ? null : ref);
  const values = update ? summaryValues(update) : null;
  const fields: SummaryField[] = LABELS.map((label, index) => ({ label, value: values ? values[index] : null }));
  return <SummaryCard columns={4} fields={fields} />;
}
