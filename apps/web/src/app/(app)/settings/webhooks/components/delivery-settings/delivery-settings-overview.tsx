'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  DELIVERY_SECTIONS,
  type DeliveryField,
  type DeliverySettings,
  formatDeliveryValue,
} from '../../utils/delivery-settings-fields';
import { DeliverySection } from './delivery-section';

/** The settings as they run now: each value, and whether it is the workspace's own. Absent while they are read. */
export function DeliverySettingsOverview({ settings }: { settings?: DeliverySettings }) {
  const loading = useLoadingScope();
  const enabled = settings?.enabled ?? true;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <section className="flex items-center justify-between gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-l)]">
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <h2 className="text-ods-text-primary text-h3">Delivery</h2>
          {settings ? (
            <p className="text-ods-text-secondary text-h6">
              {enabled ? 'Events are sent to your webhooks.' : 'Events wait, and expire on their usual schedule.'}
            </p>
          ) : (
            <TextLineSkeleton type="h6" className="w-56 max-w-full" />
          )}
        </div>
        <Tag label={enabled ? 'ON' : 'OFF'} variant={enabled ? 'success' : 'grey'} loading={loading} />
      </section>
      {DELIVERY_SECTIONS.map(({ title, description, fields }) => (
        <DeliverySection key={title} title={title} description={description}>
          {fields.map(field => (
            <DeliveryValue key={field.name} field={field} settings={settings} />
          ))}
        </DeliverySection>
      ))}
    </div>
  );
}

function DeliveryValue({ field, settings }: { field: DeliveryField; settings: DeliverySettings | undefined }) {
  const own = settings ? settings.overrides[field.name] !== null : false;
  return (
    <div className="flex min-w-0 flex-col">
      {settings ? (
        <p className="text-ods-text-primary text-h4">
          {formatDeliveryValue(field, settings.effective[field.name])}
          {!own && <span className="text-ods-text-secondary"> (default)</span>}
        </p>
      ) : (
        <TextLineSkeleton type="h4" className="w-24" />
      )}
      <p className="text-ods-text-secondary text-h6">
        {field.label}: {field.description.charAt(0).toLowerCase() + field.description.slice(1)}
      </p>
    </div>
  );
}
