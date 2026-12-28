'use client';
'use no memo';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { CheckboxBlock, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import { type Control, Controller } from 'react-hook-form';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { webhookEventTypesFieldQuery as EventTypesQueryType } from '@/__generated__/webhookEventTypesFieldQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { type EventTypeOption, groupEventTypes } from '../../utils/webhook-event-types';
import type { WebhookFormData } from '../../utils/webhook-form';

const eventTypesQuery = graphql`
  query webhookEventTypesFieldQuery {
    webhookEventTypes {
      name
      description
    }
  }
`;

interface WebhookEventTypesFieldProps {
  control: Control<WebhookFormData>;
  disabled: boolean;
}

/** Choose events: the catalogue's types under their groups. */
export function WebhookEventTypesField({ control, disabled }: WebhookEventTypesFieldProps) {
  return (
    <Controller
      name="eventTypes"
      control={control}
      render={({ field, fieldState: { error } }) => (
        <div className="flex flex-col gap-[var(--spacing-system-xs)]" data-invalid={error ? true : undefined}>
          <ContentErrorBoundary message="Couldn't load the event types.">
            <EventTypesLoading chosen={field.value} onChange={field.onChange} disabled={disabled} />
          </ContentErrorBoundary>
          {error && (
            <p role="alert" className="text-ods-error text-h6">
              {error.message}
            </p>
          )}
        </div>
      )}
    />
  );
}

interface EventTypesProps {
  chosen: readonly string[];
  onChange: (eventTypes: string[]) => void;
  disabled: boolean;
}

function EventTypesLoading(props: EventTypesProps) {
  return (
    <LoadingSuspense label="Loading event types">
      <EventTypesReader {...props} />
    </LoadingSuspense>
  );
}

function EventTypesReader(props: EventTypesProps) {
  if (useLoadingScope()) return <CheckboxBlock label={null} disabled />;
  return <EventTypesLive {...props} />;
}

function EventTypesLive(props: EventTypesProps) {
  const retryKey = useRetryKey();
  const { webhookEventTypes } = useLazyLoadQuery<EventTypesQueryType>(
    eventTypesQuery,
    {},
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  return <EventTypeGroups catalogue={webhookEventTypes} {...props} />;
}

function EventTypeGroups({
  catalogue,
  chosen,
  onChange,
  disabled,
}: EventTypesProps & { catalogue: readonly EventTypeOption[] }) {
  const id = useId();
  const toggle = (name: string, checked: boolean) =>
    onChange(checked ? [...chosen, name] : chosen.filter(other => other !== name));
  return (
    <div className="flex flex-col gap-[var(--spacing-system-mf)]">
      {groupEventTypes(catalogue, chosen).map(group => (
        <fieldset key={group.label} className="flex flex-col gap-[var(--spacing-system-xs)]">
          <legend className="mb-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">{group.label}</legend>
          {group.options.map(({ name, description }) => (
            <CheckboxBlock
              key={name}
              id={`${id}-${name}`}
              label={name}
              description={description}
              checked={chosen.includes(name)}
              onCheckedChange={checked => toggle(name, checked)}
              disabled={disabled}
            />
          ))}
        </fieldset>
      ))}
    </div>
  );
}
