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
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  AssigneeDropdown: ({ onAssign }: { onAssign: (userId: string | null) => void }) => (
    <>
      <button type="button" onClick={() => onAssign('technician')}>
        Assign
      </button>
      <button type="button" onClick={() => onAssign(null)}>
        Unassign
      </button>
    </>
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

describe('IncidentAssignee', () => {
  it('says "Unassigned" only once the incident is read', () => {
    act(() => root.render(<IncidentAssignee />));
    expect(container.textContent).not.toContain('Unassigned');
    expect(container.querySelector('.ods-skeleton')).not.toBeNull();

    act(() => root.render(<IncidentAssignee incident={INCIDENT} />));
    expect(container.textContent).toContain('Unassigned');
    expect(container.querySelector('.ods-skeleton')).toBeNull();
  });
});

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
