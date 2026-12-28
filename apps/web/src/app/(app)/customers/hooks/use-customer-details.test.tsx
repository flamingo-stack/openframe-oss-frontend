/**
 * One customer's record (RBAC, CU-17tkuw6b73x): a customer outside the person's scope is refused, and the page says so
 * after that one request. The refusal used to lose its code on the way, so it was asked for three more times first.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getQueryClient } from '@/lib/query-client';
import { useCustomerDetails } from './use-customer-details';

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: api.post } }));

let seen: ReturnType<typeof useCustomerDetails> | undefined;
const see = (result: ReturnType<typeof useCustomerDetails>) => {
  seen = result;
};
function Probe({ onRender }: { onRender: typeof see }) {
  onRender(useCustomerDetails('org-1'));
  return null;
}

let root: Root;

beforeEach(() => {
  seen = undefined;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  getQueryClient().clear();
  api.post.mockReset();
});

async function answerWith(body: object) {
  api.post.mockResolvedValue({ ok: true, status: 200, data: body });
  await act(async () => {
    root.render(
      <QueryClientProvider client={getQueryClient()}>
        <Probe onRender={see} />
      </QueryClientProvider>,
    );
  });
  // Well under the first retry's one-second wait, so a request that is asked again fails here.
  await act(() => vi.waitFor(() => expect(seen?.isLoading).toBe(false), { timeout: 500 }));
}

it('settles a refused customer after one request', async () => {
  await answerWith({
    data: { organizationByOrganizationId: null },
    errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }],
  });
  expect(seen?.error).toBe('Access denied');
  expect(seen?.organization).toBeNull();
  expect(api.post).toHaveBeenCalledOnce();
});

it('never shows a partial record that came with an error', async () => {
  await answerWith({
    data: { organizationByOrganizationId: { id: 'org-1', organizationId: 'org-1', name: 'Acme' } },
    errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }],
  });
  expect(seen?.organization).toBeNull();
});

it('gives the record of a customer the person may see', async () => {
  await answerWith({ data: { organizationByOrganizationId: { id: 'org-1', organizationId: 'org-1', name: 'Acme' } } });
  expect(seen?.organization?.name).toBe('Acme');
  expect(seen?.error).toBeNull();
});
