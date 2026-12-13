import type { MingoQuickAction } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { type MonitoringTab, routes } from '@/lib/routes';

export const OPEN_PROFILE_COMPOSER = 'openframeQuickAction:windows-mdm-create-profile';
export const CHECK_PROFILE_FILE = 'openframeQuickAction:windows-mdm-check-file';
export const CHECK_PROFILE_FILE_REQUEST =
  'Check the file in this form: is it valid SyncML, does every setting exist in Policy CSP, and which Windows editions apply it?';

const FIRST_REPEATED_ACTION_SUFFIX = 2;

/**
 * The profile pages whose composer offers a button that calls the app: opening the profile composer, and checking the
 * file in the form, which only this page can read. What only sends a message is a playbook, placed on the hub by the
 * page's path.
 */
export type ProfileQuickActionPage = 'list' | 'new' | 'edit';

const CHECK_FILE_ACTION: MingoQuickAction = {
  id: 'mdm-check-profile-file',
  label: 'Check this file',
  prompt: CHECK_PROFILE_FILE,
  variant: 'outline',
};

const profileQuickActions: Record<ProfileQuickActionPage, readonly MingoQuickAction[]> = {
  list: [{ id: 'mdm-create-profile', label: 'Create a profile', prompt: OPEN_PROFILE_COMPOSER, variant: 'outline' }],
  new: [
    { id: 'mdm-write-profile', label: 'Write it with Mingo', prompt: OPEN_PROFILE_COMPOSER, variant: 'outline' },
    CHECK_FILE_ACTION,
  ],
  edit: [CHECK_FILE_ACTION],
};

export function profileQuickActionPage(pathname: string, tab: string | null): ProfileQuickActionPage | undefined {
  const path = pathname.replace(/\/$/, '');
  if (path === routes.monitoring.profileNew) return 'new';
  if (path === routes.monitoring.profileEditPath) return 'edit';
  if (path === routes.monitoring.root() && tab === ('profiles' satisfies MonitoringTab)) return 'list';
  return undefined;
}

function labelKey(label: string): string {
  return label.trim().toLowerCase();
}

/** The page's own buttons, told apart by name from the actions the organization wrote (`own`). */
export function profilePageQuickActions(
  page: ProfileQuickActionPage | undefined,
  own: readonly MingoQuickAction[] = [],
): readonly MingoQuickAction[] | undefined {
  if (!page) return undefined;
  const labels = new Set(own.map(action => labelKey(action.label)));
  return profileQuickActions[page].map(action => {
    if (!labels.has(labelKey(action.label))) return action;
    const qualifier = `${action.label} (Windows MDM)`;
    let label = qualifier;
    for (let suffix = FIRST_REPEATED_ACTION_SUFFIX; labels.has(labelKey(label)); suffix += 1) {
      label = `${qualifier} ${suffix}`;
    }
    return { ...action, label };
  });
}
