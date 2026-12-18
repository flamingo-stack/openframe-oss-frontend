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
  onChange: (value: string | null) => void;
}

const env = vi.hoisted(() => ({
  variables: [] as Array<Record<string, unknown>>,
  answer: null as unknown,
  fail: false,
  fields: [] as AutocompleteProps[],
}));

vi.mock('react-relay', () => ({
  graphql: () => ({}),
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
  jobTitle: 'Office manager',
  email: 'priya@northwind.test',
  customers: [{ organizationId: 'o-1', name: 'Northwind' }],
};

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
  it('offers the customer’s people, with their title and address and the customers they are at', async () => {
    const onChange = await render();

    expect(env.variables[0]).toEqual({ organizationId: 'o-1', search: null, first: 20 });
    expect(lastField().options).toEqual([
      {
        value: 'p-1',
        label: 'Priya Raman',
        description: 'Office manager · priya@northwind.test',
        customers: [{ organizationId: 'o-1', name: 'Northwind' }],
      },
    ]);

    act(() => lastField().onChange('p-1'));
    expect(onChange).toHaveBeenCalledWith(lastField().options[0]);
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
