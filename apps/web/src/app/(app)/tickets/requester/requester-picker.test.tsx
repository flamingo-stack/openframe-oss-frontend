/**
 * The requester picker reads people through Relay (17tkuw6e7w3): the customer's people, searched, as options with the
 * customers each is at; a failed read costs only this field, with Retry, and keeps the picked person on show.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonOption } from './requester-form';
import { RequesterPicker } from './requester-picker';

interface AutocompleteProps {
  options: PersonOption[];
  value: string | null;
  disabled?: boolean;
  showClearAll?: boolean;
  onChange: (value: string | null) => void;
  onSearchChange: (query: string) => void;
}

const env = vi.hoisted(() => ({
  variables: [] as Array<Record<string, unknown>>,
  answer: null as unknown,
  fail: false,
  fields: [] as AutocompleteProps[],
}));

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, person: unknown) => person,
  useLazyLoadQuery: (_query: unknown, variables: Record<string, unknown>) => {
    env.variables.push(variables);
    if (env.fail) throw new Error('profiles failed');
    return env.answer;
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  Autocomplete: (props: AutocompleteProps) => {
    env.fields.push(props);
    return <div data-testid="requester-field" />;
  },
}));

const PRIYA = {
  id: 'p-1',
  displayName: 'Priya Raman',
  email: 'priya@northwind.test',
  directoryAccounts: [{ id: 'a-1' }],
  customers: [{ organizationId: 'o-1', name: 'Northwind' }],
};

/** A person with no directory account. */
const SAM = { ...PRIYA, id: 'p-2', displayName: 'Sam Okafor', email: 'sam@okafor.test', directoryAccounts: [] };

let container: HTMLDivElement;
let root: Root;

async function render(value: PersonOption | null = null, onChange = vi.fn()) {
  await act(async () => {
    root.render(<RequesterPicker organizationId="o-1" value={value} onChange={onChange} />);
  });
  return onChange;
}

const lastField = () => env.fields[env.fields.length - 1];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  env.variables = [];
  env.fields = [];
  env.fail = false;
  env.answer = { profiles: { edges: [{ node: PRIYA }] } };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('RequesterPicker', () => {
  it('offers the customer’s people, each with their address and the customers they are at', async () => {
    const onChange = await render();

    expect(env.variables[0]).toEqual({ organizationId: 'o-1', search: null, first: 20 });
    expect(lastField().options.slice(1)).toEqual([
      {
        value: 'p-1',
        label: 'Priya Raman',
        description: 'priya@northwind.test',
        customers: [{ organizationId: 'o-1', name: 'Northwind' }],
      },
    ]);

    act(() => lastField().onChange('p-1'));
    expect(onChange).toHaveBeenCalledWith(lastField().options[1]);
  });

  it('marks a person with no directory account as a contact', async () => {
    env.answer = {
      profiles: { edges: [{ node: SAM }, { node: { ...SAM, id: 'p-3', email: null } }] },
    };
    await render();

    expect(
      lastField()
        .options.slice(1)
        .map(option => option.description),
    ).toEqual(['Contact, sam@okafor.test', 'Contact']);
  });

  it('opens with "No requester", the way back to none in place of a clear cross', async () => {
    const onChange = await render({ value: 'p-1', label: 'Priya Raman', customers: [] });

    expect(lastField().options[0]).toMatchObject({
      label: 'No requester',
      description: 'The ticket stays without a requester.',
    });
    expect(lastField().showClearAll).toBe(false);
    act(() => lastField().onChange(lastField().options[0].value));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('leaves "No requester" out of a search', async () => {
    await render();
    await act(async () => lastField().onSearchChange('pri'));

    expect(lastField().options.map(option => option.label)).toEqual(['Priya Raman']);
  });

  it('keeps the picked person, and says the read failed with Retry, when the people cannot be read', async () => {
    env.fail = true;
    await render({ value: 'p-1', label: 'Priya Raman', customers: [] });

    expect(container.textContent).toContain("Couldn't read the people of this customer.");
    expect(lastField()).toMatchObject({ value: 'p-1', disabled: true });
    expect(lastField().options.map(option => option.label)).toEqual(['Priya Raman']);

    env.fail = false;
    const retry = [...container.querySelectorAll('button')].find(button => /retry/i.test(button.textContent ?? ''));
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    expect(container.textContent).not.toContain("Couldn't read the people of this customer.");
  });
});
