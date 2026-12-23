import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { DataTable, Tag, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { WebhookRow } from '../../utils/webhook-row';
import { WEBHOOK_STATUS } from '../../utils/webhook-status';

export interface Lines {
  text: string;
  secondary?: string;
}

/** A card row's two lines; two bars on a loading row, whose record holds only an id. */
export function TwoLines({ read }: { read: () => Lines }) {
  if (useLoadingScope()) {
    return (
      <div className="flex min-w-0 flex-col">
        <TextLineSkeleton type="h4" className="w-3/4" />
        <TextLineSkeleton type="h6" className="w-1/2" />
      </div>
    );
  }
  const { text, secondary } = read();
  return (
    <div className="flex min-w-0 flex-col">
      <TruncateText>{text}</TruncateText>
      {secondary && (
        <TruncateText variant="h6" tone="secondary">
          {secondary}
        </TruncateText>
      )}
    </div>
  );
}

/** The same two lines on the grid's one. */
export function OneLine({ read }: { read: () => Lines }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell {...read()} />;
}

export function StatusTag({ state }: { state: WebhookRow['state'] | undefined }) {
  const loading = useLoadingScope();
  const { label, variant } = WEBHOOK_STATUS[state ?? 'active'];
  return <Tag className="self-start" label={label} variant={variant} loading={loading} />;
}
