'use client';

import { Card } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { pluralNoun } from '@/lib/pluralize';
import { profileIncidentSummary, profileTicketSummary } from './profile-contract';
import type { MingoProfileResult } from './profile-mingo-draft';
import { ProfileSettingList } from './profile-setting-list';
import { readProfileSettings } from './profile-settings';

export type ProfileDraft = Extract<MingoProfileResult['value'], { kind: 'mdm-profile-draft' }>;

function draftSettings(payload: string, settings: ProfileDraft['settings'], hydrated: boolean) {
  if (settings) return settings;
  return hydrated ? readProfileSettings(payload) : [];
}

function draftCustomerSummary(draft: ProfileDraft): string {
  if (draft.customerNames?.length) return draft.customerNames.join(', ');
  const count = draft.organizationIds.length;
  return `${count} selected ${pluralNoun(count, 'customer')}`;
}

/** What Mingo drafted, row by row, as the card shows it before the form opens. */
export function ProfileDraftSummary({ draft }: { draft: ProfileDraft }) {
  const hydrated = useHydrated();
  const settings = draftSettings(draft.payload, draft.settings, hydrated);
  const customers = draftCustomerSummary(draft);
  const rows = [
    { label: 'Name', value: draft.name },
    {
      label: settings.length === 1 ? 'Setting' : 'Settings',
      value: settings.length ? <ProfileSettingList settings={settings} /> : 'View in Profile Form',
    },
    { label: 'Customers', value: customers },
    // A draft without a rule takes the incident defaults in the form.
    ...(draft.incidentRule
      ? [
          { label: 'Incident', value: profileIncidentSummary(draft.incidentRule) },
          { label: 'Ticket', value: profileTicketSummary(draft.incidentRule) },
        ]
      : []),
  ];

  return (
    <Card variant="panel" className="p-[var(--spacing-system-s)]">
      <dl className="divide-y divide-ods-border text-h6">
        {rows.map(({ label, value }) => (
          <div
            key={label}
            className="grid gap-x-[var(--spacing-system-m)] py-[var(--spacing-system-xs)] content-sm:grid-cols-[9rem_minmax(0,1fr)]"
          >
            <dt className="text-ods-text-secondary">{label}</dt>
            <dd className="max-h-40 min-w-0 overflow-auto [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
