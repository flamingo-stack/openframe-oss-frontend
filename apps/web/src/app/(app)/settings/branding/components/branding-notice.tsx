import { InfoCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { StackedRowsPanel } from '@flamingo-stack/openframe-frontend-core/components/ui';

export function BrandingNotice({ title, text }: { title: string; text: string }) {
  return (
    <StackedRowsPanel
      rows={[
        {
          id: 'notice',
          className: 'p-[var(--spacing-system-s)]',
          columns: [
            {
              key: 'notice',
              leadingIcon: <InfoCircleIcon className="size-6 text-ods-text-secondary" />,
              value: title,
              label: text,
              wrap: true,
            },
          ],
        },
      ]}
    />
  );
}
