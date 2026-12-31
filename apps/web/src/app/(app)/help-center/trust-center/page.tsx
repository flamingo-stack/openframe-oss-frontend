'use client';

import { TrustCenterPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP } from '../endpoints';
import { HELP_CENTER_LEVELS } from '../levels';

/** The rows our published projection has in these sections, which hold their place while it is read. */
const PANEL_SKELETON_ROWS = { compliance: 3, documents: 1, ai: 6 } as const;
/** Our security questions are filed in two categories, each a heading over a few questions. */
const FAQ_SKELETON_SHAPE = [
  { heading: true, rows: 5 },
  { heading: true, rows: 5 },
] as const;

/**
 * Trust Center — one-line mount of the lib's ready-made `<TrustCenterPage>`
 * (PageLayout chrome + monitoring status + one anchored page of sections with a
 * section rail, self-fetching the hub's public Vanta projection through the
 * `/content` proxy; documents, subprocessors and AI statements are the hub's
 * projection of the Vanta Trust Center, a public file opening through the same proxy).
 * Gated-document requests use the lib ContactForm, which reads
 * `HELP_CENTER_ENDPOINTS.contactUrl` from the Help Center subtree's
 * EndpointsRuntime. `shell={false}` because `AppLayout` already provides the
 * page `<main>`.
 */
export default function TrustCenterRoute() {
  return (
    <TrustCenterPage
      shell={false}
      endpoint={EP.trustCenter}
      panelSkeletonRows={PANEL_SKELETON_ROWS}
      faqSkeletonShape={FAQ_SKELETON_SHAPE}
      breadcrumbs={HELP_CENTER_LEVELS.trustCenter}
    />
  );
}
