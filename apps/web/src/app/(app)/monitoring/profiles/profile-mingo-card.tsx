'use client';

import { LayersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Card } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { ProfileDraftSummary } from './profile-draft-summary';
import { type MingoProfileResult, useProfilePrefillStore } from './profile-mingo-draft';

export function MingoProfileCard({
  result,
  onRequestSave,
}: {
  result: MingoProfileResult;
  onRequestSave?: () => Promise<boolean | void>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const setDraft = useProfilePrefillStore(state => state.setDraft);
  const [openedToolId, setOpenedToolId] = useState<string>();
  const [requestingSave, setRequestingSave] = useState(false);
  // Edit in Form opens the new profile page, which needs Manage on Devices (RBAC). Save Profile only asks Mingo in the
  // chat, which goes through an approval: no gate.
  const requires = usePermissionRequirement('DEVICES_MANAGE');

  async function requestSave() {
    setRequestingSave(true);
    try {
      await onRequestSave?.();
    } catch (error) {
      toast({
        title: 'Could not request profile approval',
        description: getRelayErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setRequestingSave(false);
    }
  }

  if (result.toolCallId === openedToolId) return null;
  const { value } = result;

  if (value.kind === 'mdm-profile-saved') {
    return (
      <Card
        variant="panel"
        className="mb-[var(--spacing-system-s)] flex flex-wrap items-center gap-[var(--spacing-system-s)] p-[var(--spacing-system-s)]"
      >
        <LayersIcon size={24} className="text-ods-text-secondary" />
        <div className="min-w-0 flex-1">
          <p className="text-ods-text-secondary text-h6">Configuration Profile Saved</p>
          <p className="break-words text-h4">{value.name}</p>
        </div>
        <Button variant="outline" href={routes.monitoring.profile(value.profileId)}>
          Open Profile
        </Button>
      </Card>
    );
  }

  return (
    <section
      aria-label="Configuration profile draft"
      className="mb-[var(--spacing-system-s)] flex max-w-xl flex-col gap-[var(--spacing-system-s)]"
    >
      <ProfileDraftSummary draft={value} />
      <div className="flex flex-wrap gap-[var(--spacing-system-s)]">
        <Button
          type="button"
          variant="accent"
          loading={requestingSave}
          disabled={!onRequestSave}
          onClick={() => void requestSave()}
        >
          Save Profile
        </Button>
        <RequirementTooltip requires={requires}>
          <Button
            type="button"
            variant="outline"
            disabled={isUnmet(requires)}
            onClick={() => {
              setDraft({ toolCallId: result.toolCallId, values: value });
              setOpenedToolId(result.toolCallId);
              router.push(routes.monitoring.profileNew);
            }}
          >
            Edit in Form
          </Button>
        </RequirementTooltip>
      </div>
    </section>
  );
}
