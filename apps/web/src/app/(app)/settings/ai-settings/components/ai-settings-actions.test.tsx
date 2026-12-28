/**
 * The page's Edit and Save (RBAC): every tab saves the tenant's settings, which the backend guards with Settings
 * Manage, so both carry that requirement for the layout to draw.
 */
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ manage: true, asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: access.manage, reason: 'Needs Manage on Settings' };
  },
}));

import { useAiSettingsActions } from './ai-settings-actions';

let container: HTMLDivElement;
let root: Root;
let seen: PageActionButton[] = [];

function Probe({ isEditMode }: { isEditMode: boolean }) {
  const actions = useAiSettingsActions({ isEditMode, onEdit: () => {}, onSave: () => {} });
  useEffect(() => {
    seen = actions;
  });
  return null;
}

beforeEach(() => {
  access.manage = true;
  access.asked = [];
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

const render = (isEditMode: boolean) => act(() => root.render(<Probe isEditMode={isEditMode} />));

describe('useAiSettingsActions', () => {
  it('asks for Settings Manage, and with it Edit carries a met requirement', () => {
    render(false);
    expect(access.asked).toContain('SETTINGS_MANAGE');
    expect(seen.map(action => [action.label, action.requires?.met])).toEqual([['Edit Settings', true]]);
  });

  it('without it: Edit carries the unmet requirement and its reason', () => {
    access.manage = false;
    render(false);
    expect(seen[0]?.requires).toEqual({ met: false, reason: 'Needs Manage on Settings' });
  });

  it('without it, in edit mode: Save carries it too', () => {
    access.manage = false;
    render(true);
    expect(seen.map(action => [action.label, action.requires?.met])).toEqual([['Save Settings', false]]);
  });
});
