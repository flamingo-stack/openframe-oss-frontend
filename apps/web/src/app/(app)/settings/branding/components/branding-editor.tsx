'use client';
'use no memo';

import { Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect, useRef } from 'react';
import { Controller } from 'react-hook-form';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import type { ClientView } from '../../ai-settings/types/ai-settings';
import type { BrandingDraft } from '../hooks/use-branding-draft';
import { BRANDING_FORM_ID, cleanProductName, PRODUCT_NAME_MAX } from '../types/branding-form';
import { BrandColorField } from './brand-color-field';
import { BrandIconField } from './brand-icon-field';
import { BrandingNotice } from './branding-notice';
import { FieldNotes } from './field-notes';
import { BrandingPreviews } from './previews/branding-previews';
import { MenuBarSamples } from './previews/menu-bar-samples';

const PRODUCT_NAME_NOTES_ID = 'branding-product-name-notes';

interface BrandingEditorProps {
  draft: BrandingDraft;
  view: ClientView | null;
}

export function BrandingEditor({ draft, view }: BrandingEditorProps) {
  const { form, icons } = draft;
  const iconProps = { onPick: icons.pick, onClear: icons.clear };
  const menuBar = icons.fields.menuBarIconMacos;
  // The color is Fae's default Accent Color, a default the backend saves only for a person with every customer.
  const manageColor = useEveryCustomerRequirement('SETTINGS_MANAGE');

  // `inert` drops the focus. Enter in a field saves with the focus in the form, and a save that fails gives it back.
  const submittedFrom = useRef<Element | null>(null);
  useEffect(() => {
    if (draft.isSaving) return;
    if (submittedFrom.current instanceof HTMLElement) submittedFrom.current.focus();
    submittedFrom.current = null;
  }, [draft.isSaving]);

  return (
    <form
      id={BRANDING_FORM_ID}
      onSubmit={event => {
        submittedFrom.current = document.activeElement;
        return draft.submit(event);
      }}
      // What is being sent must not change under the save.
      inert={draft.isSaving}
      aria-busy={draft.isSaving}
      className="flex flex-col gap-[var(--spacing-system-l)]"
    >
      <BrandingNotice
        title="Branding for all customers"
        text="Every customer's desktop app shows these. A customer with its own AI settings keeps its own color."
      />

      <div className="flex flex-col gap-[var(--spacing-system-l)] content-md:flex-row content-md:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-l)]">
          <Controller
            name="productName"
            control={form.control}
            render={({ field, fieldState }) => (
              <div className="flex flex-col gap-[var(--spacing-system-xs)]">
                <Input
                  {...field}
                  label="Product Name"
                  aria-label="Product Name"
                  labelVariant="large"
                  placeholder="OpenFrame"
                  invalid={fieldState.invalid}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={PRODUCT_NAME_NOTES_ID}
                  endAdornment={`${cleanProductName(field.value).length}/${PRODUCT_NAME_MAX}`}
                />
                <FieldNotes
                  id={PRODUCT_NAME_NOTES_ID}
                  error={fieldState.error?.message}
                  hint={
                    'The tray and menu bar tooltip, the window title, the Start menu and Windows notifications. Leave it empty for OpenFrame. Windows leaves \\ / : * ? " < > | out of the Start menu name.'
                  }
                />
              </div>
            )}
          />
          <Controller
            name="color"
            control={form.control}
            render={({ field }) => (
              <RequirementTooltip requires={manageColor} className="block">
                <fieldset disabled={isUnmet(manageColor)} className="contents">
                  <BrandColorField value={field.value} onChange={field.onChange} />
                </fieldset>
              </RequirementTooltip>
            )}
          />
        </div>
        <div className="w-full shrink-0 content-md:w-[274px]">
          <BrandIconField iconKey="appIcon" field={icons.fields.appIcon} {...iconProps} />
        </div>
      </div>

      <section className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border p-[var(--spacing-system-l)]">
        <h2 className="text-ods-text-primary text-h3">Tray and Menu Bar</h2>
        <div className="grid gap-[var(--spacing-system-l)] content-md:grid-cols-2">
          <BrandIconField iconKey="trayIconWindows" field={icons.fields.trayIconWindows} {...iconProps} />
          <BrandIconField iconKey="menuBarIconMacos" field={menuBar} {...iconProps}>
            <MenuBarSamples url={menuBar.refused?.url ?? menuBar.url} refused={menuBar.refused?.url !== undefined} />
          </BrandIconField>
        </div>
      </section>

      <BrandingPreviews brand={draft.preview} view={view} />
    </form>
  );
}
