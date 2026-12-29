/** The user page with `client-identity` on when the person cannot be read (Figma "IAM 20261225", 11.6). */
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { OfflineError } from '@/lib/query-state';

const read = vi.hoisted(() => ({ answer: null as unknown }));
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useLazyLoadQuery: () => {
    if (read.answer instanceof Error) throw read.answer;
    return read.answer;
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/app/components/shared/page-load-failure', () => ({
  PageLoadFailure: ({ title, listHref, children }: { title: string; listHref: string; children: ReactNode }) => (
    <main>
      <a href={listHref}>{title}</a>
      {children}
    </main>
  ),
}));
vi.mock('./profile-page', () => ({ ProfilePage: () => <output>the person</output> }));
vi.mock('../user-detail/user-detail-view', () => ({ UserDetailView: () => null }));

import { ProfileDetailView } from './profile-detail-view';

it('keeps the way back to Users over what failed, and Try Again reads the person; offline there is nothing to try', () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const container = document.createElement('div');
  const root = createRoot(container);
  read.answer = new Error('502');
  act(() => root.render(<ProfileDetailView id="p-1" />));
  expect(container.querySelector('a')?.getAttribute('href')).toBe('/users');
  expect(container.textContent).toContain("Couldn't load this user.Try again in a moment.");

  read.answer = { profile: { id: 'p-1' } };
  act(() => container.querySelector('button')?.click());
  expect(container.textContent).toBe('the person');

  read.answer = new OfflineError();
  act(() => root.render(<ProfileDetailView key="again" id="p-1" />));
  expect(container.textContent).toContain("You're offline");
  expect(container.querySelector('button')).toBeNull();
  act(() => root.unmount());
  logged.mockRestore();
});
