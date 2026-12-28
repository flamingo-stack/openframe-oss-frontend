/**
 * /knowledge-base/edit only changes an article (RBAC, CU-17tkuw6b73x): with View on Knowledge base alone it shows the
 * read-only access message and never mounts the page, so nothing on it sends a write the backend refuses.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import EditArticleLayout from './layout';

const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

afterEach(() => {
  unmountAll();
  access.asked = [];
});

function render(gate: typeof access.gate) {
  access.gate = gate;
  return mount(
    <EditArticleLayout>
      <p>Article form</p>
    </EditArticleLayout>,
  ).container;
}

describe('/knowledge-base/edit', () => {
  it('shows the read-only access message without Manage on Knowledge base, not the page', () => {
    const container = render('denied');
    expect(access.asked).toContain('KNOWLEDGE_BASE_MANAGE');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Knowledge base');
    expect(container.textContent).not.toContain('Article form');
  });

  it('shows the page with Manage on Knowledge base', () => {
    expect(render('allowed').textContent).toBe('Article form');
  });
});
