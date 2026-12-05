'use client';

import { Button, Checkbox, Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useId, useRef, useState } from 'react';
import { SectionLoadError } from '@/app/components/shared';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { pluralNoun } from '@/lib/pluralize';
import { type ProfileIncidentRule, profileRuleSchema } from './profile-contract';
import { ProfileIncidentFields } from './profile-fields';
import { useProfileDefaults, useUpdateProfileDefaults } from './use-profiles';

type ProfileDefaultsDialogProps = { onClose: () => void; existingProfileCount: number | undefined };

export function ProfileDefaultsDialog({ onClose, existingProfileCount }: ProfileDefaultsDialogProps) {
  const defaults = useProfileDefaults();
  const rule = profileRuleSchema.safeParse(defaults.data);
  if (rule.success) {
    return (
      <ProfileDefaultsForm initialRule={rule.data} onClose={onClose} existingProfileCount={existingProfileCount} />
    );
  }

  return (
    <SimpleModal isOpen title="Incident Defaults" onClose={onClose}>
      {defaults.isPending ? (
        <p role="status">Loading incident defaults…</p>
      ) : (
        <SectionLoadError message="Couldn't load incident defaults." onRetry={() => void defaults.refetch()} />
      )}
    </SimpleModal>
  );
}

function ProfileDefaultsForm({
  initialRule,
  onClose,
  existingProfileCount,
}: ProfileDefaultsDialogProps & { initialRule: ProfileIncidentRule }) {
  const [openedRule] = useState(initialRule);
  const [rule, setRule] = useState(initialRule);
  const [applyToExisting, setApplyToExisting] = useState(false);
  const saving = useRef(false);
  const applyId = useId();
  const update = useUpdateProfileDefaults();
  const { toast } = useToast();
  const hasExistingProfiles = existingProfileCount !== 0;
  const applyToExistingProfiles = applyToExisting && hasExistingProfiles;
  const canSave =
    applyToExistingProfiles ||
    rule.createIncident !== openedRule.createIncident ||
    rule.severity !== openedRule.severity ||
    rule.createTicket !== openedRule.createTicket ||
    rule.ticketStatusId !== openedRule.ticketStatusId ||
    rule.ticketAssigneeId !== openedRule.ticketAssigneeId;
  const applyLabel =
    existingProfileCount == null
      ? 'Apply to existing custom profiles'
      : `Apply to ${existingProfileCount} existing custom ${pluralNoun(existingProfileCount, 'profile')}`;

  async function save() {
    if (!canSave || saving.current) return;
    saving.current = true;
    try {
      await update.mutateAsync({ rule, applyToExisting: applyToExistingProfiles });
      toast({ title: 'Incident defaults saved', variant: 'success' });
      onClose();
    } catch (error) {
      toast({
        title: 'Could not save incident defaults',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    } finally {
      saving.current = false;
    }
  }

  return (
    <SimpleModal
      isOpen
      title="Incident Defaults"
      onClose={onClose}
      className="md:max-w-[640px]"
      contentClassName="flex flex-col gap-[var(--spacing-system-m)]"
      footer={
        <>
          <Button variant="outline" type="button" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button
            variant="accent"
            type="button"
            onClick={() => void save()}
            loading={update.isPending}
            disabled={!canSave}
          >
            Save Defaults
          </Button>
        </>
      }
    >
      <p className="text-ods-text-secondary text-h6">
        Choose what happens when a PC refuses a configuration profile. New profiles start with these defaults.
      </p>
      <ProfileIncidentFields rule={rule} onChange={setRule} disabled={update.isPending} />
      <div className="flex items-start gap-[var(--spacing-system-s)]">
        <Checkbox
          id={applyId}
          checked={applyToExistingProfiles}
          onCheckedChange={value => setApplyToExisting(value === true)}
          disabled={update.isPending || !hasExistingProfiles}
        />
        <div>
          <Label variant="large" htmlFor={applyId}>
            {applyLabel}
          </Label>
          <p className="text-ods-text-secondary text-h6">These settings apply when new failures occur.</p>
        </div>
      </div>
    </SimpleModal>
  );
}
