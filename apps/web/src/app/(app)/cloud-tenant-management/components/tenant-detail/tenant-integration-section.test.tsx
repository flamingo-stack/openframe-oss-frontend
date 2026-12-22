/**
 * While the section loads, "Authorised by" holds the provider's own sentence (it is copy, not read data), so the row
 * takes the lines it will take; before the page's record names the provider, a Microsoft 365 tenant's. The scopes are
 * held as a typical tenant's, in the labels the read ones take.
 */
import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectoryProvider } from '@/generated/schema-enums';
import { providerPresentation } from '../../utils/tenant-presentation';

// Vitest runs no Relay Babel transform, so the tag resolves to its compiled artifact, as the transform makes it.
vi.mock('react-relay', async importOriginal => {
  const query = (await import('@/__generated__/tenantIntegrationSectionQuery.graphql')).default;
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => query };
});

import { TenantIntegrationSection } from './tenant-integration-section';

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

function renderLoading(provider: string | null) {
  act(() =>
    root.render(
      <LoadingScope>
        <TenantIntegrationSection id="tenant-1" provider={provider} />
      </LoadingScope>,
    ),
  );
  return container.textContent ?? '';
}

describe('TenantIntegrationSection while it loads', () => {
  it("holds the provider's own Authorised by sentence once the page's record names it", () => {
    const google = providerPresentation(DirectoryProvider.GOOGLE_WORKSPACE).authorisedBy;
    expect(renderLoading(DirectoryProvider.GOOGLE_WORKSPACE)).toContain(google);
  });

  it("holds a Microsoft 365 tenant's sentence before the provider is known", () => {
    const microsoft = providerPresentation(DirectoryProvider.MICROSOFT_365).authorisedBy;
    expect(renderLoading(null)).toContain(microsoft);
  });

  it("holds a typical tenant's scopes in the labels the read ones take", () => {
    expect(renderLoading(null)).toContain('Users, Groups, Licences, Devices, OAuth apps');
  });
});
