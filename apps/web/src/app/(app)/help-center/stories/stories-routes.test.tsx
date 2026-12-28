import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import SecurityCveRoute from './cve/page';
import SecurityStoryRoute from './detail/page';
import SecurityStoriesRoute from './page';

const seen = vi.hoisted(() => ({ search: '', props: {} as Record<string, unknown> }));

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  useSearchParams: () => new URLSearchParams(seen.search),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/help-center-pages', () => {
  const page = (name: string) =>
    function LibPage(props: Record<string, unknown>) {
      seen.props = props;
      return <p>{name}</p>;
    };
  return {
    SecurityStoriesListPage: page('list'),
    SecurityStoryDetailPage: page('story'),
    SecurityStoryCvePage: page('cve'),
  };
});

let container: HTMLDivElement;
let root: Root;
const setFlag = (enabled: boolean) => useFeatureFlagsStore.getState().setFlags([{ name: 'opensec', enabled }]);

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container, { onUncaughtError: () => {} });
  seen.search = '';
});

afterEach(() => {
  act(() => {
    root.unmount();
    useFeatureFlagsStore.getState().reset();
  });
  useMingoLauncherStore.getState().consumeDockRequest();
});

describe('the security stories routes', () => {
  const ROUTES = [
    ['list', SecurityStoriesRoute],
    ['story', SecurityStoryRoute],
    ['cve', SecurityCveRoute],
  ] as const;

  for (const [name, Route] of ROUTES) {
    it(`${name}: drawn before the flag answers and with it on, not found with it off`, () => {
      act(() => root.render(<Route />));
      expect(container.textContent).toBe(name);
      act(() => setFlag(true));
      expect(container.textContent).toBe(name);
      expect(() => act(() => setFlag(false))).toThrow('NOT_FOUND');
    });
  }

  it("writes the story's command in Mingo's message box, not sent, and links a CVE to its page", () => {
    seen.search = 'slug=sharepoint-toolshell';
    act(() => setFlag(true));
    act(() => root.render(<SecurityStoryRoute />));
    expect(seen.props.slug).toBe('sharepoint-toolshell');
    const host = seen.props.host as { runInMingo: (command: string) => void; cveHref: (id: string) => string };
    host.runInMingo('/opensec sharepoint-toolshell');
    expect(useMingoLauncherStore.getState().dockRequest).toEqual({
      kind: 'draft',
      draft: { text: '/opensec sharepoint-toolshell' },
    });
    expect(host.cveHref('CVE-2025-53770')).toBe('/help-center/stories/cve?id=CVE-2025-53770');
  });

  it('asks for the CVE in the address', () => {
    seen.search = 'id=CVE-2025-53770';
    act(() => setFlag(true));
    act(() => root.render(<SecurityCveRoute />));
    expect(seen.props.cveId).toBe('CVE-2025-53770');
  });
});
