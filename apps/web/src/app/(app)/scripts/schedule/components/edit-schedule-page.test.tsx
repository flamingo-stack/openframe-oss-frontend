// The schedule form before the flags answer (CU-17tkuw6g5tv): on SaaS, where the Timezone picker's flag is on in every
// environment, the picker has its place from the first frame and Save waits for the answer; on a self-hosted tenant the
// fields get the unanswered gate and lock the timing row, as before.

import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EditSchedulePage } from './edit-schedule-page';

interface Env {
  saas: boolean;
  gate: 'loading' | 'on' | 'off';
  timeReferenceGate?: unknown;
  save?: { disabled?: boolean };
  /** The schedule being edited, by the name the form was filled with; none on the create page. */
  editing?: string;
  levels?: unknown;
}
const env = vi.hoisted((): Env => ({ saas: true, gate: 'loading' }));

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  NotFoundError: () => null,
  PageLayout: ({ children, actions }: { children?: ReactNode; actions: { label: string; disabled?: boolean }[] }) => {
    env.save = actions.find(action => action.label === 'Save & Continue');
    return <>{children}</>;
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({
  LoadingSuspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  ScheduleFormFields: ({ timeReferenceGate }: { timeReferenceGate: unknown }) => {
    env.timeReferenceGate = timeReferenceGate;
    return null;
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({ useLoadingScope: () => false }));
vi.mock('react-hook-form', () => ({ FormProvider: ({ children }: { children?: ReactNode }) => <>{children}</> }));
const { RECORD, NO_RECORD } = vi.hoisted(() => ({
  RECORD: { scriptSchedule: {} },
  NO_RECORD: { scriptSchedule: null },
}));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  // One object per record, as the store answers.
  useLazyLoadQuery: () => (env.editing ? RECORD : NO_RECORD),
}));
vi.mock('@/app/components/shared/header-levels', () => ({
  HeaderLevels: ({ parents }: { parents: unknown }) => {
    env.levels = parents;
    return null;
  },
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => env.gate }));
vi.mock('@/app/hooks/use-seed-form', () => ({ useSeedForm: () => {} }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => env.saas,
}));
vi.mock('../../shared/utils/script-utils', () => ({ AVAILABLE_PLATFORMS: [], DISABLED_PLATFORMS: [] }));
vi.mock('../hooks/use-edit-schedule-form', () => ({
  useEditScheduleForm: () => ({
    methods: {},
    showErrors: false,
    handleSave: () => {},
    isSaving: false,
    isEditMode: !!env.editing,
  }),
}));
vi.mock('../types/edit-schedule.types', () => ({ scheduleToFormValues: () => ({ name: env.editing }) }));
vi.mock('./schedule-script-search', () => ({ ScheduleScriptSearch: () => null }));

let root: Root;
const render = () => act(() => root.render(<EditSchedulePage scheduleId={null} />));

beforeEach(() => {
  env.saas = true;
  env.gate = 'loading';
  env.editing = undefined;
  env.levels = undefined;
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('draws the Timezone picker from the first frame on SaaS, and saves once the flag answered', () => {
  render();
  expect(env.timeReferenceGate).toBe('on');
  expect(env.save?.disabled).toBe(true);

  env.gate = 'on';
  render();
  expect(env.timeReferenceGate).toBe('on');
  expect(env.save?.disabled).toBe(false);
});

it('hands the fields the unanswered gate on a self-hosted tenant', () => {
  env.saas = false;
  render();
  expect(env.timeReferenceGate).toBe('loading');
});

it('sits under the schedule it edits, by name; a new one has no level of its own (CU-17tkuw6hyv9)', () => {
  render();
  expect(env.levels).toBeUndefined();

  env.editing = 'Nightly cleanup';
  act(() => root.unmount());
  root = createRoot(document.createElement('div'));
  act(() => root.render(<EditSchedulePage scheduleId="sch-1" />));
  expect(env.levels).toEqual([
    { label: 'Nightly cleanup', href: '/scripts/schedules/details?id=sch-1', loading: false },
  ]);
});
