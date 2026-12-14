import type { MingoQuickAction } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { type MonitoringTab, routes } from '@/lib/routes';

export const OPEN_PROFILE_COMPOSER = 'openframeQuickAction:windows-mdm-create-profile';
export const CHECK_PROFILE_FILE = 'openframeQuickAction:windows-mdm-check-file';
export const CHECK_PROFILE_FILE_REQUEST =
  'Check the file in this form: is it valid SyncML, does every setting exist in Policy CSP, and which Windows editions apply it?';

const FIRST_REPEATED_ACTION_SUFFIX = 2;

export type ProfileQuickActionPage = 'list' | 'new' | 'edit' | 'detail';

const CHECK_FILE_ACTION: MingoQuickAction = {
  id: 'mdm-check-profile-file',
  label: 'Check this file',
  prompt: CHECK_PROFILE_FILE,
  variant: 'outline',
};
const EXPLAIN_SETTING_ACTION: MingoQuickAction = {
  id: 'mdm-explain-setting',
  label: 'Explain a setting',
  prompt:
    'Ask me which Windows setting (LocURI), then explain what it does, which Windows editions apply it and the risk of changing it.',
  variant: 'outline',
};

const profileQuickActions: Record<ProfileQuickActionPage, readonly MingoQuickAction[]> = {
  list: [
    { id: 'mdm-create-profile', label: 'Create a profile', prompt: OPEN_PROFILE_COMPOSER, variant: 'outline' },
    {
      id: 'mdm-explain-profile-failure',
      label: 'Why did a profile fail?',
      prompt: 'Explain why the selected or named Windows MDM profile failed. Ask which profile if none is specified.',
      variant: 'outline',
    },
    {
      id: 'mdm-find-pending-devices',
      label: 'Which devices are still pending?',
      prompt:
        'List the devices still pending for the selected or named Windows MDM profile. Ask which profile if none is specified.',
      variant: 'outline',
    },
    {
      id: 'mdm-check-disk-encryption',
      label: 'Check disk encryption',
      prompt: 'Which Windows devices in MDM are not encrypted with BitLocker, and why?',
      variant: 'outline',
    },
  ],
  new: [
    { id: 'mdm-write-profile', label: 'Write it with Mingo', prompt: OPEN_PROFILE_COMPOSER, variant: 'outline' },
    CHECK_FILE_ACTION,
    EXPLAIN_SETTING_ACTION,
  ],
  // A saved profile's file is read-only: no new profile is written from here.
  edit: [CHECK_FILE_ACTION, EXPLAIN_SETTING_ACTION],
  detail: [
    {
      id: 'mdm-explain-failure',
      label: 'Why did this profile fail?',
      prompt: 'Why did this profile fail?',
      variant: 'outline',
    },
    { id: 'mdm-explain-profile', label: 'Explain this profile', prompt: 'Explain this profile', variant: 'outline' },
    {
      id: 'mdm-pending-devices',
      label: 'Which devices are still pending?',
      prompt: 'Which devices are still pending for this profile?',
      variant: 'outline',
    },
  ],
};

export function profileQuickActionPage(pathname: string, tab: string | null): ProfileQuickActionPage | undefined {
  const path = pathname.replace(/\/$/, '');
  if (path === routes.monitoring.profileNew) return 'new';
  if (path === routes.monitoring.profileEditPath) return 'edit';
  if (path === routes.monitoring.profileDetails) return 'detail';
  if (path === routes.monitoring.root() && tab === ('profiles' satisfies MonitoringTab)) return 'list';
  return undefined;
}

function labelKey(label: string): string {
  return label.trim().toLowerCase();
}

export function withProfileQuickActions(
  actions: MingoQuickAction[],
  page: ProfileQuickActionPage | undefined,
): MingoQuickAction[] {
  if (!page) return actions;
  const labels = new Set(actions.map(action => labelKey(action.label)));
  const scopedActions = profileQuickActions[page].map(action => {
    if (!labels.has(labelKey(action.label))) return action;
    const qualifier = `${action.label} (Windows MDM)`;
    let label = qualifier;
    for (let suffix = FIRST_REPEATED_ACTION_SUFFIX; labels.has(labelKey(label)); suffix += 1) {
      label = `${qualifier} ${suffix}`;
    }
    return { ...action, label };
  });
  return [...scopedActions, ...actions];
}
