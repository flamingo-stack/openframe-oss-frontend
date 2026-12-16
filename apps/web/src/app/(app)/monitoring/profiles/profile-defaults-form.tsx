'use client';
'use no memo';

import { Button, CheckboxWithDescription, DialogFooter } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { MdmProfileSeverity } from '@/generated/schema-enums';
import { pluralNoun } from '@/lib/pluralize';
import { type ProfileIncidentRule, profileRuleSchema } from './profile-contract';
import { ProfileIncidentFields } from './profile-incident-fields';

const defaultsSchema = z.object({
  rule: profileRuleSchema,
  applyToExisting: z.boolean(),
});

export type DefaultsFormValues = z.infer<typeof defaultsSchema>;

export type DefaultsFormActions = {
  onClose: () => void;
  onSave: (values: DefaultsFormValues) => Promise<void>;
  saving: boolean;
};

const LOADING_RULE: ProfileIncidentRule = {
  createIncident: false,
  severity: MdmProfileSeverity.MEDIUM,
  createTicket: false,
  ticketStatusId: null,
  ticketAssigneeId: null,
};

export function ProfileDefaultsForm({
  record,
  saving,
  onClose,
  onSave,
}: DefaultsFormActions & { record: { rule: ProfileIncidentRule; existingCount: number } | null }) {
  const form = useForm<DefaultsFormValues>({
    resolver: zodResolver(defaultsSchema),
    defaultValues: { rule: record?.rule ?? LOADING_RULE, applyToExisting: false },
  });
  const applyId = useId();
  const blocked = !record || saving;
  const existingCount = record?.existingCount;
  const canApply = existingCount !== undefined && existingCount > 0;
  const applyTitle =
    existingCount === undefined
      ? 'Apply to existing custom profiles'
      : `Apply to ${existingCount} existing custom ${pluralNoun(existingCount, 'profile')}`;

  return (
    <form
      className="flex flex-col gap-[var(--spacing-system-m)]"
      onSubmit={
        blocked
          ? event => event.preventDefault()
          : form.handleSubmit(values => onSave({ ...values, applyToExisting: canApply && values.applyToExisting }))
      }
    >
      <fieldset disabled={blocked} className="flex flex-col gap-[var(--spacing-system-m)]">
        <Controller
          name="rule"
          control={form.control}
          render={({ field }) => <ProfileIncidentFields rule={field.value} onChange={field.onChange} />}
        />
        <Controller
          name="applyToExisting"
          control={form.control}
          render={({ field }) => (
            <CheckboxWithDescription
              id={applyId}
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={!canApply || saving}
              title={applyTitle}
              description="Open incidents keep their severity and ticket."
            />
          )}
        />
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="accent" disabled={!form.formState.isDirty || blocked} loading={saving}>
          Save Defaults
        </Button>
      </DialogFooter>
    </form>
  );
}
