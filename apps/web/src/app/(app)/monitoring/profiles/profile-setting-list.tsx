import { EMPTY_VALUE } from '@/lib/empty-value';
import type { ProfileSetting } from './profile-settings';

export function ProfileSettingList({ settings }: { settings: readonly ProfileSetting[] }) {
  return (
    <ul className="flex flex-col gap-[var(--spacing-system-xs)] text-h6">
      {settings.map(({ locUri, value }, index) => (
        <li key={`${locUri}-${index}`} className="flex flex-wrap items-baseline gap-x-[var(--spacing-system-xs)]">
          <code className="min-w-0 break-all text-code">{locUri}</code>
          <span className="text-ods-text-secondary">=</span>
          <code className="min-w-0 whitespace-pre-wrap text-code [overflow-wrap:anywhere]">{value || EMPTY_VALUE}</code>
        </li>
      ))}
    </ul>
  );
}
