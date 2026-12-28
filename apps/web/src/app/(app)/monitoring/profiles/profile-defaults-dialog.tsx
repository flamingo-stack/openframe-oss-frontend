'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ActionRequirement,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRef, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileDefaultsDialogQuery as ProfileDefaultsDialogQuery } from '@/__generated__/profileDefaultsDialogQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { profileRuleSchema } from './profile-contract';
import { type DefaultsFormActions, type DefaultsFormValues, ProfileDefaultsForm } from './profile-defaults-form';
import { toProfileRule } from './profile-record';
import { useUpdateProfileDefaults } from './use-profile-mutations';

const profileDefaultsDialogQuery = graphql`
  query profileDefaultsDialogQuery {
    mdmProfileIncidentDefaults {
      ...profileRecord_rule
    }
    mdmProfilesConnection(platform: WINDOWS, first: 1) {
      filteredCount
    }
  }
`;

/**
 * Incident Defaults, which every customer's profiles start with. `requires` (RBAC) is Manage on Devices and every
 * customer: unmet, the button is drawn disabled with the reason.
 */
export function ProfileDefaultsDialog({ requires }: { requires: ActionRequirement }) {
  const [open, setOpen] = useState(false);
  const update = useUpdateProfileDefaults();
  const { toast } = useToast();
  const saving = useRef(false);

  function changeOpen(nextOpen: boolean) {
    if (!saving.current) setOpen(nextOpen);
  }

  async function save({ rule, applyToExisting }: DefaultsFormValues) {
    if (saving.current) return;
    saving.current = true;
    try {
      await update.commit(rule, applyToExisting);
      toast({ title: 'Incident defaults saved', variant: 'success' });
      setOpen(false);
    } catch (error) {
      toast({
        title: 'Could not save incident defaults',
        description: getRelayErrorMessage(error, 'Try saving the incident defaults again.'),
        variant: 'destructive',
      });
    } finally {
      saving.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <RequirementTooltip requires={requires} className="shrink-0">
        <DialogTrigger asChild>
          <Button type="button" variant="outline" className="shrink-0" disabled={isUnmet(requires)}>
            Incident Defaults
          </Button>
        </DialogTrigger>
      </RequirementTooltip>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Incident Defaults</DialogTitle>
          <DialogDescription>New configuration profiles start with these settings.</DialogDescription>
        </DialogHeader>
        <ContentErrorBoundary message="Couldn't load incident defaults.">
          <ProfileDefaultsLoading onClose={() => changeOpen(false)} onSave={save} saving={update.isPending} />
        </ContentErrorBoundary>
      </DialogContent>
    </Dialog>
  );
}

function ProfileDefaultsLoading(actions: DefaultsFormActions) {
  return (
    <LoadingSuspense live label="Loading incident defaults">
      <ProfileDefaultsReader {...actions} />
    </LoadingSuspense>
  );
}

function ProfileDefaultsReader(actions: DefaultsFormActions) {
  if (useLoadingScope()) return <ProfileDefaultsForm {...actions} record={null} />;
  return <ProfileDefaultsQueryReader {...actions} />;
}

function ProfileDefaultsQueryReader(actions: DefaultsFormActions) {
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('mdmProfiles');
  const { mdmProfileIncidentDefaults, mdmProfilesConnection } = useLazyLoadQuery<ProfileDefaultsDialogQuery>(
    profileDefaultsDialogQuery,
    {},
    { fetchPolicy: 'network-only', fetchKey: `${retryKey}:${changed}` },
  );
  const rule = profileRuleSchema.safeParse(toProfileRule(mdmProfileIncidentDefaults));
  if (!rule.success) throw new Error('Unknown incident defaults');
  return (
    <ProfileDefaultsForm
      {...actions}
      record={{ rule: rule.data, existingCount: mdmProfilesConnection.filteredCount }}
    />
  );
}
