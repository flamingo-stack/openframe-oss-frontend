// "… not found" for a record out of a limited person's reach (RBAC customer scope, CU-17tkuw6b742), through the
// boundary every page about one record stands under. Everybody else keeps the page's own error with its Retry.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { ContentErrorBoundary } from './content-error-boundary';
import { SCHEDULE_RECORD } from './page-records';

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', () => ({ useCustomerLimit: () => customers.limit }));

const refused = (extensions: object, field = 'scriptSchedule') =>
  Object.assign(new Error('refused'), { source: { errors: [{ path: [field], extensions }] } });
const OUTSIDE = refused({ code: 'FORBIDDEN' });

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

function page(limit: CustomerLimit, error: Error, record: typeof SCHEDULE_RECORD | undefined = SCHEDULE_RECORD) {
  customers.limit = limit;
  function Page(): never {
    throw error;
  }
  act(() =>
    root.render(
      <ContentErrorBoundary label="Page" message="Couldn't load the schedule." record={record}>
        <Page />
      </ContentErrorBoundary>,
    ),
  );
  return container.textContent ?? '';
}

describe('a page about one record that failed to load', () => {
  it('reads "not found" for a limited person when the record is out of their reach, with nothing to retry', () => {
    const text = page('limited', OUTSIDE);
    expect(text).toContain('Schedule not found');
    expect(text).not.toMatch(/try again/i);
  });

  it.each<[string, CustomerLimit, Error, typeof SCHEDULE_RECORD | undefined]>([
    ['a person with every customer', 'every', OUTSIDE, SCHEDULE_RECORD],
    [
      'a refusal about the role',
      'limited',
      refused({ code: 'FORBIDDEN', permission: 'SCRIPTS_VIEW' }),
      SCHEDULE_RECORD,
    ],
    ['a failure of another field', 'limited', refused({ code: 'NOT_FOUND' }, 'tags'), SCHEDULE_RECORD],
    ['a server failure', 'limited', new Error('500'), SCHEDULE_RECORD],
  ])("keeps the page's own error with Retry: %s", (_name, limit, error, record) => {
    const text = page(limit, error, record);
    expect(text).toContain("Couldn't load the schedule.");
    expect(text).toMatch(/try again/i);
    expect(text).not.toContain('not found');
  });

  it('a page about no one record keeps its own error too', () => {
    customers.limit = 'limited';
    function Page(): never {
      throw OUTSIDE;
    }
    act(() =>
      root.render(
        <ContentErrorBoundary label="Page" message="Couldn't load the list.">
          <Page />
        </ContentErrorBoundary>,
      ),
    );
    expect(container.textContent).toContain("Couldn't load the list.");
  });
});
