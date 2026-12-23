'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { HEX_PATTERN } from '@flamingo-stack/openframe-frontend-core/utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { hashKey, useQueryClient } from '@tanstack/react-query';
import { type BaseSyntheticEvent, useState } from 'react';
import { type FieldErrors, useForm } from 'react-hook-form';
import { collectFormErrorMessages } from '@/lib/collect-form-error-messages';
import {
  clientViewQueryKeys,
  clientViewQueryOptions,
  useUpdateClientView,
  withClientViewCreateFields,
} from '../../ai-settings/hooks/use-client-view';
import type { ClientView } from '../../ai-settings/types/ai-settings';
import {
  BRAND_ICONS,
  type BrandPreview,
  type Branding,
  FAE_ASSISTANT_NAME,
  OPENFRAME_BRAND_COLOR,
  OPENFRAME_PRODUCT_NAME,
} from '../types/branding';
import {
  type BrandingFormValues,
  brandingFormSchema,
  brandingFormValues,
  cleanProductName,
  isSameColor,
} from '../types/branding-form';
import { useBrandIcons } from './use-brand-icons';
import { brandingQueryOptions, refreshBranding, updateProductName } from './use-branding';

/** One independently saved part of the brand. */
interface BrandPart {
  label: string;
  save: () => Promise<void>;
}

interface FailedPart {
  label: string;
  reason: string;
}

/**
 * Saves the parts one after another: an icon upload reads the whole record and writes it back with no version check, so
 * two saves at once could drop one of them while both answer 200. A part that fails does not stop the rest.
 */
async function saveParts(parts: BrandPart[]): Promise<FailedPart[]> {
  const failed: FailedPart[] = [];
  for (const part of parts) {
    try {
      await part.save();
    } catch (error) {
      failed.push({ label: part.label, reason: error instanceof Error ? error.message : 'The save failed' });
    }
  }
  return failed;
}

/** The API's reasons come without a full stop, and several are read in a row. */
function asSentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * The Branding page's state: the saved brand, the edits on top of it and their save. Each saved part updates the cached
 * record it belongs to, so a part that failed is the only one still different from it, and the next Save sends only that.
 */
export function useBrandingDraft(branding: Branding | null, view: ClientView | null) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { update: updateClientView } = useUpdateClientView(null, { invalidateOnSuccess: false });
  const icons = useBrandIcons(branding);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const savedName = branding?.productName ?? '';
  const savedColor = view?.accentColor ?? OPENFRAME_BRAND_COLOR;
  const form = useForm<BrandingFormValues>({
    resolver: zodResolver(brandingFormSchema),
    defaultValues: brandingFormValues(branding?.productName ?? null, view?.accentColor),
    mode: 'onTouched',
  });
  const [draftName, draftColor] = form.watch(['productName', 'color']);

  const startEditing = () => {
    form.reset(brandingFormValues(branding?.productName ?? null, view?.accentColor));
    setIsEditing(true);
  };

  /** Back to view mode: whatever is still unsaved is dropped. */
  const cancel = () => {
    icons.discard();
    setIsEditing(false);
  };

  const saveColor = async (color: string) => {
    // Read again right before the write: the create fields below go out only when the tenant surely has no AI settings
    // yet. Sent over existing ones they would rename the assistant and change its theme. A failed read stops the save.
    const current = await queryClient.fetchQuery({ ...clientViewQueryOptions(null), staleTime: 0 });
    const isNew = current === null && view === null;
    const saved = await updateClientView(
      withClientViewCreateFields({ accentColor: color, ...(isNew && { assistantName: FAE_ASSISTANT_NAME }) }, isNew),
    );
    // The answer, not a re-read (it may come from a secondary that is behind). Customers without their own settings
    // show this color too, so their entries are read again.
    const ownKey = clientViewQueryKeys.detail(null);
    if (saved) queryClient.setQueryData(ownKey, saved);
    void queryClient.invalidateQueries({
      queryKey: clientViewQueryKeys.all,
      predicate: query => query.queryHash !== hashKey(ownKey),
    });
  };

  const saveName = async (productName: string) => {
    queryClient.setQueryData(brandingQueryOptions.queryKey, await updateProductName(productName));
  };

  const save = async ({ productName, color }: BrandingFormValues) => {
    const iconChanges = icons.changes();
    const savedIcons: typeof iconChanges = [];
    const parts: BrandPart[] = [
      ...(productName === savedName ? [] : [{ label: 'Product Name', save: () => saveName(productName) }]),
      ...(isSameColor(color, savedColor) ? [] : [{ label: 'Brand Color', save: () => saveColor(color) }]),
      ...iconChanges.map(change => ({
        label: BRAND_ICONS[change.key].label,
        save: async () => {
          await change.save();
          savedIcons.push(change);
        },
      })),
    ];

    setIsSaving(true);
    const failed = await saveParts(parts);
    setIsSaving(false);

    if (savedIcons.length > 0) {
      void refreshBranding(queryClient, next => savedIcons.every(change => change.isIn(next)));
    }
    if (failed.length === 0) {
      toast({
        title: 'Branding saved',
        description: 'Devices show it the next time the Fae window opens, or within an hour.',
        variant: 'success',
      });
      cancel();
      return;
    }
    const reasons = failed.map(part => `${part.label}: ${asSentence(part.reason)}`).join(' ');
    toast({
      title: failed.length === parts.length ? 'Branding was not saved' : 'Part of the branding was not saved',
      description: failed.length === parts.length ? reasons : `${reasons} Everything else is saved.`,
      variant: 'destructive',
    });
  };

  // The name's reason is under its field, which may be off screen next to the Save button.
  const onInvalid = (errors: FieldErrors<BrandingFormValues>) =>
    toast({
      title: 'Cannot save yet',
      description: collectFormErrorMessages(errors).join(', '),
      variant: 'destructive',
    });

  const cleanName = cleanProductName(draftName);
  const hasChanges = cleanName !== savedName || !isSameColor(draftColor, savedColor) || icons.hasEdits;
  const isBusy = isSaving || icons.isChecking;
  const canSave = hasChanges && !isBusy;

  // Enter in the name field submits the form too, past the disabled Save button.
  const submit = (event?: BaseSyntheticEvent) => {
    event?.preventDefault();
    return canSave ? form.handleSubmit(save, onInvalid)(event) : undefined;
  };

  const savedPreview: BrandPreview = {
    productName: savedName || OPENFRAME_PRODUCT_NAME,
    color: savedColor,
    icons: icons.savedUrls,
  };
  const draftPreview: BrandPreview = {
    productName: cleanName || OPENFRAME_PRODUCT_NAME,
    color: HEX_PATTERN.test(draftColor) ? draftColor : savedColor,
    icons: {
      appIcon: icons.fields.appIcon.url,
      trayIconWindows: icons.fields.trayIconWindows.url,
      menuBarIconMacos: icons.fields.menuBarIconMacos.url,
    },
  };

  return {
    form,
    icons,
    isEditing,
    isSaving,
    canSave,
    /** Save is off for this reason alone: not while a save runs, nor while a picked icon is being checked. */
    hasNothingToSave: !hasChanges && !isBusy,
    /** Nothing differs from OpenFrame: every device looks the way it does today. */
    isOpenFrame:
      !savedName && isSameColor(savedColor, OPENFRAME_BRAND_COLOR) && !Object.values(icons.savedUrls).some(Boolean),
    preview: isEditing ? draftPreview : savedPreview,
    startEditing,
    cancel,
    submit,
  };
}

export type BrandingDraft = ReturnType<typeof useBrandingDraft>;
