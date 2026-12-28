import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { MEMORY_TOOL_CALL } from './memory-tool-calls';

vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [{ value: 'org-1', label: 'Northwind' }], isLoading: false }),
}));

const peopleAccess = vi.hoisted(() => vi.fn(() => ({ gate: 'allowed' })));
vi.mock('@/app/hooks/use-people-access', () => ({ usePeopleAccess: peopleAccess }));

const userQuery = vi.hoisted(() =>
  vi.fn((_query: unknown, _variables: unknown, _enabled: boolean) => ({
    data: { nodes: [] as unknown[] },
    isLoading: false,
  })),
);

vi.mock('@/app/hooks/use-non-suspending-query', () => ({ useNonSuspendingQuery: userQuery }));

vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => ({
      kind: 'InlineDataFragment',
      name: /(?:fragment|query)\s+(\w+)/.exec(strings.join(''))?.[1],
    }),
  };
});

function renderDetails(node: React.ReactNode): string {
  const container = document.createElement('div');
  const root = createRoot(container);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act(() => root.render(node));
  const text = container.textContent ?? '';
  act(() => root.unmount());
  return text;
}

const { handles, summary, details } = MEMORY_TOOL_CALL;

it('handles the memory tools only', () => {
  expect(handles('rememberConversationMemoryRule')).toBe(true);
  expect(handles('forgetConversationMemory')).toBe(true);
  expect(handles('searchChatMemory')).toBe(true);
  expect(handles('searchConversationMemoryTopics')).toBe(true);
  expect(handles('readConversationMemoryFacts')).toBe(true);
  expect(handles('restartService')).toBe(false);
});

it('says what a remember keeps, and once it ran, what was kept, never its machine fields', () => {
  const call = {
    toolName: 'rememberConversationMemoryRule',
    arguments: { text: 'Patch on Sundays', proposedKind: 'RULE', visibility: 'CUSTOMER', customerId: 'org-1' },
  };
  expect(summary?.(call)).toBe('Keep a rule: Patch on Sundays');
  const saved = {
    ...call,
    success: true,
    result: JSON.stringify({
      factId: 'f-1',
      revisionId: 'r-9',
      kind: 'NOTE',
      visibility: 'PERSONAL',
      text: 'Patch on Sundays, 02:00',
      editedByApprover: true,
    }),
  };
  expect(summary?.(saved)).toBe('Kept a note: Patch on Sundays, 02:00');
  const ran = renderDetails(details?.(saved));
  expect(ran).toContain('Patch on Sundays, 02:00');
  expect(ran).toContain('KindNote');
  expect(ran).toContain('Who recalls itPersonal');
  expect(ran).toContain('Edited before it was approved');
  expect(ran).not.toContain('r-9');
});

it('keeps the customer name in an approved Customer Rule', () => {
  const call = {
    toolName: 'rememberConversationMemoryRule',
    arguments: { proposedKind: 'RULE', text: 'Patch on Sundays' },
    success: true,
    result: JSON.stringify({
      kind: 'RULE',
      text: 'Patch on Sundays, 02:00',
      visibility: 'CUSTOMER',
      customerId: 'org-1',
    }),
  };
  expect(summary?.(call)).toBe('Kept a rule: Patch on Sundays, 02:00');
  expect(renderDetails(details?.(call))).toContain('Who recalls itNorthwind');
});

it.each([
  { success: false, result: '{"kind":"NOTE","text":"Not saved"}' },
  { success: true, result: 'Saved' },
  { success: true, result: '{"text":" "}' },
])('keeps the original Remember headline when no usable saved wording is returned', outcome => {
  expect(
    summary?.({
      toolName: 'rememberConversationMemoryRule',
      arguments: { proposedKind: 'RULE', text: 'Patch on Sundays' },
      ...outcome,
    }),
  ).toBe('Keep a rule: Patch on Sundays');
});

it('counts what a forget proposed and forgot, never the entries JSON', () => {
  const call = {
    toolName: 'forgetConversationMemory',
    arguments: {
      entries: [
        { factId: 'f-1', revisionId: 'r-1' },
        { factId: 'f-2', revisionId: 'r-2' },
      ],
    },
    success: true,
    result: JSON.stringify({ forgottenCount: 1, text: 'Forgot 1 fact.' }),
  };
  expect(summary?.(call)).toBe('Forgot 1 of 2 saved facts');
  const text = renderDetails(details?.(call));
  expect(text).toContain('1 fact');
  expect(text).not.toContain('r-1');
});

it.each([
  ['before it runs', { success: undefined, result: undefined }, 'Forget 2 saved facts'],
  ['when it failed', { success: false, result: '{"forgottenCount":2}' }, 'Forget 2 saved facts'],
  ['when the result has no count', { success: true, result: 'Done' }, 'Forget 2 saved facts'],
  ['when all of them are forgotten', { success: true, result: '{"forgottenCount":2}' }, 'Forgot 2 saved facts'],
  ['when the approver kept them all', { success: true, result: '{"forgottenCount":0}' }, 'Forgot 0 of 2 saved facts'],
])('titles a forget %s', (_when, outcome, title) => {
  expect(
    summary?.({
      toolName: 'forgetConversationMemory',
      arguments: { entries: [{ factId: 'f-1' }, { factId: 'f-2' }] },
      ...outcome,
    }),
  ).toBe(title);
});

