// The level an edit page sits under (CU-17tkuw6hyv9): the script, by name, with a link back to it.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScriptLevel } from './script-level';

const shown = vi.hoisted(() => ({ levels: undefined as unknown }));
vi.mock('@/app/components/shared/header-levels', () => ({
  HeaderLevels: ({ parents }: { parents: unknown }) => {
    shown.levels = parents;
    return null;
  },
}));

let root: Root;
beforeEach(() => {
  shown.levels = undefined;
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

const levelsOf = (record: Parameters<typeof ScriptLevel>[0]['record']) => {
  act(() => root.render(<ScriptLevel scriptId="s-1" record={record} />));
  return shown.levels;
};

it('names the script being edited and links to it', () => {
  expect(levelsOf({ status: 'ready', values: { name: 'Clean the disk' } })).toEqual([
    { label: 'Clean the disk', href: '/scripts/details?id=s-1' },
  ]);
});

it('is a bar while the script is read, and nothing for a script that is not there', () => {
  expect(levelsOf({ status: 'loading' })).toEqual([{ label: '', href: '/scripts/details?id=s-1', loading: true }]);
  shown.levels = undefined;
  expect(levelsOf({ status: 'missing' })).toBeUndefined();
});
