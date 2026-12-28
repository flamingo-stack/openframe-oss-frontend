import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IncidentRow } from '../utils/incident-transform';
import { IncidentAssignee } from './incident-assignee';

const mutations = vi.hoisted(() => ({ assign: vi.fn(), unassign: vi.fn() }));
const { toast, markListChanged } = vi.hoisted(() => ({ toast: vi.fn(), markListChanged: vi.fn() }));
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<object>();
  return {
    ...actual,
    graphql: (source: TemplateStringsArray) => source.join(''),
    useMutation: (source: string) => [
      source.includes('mutation assignInsightMutation') ? mutations.assign : mutations.unassign,
      false,
    ],
  };
});
// RBAC (CU-17tkuw6b73x): every requirement met unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  AssigneeDropdown: ({
    onAssign,
    onTriggerClick,
  }: {
    onAssign: (userId: string | null) => void;
    onTriggerClick?: () => void;
  }) => (
    <span data-inert={onTriggerClick ? 'true' : 'false'}>
      <button type="button" onClick={() => onAssign('technician')}>
        Assign
      </button>
      <button type="button" onClick={() => onAssign(null)}>
        Unassign
      </button>
    </span>
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast }),
}));
vi.mock('../../tickets/hooks/use-assignee-options', () => ({ useAssigneeOptions: () => ({ options: [] }) }));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));

const INCIDENT = {
  id: 'relay-finding-id',
  insightGroupId: 'incident-group-id',
  title: 'Local finding',
  assignee: null,
} as IncidentRow;
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const PICKER_ACTIONS = [
  {
    label: 'Assign',
    mutation: mutations.assign,
    field: 'assignInsight',
    input: { id: INCIDENT.id, assigneeId: 'technician' },
    successTitle: 'Incident assigned',
  },
  {
    label: 'Unassign',
    mutation: mutations.unassign,
    field: 'unassignInsight',
    input: { id: INCIDENT.id },
    successTitle: 'Assignee removed',
  },
];

function chooseAssigneeAction(label: string, mutation: typeof mutations.assign) {
  const onAssignmentChanged = vi.fn();
  act(() => root.render(<IncidentAssignee incident={INCIDENT} onAssignmentChanged={onAssignmentChanged} />));
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === label);
  expect(button).toBeDefined();
  act(() => button?.click());
  expect(onAssignmentChanged).not.toHaveBeenCalled();
  expect(markListChanged).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
  expect(mutation).toHaveBeenCalledOnce();
  return { options: mutation.mock.calls[0][0], onAssignmentChanged };
}

describe.each(PICKER_ACTIONS)('IncidentAssignee $label', ({ label, mutation, field, input, successTitle }) => {
  it('updates the list and activity after a successful mutation', () => {
    const { options, onAssignmentChanged } = chooseAssigneeAction(label, mutation);
    expect(options.variables.input).toEqual(input);

    act(() => options.onCompleted({ [field]: { id: INCIDENT.id } }, null));

    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: successTitle, variant: 'success' }));
    expect(markListChanged).toHaveBeenCalledExactlyOnceWith('insights');
    expect(onAssignmentChanged).toHaveBeenCalledExactlyOnceWith(INCIDENT.insightGroupId);
  });

  it('reports the useful GraphQL message even if the response contains an incident', () => {
    const { options, onAssignmentChanged } = chooseAssigneeAction(label, mutation);
    const errors = [
      { message: 'Not permitted', extensions: { diagnostic: 'Internal details' } },
      { message: 'The field at path /insight was declared as a non null type' },
    ];

    act(() => options.onCompleted({ [field]: { id: INCIDENT.id } }, errors));

    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Error',
      description: 'Not permitted',
      variant: 'destructive',
    });
    expect(markListChanged).not.toHaveBeenCalled();
    expect(onAssignmentChanged).not.toHaveBeenCalled();
  });

  it('reports a fallback error when GraphQL returns no mutation payload', () => {
    const { options, onAssignmentChanged } = chooseAssigneeAction(label, mutation);

    act(() => options.onCompleted({ [field]: null }, null));

    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Error',
      description: 'Failed to update the assignee',
      variant: 'destructive',
    });
    expect(markListChanged).not.toHaveBeenCalled();
    expect(onAssignmentChanged).not.toHaveBeenCalled();
  });
});

describe('IncidentAssignee for a role without Manage on Incidents', () => {
  it('draws the picker disabled, with the reason on the box around it', () => {
    denied.add('INCIDENTS_MANAGE');
    act(() => root.render(<IncidentAssignee incident={INCIDENT} />));
    const fieldset = container.querySelector('fieldset');
    expect(fieldset?.disabled).toBe(true);
    expect(fieldset?.closest('span[tabindex="0"]')).not.toBeNull();
    expect(fieldset?.querySelector('button')?.matches(':disabled')).toBe(true);
  });

  it('keeps the picker live with it', () => {
    act(() => root.render(<IncidentAssignee incident={INCIDENT} />));
    expect(container.querySelector('fieldset')).toBeNull();
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });
});