it('names what a memory read found: the topic, its notes and rules, and each fact', () => {
  const call = {
    toolName: 'readConversationMemoryFacts',
    arguments: { memoryId: 'm-1' },
    success: true,
    result: JSON.stringify({
      memoryId: 'm-1',
      title: 'Printer rollout',
      facts: [
        { factId: 'f-1', revisionId: 'r-1', kind: 'NOTE', text: 'Spooler restarts fix it', customerIds: ['org-1'] },
      ],
      recallSummary: { noteCount: 1, ruleCount: 0 },
    }),
  };
  expect(summary?.(call)).toBe('Found in memory · Printer rollout · 1 note, 0 rules');
  const text = renderDetails(details?.(call));
  expect(text).toContain('Spooler restarts fix it');
  expect(text).toContain('Northwind');
});

it('renders facts nested inside the read tool response, including pagination', () => {
  const call = {
    toolName: 'readConversationMemoryFacts',
    success: true,
    result: JSON.stringify({
      matches: [
        {
          title: 'Cedar Finch',
          facts: [{ factId: 'f-1', kind: 'NOTE', text: 'Cutover is Wednesday at 18:25 UTC.' }],
          hasMoreFacts: true,
          recallSummary: { noteCount: 1, ruleCount: 0 },
        },
      ],
      hasMore: false,
    }),
  };
  expect(summary?.(call)).toBe('Found in memory · Cedar Finch · 1 note, 0 rules');
  const body = renderDetails(details?.(call));
  expect(body).toContain('Cutover is Wednesday at 18:25 UTC.');
  expect(body).toContain('Mingo can read more on request');
  expect(body).not.toContain('Nothing on this topic');
});

it('batches contributors and identifies analyzer-written notes only with verified authorship and a display name', () => {
  const alexId = toGlobalId('User', 'alex');
  const missingId = toGlobalId('User', 'missing');
  const unnamedId = toGlobalId('User', 'unnamed');
  userQuery.mockClear();
  userQuery.mockReturnValueOnce({
    data: {
      nodes: [
        contributor(alexId, 'Alex', 'Morgan', 'alex@example.test'),
        null,
        contributor(unnamedId, '', '', 'unnamed@example.test'),
      ],
    },
    isLoading: false,
  });

  const body = renderDetails(
    details?.({
      toolName: 'readConversationMemoryFacts',
      success: true,
      result: JSON.stringify({
        facts: [
          {
            factId: 'f-1',
            kind: 'NOTE',
            text: 'Analyzer note',
            contributorUserId: 'alex',
            analyzerAuthored: true,
            updatedAt: '2026-12-24T11:00:00Z',
            expiresAt: '2027-03-24T11:00:00Z',
          },
          { factId: 'f-2', text: 'Second note', contributorUserId: alexId },
          {
            factId: 'f-3',
            kind: 'NOTE',
            text: 'Missing contributor',
            contributorUserId: missingId,
            analyzerAuthored: true,
          },
          {
            factId: 'f-4',
            kind: 'NOTE',
            text: 'Unnamed contributor',
            contributorUserId: unnamedId,
            analyzerAuthored: true,
          },
          { factId: 'f-5', text: 'No contributor' },
          { factId: 'f-6', kind: 'RULE', text: 'Rule', contributorUserId: alexId, analyzerAuthored: true },
        ],
      }),
    }),
  );

  expect(userQuery).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ name: 'useUsersByIdQuery' }),
    { ids: [alexId, missingId, unnamedId], list: true },
    true,
  );
  expect(body.match(/Contributor · Alex Morgan/g)).toHaveLength(2);
  expect(body.match(/Contributor · /g)).toHaveLength(2);
  expect(body.match(/Written by Mingo after Alex Morgan's chat/g)).toHaveLength(1);
  expect(body).toContain('updated');
  expect(body).toContain('kept until');
  expect(body).toContain('No contributor');
  expect(body).not.toContain('unnamed@example.test');
});

it('keeps the note visible without requesting or exposing its contributor when access to people is denied', () => {
  peopleAccess.mockReturnValueOnce({ gate: 'denied' });
  userQuery.mockClear();
  const body = renderDetails(
    details?.({
      toolName: 'readConversationMemoryFacts',
      success: true,
      result: JSON.stringify({
        facts: [
          {
            factId: 'f-1',
            kind: 'NOTE',
            text: 'Printer VLAN',
            contributorUserId: 'hidden-author',
            analyzerAuthored: true,
          },
        ],
      }),
    }),
  );
  expect(userQuery).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), false);
  expect(body).toContain('Printer VLAN');
  expect(body).not.toContain('Contributor');
  expect(body).not.toContain('hidden-author');
  expect(body).not.toContain('Written by Mingo');
});

function contributor(id: string, firstName: string, lastName: string, email: string) {
  return {
    __typename: 'User',
    __fragments: { userSummaryFields_user: { id, firstName, lastName, email, status: 'ACTIVE', image: null } },
  };
}

it('reports an empty result from a read with no matching topics', () => {
  const call = { toolName: 'readConversationMemoryFacts', success: true, result: '{"matches":[]}' };
  expect(renderDetails(details?.(call))).toContain('Nothing on this topic');
});

it('says what a memory search looked for and how many topics it found', () => {
  expect(
    summary?.({
      toolName: 'searchChatMemory',
      arguments: { requiredName: 'LARCH-1216' },
      success: true,
      result: JSON.stringify({ matches: [{ memoryId: 'm-1', title: 'Update schedule' }], hasMore: false }),
    }),
  ).toBe('Searched memory for “LARCH-1216” · 1 topic');
});
