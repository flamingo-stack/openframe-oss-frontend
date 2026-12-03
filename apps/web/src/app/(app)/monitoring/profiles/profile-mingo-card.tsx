'use client';

import { LayersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Card } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { pluralNoun } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { profileFailureSummary } from './profile-contract';
import { type MingoProfileResult, useProfilePrefillStore } from './profile-mingo-draft';
import { ProfileSettingList } from './profile-setting-list';
import { readProfileSettings } from './profile-settings';

type ProfileDraft = Extract<MingoProfileResult['value'], { kind: 'mdm-profile-draft' }>;

function draftSettings(payload: string, settings: ProfileDraft['settings'], hydrated: boolean) {
  if (settings) return settings;
  return hydrated ? readProfileSettings(payload) : [];
}

function draftCustomerSummary(draft: ProfileDraft): string {
  if (draft.customerNames?.length) return draft.customerNames.join(', ');
  const count = draft.organizationIds.length;
  return `${count} selected ${pluralNoun(count, 'customer')}`;
}

function DraftSummary({ draft }: { draft: ProfileDraft }) {
  const hydrated = useHydrated();
  const settings = useMemo(
    () => draftSettings(draft.payload, draft.settings, hydrated),
    [draft.payload, draft.settings, hydrated],
  );
  const customers = draftCustomerSummary(draft);
  const rows = [
    { label: 'Name', value: draft.name },
    {
      label: settings.length === 1 ? 'Setting' : 'Settings',
      value: settings.length ? <ProfileSettingList settings={settings} /> : 'View in Profile Form',
    },
    ...(draft.supportedWindowsEditions?.length
      ? [{ label: 'Windows editions', value: draft.supportedWindowsEditions.join(', ') }]
      : []),
    { label: 'Customers', value: customers },
    { label: 'When a PC refuses it', value: profileFailureSummary(draft.incidentRule) },
    { label: 'Affected PCs', value: `${draft.affectedDeviceCount} in MDM` },
  ];

  return (
    <Card variant="panel" className="p-[var(--spacing-system-s)]">
      <dl className="divide-y divide-ods-border text-h6">
        {rows.map(({ label, value }) => (
          <div
            key={label}
            className="grid gap-x-[var(--spacing-system-m)] py-[var(--spacing-system-xs)] sm:grid-cols-[9rem_minmax(0,1fr)]"
          >
            <dt className="text-ods-text-secondary">{label}</dt>
            <dd className="max-h-40 min-w-0 overflow-auto [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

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

  async function requestSave() {
    setRequestingSave(true);
    try {
      await onRequestSave?.();
    } catch (error) {
      toast({
        title: 'Could not request profile approval',
        description: error instanceof Error ? error.message : undefined,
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
      <DraftSummary draft={value} />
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
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDraft({ toolCallId: result.toolCallId, values: value });
            setOpenedToolId(result.toolCallId);
            router.push(routes.monitoring.profileNew);
          }}
        >
          Edit in the Form
        </Button>
      </div>
    </section>
  );
}
