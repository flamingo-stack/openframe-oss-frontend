'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ClientView } from '../../ai-settings/types/ai-settings';
import type { BrandPreview } from '../types/branding';
import { BrandReach } from './brand-reach';
import { BrandValues } from './brand-values';
import { BrandingNotice } from './branding-notice';
import { BrandingPreviews } from './previews/branding-previews';

interface BrandingOverviewProps {
  /** The saved brand (a placeholder while loading, where nothing of it is drawn). */
  brand: BrandPreview;
  view: ClientView | null;
  /** Nothing was ever set. */
  isOpenFrame: boolean;
}

/** View mode: the five values, where they show up, and what stays OpenFrame. */
export function BrandingOverview({ brand, view, isOpenFrame }: BrandingOverviewProps) {
  const loading = useLoadingScope();
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      {!loading && isOpenFrame && (
        <div data-loading-optional>
          <BrandingNotice
            title="Using OpenFrame branding"
            text="Every customer's desktop app shows the OpenFrame name, color and icons until you set your own."
          />
        </div>
      )}
      <BrandValues brand={brand} loading={loading} />
      <BrandingPreviews brand={loading ? undefined : brand} view={view} />
      <BrandReach />
    </div>
  );
}
