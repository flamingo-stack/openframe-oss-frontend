'use client';

import { Button, ColorPickerInput } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useId } from 'react';
import { previewAccentStyle } from '../../ai-settings/components/previews/preview-accent';
import { PREVIEW_THEME_CLASSES } from '../../components/previews/preview-theme';
import { OPENFRAME_BRAND_COLOR } from '../types/branding';
import { isSameColor } from '../types/branding-form';
import { FAE_THEMES, type FaeTheme, lowContrastThemes, MIN_CONTRAST } from '../utils/brand-contrast';
import { FieldNotes } from './field-notes';

interface BrandColorFieldProps {
  value: string;
  onChange: (color: string) => void;
}

/** The brand color with how it reads on Fae's two themes. A color that is hard to read can still be saved. */
export function BrandColorField({ value, onChange }: BrandColorFieldProps) {
  const warnings = lowContrastThemes(value).map(
    ({ theme, ratio }) =>
      // Cut, not rounded: 2.96 must not read as the 3 it misses.
      `Hard to see on Fae's ${theme} theme: contrast ${(Math.floor(ratio * 10) / 10).toFixed(1)}:1, links and buttons need at least ${MIN_CONTRAST}:1.`,
  );
  const notesId = useId();
  return (
    <div
      role="group"
      aria-label="Brand Color"
      aria-describedby={notesId}
      className="flex min-w-0 flex-col gap-[var(--spacing-system-xs)]"
    >
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <p className="text-ods-text-primary text-h4">Brand Color</p>
        <div className="flex flex-col gap-[var(--spacing-system-xs)] content-md:flex-row">
          <div className="min-w-0 flex-1">
            <ColorPickerInput value={value} onChange={onChange} />
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => onChange(OPENFRAME_BRAND_COLOR)}
            disabled={isSameColor(value, OPENFRAME_BRAND_COLOR)}
          >
            Reset to OpenFrame
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-[var(--spacing-system-xs)]">
        {FAE_THEMES.map(theme => (
          <ColorSample key={theme} color={value} theme={theme} />
        ))}
      </div>
      <FieldNotes
        id={notesId}
        warnings={warnings}
        hint="Buttons, links and the open chat in the Fae window. The same value as the Accent Color on Fae’s tab of Mingo › Customization."
      />
    </div>
  );
}

/** A link and a button in the color, the way Fae draws them in that theme. */
function ColorSample({ color, theme }: { color: string; theme: FaeTheme }) {
  return (
    <div
      role="img"
      aria-label={`A link and a button in this color on Fae's ${theme} theme`}
      className={cn(PREVIEW_THEME_CLASSES[theme], 'overflow-hidden rounded-md border border-ods-border')}
    >
      <div
        style={previewAccentStyle(color)}
        className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-xs)] bg-ods-bg p-[var(--spacing-system-sf)] text-h6"
      >
        <span className="text-ods-accent underline">New Chat</span>
        <span className="rounded-md bg-ods-accent px-[var(--spacing-system-sf)] py-[var(--spacing-system-xxs)] text-ods-text-on-accent">
          Send
        </span>
      </div>
    </div>
  );
}
