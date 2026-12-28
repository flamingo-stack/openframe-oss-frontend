'use client';

import { ImageUploader } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useId } from 'react';
import type { BrandIconField as IconFieldState } from '../hooks/use-brand-icons';
import { BRAND_ICONS, type BrandIconKey } from '../types/branding';
import { FieldNotes } from './field-notes';

interface BrandIconFieldProps {
  iconKey: BrandIconKey;
  field: IconFieldState;
  onPick: (key: BrandIconKey, file: File) => void;
  onClear: (key: BrandIconKey) => void;
  /** Drawn between the field and its rules (the menu bar samples). */
  children?: ReactNode;
}

/**
 * One icon: pick, replace or clear it, its rules always below. The uploader takes any picture and has no size limit of
 * its own, so every file reaches `checkBrandIcon`, which names the exact reason a file is refused for.
 */
export function BrandIconField({ iconKey, field, onPick, onClear, children }: BrandIconFieldProps) {
  const { label, rules } = BRAND_ICONS[iconKey];
  const notesId = useId();
  return (
    // The uploader's buttons are named "Replace image" and "Remove image" in all three fields: the group says whose.
    // The uploader takes no aria props, so the group carries the rules and the refusal as its description.
    <div
      role="group"
      aria-label={label}
      aria-describedby={notesId}
      className="flex min-w-0 flex-col gap-[var(--spacing-system-xs)]"
    >
      <ImageUploader
        fieldLabel={label}
        labelVariant="large"
        label="Upload PNG"
        hint={null}
        accept="image/*"
        maxSize={Number.POSITIVE_INFINITY}
        objectFit="contain"
        alt={label}
        dropzoneClassName="h-[148px]"
        value={field.url}
        loading={field.checking}
        onChange={file => onPick(iconKey, file)}
        onRemove={() => onClear(iconKey)}
      />
      {children}
      <FieldNotes id={notesId} hint={rules} error={field.refused?.reason} warnings={field.warnings} />
    </div>
  );
}
