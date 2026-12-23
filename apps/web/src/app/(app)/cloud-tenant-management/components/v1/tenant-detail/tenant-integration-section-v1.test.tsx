/**
 * While the v1 section loads (tenant-management-v2 off), "Scopes held" holds a typical tenant's scopes in the labels the
 * read ones take, so the row wraps as the read one will. Deleted with the flag, as the section is.
 */
import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Vitest runs no Relay Babel transform, so the tag resolves to its compiled artifact, as the transform makes it.
vi.mock('react-relay', async importOriginal => {
  const query = (await import('@/__generated__/tenantIntegrationSectionV1Query.graphql')).default;
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => query };
});

import { TenantIntegrationSectionV1 } from './tenant-integration-section-v1';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TenantIntegrationSectionV1 while it loads', () => {
  it("holds a typical tenant's scopes in the labels the read ones take", () => {
    act(() =>
      root.render(
        <LoadingScope>
          <TenantIntegrationSectionV1 id="tenant-1" provider={null} />
        </LoadingScope>,
      ),
    );
    expect(container.textContent).toContain('Users, Groups, Licences, Devices, OAuth apps');
  });
});
