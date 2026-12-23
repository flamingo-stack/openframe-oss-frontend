import { describe, expect, it, vi } from 'vitest';
import { metadata as tabsMetadata } from '@/app/(auth)/auth/(tabs)/layout';
import { metadata as authMetadata } from '@/app/(auth)/auth/layout';
import { metadata as rootMetadata } from '@/app/layout';

// The root layout's providers hold queries, which only the build's Relay transform can read.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

const TITLE = 'OpenFrame by flamingo: sign in';
const DESCRIPTION =
  "Sign in to OpenFrame, flamingo's AI-native platform for MSPs and IT teams. New here? Start at flamingo.run.";

describe('the head tags search engines and link previews read', () => {
  it('states one title and description in every tag of the root', () => {
    expect(rootMetadata.title).toMatchObject({ default: TITLE });
    expect(rootMetadata.description).toBe(DESCRIPTION);
    expect(rootMetadata.openGraph).toMatchObject({ title: TITLE, description: DESCRIPTION, images: [{ alt: TITLE }] });
    expect(rootMetadata.twitter).toMatchObject({ title: TITLE, description: DESCRIPTION });
  });

  it('gives Sign Up and Login the same pair, and leaves the other auth pages their own title', () => {
    expect(tabsMetadata).toEqual({ title: { absolute: TITLE }, description: DESCRIPTION });
    expect(authMetadata.title).toEqual({ absolute: 'Authentication | OpenFrame' });
  });

  it('never calls OpenFrame open source, and never asks to stay out of the index', () => {
    for (const metadata of [rootMetadata, tabsMetadata, authMetadata]) {
      expect(JSON.stringify(metadata)).not.toMatch(/open[- ]source|IT automation|noindex/i);
      expect(metadata).not.toHaveProperty('robots');
    }
  });
});
