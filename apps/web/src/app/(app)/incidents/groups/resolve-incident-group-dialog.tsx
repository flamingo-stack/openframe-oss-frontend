'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Button,
  CheckboxBlock,
  RadioGroupBlock,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { formatDateTime } from '@/lib/format-date';
import { pluralize } from '@/lib/pluralize';
import { rawIdOf } from '@/lib/relay-id';
import type { IncidentGroupMember } from './insight-group-member-fields';
import type { IncidentGroupTarget } from './use-incident-group-actions';
import { useOpenIncidentMembers } from './use-open-incident-members';

export interface ResolveIncidentGroupTarget extends IncidentGroupTarget {
  /** The raw id: the dialog lists the incident's open findings by it. */
  insightGroupId: string;
  /** Opaque `Insight.id`s to start with "Some findings" chosen and these ticked (a device row's Resolve). */
  insightIds?: readonly string[];
}

interface ResolveIncidentGroupDialogProps {
  target: ResolveIncidentGroupTarget | null;
  onClose: () => void;
  /** No `insightIds`: every open finding, then the incident. */
  onResolve: (target: ResolveIncidentGroupTarget, insightIds?: readonly string[]) => void;
  isPending: boolean;
}

type Scope = 'all' | 'some';

/**
 * "Resolve Incident": every open finding at once, or only some of them, the incident resolving once none is left open.
 * The caller keys it on the target, so the choice starts fresh for each incident.
 */
export function ResolveIncidentGroupDialog({ target, onClose, onResolve, isPending }: ResolveIncidentGroupDialogProps) {
  const [scope, setScope] = useState<Scope>(target?.insightIds?.length ? 'some' : 'all');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(target?.insightIds ?? []));
  const canConfirm = scope === 'all' || chosen.size > 0;

  return (
    <SimpleModal
      isOpen={target !== null}
      onClose={onClose}
      title="Resolve Incident"
      className="text-left md:max-w-[600px]"
      footer={
        <Button
          type="button"
          variant="accent"
          disabled={!canConfirm}
          loading={isPending}
          onClick={() => target && onResolve(target, scope === 'all' ? undefined : [...chosen])}
          className="flex-1"
        >
          {scope === 'all' ? 'Resolve' : `Resolve ${pluralize(chosen.size, 'finding')}`}
        </Button>
      }
    >
      {target && (
        <ContentErrorBoundary title="Findings" message="Couldn't load the incident's findings." resetKey={target.id}>
          <ResolveScope
            target={target}
            scope={scope}
            onScopeChange={setScope}
            chosen={chosen}
            onChosenChange={setChosen}
          />
        </ContentErrorBoundary>
      )}
    </SimpleModal>
  );
}

interface ResolveScopeProps {
  target: ResolveIncidentGroupTarget;
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  chosen: ReadonlySet<string>;
  onChosenChange: (chosen: ReadonlySet<string>) => void;
}

function ResolveScope(props: ResolveScopeProps) {
  return (
    <LoadingSuspense label="Loading the incident's findings">
      <ResolveScopeReader {...props} />
    </LoadingSuspense>
  );
}

function ResolveScopeReader(props: ResolveScopeProps) {
  // The choice is drawn inert while the devices are read: the radio block draws its own dots as skeletons.
  if (useLoadingScope()) return <ResolveScopeView {...props} members={null} truncated={false} />;
  return <ResolveScopeQuery {...props} />;
}

function ResolveScopeQuery(props: ResolveScopeProps) {
  const { members, truncated } = useOpenIncidentMembers(props.target.insightGroupId);
  return <ResolveScopeView {...props} members={members} truncated={truncated} />;
}

function ResolveScopeView({
  scope,
  onScopeChange,
  chosen,
  onChosenChange,
  members,
  truncated,
}: ResolveScopeProps & { members: IncidentGroupMember[] | null; truncated: boolean }) {
  let count = '';
  if (members) count = truncated ? ` (${members.length}+)` : ` (${members.length})`;
  const offPage = [...chosen].filter(id => !members?.some(member => member.id === id));
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(chosen);
    if (checked) next.add(id);
    else next.delete(id);
    onChosenChange(next);
  };

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      <p className="text-ods-text-secondary text-h4">
        A device can have multiple findings. The incident resolves when no open findings remain, and any open ticket
        linked to it is closed.
      </p>
      <RadioGroupBlock
        variant="grouped"
        value={scope}
        onValueChange={value => onScopeChange(value === 'some' ? 'some' : 'all')}
        options={[
          { value: 'all', label: `All open findings${count}` },
          { value: 'some', label: 'Some findings', description: 'Choose the findings you verified.' },
        ]}
      />
      {scope === 'some' && members && (
        <div className="flex max-h-[320px] flex-col gap-[var(--spacing-system-xs)] overflow-y-auto">
          {offPage.map(id => (
            <CheckboxBlock
              key={id}
              id={`resolve-${rawIdOf(id)}`}
              label="Selected finding outside this page"
              description={rawIdOf(id)}
              checked
              onCheckedChange={checked => toggle(id, checked === true)}
            />
          ))}
          {members.map(member => (
            <CheckboxBlock
              key={member.id}
              id={`resolve-${member.insightId}`}
              label={member.deviceName}
              description={`${member.joinedAt ? formatDateTime(member.joinedAt) : ''} · ${member.insightId}${member.state === 'CLEARED' ? ' · Cleared' : ''}`}
              checked={chosen.has(member.id)}
              onCheckedChange={checked => toggle(member.id, checked === true)}
            />
          ))}
          {truncated && (
            <p className="text-ods-text-secondary text-h6">
              Showing the first {members.length} open findings. Resolve them, then the next ones are listed.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
